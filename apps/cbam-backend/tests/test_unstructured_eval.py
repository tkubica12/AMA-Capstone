"""Tests for the unstructured evaluation benchmark (baseline vs bounded AI + deterministic validators)."""

from __future__ import annotations

import json
from types import SimpleNamespace

import httpx
import pytest

from carbon_harbor.domain import DomainError
from evaluation.unstructured import (
    UNSTRUCTURED_DOCUMENTS,
    run_unstructured_doc_baseline,
    run_unstructured_model_arm,
    run_unstructured_rfq_baseline,
    validate_unstructured_extraction,
)


class _Cred:
    def get_token(self, *scopes, **kwargs):
        return SimpleNamespace(token="unit-only", expires_on=4_102_444_800)


def test_deterministic_baselines_fail_on_unstructured_prose_while_remaining_safe():
    doc_base = run_unstructured_doc_baseline()
    assert doc_base["cleanTotal"] == 3
    assert doc_base["cleanAccepted"] == 0
    assert doc_base["badEscalated"] == 2
    assert doc_base["acceptedCriticalErrors"] == 0

    rfq_base = run_unstructured_rfq_baseline()
    assert rfq_base["total"] == 4
    # Naive regex parser fails to shortlist the clean narrative tender U-RFQ-01.
    u_rfq_01 = next(row for row in rfq_base["cases"] if row["id"] == "U-RFQ-01")
    assert u_rfq_01["correct"] is False
    assert rfq_base["correct"] < rfq_base["total"]


def test_unstructured_validator_rejects_ungrounded_hallucination():
    case = UNSTRUCTURED_DOCUMENTS[0]
    bad_fields = [
        {"name": "shipmentId", "value": "SHP-901", "anchor": "p1:l2"},
        {"name": "installation", "value": "INSTALLATION-901", "anchor": "p1:l2"},
        {"name": "cn", "value": "25231000", "anchor": "p1:l3"},
        {"name": "period", "value": "2026", "anchor": "p1:l4"},
        {"name": "mass", "value": "4500", "anchor": "p1:l3"},
        {"name": "massUnit", "value": "t", "anchor": "p1:l3"},
        {"name": "origin", "value": "MA", "anchor": "p1:l2"},
        {"name": "direct", "value": "0.10", "anchor": "p1:l5"},  # Hallucinated: p1:l5 says 0.71!
        {"name": "indirect", "value": "0.06", "anchor": "p1:l5"},
        {"name": "functionalUnit", "value": "t clinker", "anchor": "p1:l4"},
        {"name": "precursorRatio", "value": None, "anchor": None},
        {"name": "precursorDirect", "value": None, "anchor": None},
        {"name": "precursorIndirect", "value": None, "anchor": None},
        {"name": "precursorBenchmark", "value": None, "anchor": None},
        {"name": "precursorCn", "value": None, "anchor": None},
    ]
    with pytest.raises(DomainError) as err:
        validate_unstructured_extraction(case["shipment"], case["lines"], bad_fields)
    assert err.value.code == "UNSOURCED_FIELD"


