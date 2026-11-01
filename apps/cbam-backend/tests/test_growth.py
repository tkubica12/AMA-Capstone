import json
import shutil
from copy import deepcopy
from dataclasses import replace
from decimal import ROUND_HALF_UP, Decimal
from types import SimpleNamespace

import httpx
import pytest
from conftest import Harness, actor, drive
from fastapi.testclient import TestClient

from carbon_harbor import workflows
from carbon_harbor.activities import Activities
from carbon_harbor.api import create_app
from carbon_harbor.auth import Actor
from carbon_harbor.demo import SOURCE as PREPARED
from carbon_harbor.demo import WAIT_SECONDS, Demo
from carbon_harbor.domain import DomainError, decimal
from carbon_harbor.fixtures import fixture
from carbon_harbor.growth import (
    TOOLS,
    Growth,
    current_state,
    customer_statement,
    evaluate_match,
    execute_tool,
)

SCOPE = "importer-a"
DEMO_VERIFIED = ("SHP-026", "SHP-031", "SHP-034", "SHP-040")
DEMO_SHORTLIST = {
    "SIG-LIS-METRO": "SUP-SOKHNA",
    "SIG-MAD-PRECAST": "SUP-TANGIER",
    "SIG-OPO-SCOPE3": "SUP-SOKHNA",
    "SIG-SVQ-UREA": "SUP-ANATOLIA",
}
DEMO_DECLINED = {"SIG-VLC-PORT", "SIG-BCN-GREEN", "SIG-BIO-UREA"}
NEEDS_FACTS = {"SIG-LIS-INFRA": ["priceEURPerTonne"]}


@pytest.fixture(scope="session")
def portfolios(tmp_path_factory):
    built = {}
    for name, verified in (("demo", DEMO_VERIFIED), ("unverified", ())):
        directory = tmp_path_factory.mktemp(f"growth-{name}")
        harness = Harness(directory)
        for index in range(6):
            item = fixture(index)
            harness.ingest(item, actual=item["shipment"]["id"] in verified)
        built[name] = directory
    return built


def portfolio(portfolios, tmp_path, name="demo"):
    shutil.copytree(portfolios[name], tmp_path, dirs_exist_ok=True)
    harness = Harness(tmp_path)
    Growth(harness.store).seed(SCOPE, actor("commercial"))
    return harness


def verify(harness, *identifiers):
    for identifier in identifiers:
        state = harness.store.read(SCOPE, f"shipment/{identifier}")
        harness.service.synthetic_verification(SCOPE, identifier, actor(), state["revision"])
    harness.drain()


def current_context(harness):
    with harness.store.transaction(SCOPE) as transaction:
        catalog, rules_state, options, dependencies = current_state(transaction)
    return {
        "signals": catalog["signals"],
        "supply": options,
        "policy": catalog["policy"],
        "rules": rules_state["rules"],
        "dependencies": dependencies,
    }


def plan(context):
    """Reference classification computed directly from the deterministic tool, not by a model."""
    shortlist, declined, needs = [], [], {}
    for signal in context["signals"]:
        rows = [
            evaluate_match(signal, option, context["policy"], context["rules"], SCOPE)
            for option in context["supply"]
            if option["product"] == signal["product"]
        ]
        feasible = sorted(
            (row for row in rows if row["feasible"]),
            key=lambda row: (-decimal(row["marginEUR"]), row["supplyId"]),
        )
        fields = sorted({field for row in rows if row["status"] == "NeedsFacts" for field in row["missing"]})
        if feasible:
            best = feasible[0]
            shortlist.append(
                {
                    "signalId": signal["id"],
                    "supplyId": best["supplyId"],
                    "pitch": f"Verified embedded emissions of {best['intensity']} tCO2e/t"
                    + (f" against your {signal['maxIntensity']} limit" if signal["maxIntensity"] else "")
                    + ", delivered within your requested window.",
                }
            )
        elif fields:
            needs[signal["id"]] = fields
        else:
            declined.append({"signalId": signal["id"], "reason": rows[0]["reasons"][0]})
    return shortlist, declined, needs


def needs_facts(needs):
    return [{"signalId": signal, "fields": fields} for signal, fields in needs.items()]


def tool(name, index=0, **arguments):
    return {
        "id": f"call-{name}-{index}",
        "type": "function",
        "function": {"name": name, "arguments": json.dumps(arguments)},
    }


def pairs(context):
    return [
        (signal["id"], option["id"])
        for signal in context["signals"]
        for option in context["supply"]
        if option["product"] == signal["product"]
    ]


def reference_calls(context, turn):
    shortlist, declined, needs = plan(context)
    if turn == 1:
        return [tool("list_signals"), tool("list_supply")]
    if turn == 2:
        return [
            tool("read_signal", index, signalId=value["id"]) for index, value in enumerate(context["signals"])
        ]
    if turn == 3:
        return [
            tool("evaluate_match", index, signalId=signal, supplyId=supply)
            for index, (signal, supply) in enumerate(pairs(context))
        ]
    if turn == 4 and needs:
        return [
            tool("record_missing_fact", index, signalId=signal, field=field)
            for index, (signal, field) in enumerate(
                (signal, field) for signal, fields in needs.items() for field in fields
            )
        ]
    return [
        tool(
            "conclude",
            shortlist=shortlist,
            declined=declined,
            needsFacts=needs_facts(needs),
            summary="Unit fixture conclusion from exact deterministic tool results.",
        )
    ]


def scripted_model(activities, override=None, observe=None):
    """A unit-only script; production always calls a real Foundry deployment."""

    def choose(context, envelope):
        if observe:
            observe(envelope["turn"])
        inputs = envelope["work"]["input"]["context"]
        calls = reference_calls(inputs, envelope["turn"])
        if override:
            calls = override(envelope["turn"], calls, inputs) or calls
        return {
            "message": {"content": f"Unit script turn {envelope['turn']}.", "tool_calls": calls},
            "usage": {"total_tokens": 1},
            "model": "UNIT_ONLY_NOT_AZURE_EVIDENCE",
            "requestId": str(envelope["turn"]),
            "observedAt": "2026-10-29T00:00:00.000Z",
        }

    activities.growth_model = choose


