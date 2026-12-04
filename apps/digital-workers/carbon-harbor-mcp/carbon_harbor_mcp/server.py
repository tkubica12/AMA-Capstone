from __future__ import annotations

import os
import uuid
from typing import Any

from fastmcp import FastMCP
from fastmcp.exceptions import AuthorizationError
from fastmcp.server.auth.auth import AuthProvider
from fastmcp.server.auth.providers.jwt import JWTVerifier
from fastmcp.server.dependencies import get_http_headers
from fastmcp.server.middleware.authorization import AuthContext, AuthMiddleware
from starlette.responses import JSONResponse

from .client import CarbonHarborClientError, CarbonHarborConfig, CarbonHarborReadClient
from .projections import (
    summarize_actionable_growth_gaps,
    summarize_growth_overview,
    summarize_open_gaps,
    summarize_operations,
    summarize_shipment_dossier,
    summarize_supply_readiness,
    summarize_verification_coverage,
)

PROCESS_NONCE = uuid.uuid4().hex
VALID_PROFILES = frozenset({"compliance", "growth", "all"})


def split_csv(value: str | None) -> list[str]:
    if not value:
        return []
    return [item.strip() for item in value.split(",") if item.strip()]


def auth_mode() -> str:
    return os.getenv("MCP_AUTH_MODE", "entra_agent_identity").strip().lower()


def mcp_profile() -> str:
    value = os.getenv("CARBON_HARBOR_MCP_PROFILE", "all").strip().lower()
    if value not in VALID_PROFILES:
        raise ValueError(f"Unsupported CARBON_HARBOR_MCP_PROFILE '{value}'. Use compliance, growth, or all.")
    return value


def create_auth_provider() -> AuthProvider | None:
    mode = auth_mode()
    if mode in {"none", "disabled"}:
        return None
    if mode in {"entra_agent_identity", "jwt_user_obo"}:
        public_key = os.getenv("MCP_JWT_PUBLIC_KEY") or os.getenv("MCP_JWT_SECRET")
        jwks_uri = os.getenv("MCP_JWKS_URL")
        if not public_key and not jwks_uri:
            raise ValueError(f"{mode} requires MCP_JWT_PUBLIC_KEY, MCP_JWT_SECRET, or MCP_JWKS_URL.")
        return JWTVerifier(
            public_key=public_key,
            jwks_uri=jwks_uri,
            issuer=os.getenv("MCP_JWT_ISSUER") or None,
            audience=os.getenv("MCP_JWT_AUDIENCE", "api://carbon-harbor-mcp"),
            algorithm=os.getenv("MCP_JWT_ALGORITHM", "RS256"),
            required_scopes=split_csv(os.getenv("MCP_REQUIRED_SCOPES")) or None,
        )
    raise ValueError(f"Unsupported MCP_AUTH_MODE '{mode}'.")


def create_auth_checks():
    mode = auth_mode()
    if mode == "entra_agent_identity":
        allowed_client_ids = set(split_csv(os.getenv("MCP_ALLOWED_CLIENT_IDS", os.getenv("MCP_ALLOWED_CLIENT_ID", ""))))
        allowed_object_ids = set(split_csv(os.getenv("MCP_ALLOWED_OBJECT_IDS", os.getenv("MCP_ALLOWED_OBJECT_ID", ""))))
        required_roles = set(split_csv(os.getenv("MCP_REQUIRED_ROLES", "")))

        def require_agent_identity(ctx: AuthContext) -> bool:
            if ctx.token is None:
                return False
            claims = ctx.token.claims
            client_id = str(claims.get("appid") or claims.get("azp") or claims.get("client_id") or "")
            object_id = str(claims.get("oid") or "")
            roles_claim = claims.get("roles") or []
            roles = {str(roles_claim)} if isinstance(roles_claim, str) else {str(role) for role in roles_claim}
            if allowed_client_ids and client_id not in allowed_client_ids:
                raise AuthorizationError("Agent identity client id is not allowed.")
            if allowed_object_ids and object_id not in allowed_object_ids:
                raise AuthorizationError("Agent identity object id is not allowed.")
            if required_roles and not required_roles.issubset(roles):
                raise AuthorizationError("Agent identity token is missing the required application role.")
            return bool(client_id or object_id)

        return require_agent_identity
    if mode == "jwt_user_obo":
        def require_user_token(ctx: AuthContext) -> bool:
            if ctx.token is None:
                return False
            claims = ctx.token.claims
            return any(claims.get(name) for name in ("oid", "sub", "preferred_username", "upn"))

        return require_user_token
    return None


def _read_upstream_token(config: CarbonHarborConfig) -> str:
    headers = get_http_headers(include_all=True)
    token = headers.get(config.token_header, "").strip()
    if token.lower().startswith("bearer "):
        token = token[7:].strip()
    return token


def _client_and_token() -> tuple[CarbonHarborReadClient, str]:
    config = CarbonHarborConfig.from_environment()
    return CarbonHarborReadClient(config), _read_upstream_token(config)


def _format_error(error: CarbonHarborClientError) -> dict[str, Any]:
    return {
        "ok": False,
        "error": error.code,
        "statusCode": error.status_code,
        "message": str(error),
    }


