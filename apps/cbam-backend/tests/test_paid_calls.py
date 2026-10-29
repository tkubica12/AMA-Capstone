import json
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from threading import Event
from types import SimpleNamespace

import httpx
import pytest
from conftest import Context, actor

from carbon_harbor.activities import Activities, FailureProperties
from carbon_harbor.commercial import Commercial
from carbon_harbor.domain import DomainError
from carbon_harbor.workflows import paid_activity


def paid(harness, responder, **configuration):
    commercial = Commercial(harness.store)
    commercial.seed("importer-a", "feasible-order", actor())
    commercial.start("importer-a", "paid-ledger-test", actor())
    work = next(row["body"]["work"] for row in harness.store.pending() if row["target"] == "durable")
    requests = []

    def handle(request):
        requests.append(request)
        assert request.headers["Authorization"] == "Bearer test-token"
        return responder(request)

    class Credential:
        def get_token(self, scope):
            assert scope == "https://cognitiveservices.azure.com/.default"
            return SimpleNamespace(token="test-token")

    activities = Activities(
        replace(harness.config, **configuration),
        harness.store,
        harness.documents,
        Credential(),
        httpx.Client(transport=httpx.MockTransport(handle)),
    )
    return activities, work, requests


def post(activities, work, body=None):
    return activities.paid_post(
        work,
        "turn-1",
        "https://example.invalid/model",
        body=body or {"messages": [{"role": "user", "content": "Synthetic request"}]},
    )


def test_raw_paid_response_is_reused_before_parsing_and_without_new_call(harness):
    activities, work, requests = paid(harness, lambda _: httpx.Response(200, content=b"not JSON"))
    first = post(activities, work)
    assert first["body"] == {"unparsed": "not JSON"}
    assert post(activities, work) == first
    assert len(requests) == 1
    operation = harness.store.operation("importer-a", f"{work['instanceId']}/turn-1")
    assert operation["status"] == "Completed" and operation["attempts"] == 1
    assert json.loads(operation["input_body"])["request"]["messages"][0]["content"] == "Synthetic request"
    with pytest.raises(DomainError, match="different inputs") as error:
        post(activities, work, {"changed": True})
    assert error.value.code == "IDEMPOTENCY_CONFLICT" and len(requests) == 1


def test_transport_unknown_does_not_blindly_repeat_paid_request(harness):
    def lost_response(request):
        raise httpx.ReadTimeout("response lost", request=request)

    activities, work, requests = paid(harness, lost_response)
    with pytest.raises(DomainError) as first:
        post(activities, work)
    assert first.value.code == "AI_OUTCOME_UNKNOWN"
    with pytest.raises(DomainError) as second:
        post(activities, work)
    assert second.value.code == "OPERATION_OUTCOME_UNKNOWN"
    assert len(requests) == 1


def test_claim_without_recorded_response_models_process_crash(harness):
    activities, work, requests = paid(harness, lambda _: httpx.Response(200, json={}))
    harness.store.claim(
        "importer-a",
        f"{work['instanceId']}/turn-1",
        {
            "url": "https://example.invalid/model",
            "request": {"messages": [{"role": "user", "content": "Synthetic request"}]},
            "contentType": "application/json",
        },
    )
    with pytest.raises(DomainError) as error:
        post(activities, work)
    assert error.value.code == "OPERATION_OUTCOME_UNKNOWN" and requests == []


def test_only_known_429_rejections_can_retry_and_at_most_three_times(harness):
    activities, work, requests = paid(
        harness, lambda _: httpx.Response(429, json={"error": "rate limited"}, headers={"Retry-After": "0"})
    )
    for _ in range(3):
        with pytest.raises(DomainError) as error:
            post(activities, work)
        assert error.value.code == "AI_RATE_LIMIT"
    with pytest.raises(DomainError) as error:
        post(activities, work)
    assert error.value.code == "OPERATION_RETRY_CAP" and len(requests) == 3


def test_retry_after_is_not_issued_early(harness):
    activities, work, requests = paid(
        harness, lambda _: httpx.Response(429, json={}, headers={"retry-after-ms": "60000"})
    )
    with pytest.raises(DomainError):
        post(activities, work)
    with pytest.raises(DomainError) as error:
        post(activities, work)
    assert error.value.code == "RATE_LIMIT_WAIT" and len(requests) == 1
    assert 0 < error.value.retry_after_seconds <= 60