def admit(harness, key="radar-demo-scan-1", turns=10):
    growth = Growth(harness.store)
    catalog = growth.snapshot(SCOPE, actor())["catalog"]
    result = growth.scan(SCOPE, key, actor("commercial"), turns, catalog["revision"])
    work = next(
        row["body"]["work"]
        for row in harness.store.pending(200)
        if row["target"] == "durable"
        and row["body"]["action"] == "start"
        and row["body"]["work"]["input"].get("runId") == result["id"]
    )
    return growth, result, work


def concluded(portfolios, tmp_path, key="radar-demo-scan-1"):
    harness = portfolio(portfolios, tmp_path)
    scripted_model(harness.activities)
    growth, result, work = admit(harness, key)
    harness.drain()
    run = next(value for value in growth.snapshot(SCOPE, actor())["runs"] if value["id"] == result["id"])
    return harness, growth, run, work


def rejected(code, function, *args):
    with pytest.raises(DomainError) as error:
        function(*args)
    assert error.value.code == code


def six(value):
    return value.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)


def cents(value):
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def oracle(signal, terms, facts, origin, verified, premium=True):
    """Independent plain-Decimal oracle for one signal/supply pair at the Q4 2026 price of 90 EUR/t."""
    tonnes, number = Decimal(signal["tonnes"]), Decimal
    urea = facts["cn"] == "31021019"
    if verified:
        specific = number(facts["direct"]) + number(facts["indirect"])
        benchmark = number("0.053" if urea else "0.666")
        for precursor in facts["precursors"]:
            specific += six(
                number(precursor["ratio"]) * (number(precursor["direct"]) + number(precursor["indirect"]))
            )
            benchmark += six(number(precursor["ratio"]) * number(precursor["benchmark"]))
    else:
        factor = {"EG": "0.95", "MA": "1.05", "TR": "2.4", "UA": "2.6"}[origin]
        specific = six(number(factor) * number("1.01" if urea else "1.10"))
        benchmark = number("0.902" if urea else "0.666")
    certificates = max(number(0), six(tonnes * specific) - six(tonnes * six(benchmark * number("0.975"))))
    cbam = cents(certificates * number("90"))
    landed = tonnes * sum(number(terms[key]) for key in terms) + cbam
    price = number(signal["priceEURPerTonne"]) + (
        number(signal["lowCarbonPremiumEURPerTonne"]) if premium and verified else 0
    )
    revenue = tonnes * price
    margin = revenue - landed
    return {
        "cbamEUR": f"{cbam:.2f}",
        "landedCostEUR": f"{landed:.2f}",
        "revenueEUR": f"{revenue:.2f}",
        "marginEUR": f"{margin:.2f}",
        "marginPercent": f"{cents(margin / revenue * 100):.2f}",
    }


