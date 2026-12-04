from __future__ import annotations

import httpx
import pytest

from carbon_harbor_mcp.client import (
    CarbonHarborClientError,
    CarbonHarborConfig,
    CarbonHarborReadClient,
    validate_importer,
    validate_shipment_id,
)


def test_validators_reject_invalid_inputs() -> None:
    assert validate_importer("importer-a") == "importer-a"
    with pytest.raises(ValueError):
        validate_importer("importer-z")

    assert validate_shipment_id("shp-034") == "SHP-034"
    with pytest.raises(ValueError):
        validate_shipment_id("../etc/passwd")


@pytest.mark.asyncio
async def test_client_retries_cold_start_503_and_returns_json() -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if len(calls) == 1:
            return httpx.Response(503, json={"code": "WAKING", "message": "Cold start"})
        return httpx.Response(200, json={"importer": "importer-a", "shipments": []})

    client = CarbonHarborReadClient(
        CarbonHarborConfig(base_url="https://carbon.example.test", max_retries=2),
        transport=httpx.MockTransport(handler),
    )
    payload = await client.get_portfolio(bearer_token="tok-123", importer="importer-a")
    assert payload == {"importer": "importer-a", "shipments": []}
    assert len(calls) == 2
    assert calls[1].method == "GET"
    assert calls[1].headers["authorization"] == "Bearer tok-123"


@pytest.mark.asyncio
async def test_client_surfaces_403_without_retrying() -> None:
    attempts = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(403, json={"code": "FORBIDDEN", "message": "Role denied"})

    client = CarbonHarborReadClient(
        CarbonHarborConfig(base_url="https://carbon.example.test", max_retries=2),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(CarbonHarborClientError) as exc_info:
        await client.get_growth(bearer_token="tok-123")
    assert exc_info.value.status_code == 403
    assert attempts == 1


@pytest.mark.asyncio
async def test_client_rejects_missing_upstream_token() -> None:
    client = CarbonHarborReadClient(CarbonHarborConfig(base_url="https://carbon.example.test"))
    with pytest.raises(CarbonHarborClientError) as exc_info:
        await client.get_portfolio(bearer_token="")
    assert exc_info.value.code == "MISSING_UPSTREAM_TOKEN"