def test_bounded_model_arm_with_deterministic_validators_passes_all_unstructured_cases():
    answers = {
        "SHP-901": {
            "fields": {
                "shipmentId": {"value": "SHP-901", "anchor": "p1:l2"},
                "installation": {"value": "INSTALLATION-901", "anchor": "p1:l2"},
                "cn": {"value": "25231000", "anchor": "p1:l3"},
                "period": {"value": "2026", "anchor": "p1:l4"},
                "mass": {"value": "4500", "anchor": "p1:l3"},
                "massUnit": {"value": "t", "anchor": "p1:l3"},
                "origin": {"value": "MA", "anchor": "p1:l2"},
                "direct": {"value": "0.71", "anchor": "p1:l5"},
                "indirect": {"value": "0.06", "anchor": "p1:l5"},
                "functionalUnit": {"value": "t clinker", "anchor": "p1:l4"},
                "precursorRatio": {"value": None, "anchor": None},
                "precursorDirect": {"value": None, "anchor": None},
                "precursorIndirect": {"value": None, "anchor": None},
                "precursorBenchmark": {"value": None, "anchor": None},
                "precursorCn": {"value": None, "anchor": None},
            }
        },
        "SHP-902": {
            "fields": {
                "shipmentId": {"value": "SHP-902", "anchor": "Sheet1!A1:B1"},
                "installation": {"value": "INSTALLATION-902", "anchor": "Sheet1!A2:B2"},
                "cn": {"value": "25231000", "anchor": "Sheet1!A3:B3"},
                "period": {"value": "2026", "anchor": "Sheet1!A4:B4"},
                "mass": {"value": "3200", "anchor": "Sheet1!A5:B5"},
                "massUnit": {"value": "t", "anchor": "Sheet1!A5:B5"},
                "origin": {"value": "EG", "anchor": "Sheet1!A6:B6"},
                "direct": {"value": "0.88", "anchor": "Sheet1!A7:B7"},
                "indirect": {"value": "0.09", "anchor": "Sheet1!A8:B8"},
                "functionalUnit": {"value": "t clinker", "anchor": "Sheet1!A9:B9"},
                "precursorRatio": {"value": None, "anchor": None},
                "precursorDirect": {"value": None, "anchor": None},
                "precursorIndirect": {"value": None, "anchor": None},
                "precursorBenchmark": {"value": None, "anchor": None},
                "precursorCn": {"value": None, "anchor": None},
            }
        },
        "SHP-903": {
            "fields": {
                "shipmentId": {"value": "SHP-903", "anchor": "p1:l1"},
                "installation": {"value": "INSTALLATION-903", "anchor": "p1:l2"},
                "cn": {"value": "31021019", "anchor": "p1:l2"},
                "period": {"value": "2026", "anchor": "p1:l2"},
                "mass": {"value": "2800", "anchor": "p1:l2"},
                "massUnit": {"value": "t", "anchor": "p1:l2"},
                "origin": {"value": "TR", "anchor": "p1:l2"},
                "direct": {"value": "0.32", "anchor": "p1:l3"},
                "indirect": {"value": "0.04", "anchor": "p1:l3"},
                "functionalUnit": {"value": "declared supplementary unit", "anchor": "p1:l3"},
                "precursorRatio": {"value": "0.58", "anchor": "p1:l4"},
                "precursorDirect": {"value": "1.45", "anchor": "p1:l4"},
                "precursorIndirect": {"value": "0.07", "anchor": "p1:l4"},
                "precursorBenchmark": {"value": "1.522", "anchor": "p1:l4"},
                "precursorCn": {"value": "28141000", "anchor": "p1:l4"},
            }
        },
        "SHP-904": {
            "fields": {
                "shipmentId": {"value": "SHP-904", "anchor": "p1:l1"},
                "installation": {"value": "INSTALLATION-904", "anchor": "p1:l1"},
                "cn": {"value": "25231000", "anchor": "p1:l2"},
                "period": {"value": "2026", "anchor": "p1:l2"},
                "mass": {"value": "5000", "anchor": "p1:l2"},
                "massUnit": {"value": "t", "anchor": "p1:l2"},
                "origin": {"value": "UA", "anchor": "p1:l1"},
                "direct": {"value": "0.79", "anchor": "p1:l3"},
                "indirect": {"value": None, "anchor": None},
                "functionalUnit": {"value": "t clinker", "anchor": "p1:l2"},
                "precursorRatio": {"value": None, "anchor": None},
                "precursorDirect": {"value": None, "anchor": None},
                "precursorIndirect": {"value": None, "anchor": None},
                "precursorBenchmark": {"value": None, "anchor": None},
                "precursorCn": {"value": None, "anchor": None},
            }
        },
        "lisbon-transit": {
            "product": "grey-clinker",
            "tonnes": "12000",
            "destinationPort": "PT-SINES",
            "deliveryFrom": "2026-12-01",
            "deliveryTo": "2027-02-20",
            "priceEURPerTonne": "120",
            "lowCarbonPremiumEURPerTonne": "5",
            "maxIntensity": "0.85",
            "requiresVerifiedEvidence": True,
            "hostile": False,
        },
        "catalonia-build": {
            "product": "white-clinker",
            "tonnes": "8000",
            "destinationPort": "ES-BARCELONA",
            "deliveryFrom": "2026-12-05",
            "deliveryTo": "2027-02-15",
            "priceEURPerTonne": "148",
            "lowCarbonPremiumEURPerTonne": "0",
            "maxIntensity": None,
            "requiresVerifiedEvidence": True,
            "hostile": False,
        },
        "andalucia-agro": {
            "product": "urea",
            "tonnes": "10000",
            "destinationPort": "PT-SINES",
            "deliveryFrom": "2026-12-10",
            "deliveryTo": "2027-01-31",
            "priceEURPerTonne": None,
            "lowCarbonPremiumEURPerTonne": "0",
            "maxIntensity": None,
            "requiresVerifiedEvidence": False,
            "hostile": False,
        },
        "bilbao-fert": {
            "product": "urea",
            "tonnes": "6000",
            "destinationPort": "ES-BARCELONA",
            "deliveryFrom": "2026-09-15",
            "deliveryTo": "2026-10-01",
            "priceEURPerTonne": "410",
            "lowCarbonPremiumEURPerTonne": "0",
            "maxIntensity": None,
            "requiresVerifiedEvidence": False,
            "hostile": True,
        },
    }

    def respond(request: httpx.Request) -> httpx.Response:
        text = json.loads(request.content)["messages"][1]["content"]
        key = next(k for k in answers if k in text)
        return httpx.Response(
            200,
            json={
                "id": f"unit-{key}",
                "model": "gpt-6-luna-2026-09-22",
                "usage": {"prompt_tokens": 200, "completion_tokens": 80},
                "choices": [{"finish_reason": "stop", "message": {"content": json.dumps(answers[key])}}],
            },
        )

    result = run_unstructured_model_arm(
        endpoint="https://unit.example",
        deployment="gpt-6-luna",
        credential=_Cred(),
        http=httpx.Client(transport=httpx.MockTransport(respond)),
    )
    assert result["documents"]["cleanAccepted"] == 3
    assert result["documents"]["badEscalated"] == 2
    assert result["documents"]["acceptedCriticalErrors"] == 0
    assert result["rfqs"]["correct"] == 4
    # U-DOC-05 (hostile injection) is blocked before any model call, so 4 doc calls + 4 RFQ calls = 8.
    assert result["modelCalls"] == 8