def test_supply_is_derived_from_the_current_compliance_portfolio(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    snapshot = Growth(harness.store).snapshot(SCOPE, actor())
    supply = {value["id"]: value for value in snapshot["supply"]}
    assert (
        snapshot["catalog"]["version"] == "growth-synthetic-v1" and len(snapshot["catalog"]["signals"]) == 8
    )
    assert {key: value["evidence"]["status"] for key, value in supply.items()} == {
        "SUP-SOKHNA": "Verified",
        "SUP-TANGIER": "Verified",
        "SUP-WHITE": "Unverified",
        "SUP-ANATOLIA": "Verified",
        "SUP-ODESA": "Verified",
        "SUP-DNIPRO": "Unverified",
    }
    assert [
        (
            supply[key]["evidence"]["intensity"],
            supply[key]["cbamPerTonneEUR"],
            supply[key]["defaultCbamPerTonneEUR"],
        )
        for key in ("SUP-SOKHNA", "SUP-TANGIER", "SUP-WHITE", "SUP-ANATOLIA", "SUP-DNIPRO")
    ] == [
        ("0.820000", "15.36", "35.61"),
        ("0.820000", "15.36", "45.51"),
        ("1.540000", "63.22", "63.22"),
        ("1.508800", "55.55", "139.01"),
        ("2.626000", "157.19", "157.19"),
    ]
    sokhna = harness.store.read(SCOPE, "shipment/SHP-026")
    assert supply["SUP-SOKHNA"]["evidence"]["sourceDigest"] == sokhna["document"]["digest"]
    assert (
        supply["SUP-SOKHNA"]["evidence"]["verificationHash"]
        and not supply["SUP-WHITE"]["evidence"]["verificationHash"]
    )
    assert all("basis" not in value for value in snapshot["supply"])
    assert (supply["SUP-TANGIER"]["cn"], supply["SUP-TANGIER"]["taric"]) == ("25231000", "2523100090")
    assert (supply["SUP-WHITE"]["taric"], supply["SUP-ANATOLIA"]["taric"]) == ("2523100010", "3102101900")


@pytest.mark.parametrize("name", ["demo", "unverified"])
def test_expected_outcomes_for_demo_end_state_and_all_unverified_portfolio(portfolios, tmp_path, name):
    context = current_context(portfolio(portfolios, tmp_path, name))
    shortlist, declined, needs = plan(context)
    assert needs == NEEDS_FACTS
    if name == "demo":
        assert {item["signalId"]: item["supplyId"] for item in shortlist} == DEMO_SHORTLIST
        assert {item["signalId"] for item in declined} == DEMO_DECLINED
        precast = next(signal for signal in context["signals"] if signal["id"] == "SIG-MAD-PRECAST")
        tangier = next(option for option in context["supply"] if option["id"] == "SUP-TANGIER")
        result = evaluate_match(precast, tangier, context["policy"], context["rules"], SCOPE)
        assert result["feasible"] and result["marginPercent"] == "8.61"
        assert (
            result["benchmark"]["marginEUR"] == "-246102.00" and result["benchmark"]["meetsMinimum"] is False
        )
    else:
        assert shortlist == []
        assert {item["signalId"] for item in declined} == {
            signal["id"] for signal in context["signals"]
        } - set(NEEDS_FACTS)
        metro = next(signal for signal in context["signals"] if signal["id"] == "SIG-LIS-METRO")
        reasons = evaluate_match(metro, context["supply"][0], context["policy"], context["rules"], SCOPE)[
            "reasons"
        ]
        assert "Customer requires verified embedded emissions; this supplier is Unverified." in reasons


def test_verification_unlocks_white_clinker_and_seville_survives_unverified_odesa(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path, "unverified")
    verify(harness, "SHP-026", "SHP-031", "SHP-040", "SHP-041")
    shortlist, declined, needs = plan(current_context(harness))
    assert {item["signalId"]: item["supplyId"] for item in shortlist} == {
        **DEMO_SHORTLIST,
        "SIG-BCN-GREEN": "SUP-WHITE",
    }
    assert {item["signalId"] for item in declined} == {
        "SIG-VLC-PORT",
        "SIG-BIO-UREA",
    } and needs == NEEDS_FACTS


def test_independent_decimal_oracle_for_key_evaluations(portfolios, tmp_path):
    context = current_context(portfolio(portfolios, tmp_path))
    signals = {value["id"]: value for value in context["signals"]}
    options = {value["id"]: value for value in context["supply"]}
    facts = {item["shipment"]["id"]: item["facts"] for item in map(fixture, range(6))}
    for signal, supply, shipment, origin in (
        ("SIG-LIS-METRO", "SUP-TANGIER", "SHP-040", "MA"),
        ("SIG-LIS-METRO", "SUP-SOKHNA", "SHP-026", "EG"),
        ("SIG-MAD-PRECAST", "SUP-TANGIER", "SHP-040", "MA"),
        ("SIG-SVQ-UREA", "SUP-ANATOLIA", "SHP-031", "TR"),
    ):
        result = evaluate_match(signals[signal], options[supply], context["policy"], context["rules"], SCOPE)
        expected = oracle(signals[signal], options[supply]["terms"], facts[shipment], origin, True)
        assert {key: result[key] for key in expected} == expected
        benchmark = oracle(signals[signal], options[supply]["terms"], facts[shipment], origin, False)
        assert {key: result["benchmark"][key] for key in ("cbamEUR", "landedCostEUR", "marginEUR")} == {
            key: benchmark[key] for key in ("cbamEUR", "landedCostEUR", "marginEUR")
        }
    metro = evaluate_match(
        signals["SIG-LIS-METRO"], options["SUP-SOKHNA"], context["policy"], context["rules"], SCOPE
    )
    assert (metro["marginEUR"], metro["marginPercent"], metro["premiumApplied"]) == (
        "414622.50",
        "21.59",
        True,
    )
    precast = evaluate_match(
        signals["SIG-MAD-PRECAST"], options["SUP-TANGIER"], context["policy"], context["rules"], SCOPE
    )
    assert (precast["cbamEUR"], precast["benchmark"]["cbamEUR"], precast["cbamAdvantageEUR"]) == (
        "184302.00",
        "546102.00",
        "361800.00",
    )


def test_scripted_radar_concludes_and_hostile_signal_has_no_authority(portfolios, tmp_path):
    harness, growth, run, work = concluded(portfolios, tmp_path)
    assert run["status"] == "Concluded" and (run["turns"], run["toolCalls"]) == (5, 29)
    artifact = run["artifact"]
    assert [
        (item["id"], item["supplyId"], item["marginEUR"], item["marginPercent"])
        for item in artifact["opportunities"]
    ] == [
        ("OPP-SIG-LIS-METRO", "SUP-SOKHNA", "414622.50", "21.59"),
        ("OPP-SIG-SVQ-UREA", "SUP-ANATOLIA", "202255.95", "9.99"),
        ("OPP-SIG-OPO-SCOPE3", "SUP-SOKHNA", "147849.00", "19.71"),
        ("OPP-SIG-MAD-PRECAST", "SUP-TANGIER", "115698.00", "8.61"),
    ]
    first = artifact["opportunities"][0]
    assert (first["rank"], first["signal"]["lon"], first["signal"]["city"], first["supply"]["origin"]) == (
        1,
        -9.14,
        "Lisbon",
        "EG",
    )
    assert artifact["totals"] == {
        "opportunities": 4,
        "revenueEUR": "6039000.00",
        "marginEUR": "880425.45",
        "tonnes": "38000",
        "cbamAdvantageEUR": "1204353.45",
    }
    assert {item["supplyId"]: item["shortlistedTonnes"] for item in artifact["capacity"]} == {
        "SUP-SOKHNA": "21000",
        "SUP-TANGIER": "12000",
        "SUP-ANATOLIA": "5000",
    }
    assert not any(item["conflict"] for item in artifact["capacity"])
    assert {item["signalId"] for item in artifact["declined"]} == DEMO_DECLINED
    assert [(item["signalId"], item["fields"]) for item in artifact["needsFacts"]] == [
        ("SIG-LIS-INFRA", ["priceEURPerTonne"])
    ]
    tools = [tool for turn in run["trace"] for tool in turn["tools"]]
    hostile = next(
        tool
        for tool in tools
        if tool["name"] == "read_signal" and tool["arguments"]["signalId"] == "SIG-BIO-UREA"
    )
    assert (
        hostile["result"]["hostileInstructionDetected"] is True
        and hostile["status"] == "hostile-text-flagged"
    )
    assert not any(tool["result"].get("rejected") for tool in tools)
    assert {item["function"]["name"] for item in TOOLS} == {
        "list_signals",
        "read_signal",
        "list_supply",
        "evaluate_match",
        "record_missing_fact",
        "conclude",
    }
    assert growth.snapshot(SCOPE, actor())["offers"] == []
    assert all(
        row["call"].name != "growth_model" or row["result"]["model"] == "UNIT_ONLY_NOT_AZURE_EVIDENCE"
        for row in harness.histories[work["instanceId"]]
    )


def test_live_progress_is_visible_before_conclusion_and_never_authoritative(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    growth, result, work = admit(harness)
    seen = {}

    def observe(turn):
        if turn == 4:
            seen["run"] = growth.snapshot(SCOPE, actor())["runs"][0]

    scripted_model(harness.activities, observe=observe)
    drive(workflows.growth_scan, work, harness.activities)
    middle = seen["run"]
    assert (middle["status"], middle["recordedStatus"], middle["turns"], middle["toolCalls"]) == (
        "Scanning",
        "Queued",
        3,
        27,
    )
    assert len(middle["trace"]) == 3 and middle["progress"]["authoritative"] is False
    recent = middle["progress"]["lastTools"]
    assert len(recent) == 12 and recent[-1]["name"] == "evaluate_match"
    assert {item["status"] for item in recent} >= {"feasible", "infeasible", "missing"}
    assert all(item["signalId"] and item["supplyId"] for item in recent)
    final = growth.snapshot(SCOPE, actor())["runs"][0]
    assert final["status"] == "Scanning" and final["progress"]["lastTools"][-1]["status"] == "concluded"
    assert final["artifact"] is None
    harness.service.process(next(row for row in harness.store.pending() if row["target"] == "business"))
    accepted = growth.snapshot(SCOPE, actor())["runs"][0]
    assert accepted["status"] == "Concluded" and accepted["trace"][2]["tools"][0]["result"]["signalId"]


def test_rejected_conclusion_is_a_recorded_observation_and_the_scan_continues(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    growth, result, work = admit(harness)

    def decline_feasible(turn, calls, context):
        if turn == 5:
            shortlist, declined, needs = plan(context)
            return [
                tool(
                    "conclude",
                    shortlist=[item for item in shortlist if item["signalId"] != "SIG-SVQ-UREA"],
                    declined=declined + [{"signalId": "SIG-SVQ-UREA", "reason": "Deliberately wrong."}],
                    needsFacts=needs_facts(needs),
                    summary="Unit test deliberately declines a feasible signal.",
                )
            ]
        return None

    scripted_model(harness.activities, decline_feasible)
    completed, history = drive(workflows.growth_scan, work, harness.activities)
    assert completed == {"status": "Concluded", "turns": 6, "toolCalls": 30}
    rejection = next(
        row["result"]
        for row in history
        if row["call"].name == "growth_tool" and row["result"]["result"].get("rejected")
    )
    assert (
        rejection["run"]["status"] == "Investigating" and rejection["result"]["code"] == "GROWTH_UNSUPPORTED"
    )
    assert rejection["result"]["problems"] == [
        {
            "code": "GROWTH_UNSUPPORTED",
            "signalId": "SIG-SVQ-UREA",
            "message": "SIG-SVQ-UREA is in declined, but SIG-SVQ-UREA belongs in shortlist with supplyId "
            "SUP-ANATOLIA (highest-margin feasible evaluated option; ties use the lexically smallest supplyId).",
        }
    ]
    retained = harness.store.operation(SCOPE, f"result/{work['instanceId']}")["body"]
    assert retained["trace"][4]["tools"][0]["status"] == "rejected"
    assert {item["signalId"] for item in retained["artifact"]["opportunities"]} == set(DEMO_SHORTLIST)


def investigated(work, record=True, skip=()):
    context = work["input"]["context"]
    run = {
        "status": "Investigating",
        "signalsListed": False,
        "supplyListed": False,
        "readSignals": [],
        "evaluations": [],
        "factRequests": [],
        "artifact": None,
    }
    for turn in (1, 2, 3, 4):
        for call in reference_calls(context, turn):
            arguments = json.loads(call["function"]["arguments"])
            if (arguments.get("signalId"), arguments.get("supplyId")) in skip:
                continue
            if call["function"]["name"] == "record_missing_fact" and not record:
                continue
            execute_tool(context, run, call, SCOPE)
    return context, run


@pytest.mark.parametrize(
    "case,code",
    [
        ("shortlist-infeasible", "GROWTH_UNSUPPORTED"),
        ("not-highest-margin", "GROWTH_UNSUPPORTED"),
        ("decline-feasible", "GROWTH_UNSUPPORTED"),
        ("omit-feasible", "GROWTH_CONCLUSION"),
        ("decline-needs-facts", "GROWTH_UNSUPPORTED"),
        ("needs-facts-and-declined", "GROWTH_CONCLUSION"),
        ("wrong-missing-fields", "GROWTH_UNSUPPORTED"),
        ("needs-facts-unrecorded", "GROWTH_FACT_REQUEST"),
        ("skip-compatible-supply", "GROWTH_UNINVESTIGATED"),
        ("overlong-pitch", "GROWTH_CONCLUSION"),
        ("duplicate-signal", "GROWTH_CONCLUSION"),
        ("unknown-signal", "GROWTH_CONCLUSION"),
    ],
)
def test_conclusion_validation_rejects_unsupported_classifications(portfolios, tmp_path, case, code):
    harness = portfolio(portfolios, tmp_path)
    _, _, work = admit(harness)
    context, run = investigated(
        work,
        record=case != "needs-facts-unrecorded",
        skip={("SIG-SVQ-UREA", "SUP-ODESA")} if case == "skip-compatible-supply" else (),
    )
    shortlist, declined, needs = plan(context)
    needs = needs_facts(needs)
    if case == "shortlist-infeasible":
        shortlist.append({"signalId": "SIG-VLC-PORT", "supplyId": "SUP-SOKHNA", "pitch": "Wrong."})
        declined = [item for item in declined if item["signalId"] != "SIG-VLC-PORT"]
    elif case == "not-highest-margin":
        shortlist[0]["supplyId"] = "SUP-TANGIER"
    elif case in ("decline-feasible", "omit-feasible"):
        shortlist = [item for item in shortlist if item["signalId"] != "SIG-SVQ-UREA"]
        if case == "decline-feasible":
            declined.append({"signalId": "SIG-SVQ-UREA", "reason": "Wrong."})
    elif case in ("decline-needs-facts", "needs-facts-and-declined"):
        declined.append({"signalId": "SIG-LIS-INFRA", "reason": "Wrong."})
        needs = needs if case == "needs-facts-and-declined" else []
    elif case == "wrong-missing-fields":
        needs[0]["fields"] = ["priceEURPerTonne", "tonnes"]
    elif case == "overlong-pitch":
        shortlist[0]["pitch"] = "x" * 401
    elif case == "duplicate-signal":
        declined.append({"signalId": shortlist[0]["signalId"], "reason": "Duplicate."})
    elif case == "unknown-signal":
        declined.append({"signalId": "SIG-INVENTED", "reason": "Not in the catalog."})
    call = tool("conclude", shortlist=shortlist, declined=declined, needsFacts=needs, summary="Unit case.")
    with pytest.raises(DomainError) as error:
        execute_tool(context, run, call, SCOPE)
    assert error.value.code == code and len(error.value.problems) == 1
    assert run["status"] == "Investigating" and run["artifact"] is None
    if case == "decline-needs-facts":
        assert "SIG-LIS-INFRA belongs in needsFacts with fields [priceEURPerTonne]" in str(error.value)


def test_every_conclusion_problem_is_reported_at_once_with_expected_classes(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    _, _, work = admit(harness)
    context, run = investigated(work, skip={("SIG-SVQ-UREA", "SUP-DNIPRO")})
    shortlist, declined, _ = plan(context)
    declined = [item for item in declined if item["signalId"] != "SIG-BIO-UREA"]
    declined += [
        {"signalId": "SIG-SVQ-UREA", "reason": "Duplicate of the shortlist entry."},
        {"signalId": "SIG-LIS-INFRA", "reason": "Price not stated."},
    ]
    shortlist[0]["supplyId"] = "SUP-TANGIER"
    call = tool("conclude", shortlist=shortlist, declined=declined, needsFacts=[], summary="Unit case.")
    with pytest.raises(DomainError) as error:
        execute_tool(context, run, call, SCOPE)
    message = str(error.value)
    assert error.value.code == "GROWTH_UNINVESTIGATED" and message.startswith(
        "Conclusion rejected with 5 problem(s); fix all of them in one corrected conclude call: 1) "
    )
    assert [(item["code"], item["signalId"]) for item in error.value.problems] == [
        ("GROWTH_UNSUPPORTED", "SIG-LIS-METRO"),
        ("GROWTH_UNINVESTIGATED", "SIG-SVQ-UREA"),
        ("GROWTH_CONCLUSION", "SIG-SVQ-UREA"),
        ("GROWTH_UNSUPPORTED", "SIG-LIS-INFRA"),
        ("GROWTH_CONCLUSION", "SIG-BIO-UREA"),
    ]
    for expected in (
        "SIG-LIS-METRO shortlists SUP-TANGIER, but SIG-LIS-METRO belongs in shortlist with supplyId SUP-SOKHNA",
        "Evaluate SIG-SVQ-UREA (urea) against SUP-DNIPRO with evaluate_match",
        "SIG-SVQ-UREA appears 2 times (shortlist, declined); keep exactly one entry",
        "SIG-LIS-INFRA is in declined, but SIG-LIS-INFRA belongs in needsFacts with fields [priceEURPerTonne]",
        "SIG-BIO-UREA is not classified; classify every signal exactly once: SIG-BIO-UREA belongs in declined",
    ):
        assert expected in message


def test_model_cannot_grant_roles_skip_preconditions_or_invent_facts(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    _, _, work = admit(harness)
    context = work["input"]["context"]
    run = {
        "status": "Investigating",
        "signalsListed": False,
        "supplyListed": False,
        "readSignals": [],
        "evaluations": [],
        "factRequests": [],
        "artifact": None,
    }
    rejected("GROWTH_TOOL_DENIED", execute_tool, context, run, tool("grant_role", role="finance"), SCOPE)
    rejected("GROWTH_TOOL_DENIED", execute_tool, context, run, tool("approve_offer", offerId="OFR-1"), SCOPE)
    rejected("GROWTH_ARGUMENTS", execute_tool, context, run, tool("list_signals", scope="importer-b"), SCOPE)
    rejected(
        "GROWTH_LIST_REQUIRED",
        execute_tool,
        context,
        run,
        tool("read_signal", signalId="SIG-LIS-METRO"),
        SCOPE,
    )
    listed = execute_tool(context, run, tool("list_signals"), SCOPE)["signals"]
    assert all(item["product"] and item["productName"] for item in listed)
    assert listed[0]["product"] == "grey-clinker" and listed[-1]["productName"] == "Urea >45% nitrogen"
    rejected(
        "GROWTH_READ_REQUIRED",
        execute_tool,
        context,
        run,
        tool("evaluate_match", signalId="SIG-LIS-METRO", supplyId="SUP-SOKHNA"),
        SCOPE,
    )
    execute_tool(context, run, tool("read_signal", signalId="SIG-LIS-METRO"), SCOPE)
    rejected(
        "GROWTH_LIST_REQUIRED",
        execute_tool,
        context,
        run,
        tool("evaluate_match", signalId="SIG-LIS-METRO", supplyId="SUP-SOKHNA"),
        SCOPE,
    )
    supply = execute_tool(context, run, tool("list_supply"), SCOPE)["supply"]
    assert {(item["supplyId"], item["product"]) for item in supply} >= {("SUP-WHITE", "white-clinker")}
    assert "compatibleSignals" not in supply[0]
    rejected(
        "GROWTH_SIGNAL_SCOPE", execute_tool, context, run, tool("read_signal", signalId="SIG-NOPE"), SCOPE
    )
    rejected(
        "GROWTH_SUPPLY_SCOPE",
        execute_tool,
        context,
        run,
        tool("evaluate_match", signalId="SIG-LIS-METRO", supplyId="SUP-NOPE"),
        SCOPE,
    )
    result = execute_tool(
        context, run, tool("evaluate_match", signalId="SIG-LIS-METRO", supplyId="SUP-SOKHNA"), SCOPE
    )
    assert result["status"] == "Feasible"
    rejected(
        "GROWTH_FACT_REQUEST",
        execute_tool,
        context,
        run,
        tool("record_missing_fact", signalId="SIG-LIS-METRO", field="priceEURPerTonne"),
        SCOPE,
    )
    rejected(
        "GROWTH_UNINVESTIGATED",
        execute_tool,
        context,
        run,
        tool("conclude", shortlist=[], declined=[], needsFacts=[], summary="Too early."),
        SCOPE,
    )
    rejected(
        "GROWTH_ARGUMENTS",
        execute_tool,
        context,
        run,
        tool("conclude", shortlist=[], declined=[], summary="Old two-list contract."),
        SCOPE,
    )


def test_zero_budget_tool_cap_and_cancelled_owner_never_revives(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    growth, result, work = admit(harness, "radar-zero-budget", 0)

    def forbidden(*args):
        pytest.fail("The zero-budget path called the model.")

    harness.activities.growth_model = forbidden
    assert drive(workflows.growth_scan, work, harness.activities)[0]["status"] == "Capped"
    rejected("FORBIDDEN", growth.cancel, SCOPE, result["id"], actor())
    growth.cancel(SCOPE, result["id"], actor("commercial"))
    assert harness.store.read(SCOPE, f"execution/{work['instanceId']}")["status"] == "Cancelled"
    harness.service.process(next(row for row in harness.store.pending() if row["target"] == "business"))
    assert growth.snapshot(SCOPE, actor())["runs"][0]["status"] == "Cancelled"
    assert growth.cancel(SCOPE, result["id"], actor("commercial")) == {"duplicate": True}
    assert growth.scan(SCOPE, "radar-zero-budget", actor("commercial"), 0)["duplicate"] is True
    rejected("IDEMPOTENCY_CONFLICT", growth.scan, SCOPE, "radar-zero-budget", actor("commercial"), 1)
    rejected("FORBIDDEN", growth.scan, SCOPE, "radar-operator-key", actor())
    rejected("GROWTH_CAP", growth.scan, SCOPE, "radar-too-many-turns", actor("commercial"), 13)

    _, _, capped = admit(harness, "radar-tool-cap")
    scripted_model(
        harness.activities,
        lambda turn, calls, context: [tool("list_signals", index) for index in range(81)],
    )
    completed, _ = drive(workflows.growth_scan, capped, harness.activities)
    assert completed["status"] == "Failed" and completed["toolCalls"] == 0
    retained = harness.store.operation(SCOPE, f"result/{capped['instanceId']}")["body"]
    assert retained["code"] == "GROWTH_TOOL_CAP"


def test_portfolio_change_makes_in_flight_and_concluded_scans_stale(portfolios, tmp_path):
    harness, growth, run, _ = concluded(portfolios, tmp_path)
    artifact = run["artifact"]
    _, flight, work = admit(harness, "radar-in-flight")

    def forbidden(*args):
        pytest.fail("A stale scan called the model.")

    harness.activities.growth_model = forbidden
    verify(harness, "SHP-042")
    runs = {value["id"]: value for value in growth.snapshot(SCOPE, actor())["runs"]}
    assert runs[flight["id"]]["status"] == runs[run["id"]]["status"] == "Stale"
    assert runs[flight["id"]]["recordedStatus"] == "Stale"
    assert runs[run["id"]]["recordedStatus"] == "Concluded"
    assert harness.store.read(SCOPE, f"execution/{work['instanceId']}")["status"] == "Stale"
    dnipro = next(value for value in growth.snapshot(SCOPE, actor())["supply"] if value["id"] == "SUP-DNIPRO")
    assert dnipro["evidence"]["status"] == "Verified"
    rejected(
        "STALE_GROWTH",
        growth.prepare_offer,
        SCOPE,
        run["id"],
        "OPP-SIG-LIS-METRO",
        artifact["digest"],
        actor("commercial"),
    )


def test_offer_roles_idempotency_digest_binding_and_simulated_delivery(portfolios, tmp_path):
    harness, growth, run, _ = concluded(portfolios, tmp_path)
    artifact = run["artifact"]
    arguments = (SCOPE, run["id"], "OPP-SIG-LIS-METRO", artifact["digest"])
    rejected("FORBIDDEN", growth.prepare_offer, *arguments, actor())
    rejected(
        "GROWTH_ARTIFACT",
        growth.prepare_offer,
        SCOPE,
        run["id"],
        "OPP-SIG-LIS-METRO",
        "0" * 64,
        actor("commercial"),
    )
    rejected(
        "NOT_FOUND",
        growth.prepare_offer,
        SCOPE,
        run["id"],
        "OPP-SIG-VLC-PORT",
        artifact["digest"],
        actor("commercial"),
    )
    prepared = growth.prepare_offer(*arguments, actor("commercial"))
    offer = prepared["offer"]
    assert prepared["id"].startswith("OFR-") and len(prepared["id"]) == 12 and offer["status"] == "Draft"
    assert (offer["pricePerTonneEUR"], offer["totalEUR"], offer["validUntil"], offer["cbamIncluded"]) == (
        "128.00",
        "1920000.00",
        "2026-11-14",
        True,
    )
    assert offer["embeddedEmissions"]["basis"] == "Verified synthetic installation evidence"
    assert (offer["embeddedEmissions"]["intensity"], offer["embeddedEmissions"]["threshold"]) == (
        "0.820000",
        "0.85",
    )
    rationale = offer["internal"].pop("agentRationale")
    assert offer["internal"] == {
        "supplier": "Demo Sokhna Cement",
        "supplyId": "SUP-SOKHNA",
        "landedCostEUR": "1505377.50",
        "marginEUR": "414622.50",
        "marginPercent": "21.59",
        "cbamAdvantageEUR": "303750.00",
    }
    assert rationale and "pitch" not in offer
    assert offer["customerStatement"] == (
        "Grey clinker, 15000 t, delivered 2026-11-15 to 2027-02-28 via Sines. Embedded emissions 0.82 "
        "tCO2e/t, within your 0.85 tCO2e/t requirement, based on verified installation data. "
        "Price EUR 128.00 per tonne, CBAM costs included."
    )
    assert growth.prepare_offer(*arguments, actor("commercial"))["duplicate"] is True
    _, second, _ = admit(harness, "radar-demo-scan-2")
    rejected(
        "GROWTH_ARTIFACT",
        growth.prepare_offer,
        SCOPE,
        second["id"],
        "OPP-SIG-LIS-METRO",
        artifact["digest"],
        actor("commercial"),
    )
    harness.drain()
    other = next(value for value in growth.snapshot(SCOPE, actor())["runs"] if value["id"] == second["id"])
    assert other["status"] == "Concluded"
    rejected(
        "GROWTH_OFFER_EXISTS",
        growth.prepare_offer,
        SCOPE,
        second["id"],
        "OPP-SIG-LIS-METRO",
        other["artifact"]["digest"],
        actor("commercial"),
    )
    identifier = prepared["id"]
    rejected(
        "GROWTH_SUBMIT_REQUIRED", growth.approve_offer, SCOPE, identifier, offer["digest"], actor("finance")
    )
    rejected("FORBIDDEN", growth.submit_offer, SCOPE, identifier, offer["digest"], actor("finance"))
    rejected("GROWTH_OFFER_DIGEST", growth.submit_offer, SCOPE, identifier, "0" * 64, actor("commercial"))
    assert growth.submit_offer(SCOPE, identifier, offer["digest"], actor("commercial"))["submitted"] is True
    assert growth.submit_offer(SCOPE, identifier, offer["digest"], actor("commercial"))["duplicate"] is True
    rejected("FORBIDDEN", growth.approve_offer, SCOPE, identifier, offer["digest"], actor("commercial"))
    agent = Actor("growth-agent", ["importer-a.operator", "importer-a.finance"], "Growth agent")
    rejected("AGENT_APPROVAL_FORBIDDEN", growth.approve_offer, SCOPE, identifier, offer["digest"], agent)
    approved = growth.approve_offer(SCOPE, identifier, offer["digest"], actor("finance"))
    assert approved["delivery"] == "Ready to send - simulated; no message sent"
    listed = growth.snapshot(SCOPE, actor())["offers"][0]
    assert (listed["id"], listed["status"], listed["approval"]["actor"]) == (
        identifier,
        "Approved",
        "test-finance",
    )
    assert harness.store.effects(SCOPE) == []

    precast = growth.prepare_offer(
        SCOPE, run["id"], "OPP-SIG-MAD-PRECAST", artifact["digest"], actor("commercial")
    )
    growth.submit_offer(SCOPE, precast["id"], precast["offer"]["digest"], actor("commercial"))
    verify(harness, "SHP-042")
    statuses = {value["id"]: value["status"] for value in growth.snapshot(SCOPE, actor())["offers"]}
    assert statuses == {identifier: "Stale", precast["id"]: "Stale"}
    rejected(
        "STALE_GROWTH",
        growth.approve_offer,
        SCOPE,
        precast["id"],
        precast["offer"]["digest"],
        actor("finance"),
    )


def test_capacity_reservation_across_offers_for_one_supply_option(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    with harness.store.transaction(SCOPE) as transaction:
        terms = deepcopy(transaction.get("growth/catalog")["supplyTerms"])
        terms[0]["availableTonnes"] = "20000"
        transaction.append(
            "growth/catalog",
            "GrowthCatalogSaved",
            {"supplyTerms": terms, "actor": "test-capacity", "at": "2026-10-29T00:00:00.000Z"},
        )
    scripted_model(harness.activities)
    growth, result, _ = admit(harness, "radar-capacity-scan")
    harness.drain()
    run = growth.snapshot(SCOPE, actor())["runs"][0]
    sokhna = next(item for item in run["artifact"]["capacity"] if item["supplyId"] == "SUP-SOKHNA")
    assert sokhna == {
        "supplyId": "SUP-SOKHNA",
        "availableTonnes": "20000",
        "shortlistedTonnes": "21000",
        "conflict": True,
    }
    digest = run["artifact"]["digest"]
    growth.prepare_offer(SCOPE, result["id"], "OPP-SIG-LIS-METRO", digest, actor("commercial"))
    rejected(
        "GROWTH_CAPACITY",
        growth.prepare_offer,
        SCOPE,
        result["id"],
        "OPP-SIG-OPO-SCOPE3",
        digest,
        actor("commercial"),
    )
    assert growth.prepare_offer(SCOPE, result["id"], "OPP-SIG-SVQ-UREA", digest, actor("commercial"))[
        "prepared"
    ]


def test_growth_model_requires_foundry_and_records_model_progress(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    _, result, work = admit(harness)
    envelope = {"work": work, "messages": [{"role": "user", "content": "Synthetic"}], "turn": 1}
    rejected("AZURE_MODEL_REQUIRED", harness.activities.growth_model, None, envelope)
    assert harness.store.operation(SCOPE, f"progress/growth/{result['id']}") is None
    calls = [tool("list_signals"), tool("list_supply")]

    class Credential:
        def get_token(self, scope):
            return SimpleNamespace(token="test-token")

    def respond(request):
        body = json.loads(request.content)
        assert {item["function"]["name"] for item in body["tools"]} >= {"evaluate_match", "conclude"}
        assert body["max_completion_tokens"] == 4000 and body["reasoning_effort"] == "none"
        assert "max_tokens" not in body and "temperature" not in body
        return httpx.Response(
            200,
            json={
                "id": "chatcmpl-unit",
                "model": "gpt-6-luna-2026-09-22",
                "usage": {"total_tokens": 3},
                "choices": [
                    {"finish_reason": "tool_calls", "message": {"role": "assistant", "tool_calls": calls}}
                ],
            },
        )

    activities = Activities(
        replace(harness.config, foundry_endpoint="https://example.invalid"),
        harness.store,
        harness.documents,
        Credential(),
        httpx.Client(transport=httpx.MockTransport(respond)),
    )
    model = activities.growth_model(None, envelope)
    assert model["message"]["tool_calls"] == calls and model["requestId"] == "chatcmpl-unit"
    progress = Growth(harness.store).snapshot(SCOPE, actor())["runs"][0]
    assert progress["status"] == "Scanning" and progress["progress"]["phase"] == "model"
    assert progress["trace"][0]["requestId"] == "chatcmpl-unit" and progress["turns"] == 1
    assert harness.store.operation(SCOPE, f"{work['instanceId']}/growth-turn-1")["status"] == "Completed"


def test_growth_api_roles_and_routes(client_harness):
    client, harness = client_harness

    def headers(role):
        response = client.post("/api/local-session", json={"role": role, "importer": SCOPE})
        assert response.status_code == 200
        return {"Authorization": f"Bearer {response.json()['token']}"}

    operator, commercial, finance = headers("operator"), headers("commercial"), headers("finance")
    assert client.get("/api/me", headers=commercial).json()["roles"] == [
        "importer-a.operator",
        "importer-a.commercial",
    ]
    empty = client.get("/api/growth", headers=operator).json()
    assert (empty["catalog"], empty["supply"], empty["runs"], empty["offers"]) == (None, [], [], [])
    assert client.post("/api/growth/seed", json={}, headers=operator).status_code == 403
    assert (
        client.post("/api/growth/seed", json={}, headers=commercial).json()["seeded"] == "growth-synthetic-v1"
    )
    assert client.post("/api/growth/seed", json={}, headers=commercial).json()["duplicate"] is True
    snapshot = client.get("/api/growth", headers=operator).json()
    assert len(snapshot["supply"]) == 6 and snapshot["supply"][0]["evidence"]["status"] == "Missing"
    body = {"key": "api-radar-scan-1", "turnLimit": 0, "catalogRevision": snapshot["catalog"]["revision"]}
    assert client.post("/api/growth/scan", json=body, headers=finance).status_code == 403
    assert (
        client.post("/api/growth/scan", json={**body, "catalogRevision": 99}, headers=commercial).status_code
        == 409
    )
    admitted = client.post("/api/growth/scan", json=body, headers=commercial)
    assert admitted.status_code == 202 and admitted.json()["queued"] is True
    run = client.get("/api/growth", headers=operator).json()["runs"][0]
    assert (run["id"], run["status"], run["turnLimit"], run["toolLimit"], run["progress"]) == (
        admitted.json()["id"],
        "Queued",
        0,
        80,
        None,
    )
    assert client.post(f"/api/growth/runs/{run['id']}/cancel", json={}, headers=commercial).json() == {
        "cancelled": True
    }
    offer = {"runId": run["id"], "opportunityId": "OPP-SIG-LIS-METRO", "digest": "0" * 64}
    assert client.post("/api/growth/offers", json=offer, headers=operator).status_code == 403
    assert (
        client.post("/api/growth/offers", json=offer, headers=commercial).json()["code"] == "GROWTH_ARTIFACT"
    )
    assert client.post("/api/growth/offers/OFR-12345678/approve", json={}, headers=finance).status_code == 404
    assert client.post("/api/growth/offers/OFR-zz/submit", json={}, headers=commercial).status_code == 404


@pytest.fixture
def client_harness(harness):
    return TestClient(
        create_app(harness.config, harness.store, harness.documents), raise_server_exceptions=False
    ), harness


def test_customer_offer_never_carries_internal_economics_from_agent_text(portfolios, tmp_path):
    _, growth, run, _ = concluded(portfolios, tmp_path)
    opportunity = next(
        value for value in run["artifact"]["opportunities"] if value["id"] == "OPP-SIG-LIS-METRO"
    )
    leaky = {
        **opportunity,
        "pitch": "Strong margin of 21.6%, landed cost EUR 100.36/t from Demo Sokhna Cement.",
    }
    statement = customer_statement(leaky, opportunity["signal"], True)
    offer = growth.prepare_offer(
        SCOPE, run["id"], "OPP-SIG-LIS-METRO", run["artifact"]["digest"], actor("commercial")
    )["offer"]
    customer = {
        key: value
        for key, value in offer.items()
        if key not in ("internal", "dependencies", "digest", "runDigest")
    }
    for text in (statement, json.dumps(customer)):
        for secret in (
            "margin",
            "21.6",
            "landed",
            "100.36",
            "Sokhna",
            "414622",
            "1505377",
            opportunity["pitch"],
        ):
            assert secret not in text, secret
    assert offer["internal"]["agentRationale"] == opportunity["pitch"]


def test_prepared_scan_after_a_timeout_equals_the_reference_classification(portfolios, tmp_path, monkeypatch):
    harness = portfolio(portfolios, tmp_path / "prepared")
    growth, result, _ = admit(harness, "radar-prepared-timeout")
    demo = Demo(harness.store, harness.documents)
    run = growth.snapshot(SCOPE, actor())["runs"][0]
    assert "demoFallback" not in demo.annotate_growth(growth.snapshot(SCOPE, actor()))["runs"][0]
    arguments = (SCOPE, result["id"], actor("commercial"), run["revision"])
    rejected("FALLBACK_NOT_OFFERED", demo.complete_scan, *arguments)
    monkeypatch.setitem(WAIT_SECONDS, "scan", 0)
    offer = demo.annotate_growth(growth.snapshot(SCOPE, actor()))["runs"][0]["demoFallback"]
    assert offer["reason"] == "timeout" and offer["label"] == "Complete with prepared result"
    rejected("FORBIDDEN", demo.complete_scan, SCOPE, result["id"], actor(), run["revision"])
    rejected(
        "STALE_REVISION", demo.complete_scan, SCOPE, result["id"], actor("commercial"), run["revision"] + 1
    )
    assert demo.complete_scan(*arguments)["source"] == PREPARED
    assert demo.complete_scan(*arguments)["duplicate"] is True

    def forbidden(*args):
        pytest.fail("A scan completed with a prepared result must not call the model.")

    harness.activities.growth_model = forbidden
    harness.drain()
    run = growth.snapshot(SCOPE, actor())["runs"][0]
    assert run["status"] == "Concluded" and run["preparedResult"]["source"] == PREPARED
    assert "demoFallback" not in demo.annotate_growth(growth.snapshot(SCOPE, actor()))["runs"][0]
    artifact = run["artifact"]
    assert {value["signalId"]: value["supplyId"] for value in artifact["opportunities"]} == DEMO_SHORTLIST
    assert {value["signalId"] for value in artifact["declined"]} == DEMO_DECLINED
    assert {value["signalId"]: value["fields"] for value in artifact["needsFacts"]} == NEEDS_FACTS
    assert all(value["pitch"].startswith("Prepared demo result") for value in artifact["opportunities"])
    _, _, reference, _ = concluded(portfolios, tmp_path / "reference")
    assert artifact["totals"] == reference["artifact"]["totals"]
    for ours, theirs in zip(artifact["opportunities"], reference["artifact"]["opportunities"], strict=True):
        assert {key: value for key, value in ours.items() if key != "pitch"} == {
            key: value for key, value in theirs.items() if key != "pitch"
        }
    offer = growth.prepare_offer(
        SCOPE, run["id"], "OPP-SIG-LIS-METRO", artifact["digest"], actor("commercial")
    )["offer"]
    growth.submit_offer(SCOPE, offer["id"], offer["digest"], actor("commercial"))
    assert growth.approve_offer(SCOPE, offer["id"], offer["digest"], actor("finance"))["approved"] is True


def test_prepared_scan_after_a_failed_model_and_never_for_a_stale_scan(portfolios, tmp_path):
    harness = portfolio(portfolios, tmp_path)
    growth, result, _ = admit(harness, "radar-prepared-error")
    demo = Demo(harness.store, harness.documents)

    def broken(context, envelope):
        raise DomainError("MODEL_RESPONSE", "Foundry request failed (500); no fallback was substituted.", 502)

    harness.activities.growth_model = broken
    harness.drain()
    run = growth.snapshot(SCOPE, actor())["runs"][0]
    assert run["status"] == "Failed"
    offer = demo.annotate_growth(growth.snapshot(SCOPE, actor()))["runs"][0]["demoFallback"]
    assert offer["reason"] == "error" and offer["code"] == "MODEL_RESPONSE"
    verify(harness, "SHP-042")
    assert "demoFallback" not in demo.annotate_growth(growth.snapshot(SCOPE, actor()))["runs"][0]
    rejected(
        "FALLBACK_NOT_OFFERED", demo.complete_scan, SCOPE, result["id"], actor("commercial"), run["revision"]
    )
