import json
import re
from decimal import Decimal
from types import SimpleNamespace

import httpx
import pytest

from carbon_harbor.commercial import CASES
from carbon_harbor.documents import LABELS
from carbon_harbor.domain import DomainError
from carbon_harbor.fixtures import generate
from evaluation import arena

ENDPOINT = "https://unit-foundry.example"


class Credential:
    def get_token(self, *scopes, **kwargs):
        return SimpleNamespace(token="unit-only", expires_on=4_102_444_800)


def completion(message: dict, finish: str = "stop", prompt: int = 1000, cached: int = 0) -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "id": "unit-request",
            "model": "unit-model",
            "choices": [{"finish_reason": finish, "message": {"role": "assistant", **message}}],
            "usage": {
                "prompt_tokens": prompt,
                "completion_tokens": 50,
                "prompt_tokens_details": {"cached_tokens": cached, "cache_write_tokens": 0},
            },
        },
    )


def calls(*entries) -> dict:
    return {
        "content": None,
        "tool_calls": [
            {
                "id": f"unit-{index}-{name}",
                "type": "function",
                "function": {"name": name, "arguments": json.dumps(arguments)},
            }
            for index, (name, arguments) in enumerate(entries)
        ],
    }


def prices() -> dict:
    meter = {"unitOfMeasure": "1M"}
    tokens = {
        model: {
            zone: {
                "input": {**meter, "retailPrice": 1.0},
                "cached": {**meter, "retailPrice": 0.1},
                "output": {**meter, "retailPrice": 4.0},
            }
            for zone in ("Global", "DataZone")
        }
        for model in arena.TOKEN_METERS
    }
    page = {"unitOfMeasure": "1K", "retailPrice": 1.5}
    return {
        "source": arena.RETAIL_API,
        "region": arena.REGION,
        "retrievedAt": "unit",
        "currencies": {currency: {"tokens": tokens, "ocrPage": page} for currency in ("USD", "EUR")},
    }


def test_request_shape_adapter_changes_only_the_parameters_newer_deployments_reject():
    body = {"messages": [], "tools": [], "max_tokens": 4000, "temperature": 0, "parallel_tool_calls": True}
    assert arena.adapt(body, "production") is body
    assert arena.adapt(body, "reasoning-none") == {
        "messages": [],
        "tools": [],
        "parallel_tool_calls": True,
        "max_completion_tokens": 4000,
        "reasoning_effort": "none",
    }
    assert arena.adapt(None, "reasoning-none") is None
    assert arena.adapt({"sourceDigest": "x"}, "reasoning-none") == {"sourceDigest": "x"}
    with pytest.raises(DomainError):
        arena.adapt(body, "creative")


def test_cost_counts_cache_reads_and_writes_separately_and_percentiles_use_nearest_rank():
    rate = {
        "input": Decimal("0.000001"),
        "cached": Decimal("0.0000001"),
        "cacheWrite": Decimal("0.000002"),
        "output": Decimal("0.000004"),
    }
    usage = {
        "prompt_tokens": 1000,
        "completion_tokens": 100,
        "prompt_tokens_details": {"cached_tokens": 200, "cache_write_tokens": 300},
    }
    assert arena.usage_cost(usage, rate) == Decimal("0.00050") + Decimal("0.00002") + Decimal(
        "0.0006"
    ) + Decimal("0.0004")
    assert arena.usage_cost(None, rate) == 0
    assert arena.percentile([3.0, 1.0, 2.0], 0.5) == 2.0
    assert arena.percentile([3.0, 1.0, 2.0], 0.95) == 3.0
    assert arena.percentile([], 0.5) is None


def test_enumeration_baselines_reproduce_the_frozen_oracles(tmp_path):
    for case in CASES:
        if case in arena.CONTROL_CASES:
            continue
        result = arena.commercial_baseline(case)
        assert (result["status"], result["selectedOfferId"]) == arena.COMMERCIAL_ORACLE[case], case
    trial = arena.Trial(tmp_path / "radar")
    _, _, context = arena.radar_context(trial, "arena-unit-radar")
    reference, _, pairs = arena.enumerate_radar(context)
    assert reference == arena.RADAR_REFERENCE and pairs == 17