def test_paid_orchestration_uses_durable_timer_for_provider_window():
    class NoSdkRetry(Context):
        def call_activity(self, name, *, input, retry_policy=None):
            assert retry_policy is None
            return super().call_activity(name, input=input)

    generator = paid_activity(NoSdkRetry(), "commercial_model", {"synthetic": True})
    assert next(generator).name == "commercial_model"
    error = DomainError("AI_RATE_LIMIT", "Known rejection", 429, retry_after_seconds=61)
    assert FailureProperties().get_exception_properties(error)["retryAfterSeconds"] == 61
    wait = generator.throw(error)
    assert wait.name == "test_timer" and wait.input["seconds"] == 61
    assert generator.send(None).name == "commercial_model"
    with pytest.raises(StopIteration) as completed:
        generator.send({"retained": True})
    assert completed.value.value == {"retained": True}


@pytest.mark.parametrize("seconds", [121, 130, float("inf"), -1, None, True])
def test_paid_wait_budget_fails_closed(seconds):
    generator = paid_activity(Context(), "commercial_model", {})
    next(generator)
    with pytest.raises(DomainError) as error:
        generator.throw(DomainError("AI_RATE_LIMIT", "Known rejection", 429, retry_after_seconds=seconds))
    assert error.value.code == "PAID_RETRY_WINDOW"


def test_shorter_retry_windows_share_one_cumulative_wait_budget():
    generator = paid_activity(Context(), "commercial_model", {})
    next(generator)
    assert (
        generator.throw(DomainError("AI_RATE_LIMIT", "Known rejection", 429, retry_after_seconds=61)).input[
            "seconds"
        ]
        == 61
    )
    assert generator.send(None).name == "commercial_model"
    with pytest.raises(DomainError) as error:
        generator.throw(DomainError("AI_RATE_LIMIT", "Known rejection", 429, retry_after_seconds=60))
    assert error.value.code == "PAID_RETRY_WINDOW"


@pytest.mark.parametrize("change", ["cancel", "catalog"])
def test_committed_cancellation_or_changed_inputs_between_preflight_and_claim_prevent_new_paid_io(
    harness, monkeypatch, change
):
    activities, work, requests = paid(harness, lambda _: httpx.Response(200, json={}))
    checked, resume = Event(), Event()
    original = activities.guard

    def pause_after_preflight(value, transaction=None):
        original(value, transaction)
        if transaction is None:
            checked.set()
            assert resume.wait(10)

    monkeypatch.setattr(activities, "guard", pause_after_preflight)
    with ThreadPoolExecutor(max_workers=1) as executor:
        running = executor.submit(post, activities, work)
        try:
            assert checked.wait(10)
            commercial = Commercial(harness.store)
            if change == "cancel":
                commercial.cancel("importer-a", work["input"]["runId"], actor())
            else:
                commercial.seed("importer-a", "missing-critical-freight", actor())
        finally:
            resume.set()
        with pytest.raises(DomainError) as error:
            running.result(timeout=10)
        assert error.value.code == "CASE_SUPERSEDED"
    assert requests == []
    assert harness.store.operation("importer-a", f"{work['instanceId']}/turn-1") is None
    assert harness.store.operations("importer-a")["counters"] == []


@pytest.mark.parametrize("value", ["nan", "inf", "-1", "99999999999999", "not a retry window"])
def test_invalid_retry_window_fails_closed_without_overflow_or_early_retry(harness, value):
    activities, work, requests = paid(
        harness, lambda _: httpx.Response(429, json={}, headers={"retry-after": value})
    )
    with pytest.raises(DomainError) as error:
        post(activities, work)
    assert error.value.code == "AI_RETRY_AFTER"
    assert post(activities, work)["status"] == 429 and len(requests) == 1


def test_global_paid_cap_and_cancelled_owner_prevent_provider_call(harness):
    activities, work, requests = paid(harness, lambda _: httpx.Response(200, json={}), max_paid_calls=1)
    post(activities, work)
    with pytest.raises(DomainError) as error:
        activities.paid_post(work, "turn-2", "https://example.invalid/model", body={})
    assert error.value.code == "OPERATION_CAP" and len(requests) == 1
    Commercial(harness.store).cancel("importer-a", work["input"]["runId"], actor())
    with pytest.raises(DomainError) as error:
        post(activities, work)
    assert error.value.code == "CASE_SUPERSEDED" and len(requests) == 1
