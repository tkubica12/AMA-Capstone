import time
from types import SimpleNamespace

import pytest
from azure.core.exceptions import ClientAuthenticationError

from carbon_harbor.runtime import CachedCliCredential


class FlakyCli:
    def __init__(self, failures):
        self.calls, self.failures = 0, failures

    def get_token(self, *scopes, **kwargs):
        self.calls += 1
        if self.calls <= self.failures:
            raise ClientAuthenticationError("Failed to invoke the Azure CLI")
        return SimpleNamespace(token=f"token-{self.calls}", expires_on=time.time() + 3600)

    def close(self):
        pass


def test_local_credential_retries_a_transient_cli_failure_and_reuses_the_token(monkeypatch):
    monkeypatch.setattr(time, "sleep", lambda seconds: None)
    inner = FlakyCli(1)
    credential = CachedCliCredential(inner)
    assert credential.get_token("https://cognitiveservices.azure.com/.default").token == "token-2"
    assert credential.get_token("https://cognitiveservices.azure.com/.default").token == "token-2"
    assert inner.calls == 2
    credential.get_token("https://database.windows.net/.default")
    assert inner.calls == 3


def test_local_credential_still_fails_closed_after_bounded_attempts(monkeypatch):
    monkeypatch.setattr(time, "sleep", lambda seconds: None)
    inner = FlakyCli(5)
    with pytest.raises(ClientAuthenticationError):
        CachedCliCredential(inner, attempts=3).get_token("scope")
    assert inner.calls == 3
