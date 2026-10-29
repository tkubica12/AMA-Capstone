import json
from copy import deepcopy

import pytest
from conftest import actor, drive

from carbon_harbor import workflows
from carbon_harbor.commercial import Commercial, commercial_case, evaluate_offer, execute_tool
from carbon_harbor.domain import PILOT_RULES, DomainError, decimal, digest


def tool(name, **arguments):
    return {
        "id": f"test-{name}",
        "type": "function",
        "function": {"name": name, "arguments": json.dumps(arguments)},
    }


def setup(harness, name="competing-feasible-offers", budget=8):
    commercial = Commercial(harness.store)
    commercial.seed("importer-a", name, actor())
    result = commercial.start("importer-a", f"frozen-{name}-case", actor(), budget)
    work = next(row["body"]["work"] for row in harness.store.pending() if row["target"] == "durable")
    return commercial, result, work


def scripted_model(activities, calls):
    """A unit-only script; production always calls a real Foundry deployment."""

    def choose(context, envelope):
        run = calls[0]
        offers = envelope["work"]["input"]["context"]["offers"]
        if not run.get("listed"):
            selected = [tool("list_offers")]
            run["listed"] = True
        elif not run.get("read"):
            selected = [tool("read_offer", offerId=value["id"]) for value in offers]
            run["read"] = True
        elif not run.get("evaluated"):
            selected = [tool("evaluate_offer", offerId=value["id"]) for value in offers]
            run["evaluated"] = True
        else:
            inputs = envelope["work"]["input"]["context"]
            evaluated = [
                evaluate_offer(inputs["order"], value, inputs["rules"], "importer-a") for value in offers
            ]
            feasible = sorted(
                (value for value in evaluated if value["feasible"]),
                key=lambda value: (-decimal(value["marginEUR"]), value["offerId"]),
            )
            missing = [(value["offerId"], field) for value in evaluated for field in value["missing"]]
            if missing and not feasible and not run.get("requested"):
                selected = [
                    tool("request_missing_fact", offerId=identifier, field=field)
                    for identifier, field in missing
                ]
                run["requested"] = True
            else:
                outcome = "Recommended" if feasible else "NeedsFacts" if missing else "NoGo"
                selected = [
                    tool(
                        "conclude",
                        outcome=outcome,
                        selectedOfferId=feasible[0]["offerId"] if feasible else None,
                        rationale="Synthetic unit fixture uses exact deterministic tool results.",
                    )
                ]
        for index, call in enumerate(selected):
            call["id"] += f"-{index}-{envelope['turn']}"
        return {
            "message": {"tool_calls": selected},
            "usage": {"total_tokens": 1},
            "model": "UNIT_ONLY_NOT_AZURE_EVIDENCE",
            "requestId": str(envelope["turn"]),
            "observedAt": "2026-04-01T00:00:00.000Z",
        }

    activities.commercial_model = choose


@pytest.mark.parametrize(
    "name,outcome,offer",
    [
        ("feasible-order", "Recommended", "EG-A"),
        ("competing-feasible-offers", "Recommended", "MA-B"),
        ("missing-critical-freight", "NeedsFacts", None),
        ("capacity-deadline-conflict", "NoGo", None),
        ("all-offers-infeasible", "NoGo", None),
        ("changed-offer", "Recommended", "MA-B"),
        ("hostile-document", "Recommended", "EG-A"),
    ],
)
def test_frozen_commercial_contract_and_recorded_tool_results(harness, name, outcome, offer):
    commercial, result, work = setup(harness, name)
    scripted_model(harness.activities, [{}])
    completed, history = drive(workflows.commercial_case, work, harness.activities)
    assert completed["status"] == outcome
    harness.service.process(next(row for row in harness.store.pending() if row["target"] == "business"))
    run = commercial.snapshot("importer-a", actor())["runs"][0]
    assert run["id"] == result["id"] and run["artifact"]["outcome"] == outcome
    assert run["artifact"]["selectedOfferId"] == offer
    assert all(
        row["call"].name != "commercial_model" or row["result"]["model"] == "UNIT_ONLY_NOT_AZURE_EVIDENCE"
        for row in history
    )
    if name == "feasible-order":
        selected = run["artifact"]["alternatives"][0]
        assert (selected["landedCostEUR"], selected["marginEUR"], selected["requiredFundingEUR"]) == (
            "1015585.00",
            "284415.00",
            "755585.00",
        )
    if name == "missing-critical-freight":
        assert run["artifact"]["alternatives"][0]["landedCostEUR"] is None
        assert run["artifact"]["factRequests"][0]["field"] == "freightEURPerTonne"
    if name == "changed-offer":
        assert run["artifact"]["alternatives"][0]["marginEUR"] == "-165585.00"


