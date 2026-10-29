"""Opt-in integration proof against the real managed scheduler, never the unit driver."""

import json
import os
import time
from datetime import timedelta
from uuid import uuid4

import grpc
import pytest
from azure.identity import AzureCliCredential
from durabletask.azuremanaged.client import DurableTaskSchedulerClient
from durabletask.azuremanaged.worker import DurableTaskSchedulerWorker
from durabletask.client import OrchestrationStatus
from durabletask.internal.orchestrator_service_pb2 import OrchestrationIdReusePolicy
from durabletask.task import TaskFailedError
from durabletask.worker import VersionFailureStrategy, VersioningOptions, VersionMatchStrategy

from carbon_harbor.activities import FailureProperties
from carbon_harbor.domain import DomainError
from carbon_harbor.workflows import failed, paid_activity

pytestmark = pytest.mark.skipif(
    not os.getenv("DURABLE_TASK_ENDPOINT"), reason="A real managed scheduler is required."
)
ACTIVITY_CALLS = []


def scheduler_probe_activity(context, value):
    ACTIVITY_CALLS.append(value)
    return {"doubled": value["number"] * 2, "receipt": uuid4().hex}


def scheduler_probe(context, value):
    result = yield context.call_activity(scheduler_probe_activity, input=value)
    context.set_custom_status({"stage": "waiting", "receipt": result["receipt"]})
    yield context.create_timer(timedelta(seconds=12))
    return result


def test_real_scheduler_restarts_worker_and_does_not_replace_completed_instance():
    options = {
        "host_address": os.environ["DURABLE_TASK_ENDPOINT"],
        "taskhub": os.getenv("DURABLE_TASK_HUB", "carbonharbor-integration"),
        "token_credential": AzureCliCredential(),
        "secure_channel": True,
    }
    client = DurableTaskSchedulerClient(**options, default_version="1.0.0")
    ACTIVITY_CALLS.clear()
    identifier = "platform-probe-" + uuid4().hex

    def worker():
        result = DurableTaskSchedulerWorker(**options)
        result.use_versioning(
            VersioningOptions(
                version="1.0.0",
                default_version="1.0.0",
                match_strategy=VersionMatchStrategy.STRICT,
                failure_strategy=VersionFailureStrategy.FAIL,
            )
        )
        result.add_activity(scheduler_probe_activity)
        result.add_orchestrator(scheduler_probe)
        result.start()
        return result

    first = worker()
    try:
        client.schedule_new_orchestration(
            scheduler_probe,
            input={"number": 21, "proofId": identifier},
            instance_id=identifier,
            reuse_id_policy=OrchestrationIdReusePolicy(replaceableStatus=[]),
        )
        import time

        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            state = client.get_orchestration_state(identifier)
            if state and (state.get_custom_status() or {}).get("stage") == "waiting":
                break
            time.sleep(1)
        else:
            pytest.fail("The managed scheduler did not start the workflow.")
    finally:
        first.stop()
    assert [item for item in ACTIVITY_CALLS if item.get("proofId") == identifier] == [
        {"number": 21, "proofId": identifier}
    ]
    second = worker()
    try:
        completed = client.wait_for_orchestration_completion(identifier, timeout=90)
        completed.raise_if_failed()
        assert completed.runtime_status == OrchestrationStatus.COMPLETED
        output = completed.get_output()
        assert output["doubled"] == 42 and len(output["receipt"]) == 32
        try:
            client.schedule_new_orchestration(
                scheduler_probe,
                input={"number": 999},
                instance_id=identifier,
                reuse_id_policy=OrchestrationIdReusePolicy(replaceableStatus=[]),
            )
        except grpc.RpcError as error:
            assert error.code() == grpc.StatusCode.ALREADY_EXISTS
        retained = client.get_orchestration_state(identifier)
        assert retained.runtime_status == OrchestrationStatus.COMPLETED
        assert json.loads(retained.serialized_output) == output
        assert retained.get_input() == {"number": 21, "proofId": identifier}
        assert [item for item in ACTIVITY_CALLS if item.get("proofId") == identifier] == [
            {"number": 21, "proofId": identifier}
        ]
    finally:
        second.stop()


def scheduler_window_activity(context, value):
    attempt = sum(item.get("proofId") == value["proofId"] for item in ACTIVITY_CALLS)
    ACTIVITY_CALLS.append({**value, "attempt": attempt + 1})
    if attempt < len(value["delays"]):
        raise DomainError(
            "AI_RATE_LIMIT",
            "Synthetic known 429 for real SDK timing proof",
            429,
            retry_after_seconds=value["delays"][attempt],
        )
    return {"status": "Completed", "attempts": attempt + 1}


def scheduler_window_probe(context, value):
    try:
        return (yield from paid_activity(context, "scheduler_window_activity", value))
    except (TaskFailedError, DomainError) as error:
        return failed(error)


def test_real_scheduler_paid_windows_have_one_retry_owner_and_replay_without_hidden_sdk_attempts():
    options = {
        "host_address": os.environ["DURABLE_TASK_ENDPOINT"],
        "taskhub": os.getenv("DURABLE_TASK_HUB", "carbonharbor-integration"),
        "token_credential": AzureCliCredential(),
        "secure_channel": True,
    }
    client = DurableTaskSchedulerClient(**options, default_version="1.0.0")
    ACTIVITY_CALLS.clear()
    cases = [
        ("too-long", [130], "Capped", 1),
        ("short-waits", [0.2, 0.3], "Completed", 3),
        ("cumulative", [61, 60], "Capped", 2),
    ]
    identifiers = {name: "paid-window-" + uuid4().hex for name, *_ in cases}

    def worker():
        result = DurableTaskSchedulerWorker(**options, exception_properties_provider=FailureProperties())
        result.use_versioning(
            VersioningOptions(
                version="1.0.0",
                default_version="1.0.0",
                match_strategy=VersionMatchStrategy.STRICT,
                failure_strategy=VersionFailureStrategy.FAIL,
            )
        )
        result.add_activity(scheduler_window_activity)
        result.add_orchestrator(scheduler_window_probe)
        result.start()
        return result

    started = time.monotonic()
    first = worker()
    try:
        for name, delays, *_ in cases:
            client.schedule_new_orchestration(
                scheduler_window_probe,
                input={"proofId": identifiers[name], "delays": delays},
                instance_id=identifiers[name],
                reuse_id_policy=OrchestrationIdReusePolicy(replaceableStatus=[]),
            )
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            state = client.get_orchestration_state(identifiers["cumulative"])
            if state and (state.get_custom_status() or {}).get("totalWaitSeconds") == 61:
                break
            time.sleep(0.5)
        else:
            pytest.fail("The real scheduler did not record the cumulative-wait timer.")
        assert sum(item.get("proofId") == identifiers["cumulative"] for item in ACTIVITY_CALLS) == 1
    finally:
        first.stop()
    second = worker()
    try:
        for name, _, outcome, attempts in cases:
            completed = client.wait_for_orchestration_completion(identifiers[name], timeout=100)
            completed.raise_if_failed()
            assert completed.get_output()["status"] == outcome
            assert sum(item.get("proofId") == identifiers[name] for item in ACTIVITY_CALLS) == attempts
            if outcome == "Capped":
                assert completed.get_output()["code"] == "PAID_RETRY_WINDOW"
        assert 60 <= time.monotonic() - started < 115
    finally:
        second.stop()
