from __future__ import annotations

import asyncio
import os
import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import httpx

ALLOWED_IMPORTERS = frozenset({"importer-a", "importer-b"})
SHIPMENT_ID_PATTERN = re.compile(r"^SHP-\d{3,6}$")
TRANSIENT_STATUS_CODES = frozenset({502, 503, 504})


class CarbonHarborClientError(RuntimeError):
    """Explicit failure returned when Carbon Harbor rejects or cannot serve a read."""

    def __init__(self, message: str, *, status_code: int | None = None, code: str = "UPSTREAM_ERROR"):
        super().__init__(message)
        self.status_code = status_code
        self.code = code


def validate_importer(importer: str | None, default: str = "importer-a") -> str:
    value = (importer or default).strip()
    if value not in ALLOWED_IMPORTERS:
        raise ValueError(f"Unsupported importer '{value}'. Allowed: {', '.join(sorted(ALLOWED_IMPORTERS))}.")
    return value


def validate_shipment_id(shipment_id: str) -> str:
    value = shipment_id.strip().upper()
    if not SHIPMENT_ID_PATTERN.fullmatch(value):
        raise ValueError(f"Invalid shipment identifier '{shipment_id}'. Expected format like SHP-034.")
    return value


@dataclass(frozen=True)
class CarbonHarborConfig:
    base_url: str
    default_importer: str = "importer-a"
    timeout_seconds: float = 45.0
    max_retries: int = 2
    token_header: str = "x-carbon-harbor-token"

    @classmethod
    def from_environment(cls) -> "CarbonHarborConfig":
        raw_url = os.getenv("CARBON_HARBOR_API_BASE_URL", "").strip().rstrip("/")
        if raw_url:
            parsed = urlsplit(raw_url)
            if parsed.scheme not in {"https", "http"} or not parsed.netloc:
                raise ValueError("CARBON_HARBOR_API_BASE_URL must be a valid HTTP(S) origin.")
        default_importer = validate_importer(os.getenv("CARBON_HARBOR_DEFAULT_IMPORTER", "importer-a"))
        timeout = float(os.getenv("CARBON_HARBOR_TIMEOUT_SECONDS", "45"))
        if timeout <= 0:
            raise ValueError("CARBON_HARBOR_TIMEOUT_SECONDS must be positive.")
        retries = int(os.getenv("CARBON_HARBOR_MAX_RETRIES", "2"))
        if retries < 0 or retries > 5:
            raise ValueError("CARBON_HARBOR_MAX_RETRIES must be between 0 and 5.")
        token_header = os.getenv("CARBON_HARBOR_TOKEN_HEADER", "x-carbon-harbor-token").strip().lower()
        return cls(
            base_url=raw_url,
            default_importer=default_importer,
            timeout_seconds=timeout,
            max_retries=retries,
            token_header=token_header or "x-carbon-harbor-token",
        )


class CarbonHarborReadClient:
    """Strictly read-only (GET) HTTP client for Carbon Harbor's REST API.

    Scale-to-zero Container Apps APIs can take 10-30s on cold start; bounded retries
    handle transient wake-up failures while preserving explicit 401/403/404 responses.
    """

    def __init__(
        self,
        config: CarbonHarborConfig,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.config = config
        self._transport = transport

    def _require_configured(self, bearer_token: str) -> None:
        if not self.config.base_url:
            raise CarbonHarborClientError(
                "CARBON_HARBOR_API_BASE_URL is not configured for this MCP server.",
                code="NOT_CONFIGURED",
            )
        if not bearer_token.strip():
            raise CarbonHarborClientError(
                f"Missing Carbon Harbor Agent User bearer token in header '{self.config.token_header}'. "
                "Verify agent_user_token_headers and Entra pre-authorization/consent.",
                status_code=401,
                code="MISSING_UPSTREAM_TOKEN",
            )

    async def get_json(
        self,
        path: str,
        *,
        bearer_token: str,
        importer: str | None = None,
        extra_params: dict[str, str] | None = None,
    ) -> Any:
        self._require_configured(bearer_token)
        if not path.startswith("/api/"):
            raise ValueError("CarbonHarborReadClient only permits /api/ read routes.")
        params = {"importer": validate_importer(importer, self.config.default_importer)}
        if extra_params:
            params.update(extra_params)
        url = f"{self.config.base_url}{path}"
        headers = {
            "Authorization": f"Bearer {bearer_token.strip()}",
            "Accept": "application/json",
        }
        last_error: Exception | None = None
        async with httpx.AsyncClient(
            timeout=self.config.timeout_seconds,
            transport=self._transport,
        ) as client:
            for attempt in range(self.config.max_retries + 1):
                try:
                    response = await client.get(url, params=params, headers=headers)
                except (httpx.ConnectError, httpx.ReadTimeout, httpx.ConnectTimeout, httpx.RemoteProtocolError) as exc:
                    last_error = exc
                    if attempt < self.config.max_retries:
                        await asyncio.sleep(1.5 * (attempt + 1))
                        continue
                    raise CarbonHarborClientError(
                        f"Carbon Harbor API at {self.config.base_url} did not respond after "
                        f"{attempt + 1} attempts: {exc}",
                        status_code=504,
                        code="UPSTREAM_UNREACHABLE",
                    ) from exc

                if response.status_code in TRANSIENT_STATUS_CODES and attempt < self.config.max_retries:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue

                if response.status_code >= 400:
                    detail = ""
                    try:
                        body = response.json()
                        if isinstance(body, dict):
                            detail = f" ({body.get('code', '')}: {body.get('message', '')})".strip()
                    except ValueError:
                        detail = response.text[:200].strip()
                    raise CarbonHarborClientError(
                        f"Carbon Harbor GET {path} failed with HTTP {response.status_code}{' ' + detail if detail else ''}",
                        status_code=response.status_code,
                        code=f"HTTP_{response.status_code}",
                    )
                return response.json()
        raise CarbonHarborClientError(f"Carbon Harbor GET {path} failed: {last_error}")

    async def get_portfolio(self, *, bearer_token: str, importer: str | None = None) -> dict[str, Any]:
        return await self.get_json("/api/portfolio", bearer_token=bearer_token, importer=importer)

    async def get_shipment_source_lines(
        self, shipment_id: str, *, bearer_token: str, importer: str | None = None
    ) -> dict[str, Any]:
        clean_id = validate_shipment_id(shipment_id)
        return await self.get_json(
            f"/api/shipments/{clean_id}/source-lines", bearer_token=bearer_token, importer=importer
        )

    async def get_shipment_trace(
        self, shipment_id: str, *, bearer_token: str, importer: str | None = None
    ) -> list[dict[str, Any]]:
        clean_id = validate_shipment_id(shipment_id)
        return await self.get_json(
            f"/api/shipments/{clean_id}/trace", bearer_token=bearer_token, importer=importer
        )

    async def get_operations(self, *, bearer_token: str, importer: str | None = None) -> dict[str, Any]:
        return await self.get_json("/api/operations", bearer_token=bearer_token, importer=importer)

    async def get_growth(self, *, bearer_token: str, importer: str | None = None) -> dict[str, Any]:
        return await self.get_json("/api/growth", bearer_token=bearer_token, importer=importer)

    async def get_me(self, *, bearer_token: str) -> dict[str, Any]:
        return await self.get_json("/api/me", bearer_token=bearer_token)