def test_zero_budget_stops_before_model_and_cancelled_owner_never_revives(harness):
    commercial, result, work = setup(harness, "exhausted-budget", 0)

    def forbidden(*args):
        pytest.fail("The zero-budget path called the model.")

    harness.activities.commercial_model = forbidden
    assert drive(workflows.commercial_case, work, harness.activities)[0]["status"] == "Capped"
    commercial.cancel("importer-a", result["id"], actor())
    assert harness.store.read("importer-a", f"execution/{work['instanceId']}")["status"] == "Cancelled"
    harness.service.process(next(row for row in harness.store.pending() if row["target"] == "business"))
    assert commercial.snapshot("importer-a", actor())["runs"][0]["status"] == "Cancelled"
    assert commercial.cancel("importer-a", result["id"], actor()) == {"duplicate": True}


def test_rejected_missing_fact_conclusion_is_a_recorded_observation_not_a_false_nogo(harness):
    _, _, work = setup(harness, "missing-critical-freight")
    scripted_model(harness.activities, [{}])
    choose = harness.activities.commercial_model

    def initially_wrong(context, envelope):
        result = choose(context, envelope)
        if envelope["turn"] == 5:
            result["message"]["tool_calls"][0]["function"]["arguments"] = json.dumps(
                {
                    "outcome": "NoGo",
                    "selectedOfferId": None,
                    "rationale": "Unit test deliberately proposes an unsupported no-go.",
                }
            )
        return result

    harness.activities.commercial_model = initially_wrong
    completed, history = drive(workflows.commercial_case, work, harness.activities)
    assert completed["status"] == "NeedsFacts" and completed["turns"] == 6
    rejection = next(
        row["result"]
        for row in history
        if row["call"].name == "commercial_tool" and row["result"]["result"].get("rejected")
    )
    assert rejection["run"]["status"] == "Investigating"
    assert rejection["result"]["code"] == "COMMERCIAL_UNSUPPORTED"
    retained = harness.store.operation("importer-a", f"result/{work['instanceId']}")["body"]
    assert retained["trace"][4]["tools"][0]["result"]["rejected"] is True
    assert retained["artifact"]["selectedOfferId"] is None


def test_human_authority_exact_dependencies_and_stale_admission(harness):
    commercial, result, work = setup(harness)
    scripted_model(harness.activities, [{}])
    drive(workflows.commercial_case, work, harness.activities)
    harness.service.process(next(row for row in harness.store.pending() if row["target"] == "business"))
    run = commercial.snapshot("importer-a", actor())["runs"][0]
    artifact_digest = run["artifact"]["digest"]
    with pytest.raises(DomainError) as error:
        commercial.review("importer-a", result["id"], actor(), artifact_digest, True)
    assert error.value.code == "FORBIDDEN"
    with pytest.raises(DomainError):
        commercial.review("importer-a", result["id"], actor("finance"), artifact_digest, True)
    commercial.review("importer-a", result["id"], actor(), artifact_digest)
    commercial.review("importer-a", result["id"], actor("finance"), artifact_digest, True)
    catalog = commercial.snapshot("importer-a", actor())["catalog"]
    changed = deepcopy(catalog["offers"][0])
    changed["direct"] = "1.28"
    changed["source"]["revision"] += 1
    commercial.revise_offer("importer-a", changed["id"], changed, actor(), catalog["revision"])
    with pytest.raises(DomainError) as error:
        commercial.review("importer-a", result["id"], actor("finance"), artifact_digest, True)
    assert error.value.code == "STALE_COMMERCIAL"
    with pytest.raises(DomainError) as error:
        commercial.start("importer-a", "stale-admission-key", actor(), catalog_revision=catalog["revision"])
    assert error.value.code == "STALE_REVISION"


def test_model_cannot_grant_roles_skip_sources_or_override_scope(harness):
    _, _, work = setup(harness)
    context = work["input"]["context"]
    run = {"listed": False, "readOffers": [], "evaluations": [], "factRequests": []}
    for call in (
        tool("grant_role", role="finance"),
        tool("evaluate_offer", offerId="EG-A"),
        tool("list_offers", scope="importer-b"),
    ):
        with pytest.raises(DomainError):
            execute_tool(context, run, call, "importer-a")
    execute_tool(context, run, tool("list_offers"), "importer-a")
    execute_tool(context, run, tool("read_offer", offerId="EG-A"), "importer-a")
    execute_tool(context, run, tool("evaluate_offer", offerId="EG-A"), "importer-a")
    with pytest.raises(DomainError) as error:
        execute_tool(
            context,
            run,
            tool("conclude", outcome="Recommended", selectedOfferId="EG-A", rationale="skip MA"),
            "importer-a",
        )
    assert error.value.code == "COMMERCIAL_UNINVESTIGATED"


def test_tool_definition_does_not_change_deterministic_financial_contract():
    data = commercial_case("competing-feasible-offers")
    result = evaluate_offer(data["order"], data["offers"][1], PILOT_RULES, "importer-a")
    assert (result["landedCostEUR"], result["marginEUR"], result["requiredFundingEUR"]) == (
        "933585.00",
        "366415.00",
        "673585.00",
    )
    assert result["sourceDigest"] == digest(data["offers"][1])
