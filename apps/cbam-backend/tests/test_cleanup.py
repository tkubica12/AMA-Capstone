from dataclasses import replace
from datetime import UTC, datetime
from types import SimpleNamespace

import httpx
import pytest

from carbon_harbor.cleanup import Cleanup, delete_expired
from carbon_harbor.domain import DomainError

CONFIG = Cleanup(
    "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/ch-test-123456",
    "22222222-2222-2222-2222-222222222222",
    "33333333-3333-3333-3333-333333333333",
    "44444444-4444-4444-4444-444444444444",
    "55555555-5555-5555-5555-555555555555",
    "test-run",
    "2026-10-27T18:00:00Z",
)


class Credential:
    def get_token(self, scope):
        return SimpleNamespace(token="cleanup-test-token")


def cleanup_http(
    calls,
    *,
    wrong_tags=False,
    wrong_owner=False,
    denied_delete=False,
    retained_application=False,
    verification_status=None,
    group_missing=False,
):
    present = {
        f"/v1.0/applications/{CONFIG.application_id}",
        f"/v1.0/servicePrincipals/{CONFIG.service_principal_id}",
    }
    deletion_started = False

    def handle(request):
        nonlocal deletion_started
        calls.append((request.method, request.url.path))
        if request.method == "DELETE":
            if denied_delete:
                return httpx.Response(403, json={})
            if request.url.host == "management.azure.com":
                return httpx.Response(202)
            deletion_started = True
            existed = request.url.path in present
            if not retained_application or "/applications/" not in request.url.path:
                present.discard(request.url.path)
            if "/applications/" in request.url.path:
                present.discard(f"/v1.0/servicePrincipals/{CONFIG.service_principal_id}")
            return httpx.Response(204 if existed else 404)
        if request.url.host == "management.azure.com":
            if group_missing:
                return httpx.Response(404)
            return httpx.Response(
                200,
                json={
                    "id": CONFIG.resource_group_id,
                    "tags": {
                        "application": "Carbon Harbor",
                        "managed_by": "Terraform",
                        "expires_at": CONFIG.expires_at,
                        "run_id": "unowned" if wrong_tags else CONFIG.run_id,
                    },
                },
            )
        if request.url.path.endswith("/owners"):
            return httpx.Response(
                200, json={"value": [] if wrong_owner else [{"id": CONFIG.identity_object_id}]}
            )
        if deletion_started:
            assert request.headers["Cache-Control"] == "no-cache"
            if verification_status is not None:
                return httpx.Response(verification_status)
        if request.url.path not in present:
            return httpx.Response(404)
        return httpx.Response(
            200,
            json={
                "id": request.url.path.rsplit("/", 1)[1],
                "appId": CONFIG.client_id,
                "displayName": CONFIG.resource_group_id.rsplit("/", 1)[1],
            },
        )

    return httpx.Client(transport=httpx.MockTransport(handle))


def test_cleanup_before_expiry_does_not_even_request_credentials_or_network():
    class ForbiddenCredential:
        def get_token(self, scope):
            pytest.fail("Not-due cleanup requested credentials.")

    with httpx.Client(
        transport=httpx.MockTransport(lambda _: pytest.fail("Not-due cleanup used network."))
    ) as http:
        assert (
            delete_expired(
                CONFIG, ForbiddenCredential(), http, clock=datetime(2026, 10, 27, 17, 59, 59, tzinfo=UTC)
            )["status"]
            == "NotDue"
        )


@pytest.mark.parametrize("wrong", ["tags", "owner"])
def test_cleanup_never_deletes_changed_or_unowned_targets(wrong):
    calls = []
    with cleanup_http(calls, wrong_tags=wrong == "tags", wrong_owner=wrong == "owner") as http:
        with pytest.raises(DomainError) as error:
            delete_expired(CONFIG, Credential(), http, clock=datetime(2026, 10, 28, tzinfo=UTC))
    assert error.value.code == "CLEANUP_OWNERSHIP"
    assert not any(method == "DELETE" for method, _ in calls)


def test_cleanup_deletes_exact_owned_entra_objects_before_accepting_resource_group_deletion():
    calls = []
    with cleanup_http(calls) as http:
        assert (
            delete_expired(CONFIG, Credential(), http, clock=datetime(2026, 10, 28, tzinfo=UTC))["status"]
            == "DeletionAccepted"
        )
    deleted = [path for method, path in calls if method == "DELETE"]
    assert deleted == [
        f"/v1.0/applications/{CONFIG.application_id}",
        f"/v1.0/servicePrincipals/{CONFIG.service_principal_id}",
        CONFIG.resource_group_id,
    ]
    assert calls[-3:] == [
        ("GET", f"/v1.0/applications/{CONFIG.application_id}"),
        ("GET", f"/v1.0/servicePrincipals/{CONFIG.service_principal_id}"),
        ("DELETE", CONFIG.resource_group_id),
    ]


def test_successful_delete_response_with_active_application_keeps_group_and_identity_for_retry():
    calls = []
    with cleanup_http(calls, retained_application=True) as http:
        with pytest.raises(DomainError) as error:
            delete_expired(CONFIG, Credential(), http, clock=datetime(2026, 10, 28, tzinfo=UTC))
    assert error.value.code == "CLEANUP_ENTRA_PENDING"
    assert ("DELETE", CONFIG.resource_group_id) not in calls


@pytest.mark.parametrize("status", [403, 429, 503])
def test_failed_absence_lookup_is_not_interpreted_as_deletion(status):
    calls = []
    with cleanup_http(calls, verification_status=status) as http:
        with pytest.raises(DomainError) as error:
            delete_expired(CONFIG, Credential(), http, clock=datetime(2026, 10, 28, tzinfo=UTC))
    assert error.value.code == "CLEANUP_LOOKUP"
    assert ("DELETE", CONFIG.resource_group_id) not in calls


def test_missing_group_does_not_skip_remaining_owned_directory_cleanup():
    calls = []
    with cleanup_http(calls, group_missing=True) as http:
        result = delete_expired(CONFIG, Credential(), http, clock=datetime(2026, 10, 28, tzinfo=UTC))
    assert result["status"] == "AlreadyDeleted"
    assert ("DELETE", f"/v1.0/applications/{CONFIG.application_id}") in calls
    assert ("DELETE", CONFIG.resource_group_id) not in calls


def test_entra_delete_failure_keeps_cleanup_identity_and_resource_group_for_retry():
    calls = []
    with cleanup_http(calls, denied_delete=True) as http:
        with pytest.raises(DomainError) as error:
            delete_expired(CONFIG, Credential(), http, clock=datetime(2026, 10, 28, tzinfo=UTC))
    assert error.value.code == "CLEANUP_ENTRA"
    assert ("DELETE", CONFIG.resource_group_id) not in calls


def test_cleanup_rejects_broad_subscription_target():
    with pytest.raises(DomainError):
        replace(CONFIG, resource_group_id="/subscriptions/11111111-1111-1111-1111-111111111111").validate()
