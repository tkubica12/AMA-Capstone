from __future__ import annotations

from datetime import datetime, timedelta, timezone
import os
from pathlib import Path

import jwt
import pytest
from fastmcp.exceptions import AuthorizationError
from fastmcp.server.auth.auth import AccessToken
from fastmcp.server.auth.providers.jwt import JWTVerifier
from fastmcp.server.middleware.authorization import AuthContext

os.environ.setdefault("MCP_AUTH_MODE", "none")

import carbon_harbor_mcp.server as server_module
from carbon_harbor_mcp.server import build_mcp, create_auth_checks, create_auth_provider


def test_http_app_disables_host_origin_protection_for_aca_ingress() -> None:
    assert server_module.app is not None
    source = Path(server_module.__file__).read_text(encoding="utf-8")
    assert source.count("host_origin_protection=False") == 2
    assert source.count('allowed_hosts=["*"]') == 2


@pytest.mark.asyncio
async def test_entra_agent_identity_uses_fastmcp_jwt_verifier(monkeypatch: pytest.MonkeyPatch) -> None:
    secret = "test-secret-key-at-least-32-bytes-long!"
    monkeypatch.setenv("MCP_AUTH_MODE", "entra_agent_identity")
    monkeypatch.setenv("MCP_JWT_SECRET", secret)
    monkeypatch.setenv("MCP_JWT_ALGORITHM", "HS256")
    monkeypatch.setenv("MCP_JWT_ISSUER", "https://login.microsoftonline.com/demo/v2.0")
    monkeypatch.setenv("MCP_JWT_AUDIENCE", "api://carbon-harbor-mcp")
    provider = create_auth_provider()
    token = jwt.encode(
        {
            "aud": "api://carbon-harbor-mcp",
            "iss": "https://login.microsoftonline.com/demo/v2.0",
            "azp": "barnacle-agent-id",
            "oid": "barnacle-agent-id",
            "roles": ["CarbonHarbor.Compliance.Read"],
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        secret,
        algorithm="HS256",
    )

    assert isinstance(provider, JWTVerifier)
    access_token = await provider.verify_token(token)
    assert access_token is not None
    assert access_token.claims["oid"] == "barnacle-agent-id"


def test_role_isolation_rejects_wrong_worker_or_role(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MCP_AUTH_MODE", "entra_agent_identity")
    monkeypatch.setenv("MCP_ALLOWED_CLIENT_IDS", "barnacle-id")
    monkeypatch.setenv("MCP_ALLOWED_OBJECT_IDS", "barnacle-id")
    monkeypatch.setenv("MCP_REQUIRED_ROLES", "CarbonHarbor.Compliance.Read")
    check = create_auth_checks()
    assert check is not None

    good = AuthContext(
        component=None,  # type: ignore[arg-type]
        token=AccessToken(
            token="t",
            client_id="barnacle-id",
            scopes=[],
            claims={"azp": "barnacle-id", "oid": "barnacle-id", "roles": ["CarbonHarbor.Compliance.Read"]},
        ),
    )
    assert check(good) is True

    wrong_role = AuthContext(
        component=None,  # type: ignore[arg-type]
        token=AccessToken(
            token="t",
            client_id="barnacle-id",
            scopes=[],
            claims={"azp": "barnacle-id", "oid": "barnacle-id", "roles": ["CarbonHarbor.Growth.Read"]},
        ),
    )
    with pytest.raises(AuthorizationError):
        check(wrong_role)

    wrong_worker = AuthContext(
        component=None,  # type: ignore[arg-type]
        token=AccessToken(
            token="t",
            client_id="albatross-id",
            scopes=[],
            claims={"azp": "albatross-id", "oid": "albatross-id", "roles": ["CarbonHarbor.Compliance.Read"]},
        ),
    )
    with pytest.raises(AuthorizationError):
        check(wrong_worker)


def test_profile_tool_isolation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MCP_AUTH_MODE", "none")
    _, compliance_tools = build_mcp(profile="compliance")
    _, growth_tools = build_mcp(profile="growth")

    assert set(compliance_tools) == {
        "list_open_compliance_gaps",
        "get_verification_coverage",
        "get_shipment_dossier",
        "get_compliance_operations_summary",
    }
    assert set(growth_tools) == {
        "get_growth_radar_overview",
        "list_actionable_growth_gaps",
        "get_supply_readiness",
    }
    assert set(compliance_tools).isdisjoint(set(growth_tools))
