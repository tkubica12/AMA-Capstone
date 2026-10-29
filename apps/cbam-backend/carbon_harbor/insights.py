from .domain import SCALE, decimal, digest, divide, multiply, now, text


def build_insights(shipments: list[dict], rules: dict, cutoff: str | None = None) -> dict:
    cutoff = cutoff or now()
    mass = exposure = known_costs = 0
    suppliers: dict[str, int] = {}
    missing, priorities, ledger = [], [], []
    for item in shipments:
        shipment, calculation = item["shipment"], item.get("calculation")
        if calculation:
            mass += decimal(calculation["massTonnes"])
            exposure += decimal(calculation["exposureEUR"])
        subtotal, complete, components = 0, True, {}
        for component in ("goodsEUR", "freightEUR", "otherEUR"):
            value = shipment.get("costs", {}).get(component)
            components[component] = value
            if value is None:
                complete = False
                missing.append(f"{shipment['id']}.{component}")
            else:
                subtotal += decimal(value)
        components["cbamExposureEUR"] = calculation["exposureEUR"] if calculation else None
        if calculation:
            subtotal += decimal(calculation["exposureEUR"])
        else:
            complete = False
            missing.append(f"{shipment['id']}.calculation")
        known_costs += subtotal
        ledger.append(
            {
                "shipmentId": shipment["id"],
                "components": components,
                "knownSubtotalEUR": text(subtotal, 2),
                "completeTotalEUR": text(subtotal, 2) if complete else None,
                "qualified": "Synthetic planning costs and CBAM scenario, not a payable invoice.",
            }
        )
        suppliers[shipment["supplier"]] = suppliers.get(shipment["supplier"], 0) + (
            decimal(calculation["exposureEUR"]) if calculation else 0
        )
        if item["status"] != "Ready" or not (item.get("evidence") or {}).get("verification"):
            comparison = item.get("comparison")
            delta = (
                decimal(comparison["default"]["exposureEUR"]) - decimal(comparison["actual"]["exposureEUR"])
                if comparison
                else None
            )
            priorities.append(
                {
                    "shipmentId": shipment["id"],
                    "reason": (item.get("exception") or {}).get("message")
                    or (
                        item["status"]
                        if item["status"] != "Ready"
                        else "Synthetic verifier evidence not retained"
                    ),
                    "exposureEUR": calculation["exposureEUR"] if calculation else None,
                    "conditionalDeltaEUR": text(delta, 2) if delta is not None else None,
                    "score": decimal(calculation["exposureEUR"]) // 100_000_000 if calculation else 0,
                    "policy": "Descending known synthetic exposure; no invented success probability or effort.",
                }
            )
    priorities.sort(key=lambda row: (-row["score"], row["shipmentId"]))
    changes = []
    for item in shipments:
        if item.get("comparison"):
            comparison = item["comparison"]
            changes.append(
                {
                    "shipmentId": item["shipment"]["id"],
                    "reason": "Evidence route, same mass / rules / import-quarter price",
                    "defaultEUR": comparison["default"]["exposureEUR"],
                    "actualEUR": comparison["actual"]["exposureEUR"],
                    "conditionalDeltaEUR": text(
                        decimal(comparison["default"]["exposureEUR"])
                        - decimal(comparison["actual"]["exposureEUR"]),
                        2,
                    ),
                    "guaranteedSavings": False,
                }
            )
    return {
        "kind": "observed",
        "qualification": "SYNTHETIC_PILOT",
        "snapshotCutoff": cutoff,
        "ruleset": rules["id"],
        "inputRevisions": [
            {
                "id": item["shipment"]["id"],
                "revision": item["revision"],
                "inputRevision": item["inputRevision"],
            }
            for item in shipments
        ],
        "coverage": {
            "shipments": len(shipments),
            "calculated": sum(bool(item.get("calculation")) for item in shipments),
            "massTonnes": text(mass),
        },
        "missingFacts": missing,
        "assumptions": [
            "Synthetic defaults and import-quarter prices.",
            "No real accredited verification.",
            "No carbon-price deduction.",
            "Scenario prices do not reprice an existing 2026 obligation.",
        ],
        "exposure": {
            "totalEUR": text(exposure, 2),
            "concentrations": [
                {
                    "supplier": supplier,
                    "exposureEUR": text(value, 2),
                    "share": text(divide(value * SCALE, exposure)) if exposure else None,
                }
                for supplier, value in suppliers.items()
            ],
        },
        "ledger": {
            "knownSubtotalEUR": text(known_costs, 2),
            "completeTotalEUR": None if missing else text(known_costs, 2),
            "lines": ledger,
        },
        "changes": changes,
        "priorities": priorities,
        "forecast": {
            "kind": "scenario",
            "baseEUR": text(exposure, 2),
            "lowEUR": text(multiply(exposure, decimal("0.9")), 2),
            "highEUR": text(multiply(exposure, decimal("1.1")), 2),
            "assumptions": "Illustrative -10%/+10% future portfolio-volume sensitivity, not a confidence "
            "interval or purchase-day price optimisation.",
            "salesStart": "2027-02-01",
            "firstAnnualDeadline": "2027-09-30",
            "executablePurchase": False,
        },
        "traceHash": digest(
            {
                "shipments": [
                    {"id": item["shipment"]["id"], "revision": item["revision"]} for item in shipments
                ],
                "rules": rules["id"],
                "cutoff": cutoff,
            }
        ),
    }
