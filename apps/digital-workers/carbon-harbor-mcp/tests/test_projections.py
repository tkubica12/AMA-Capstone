from __future__ import annotations

from carbon_harbor_mcp.projections import (
    summarize_actionable_growth_gaps,
    summarize_open_gaps,
    summarize_shipment_dossier,
    summarize_supply_readiness,
    summarize_verification_coverage,
)


SAMPLE_PORTFOLIO = {
    "importer": "importer-a",
    "snapshotCutoff": "2026-12-03T19:00:00Z",
    "ruleset": "cbam-2026-synthetic",
    "demo": {"epoch": 1},
    "declaration": {"status": "Draft", "finance": None, "approval": None},
    "shipments": [
        {
            "id": "shipment/SHP-026",
            "status": "Ready",
            "shipment": {
                "id": "SHP-026",
                "supplier": "Demo Sokhna Cement",
                "installation": "INSTALLATION-026",
                "origin": "EG",
                "port": "PT-SINES",
                "cn": "2523 10 00",
                "taric": "2523100010",
                "massTonnes": "18000",
            },
            "evidence": {"facts": {"cn": "2523 10 00"}, "verification": {"kind": "SYNTHETIC_VERIFIER_FIXTURE"}},
            "calculation": {"route": "actual", "exposureEUR": "320000.00"},
            "comparison": {"default": {"exposureEUR": "800000.00"}, "differenceEUR": "-480000.00"},
            "reconciliation": {"status": "Matched"},
        },
        {
            "id": "shipment/SHP-034",
            "status": "NeedsReview",
            "shipment": {
                "id": "SHP-034",
                "supplier": "Demo Odesa Fertilisers",
                "installation": "INSTALLATION-034",
                "origin": "UA",
                "port": "PT-SINES",
                "cn": "3102 10 10",
                "taric": "3102101010",
                "massTonnes": "5200",
            },
            "exception": {"code": "MISSING_INDIRECT", "message": "Indirect emissions line is missing."},
            "document": {"name": "SHP-034-gap.xlsx", "digest": "abc123"},
        },
        {
            "id": "shipment/SHP-041",
            "status": "Ready",
            "shipment": {
                "id": "SHP-041",
                "supplier": "Demo White Cement",
                "installation": "INSTALLATION-041",
                "origin": "EG",
                "port": "ES-BCN",
                "cn": "2523 10 00",
                "taric": "2523100090",
                "massTonnes": "4000",
            },
            "evidence": {"facts": {"cn": "2523 10 00"}, "verification": None},
            "calculation": {"route": "default", "exposureEUR": "190000.00"},
            "reconciliation": {"status": "Mismatch", "reason": "Customs mass differs by 150 t"},
        },
    ],
}

SAMPLE_GROWTH = {
    "catalog": {
        "signals": [
            {
                "id": "SIG-BCN-WHITE",
                "kind": "Customer RFQ",
                "customer": "Demo Barcelona Architectural Concrete",
                "title": "Verified white clinker facade batch",
                "city": "Barcelona",
                "country": "ES",
                "product": "white-clinker",
                "tonnes": "3500",
                "priceEURPerTonne": "180",
                "lowCarbonPremiumEURPerTonne": "10",
                "maxIntensity": "0.90",
                "requiresVerifiedEvidence": True,
                "deliveryFrom": "2026-12-01",
                "deliveryTo": "2027-02-01",
            },
            {
                "id": "SIG-LIS-INFRA",
                "kind": "Customer RFQ",
                "customer": "Demo Lisbon Infrastructure",
                "title": "Grey clinker framework tender",
                "city": "Lisbon",
                "country": "PT",
                "product": "grey-clinker",
                "tonnes": "10000",
                "priceEURPerTonne": None,
                "lowCarbonPremiumEURPerTonne": "4",
                "maxIntensity": "0.85",
                "requiresVerifiedEvidence": True,
                "deliveryFrom": "2026-12-15",
                "deliveryTo": "2027-03-15",
            },
        ]
    },
    "supply": [
        {
            "id": "SUP-WHITE",
            "supplier": "Demo White Cement",
            "origin": "EG",
            "product": "white-clinker",
            "productName": "White clinker",
            "availableTonnes": "4000",
            "earliestArrival": "2026-11-25",
            "cbamPerTonneEUR": "47.50",
            "defaultCbamPerTonneEUR": "47.50",
            "cbamAdvantagePerTonneEUR": "0.00",
            "evidence": {"status": "Unverified", "shipmentId": "SHP-041", "intensity": "0.95", "defaultIntensity": "0.95"},
        }
    ],
    "runs": [
        {
            "id": "run-1",
            "status": "Concluded",
            "startedAt": "2026-12-03T18:55:00Z",
            "turns": 5,
            "toolCalls": 29,
            "artifact": {
                "summary": "Four opportunities shortlisted.",
                "totals": {"opportunities": 1, "revenueEUR": "1920000.00", "marginEUR": "415000.00"},
                "opportunities": [{"signalId": "SIG-LIS-METRO", "supplyId": "SUP-SOKHNA"}],
                "declined": [{"signalId": "SIG-BCN-WHITE", "reason": "White clinker supplier unverified"}],
                "needsFacts": [{"signalId": "SIG-LIS-INFRA", "reason": "Customer target price missing"}],
                "factRequests": [{"signalId": "SIG-LIS-INFRA", "field": "priceEURPerTonne"}],
            },
        }
    ],
    "offers": [],
}


def test_compliance_projections_identify_gaps_and_untrusted_source() -> None:
    gaps = summarize_open_gaps(SAMPLE_PORTFOLIO)
    assert [s["shipmentId"] for s in gaps["evidenceGaps"]] == ["SHP-034"]
    assert [s["shipmentId"] for s in gaps["customsMismatches"]] == ["SHP-041"]
    assert [s["shipmentId"] for s in gaps["awaitingVerificationReports"]] == ["SHP-041"]

    coverage = summarize_verification_coverage(SAMPLE_PORTFOLIO)
    assert coverage["verifiedCount"] == 1
    assert coverage["totalShipments"] == 3
    assert coverage["verifiedShipmentIds"] == ["SHP-026"]

    dossier = summarize_shipment_dossier(
        SAMPLE_PORTFOLIO,
        "SHP-034",
        source_lines={"name": "SHP-034-gap.xlsx", "type": "xlsx", "digest": "abc123", "lines": [{"anchor": "A1", "text": "Direct: 1.2"}]},
        trace=[{"revision": 1, "kind": "ShipmentRegistered", "knownAt": "2026-12-03T18:00:00Z"}],
    )
    assert dossier["found"] is True
    assert dossier["retainedSource"]["untrusted_source_excerpt"] is True
    assert dossier["recentEvents"][0]["kind"] == "ShipmentRegistered"


def test_growth_projections_cross_reference_unverified_supply() -> None:
    gaps = summarize_actionable_growth_gaps(SAMPLE_GROWTH)
    assert len(gaps["declinedOpportunities"]) == 1
    bcn = gaps["declinedOpportunities"][0]
    assert bcn["signalId"] == "SIG-BCN-WHITE"
    assert bcn["unverifiedProductSupply"][0]["shipmentId"] == "SHP-041"
    assert gaps["needsFactsOpportunities"][0]["signalId"] == "SIG-LIS-INFRA"

    readiness = summarize_supply_readiness(SAMPLE_GROWTH, SAMPLE_PORTFOLIO)
    assert readiness["verifiedSupplyCount"] == 0
    assert readiness["unverifiedOrMissingCount"] == 1
    assert readiness["supplyOptions"][0]["shipmentStatus"] == "Ready"
