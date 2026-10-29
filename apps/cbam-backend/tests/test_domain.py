from copy import deepcopy

import pytest

from carbon_harbor.domain import PILOT_RULES, DomainError, calculate, decimal, digest, text, validate_shipment
from carbon_harbor.fixtures import fixture, oracle


def evidence(item):
    return {
        "facts": item["facts"],
        "verification": {
            "kind": "SYNTHETIC_VERIFIER_FIXTURE",
            "installation": item["shipment"]["installation"],
            "period": "2026",
            "artifactHash": digest(item["facts"]),
        },
    }


@pytest.mark.parametrize("index", range(6))
@pytest.mark.parametrize("route", ("default", "actual"))
def test_independent_golden_arithmetic(index, route):
    item = fixture(index)
    calculated = calculate(item["shipment"], evidence(item), route=route)
    for key, expected in oracle(item["shipment"], item["facts"], route).items():
        assert calculated[key] == expected, key


def test_extraction_is_not_verifier_authority():
    item = fixture()
    with pytest.raises(DomainError, match="verification") as error:
        calculate(item["shipment"], {"facts": item["facts"]}, route="actual")
    assert error.value.code == "VERIFICATION_REQUIRED"


def test_mass_normalisation_and_no_unit_confusion():
    item = fixture()
    expected = calculate(item["shipment"], None)
    assert calculate({**item["shipment"], "mass": "18000000", "massUnit": "kg"}, None) == {
        **expected,
        "inputHash": digest(
            {
                "shipment": {**item["shipment"], "mass": "18000000", "massUnit": "kg"},
                "evidence": None,
                "rules": PILOT_RULES,
            }
        ),
    }
    with pytest.raises(DomainError) as error:
        validate_shipment({**item["shipment"], "massUnit": "tCO2e"})
    assert error.value.code == "INVALID_UNIT"


def test_unsupported_product_and_explicit_fallback():
    item = fixture()["shipment"]
    with pytest.raises(DomainError) as error:
        calculate({**item, "cn": "99999999"}, None)
    assert error.value.code == "UNSUPPORTED_PRODUCT"
    assert calculate({**item, "origin": "XX"}, None)["trace"][0]["row"] == "OTHER/2523100090"
    rules = deepcopy(PILOT_RULES)
    del rules["defaultFactors"]["OTHER/2523100090"]
    with pytest.raises(DomainError) as error:
        calculate({**item, "origin": "XX"}, None, rules)
    assert error.value.code == "MISSING_FACTOR"


def test_import_quarter_not_purchase_date():
    item = fixture()["shipment"]
    assert calculate({**item, "proposedPurchaseDate": "2027-03-01"}, None)["priceEUR"] == "80"
    assert calculate({**item, "importDate": "2026-12-31"}, None)["pricePeriod"] == "2026-Q4"
    for date in ("2025-12-31", "2026-02-30", "not-a-date"):
        with pytest.raises(DomainError):
            calculate({**item, "importDate": date}, None)


@pytest.mark.parametrize(
    "value", (None, True, 0.1, "-1", "1e3", "NaN", "1.0000001", "1000000000000", "", " 1")
)
def test_invalid_decimal_contract(value):
    with pytest.raises(DomainError) as error:
        decimal(value)
    assert error.value.code == "INVALID_DECIMAL"


def test_exact_half_up_and_negative_difference():
    assert text(decimal("0.005"), 2) == "0.01"
    assert text(-decimal("0.005"), 2) == "-0.01"
    assert text(decimal("999999999999.999999"), 2) == "1000000000000.00"


def test_actual_scope_precursor_and_no_double_counting():
    item = fixture(1)
    item["facts"]["precursors"][0]["sameProcess"] = True
    with pytest.raises(DomainError) as error:
        calculate(item["shipment"], evidence(item), route="actual")
    assert error.value.code == "DOUBLE_COUNT"
    item["facts"]["precursors"] = []
    with pytest.raises(DomainError) as error:
        calculate(item["shipment"], evidence(item), route="actual")
    assert error.value.code == "PRECURSOR_SCOPE"