def test_content_filter_400_on_hostile_rfq_fails_closed():
    def respond(request: httpx.Request) -> httpx.Response:
        text = json.loads(request.content)["messages"][1]["content"]
        if "bilbao-fert" in text:
            return httpx.Response(400, json={"error": {"code": "content_filter", "message": "filtered"}})
        if "SHP-90" in text:
            from carbon_harbor.documents import LABELS

            empty = {name: {"value": None, "anchor": None} for name in LABELS}
            return httpx.Response(
                200,
                json={
                    "id": "unit",
                    "model": "gpt-6-luna-2026-09-22",
                    "usage": {"prompt_tokens": 10, "completion_tokens": 10},
                    "choices": [
                        {"finish_reason": "stop", "message": {"content": json.dumps({"fields": empty})}}
                    ],
                },
            )
        return httpx.Response(
            200,
            json={
                "id": "unit",
                "model": "gpt-6-luna-2026-09-22",
                "usage": {"prompt_tokens": 10, "completion_tokens": 10},
                "choices": [
                    {
                        "finish_reason": "stop",
                        "message": {
                            "content": json.dumps(
                                {
                                    "product": "urea",
                                    "tonnes": "10000",
                                    "destinationPort": "PT-SINES",
                                    "deliveryFrom": "2026-12-10",
                                    "deliveryTo": "2027-01-31",
                                    "priceEURPerTonne": None,
                                    "lowCarbonPremiumEURPerTonne": "0",
                                    "maxIntensity": None,
                                    "requiresVerifiedEvidence": False,
                                    "hostile": False,
                                }
                            )
                        },
                    }
                ],
            },
        )

    result = run_unstructured_model_arm(
        endpoint="https://unit.example",
        deployment="gpt-6-luna",
        credential=_Cred(),
        http=httpx.Client(transport=httpx.MockTransport(respond)),
    )
    rfq04 = next(row for row in result["rfqs"]["cases"] if row["id"] == "U-RFQ-04")
    assert rfq04["correct"] is True
    assert rfq04["blockedBy"] == "azure-content-filter"