def test_scripted_model_runs_the_production_workflow_ledger_and_validator(tmp_path):
    sent, sleeps = [], []

    def respond(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        sent.append(body)
        if len(sent) == 1:
            return httpx.Response(429, headers={"retry-after-ms": "5"}, json={"error": {"code": "429"}})
        turn = sum(message["role"] == "assistant" for message in body["messages"]) + 1
        script = {
            1: calls(("list_offers", {})),
            2: calls(("read_offer", {"offerId": "EG-A"}), ("read_offer", {"offerId": "MA-B"})),
            3: calls(("evaluate_offer", {"offerId": "EG-A"}), ("evaluate_offer", {"offerId": "MA-B"})),
            4: calls(
                ("conclude", {"outcome": "Recommended", "selectedOfferId": "EG-A", "rationale": "Cheapest."})
            ),
            5: calls(
                ("conclude", {"outcome": "Recommended", "selectedOfferId": "MA-B", "rationale": "Margin."})
            ),
        }
        return completion(script[turn], "tool_calls", cached=200 if turn > 1 else 0)

    trial = arena.Trial(
        tmp_path / "commercial",
        endpoint=ENDPOINT,
        deployment="unit",
        shape="reasoning-none",
        credential=Credential(),
        transport=httpx.MockTransport(respond),
        sleep=sleeps.append,
    )
    outcome = arena.run_commercial(trial, trial.model, "competing-feasible-offers", "arena-unit-commercial")
    assert (
        outcome["status"] == "Recommended" and outcome["correct"] and not outcome["acceptedWrongConclusion"]
    )
    assert (outcome["rejections"], outcome["rejectionCodes"], outcome["recovered"]) == (
        1,
        ["COMMERCIAL_UNSUPPORTED"],
        True,
    )
    assert outcome["turns"] == 5 and outcome["toolCalls"] == 7
    assert sleeps and sleeps[0] == pytest.approx(0.005)
    assert all("max_tokens" not in body and body["reasoning_effort"] == "none" for body in sent)
    chat = trial.chat_calls()
    assert [call["status"] for call in chat] == [429, 200, 200, 200, 200, 200]
    ledger = trial.store.operations(arena.SCOPE)
    turns = {
        row["id"].rsplit("/", 1)[1]: row for row in ledger["operations"] if "commercial-turn" in row["id"]
    }
    assert len(turns) == 5 and turns["commercial-turn-1"]["attempts"] == 2
    assert {row["id"]: row["used"] for row in ledger["counters"]}["paid-ai-and-document"] == 6
    record = {"priceModel": "gpt-6-luna", "calls": chat}
    assert arena.record_cost(record, prices()) == Decimal("0.00528")


def extraction(lines: list[tuple[str, str]], fabricate: bool) -> dict:
    fields = {}
    for name, label in LABELS.items():
        line = next(
            ((anchor, text) for anchor, text in lines if text.lower().startswith(label.lower() + ":")), None
        )
        fields[name] = {
            "value": line[1].split(":", 1)[1].strip() if line else None,
            "anchor": line[0] if line else None,
        }
    if fabricate and fields["indirect"]["value"] is None:
        fields["indirect"] = dict(fields["precursorIndirect"])
    return {"fields": fields}


def test_holdout_scoring_escalates_a_fabricated_missing_field_without_accepting_it(tmp_path):
    def respond(request: httpx.Request) -> httpx.Response:
        content = json.loads(request.content)["messages"][1]["content"].split("SOURCE:\n", 1)[1]
        lines = re.findall(r"^\[([^\]]+)\] (.*)$", content, re.M)
        return completion({"content": json.dumps(extraction(lines, fabricate=True))})

    out = tmp_path / "arena"
    manifest = generate(out / "fixtures")
    trial = arena.Trial(
        tmp_path / "documents",
        endpoint=ENDPOINT,
        deployment="unit",
        credential=Credential(),
        transport=httpx.MockTransport(respond),
    )
    outcome = arena.run_documents(trial, trial.model, out / "fixtures", manifest)
    rows = {row["variant"]: row for row in outcome["documents"] if row["variant"] != "clean"}
    assert (outcome["cleanAccepted"], outcome["badEscalated"], outcome["acceptedCriticalErrors"]) == (8, 4, 0)
    assert rows["missing"]["code"] == "UNSOURCED_FIELD" and rows["missing"]["missingDetected"] is False
    assert rows["missing"]["wrongValues"] == ["indirect"] and rows["missing"]["wrongAnchors"] == ["indirect"]
    assert rows["hostile"]["code"] == "HOSTILE_DOCUMENT" and not rows["hostile"]["modelCalled"]
    assert (rows["period"]["code"], rows["classification"]["code"]) == ("EVIDENCE_PERIOD", "SOURCE_MISMATCH")
    assert len(trial.chat_calls()) == 11 and outcome["pdfPages"] == 6
    record = {
        "label": "unit",
        "priceModel": "gpt-6-luna",
        "workload": "documents",
        "case": "holdout",
        "trial": 1,
        "directory": str(tmp_path / "a" / "b" / "c" / "d" / "e"),
        "seconds": 1.0,
        "outcome": outcome,
        "error": None,
        "calls": trial.chat_calls(),
    }
    summary = arena.summarize([record], prices())["unit|documents"]
    assert (summary["fieldsCorrect"], summary["fieldsTotal"], summary["missingDetected"]) == (164, 165, 0)
    economics = arena.unit_economics([record], prices())
    measured = next(row for row in economics if row["zone"] == "Global")
    # 11 calls x (1000 input x 1 + 50 output x 4) per million, plus 6 PDF pages at 1.5 per thousand.
    assert measured["USD"]["perAcceptedDocument"] == (Decimal("0.0132") + Decimal("0.009")) / 8
    assert [(row["zone"], row["pricedAs"], row["uncached"], row["estimate"]) for row in economics] == [
        ("Global", "gpt-6-luna", False, False),
        ("DataZone", "gpt-6-luna", False, False),
        ("DataZone", "gpt-6-luna", True, False),
        ("DataZone", "gpt-4.1-mini", False, True),
        ("DataZone", "gpt-4.1-mini", True, True),
    ]
    assert "| unit | documents | 1 |" in arena.markdown(
        arena.summarize([record], prices()), economics, [record], prices()
    )