def build_mcp(*, profile: str | None = None) -> tuple[FastMCP, list[str]]:
    selected_profile = profile or mcp_profile()
    if selected_profile not in VALID_PROFILES:
        raise ValueError(f"Unsupported profile '{selected_profile}'.")
    auth_checks = create_auth_checks()
    server = FastMCP(
        name=f"carbon-harbor-{selected_profile}",
        instructions=(
            "Read-only Carbon Harbor System-of-Record tools authorized per Worker Agent Identity. "
            "Never fabricate regulated CBAM values or claim write/approval authority."
        ),
        auth=create_auth_provider(),
        middleware=[AuthMiddleware(auth_checks)] if auth_checks else None,
    )
    registered: list[str] = []

    if selected_profile in {"compliance", "all"}:

        @server.tool
        async def list_open_compliance_gaps(importer: str = "importer-a") -> dict[str, Any]:
            """List open CBAM compliance gaps (NeedsReview, missing evidence, customs mismatches, unverified imports)."""
            client, token = _client_and_token()
            try:
                portfolio = await client.get_portfolio(bearer_token=token, importer=importer)
                return summarize_open_gaps(portfolio)
            except CarbonHarborClientError as exc:
                return _format_error(exc)

        @server.tool
        async def get_verification_coverage(importer: str = "importer-a") -> dict[str, Any]:
            """Read current CBAM verification coverage, default vs. actual EUR exposure, declaration state, and deadlines."""
            client, token = _client_and_token()
            try:
                portfolio = await client.get_portfolio(bearer_token=token, importer=importer)
                return summarize_verification_coverage(portfolio)
            except CarbonHarborClientError as exc:
                return _format_error(exc)

        @server.tool
        async def get_shipment_dossier(
            shipment_id: str,
            include_source_lines: bool = False,
            importer: str = "importer-a",
        ) -> dict[str, Any]:
            """Read one shipment's compliance status, audit chronology, and optionally retained source text (untrusted)."""
            client, token = _client_and_token()
            try:
                portfolio = await client.get_portfolio(bearer_token=token, importer=importer)
                trace = await client.get_shipment_trace(shipment_id, bearer_token=token, importer=importer)
                source_lines = None
                if include_source_lines:
                    try:
                        source_lines = await client.get_shipment_source_lines(
                            shipment_id, bearer_token=token, importer=importer
                        )
                    except CarbonHarborClientError as exc:
                        if exc.status_code != 404:
                            raise
                return summarize_shipment_dossier(
                    portfolio, shipment_id, source_lines=source_lines, trace=trace
                )
            except CarbonHarborClientError as exc:
                return _format_error(exc)

        @server.tool
        async def get_compliance_operations_summary(importer: str = "importer-a") -> dict[str, Any]:
            """Read Carbon Harbor's scoped operational, outbox, and ledger status for compliance visibility."""
            client, token = _client_and_token()
            try:
                operations = await client.get_operations(bearer_token=token, importer=importer)
                return summarize_operations(operations)
            except CarbonHarborClientError as exc:
                return _format_error(exc)

        registered.extend(
            [
                "list_open_compliance_gaps",
                "get_verification_coverage",
                "get_shipment_dossier",
                "get_compliance_operations_summary",
            ]
        )

    if selected_profile in {"growth", "all"}:

        @server.tool
        async def get_growth_radar_overview(importer: str = "importer-a") -> dict[str, Any]:
            """Read Carbon Harbor Opportunity Radar market signals, latest bounded AI scan results, and prepared offers."""
            client, token = _client_and_token()
            try:
                growth = await client.get_growth(bearer_token=token, importer=importer)
                return summarize_growth_overview(growth)
            except CarbonHarborClientError as exc:
                return _format_error(exc)

        @server.tool
        async def list_actionable_growth_gaps(importer: str = "importer-a") -> dict[str, Any]:
            """List declined and NeedsFacts market signals cross-referenced with unverified supply bottlenecks to explore."""
            client, token = _client_and_token()
            try:
                growth = await client.get_growth(bearer_token=token, importer=importer)
                return summarize_actionable_growth_gaps(growth)
            except CarbonHarborClientError as exc:
                return _format_error(exc)

        @server.tool
        async def get_supply_readiness(importer: str = "importer-a") -> dict[str, Any]:
            """Read supplier CBAM verification readiness, intensity, and per-tonne CBAM advantage for commercial exploration."""
            client, token = _client_and_token()
            try:
                growth = await client.get_growth(bearer_token=token, importer=importer)
                portfolio = await client.get_portfolio(bearer_token=token, importer=importer)
                return summarize_supply_readiness(growth, portfolio)
            except CarbonHarborClientError as exc:
                return _format_error(exc)

        registered.extend(
            [
                "get_growth_radar_overview",
                "list_actionable_growth_gaps",
                "get_supply_readiness",
            ]
        )

    @server.custom_route("/health", methods=["GET"])
    async def health(request) -> JSONResponse:
        config = CarbonHarborConfig.from_environment()
        return JSONResponse(
            {
                "status": "ok",
                "release": os.getenv("APPLICATION_RELEASE", ""),
                "processId": os.getpid(),
                "memoryNonce": PROCESS_NONCE,
                "server": f"carbon-harbor-{selected_profile}",
                "profile": selected_profile,
                "authMode": auth_mode(),
                "carbonHarborBaseUrl": config.base_url,
                "registeredTools": registered,
            }
        )

    return server, registered


mcp, REGISTERED_TOOLS = build_mcp()

app = mcp.http_app(
    path="/mcp",
    transport="streamable-http",
    stateless_http=True,
    host_origin_protection=False,
    allowed_hosts=["*"],
)


def main() -> None:
    mcp.run(
        transport="streamable-http",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8765")),
        path="/mcp",
        host_origin_protection=False,
        allowed_hosts=["*"],
    )


if __name__ == "__main__":
    main()
