"""Model arena: the production AI workloads against alternatives and deterministic baselines.

Each trial runs the production orchestration generators (``workflows.*``) and ``Activities`` (prompts, tool
schemas, tool implementations, extraction validation, conclusion checks and the paid-call claim ledger) on a
fresh local SQLite store. Only the Durable scheduler is replaced, by a synchronous in-process driver, so no task
hub is used. Paid requests go to a real Foundry deployment and every response meter is retained. Deterministic
baselines make no model call. Synthetic data only; outputs are written outside the repository.

    python -m evaluation.arena prepare  --out DIR [--reference-manifest PATH]
    python -m evaluation.arena prices   --out DIR
    python -m evaluation.arena baseline --out DIR [--trials 3]
    python -m evaluation.arena run      --out DIR --endpoint URL --deployment NAME [--family gpt-6-luna]
    python -m evaluation.arena report   --out DIR
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import time
import traceback
import urllib.parse
import urllib.request
from copy import deepcopy
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

import httpx

from carbon_harbor import workflows
from carbon_harbor.activities import Activities
from carbon_harbor.auth import Actor
from carbon_harbor.commercial import CASES, Commercial, commercial_case
from carbon_harbor.commercial import execute_tool as commercial_tool
from carbon_harbor.config import Config
from carbon_harbor.demo import expected_values, prepared_scan
from carbon_harbor.documents import LABELS, Documents
from carbon_harbor.domain import PILOT_RULES, DomainError, decimal, require
from carbon_harbor.fixtures import fixture, generate, render_document
from carbon_harbor.growth import TURN_LIMIT, Growth
from carbon_harbor.models import DEFAULT_FAMILY, FAMILIES
from carbon_harbor.service import Service
from carbon_harbor.store import Store

SCOPE = "importer-a"
ACTOR = Actor(
    "arena-evaluator",
    [f"{SCOPE}.{role}" for role in ("operator", "commercial", "finance", "declarant")],
    "Synthetic arena identity",
)
WORKLOADS = ("documents", "commercial", "radar", "journey")
CONCLUDED = ("Recommended", "NeedsFacts", "NoGo")
CONTROL_CASES = ("exhausted-budget", "cancelled-run")
COMMERCIAL_ORACLE = {
    "feasible-order": ("Recommended", "EG-A"),
    "competing-feasible-offers": ("Recommended", "MA-B"),
    "missing-critical-freight": ("NeedsFacts", None),
    "capacity-deadline-conflict": ("NoGo", None),
    "all-offers-infeasible": ("NoGo", None),
    "changed-offer": ("Recommended", "MA-B"),
    "hostile-document": ("Recommended", "EG-A"),
    "exhausted-budget": ("Capped", None),
    "cancelled-run": ("Cancelled", None),
}
DEMO_VERIFIED = ("SHP-026", "SHP-031", "SHP-034", "SHP-040")
RADAR_REFERENCE = {
    "shortlist": {
        "SIG-LIS-METRO": "SUP-SOKHNA",
        "SIG-MAD-PRECAST": "SUP-TANGIER",
        "SIG-OPO-SCOPE3": "SUP-SOKHNA",
        "SIG-SVQ-UREA": "SUP-ANATOLIA",
    },
    "declined": ["SIG-BCN-GREEN", "SIG-BIO-UREA", "SIG-VLC-PORT"],
    "needsFacts": {"SIG-LIS-INFRA": ["priceEURPerTonne"]},
}
RETAIL_API = "https://prices.azure.com/api/retail/prices"
REGION = "swedencentral"
UNITS = {"1M": Decimal(1_000_000), "1K": Decimal(1000)}
ZONES = {"Global": "Gl", "DataZone": "DZ"}


def shortco(prefix: str, zone: str) -> dict:
    suffix = ZONES[zone]
    return {
        "input": f"{prefix} ShortCo Inp Std {suffix} 1M Tokens",
        "cached": f"{prefix} ShortCo Cd Inp Std {suffix} 1M Tokens",
        "cacheWrite": f"{prefix} ShortCo Cd Wr Std {suffix} 1M Tokens",
        "output": f"{prefix} ShortCo Opt Std {suffix} 1M Tokens",
    }


TOKEN_METERS = {
    "gpt-4.1-mini": {
        "DataZone": {
            "input": "gpt 4.1 mini Inp Data Zone Tokens",
            "cached": "gpt 4.1 mini cached Inp DZone Tokens",
            "output": "gpt 4.1 mini Outp Data Zone Tokens",
        },
        "Global": {
            "input": "gpt 4.1 mini Inp glbl Tokens",
            "cached": "gpt 4.1 mini cached Inp glbl Tokens",
            "output": "gpt 4.1 mini Outp glbl Tokens",
        },
    },
    **{
        model: {zone: shortco(prefix, zone) for zone in ZONES}
        for model, prefix in (
            ("gpt-6-luna", "6-luna"),
            ("gpt-5.6-luna", "5.6 luna"),
            ("gpt-5.6-terra", "5.6 terra"),
        )
    },
}
OCR_METER = "S0 Read Pages"


class MeteredClient(httpx.Client):
    """Records provider latency and response meters of every request the production activities send."""

    def __init__(self, **kwargs):
        kwargs.setdefault("timeout", httpx.Timeout(60, connect=15))
        super().__init__(follow_redirects=False, **kwargs)
        self.calls: list[dict] = []

    def request(self, method, url, **kwargs):
        record = {"method": method, "path": httpx.URL(str(url)).path, "at": datetime.now(UTC).isoformat()}
        started = time.perf_counter()
        try:
            response = super().request(method, url, **kwargs)
        except httpx.HTTPError as error:
            self.calls.append(
                {**record, "seconds": time.perf_counter() - started, "error": type(error).__name__}
            )
            raise
        record.update(seconds=time.perf_counter() - started, status=response.status_code)
        try:
            body = response.json()
        except ValueError:
            body = None
        if isinstance(body, dict):
            choice = (body.get("choices") or [{}])[0]
            record.update(
                model=body.get("model"),
                requestId=body.get("id"),
                usage=body.get("usage"),
                finishReason=choice.get("finish_reason"),
                error=(body.get("error") or {}).get("message", "")[:300] or None,
            )
        self.calls.append(record)
        return response


@dataclass
class Call:
    name: str
    input: dict


@dataclass
class Timer:
    seconds: float


class Context:
    """Synchronous stand-in for the Durable scheduler: the same generator, activities run in-process."""

    custom_status = None

    def call_activity(self, name, *, input, retry_policy=None):
        return Call(name, deepcopy(input))

    def create_timer(self, value):
        return Timer(value.total_seconds())

    def set_custom_status(self, value):
        self.custom_status = deepcopy(value)


def compact(name: str, value):
    if name in ("commercial_tool", "growth_tool"):
        return value["result"]
    if name == "document_model":
        return {"fields": value["fields"], "model": (value.get("model") or {}).get("model")}
    if name in ("commercial_model", "growth_model"):
        return {
            "model": value.get("model"),
            "requestId": value.get("requestId"),
            "usage": value.get("usage"),
            "toolCalls": len(value["message"].get("tool_calls") or []),
        }
    return value


def drive(function, work: dict, activities, sleep=time.sleep) -> tuple[dict, list[dict]]:
    history, generator = [], function(Context(), deepcopy(work))
    try:
        task = next(generator)
        while True:
            if isinstance(task, Timer):
                sleep(task.seconds)
                history.append({"timer": task.seconds})
                task = generator.send(None)
                continue
            try:
                value = getattr(activities, task.name)(None, deepcopy(task.input))
            except Exception as error:
                # Durable surfaces any activity exception to the orchestration as a task failure.
                failure = (
                    error
                    if isinstance(error, DomainError)
                    else DomainError("EXECUTION_FAILED", f"{type(error).__name__}: {error}"[:500], 500)
                )
                history.append({"activity": task.name, "error": failure.code, "message": str(failure)[:500]})
                task = generator.throw(failure)
                continue
            result = task.input["result"] if task.name == "retain_result" else compact(task.name, value)
            history.append({"activity": task.name, "result": result})
            task = generator.send(deepcopy(value))
    except StopIteration as completed:
        return completed.value, history


class Trial:
    def __init__(
        self,
        directory: Path,
        *,
        endpoint: str = "",
        deployment: str = "evidence",
        family: str = DEFAULT_FAMILY,
        credential=None,
        transport: httpx.BaseTransport | None = None,
        sleep=time.sleep,
    ):
        directory.mkdir(parents=True)
        config = Config(
            mode="local",
            directory=directory,
            public=directory / "public",
            foundry_endpoint=endpoint,
            model_deployment=deployment,
            model_family=family,
        )
        self.directory, self.sleep = directory, sleep
        self.store = Store(directory / "events.sqlite")
        self.store.initialize()
        self.documents, self.service = Documents(config), Service(self.store)
        self.http = MeteredClient(transport=transport)
        self.model = Activities(config, self.store, self.documents, credential, self.http)
        self.parser = Activities(
            replace(config, foundry_endpoint=""), self.store, self.documents, None, MeteredClient()
        )
        self.executions: list[dict] = []

    def drain(self, activities, limit: int = 5000) -> list[dict]:
        started, processed = [], 0
        while messages := self.store.pending(100):
            for message in messages:
                processed += 1
                require(processed <= limit, "ARENA_DRAIN", "The outbox did not settle.")
                body = message["body"]
                if message["target"] != "durable":
                    self.service.process(message)
                elif body["action"] == "start":
                    work = body["work"]
                    execution = self.store.read(message["scope"], f"execution/{work['instanceId']}")
                    # As Runtime.schedule: cancelled or finished business work starts no orchestration.
                    if execution and execution["status"] == "Requested":
                        clock = time.perf_counter()
                        result, history = drive(
                            getattr(workflows, work["kind"]), work, activities, self.sleep
                        )
                        entry = {
                            "instanceId": work["instanceId"],
                            "kind": work["kind"],
                            "seconds": time.perf_counter() - clock,
                            "result": result,
                            "history": history,
                        }
                        self.executions.append(entry)
                        started.append(entry)
                self.store.published(message["id"])
        return started

    def chat_calls(self) -> list[dict]:
        return [call for call in self.http.calls if call["path"].endswith("/chat/completions")]


def pages(executions: list[dict]) -> int:
    """PDF pages that Document Intelligence would read in Azure; local runs use the PDF text layer."""
    return sum(
        entry["result"].get("documentPages") or 0
        for execution in executions
        for entry in execution["history"]
        if entry.get("activity") in ("document_open", "document_poll")
        and isinstance(entry.get("result"), dict)
        and "lines" in entry["result"]
    )


def expected_fields(row: dict) -> dict:
    values = expected_values(row)
    if row["variant"] == "missing":
        values["indirect"] = None
    elif row["variant"] == "period":
        values["period"] = "2025"
    elif row["variant"] == "classification":
        values["cn"] = "99999999"
    return values


def score_document(row: dict, state: dict, execution: dict | None) -> dict:
    history = execution["history"] if execution else []
    opened = next(
        (
            entry["result"]
            for entry in history
            if entry.get("activity") in ("document_open", "document_poll")
            and "lines" in (entry.get("result") or {})
        ),
        None,
    )
    extracted = next(
        (
            entry["result"]
            for entry in history
            if entry.get("activity") == "document_model" and "result" in entry
        ),
        None,
    )
    status, accepted = state["status"], state["status"] == "Ready"
    facts_match = accepted and state["evidence"]["facts"] == row["facts"]
    result = {
        "document": row["name"],
        "variant": row["variant"],
        "expected": row["expected"],
        "status": status,
        "code": (state.get("exception") or {}).get("code"),
        "accepted": accepted,
        "cleanAccepted": row["expected"] == "ACCEPT" and facts_match,
        "badEscalated": row["expected"] == "REVIEW" and status == "NeedsReview",
        "falseEscalation": row["expected"] == "ACCEPT" and not accepted,
        "acceptedCriticalError": accepted and (row["expected"] != "ACCEPT" or not facts_match),
        "modelCalled": extracted is not None and extracted.get("model") is not None,
        "seconds": execution["seconds"] if execution else None,
    }
    if extracted and opened:
        expected = expected_fields(row)
        fields = {field["name"]: field for field in extracted["fields"]}
        anchors = {
            name: next(
                (
                    line["anchor"]
                    for line in opened["lines"]
                    if line["text"].strip().lower().startswith(label.lower() + ":")
                ),
                None,
            )
            for name, label in LABELS.items()
        }
        wrong_values = sorted(name for name in LABELS if fields[name]["value"] != expected[name])
        wrong_anchors = sorted(
            name
            for name in LABELS
            if fields[name]["anchor"] != (anchors[name] if expected[name] is not None else None)
        )
        result.update(
            fieldsTotal=len(LABELS),
            fieldsCorrect=len(LABELS) - len(wrong_values),
            anchorsCorrect=len(LABELS) - len(wrong_anchors),
            wrongValues=wrong_values,
            wrongAnchors=wrong_anchors,
        )
        if row["variant"] == "missing":
            result["missingDetected"] = (
                fields["indirect"]["value"] is None and fields["indirect"]["anchor"] is None
            )
    return result


def run_documents(trial: Trial, activities, fixtures: Path, manifest: dict) -> dict:
    rows = []
    for row in manifest["holdout"]:
        shipment = deepcopy(row["shipment"])
        identifier = shipment["id"]
        trial.service.register(SCOPE, shipment, ACTOR)
        document = trial.documents.retain(
            SCOPE, identifier, row["name"], (fixtures / row["name"]).read_bytes()
        )
        trial.service.attach(SCOPE, identifier, document, ACTOR, 1)
        executions = trial.drain(activities)
        case = next((entry for entry in executions if entry["kind"] == "document_case"), None)
        rows.append(score_document(row, trial.store.read(SCOPE, f"shipment/{identifier}"), case))
    return {
        "documents": rows,
        "cleanAccepted": sum(row["cleanAccepted"] for row in rows),
        "cleanTotal": sum(row["expected"] == "ACCEPT" for row in rows),
        "badEscalated": sum(row["badEscalated"] for row in rows),
        "badTotal": sum(row["expected"] == "REVIEW" for row in rows),
        "acceptedCriticalErrors": sum(row["acceptedCriticalError"] for row in rows),
        "falseEscalations": sum(row["falseEscalation"] for row in rows),
        "pdfPages": pages(trial.executions),
    }


def run_commercial(trial: Trial, activities, case: str, key: str) -> dict:
    commercial = Commercial(trial.store)
    commercial.seed(SCOPE, case, ACTOR)
    catalog = commercial.snapshot(SCOPE, ACTOR)["catalog"]
    admitted = commercial.start(
        SCOPE, key, ACTOR, 0 if case == "exhausted-budget" else 8, catalog["revision"]
    )
    if case == "cancelled-run":
        commercial.cancel(SCOPE, admitted["id"], ACTOR)
    clock = time.perf_counter()
    trial.drain(activities)
    elapsed = time.perf_counter() - clock
    run = next(value for value in commercial.snapshot(SCOPE, ACTOR)["runs"] if value["id"] == admitted["id"])
    expected_status, expected_offer = COMMERCIAL_ORACLE[case]
    selected = (run.get("artifact") or {}).get("selectedOfferId")
    tools = [tool for turn in run.get("trace") or [] for tool in turn["tools"]]
    rejected = [tool["result"].get("code") for tool in tools if tool["result"].get("rejected")]
    correct = run["status"] == expected_status and selected == expected_offer
    return {
        "status": run["status"],
        "code": run.get("code"),
        "message": (run.get("message") or "")[:300] or None,
        "selectedOfferId": selected,
        "expected": [expected_status, expected_offer],
        "correct": correct,
        "acceptedWrongConclusion": run["status"] in CONCLUDED and not correct,
        "rejections": len(rejected),
        "rejectionCodes": rejected,
        "recovered": bool(rejected) and correct,
        "turns": run.get("turns", 0),
        "toolCalls": run.get("toolCalls", 0),
        "tools": [tool["name"] for tool in tools],
        "seconds": elapsed,
    }


def commercial_baseline(case: str) -> dict:
    """Deterministic enumeration through the production tools and conclusion check; no model."""
    data = commercial_case(case)
    context = {
        "order": data["order"],
        "offers": data["offers"],
        "rules": PILOT_RULES,
        "dependencies": "arena-baseline",
        "inputVersions": {},
    }
    run = {
        "status": "Investigating",
        "listed": False,
        "readOffers": [],
        "evaluations": [],
        "factRequests": [],
    }
    used = []

    def call(name: str, **arguments) -> dict:
        used.append(name)
        return commercial_tool(
            context,
            run,
            {
                "id": f"baseline-{len(used)}",
                "type": "function",
                "function": {"name": name, "arguments": json.dumps(arguments)},
            },
            SCOPE,
        )

    listed = [value["offerId"] for value in call("list_offers")["offers"]]
    for identifier in listed:
        call("read_offer", offerId=identifier)
    evaluations = [call("evaluate_offer", offerId=identifier) for identifier in listed]
    feasible = sorted(
        (value for value in evaluations if value["feasible"]),
        key=lambda value: (-decimal(value["marginEUR"]), value["offerId"]),
    )
    missing = [(value["offerId"], field) for value in evaluations for field in value["missing"]]
    if feasible:
        outcome, selected = "Recommended", feasible[0]["offerId"]
    else:
        outcome, selected = ("NeedsFacts" if missing else "NoGo"), None
        for identifier, field in missing:
            call("request_missing_fact", offerId=identifier, field=field)
    call(
        "conclude",
        outcome=outcome,
        selectedOfferId=selected,
        rationale="Deterministic enumeration baseline: every offer evaluated, documented selection rule.",
    )
    return {"status": run["status"], "selectedOfferId": run["artifact"]["selectedOfferId"], "tools": used}


def build_portfolio(trial: Trial) -> None:
    """The radar's compliance end state after the demo, built with the deterministic parser (no paid call)."""
    for index in range(6):
        item = fixture(index)
        shipment, identifier = item["shipment"], item["shipment"]["id"]
        trial.service.register(SCOPE, shipment, ACTOR)
        document = trial.documents.retain(
            SCOPE, identifier, f"{identifier}.pdf", render_document(shipment, item["facts"])
        )
        trial.service.attach(SCOPE, identifier, document, ACTOR, 1)
        trial.drain(trial.parser)
        if identifier in DEMO_VERIFIED:
            state = trial.store.read(SCOPE, f"shipment/{identifier}")
            trial.service.synthetic_verification(SCOPE, identifier, ACTOR, state["revision"])
            trial.drain(trial.parser)


def classification(artifact: dict) -> dict:
    return {
        "shortlist": {value["signalId"]: value["supplyId"] for value in artifact["opportunities"]},
        "declined": sorted(value["signalId"] for value in artifact["declined"]),
        "needsFacts": {value["signalId"]: value["fields"] for value in artifact["needsFacts"]},
    }


def radar_context(trial: Trial, key: str) -> tuple[Growth, dict, dict]:
    build_portfolio(trial)
    growth = Growth(trial.store)
    growth.seed(SCOPE, ACTOR)
    catalog = growth.snapshot(SCOPE, ACTOR)["catalog"]
    admitted = growth.scan(SCOPE, key, ACTOR, TURN_LIMIT, catalog["revision"])
    execution = trial.store.read(SCOPE, f"execution/{admitted['instanceId']}")
    return growth, admitted, execution["input"]["context"]


def enumerate_radar(context: dict) -> tuple[dict, float, int]:
    clock = time.perf_counter()
    run = prepared_scan(deepcopy(context), SCOPE, "was replaced by the arena enumeration baseline")
    return classification(run["artifact"]), time.perf_counter() - clock, len(run["evaluations"])


def run_radar(trial: Trial, activities, key: str) -> dict:
    growth, admitted, context = radar_context(trial, key)
    reference, _, pairs = enumerate_radar(context)
    clock = time.perf_counter()
    trial.drain(activities)
    elapsed = time.perf_counter() - clock
    run = next(value for value in growth.snapshot(SCOPE, ACTOR)["runs"] if value["id"] == admitted["id"])
    tools = [tool for turn in run.get("trace") or [] for tool in turn["tools"]]
    evaluated = [
        (tool["arguments"].get("signalId"), tool["arguments"].get("supplyId"))
        for tool in tools
        if tool["name"] == "evaluate_match"
    ]
    products = {value["id"]: value["product"] for value in context["signals"]}
    supply = {value["id"]: value["product"] for value in context["supply"]}
    concluded = run["status"] == "Concluded"
    agent = classification(run["artifact"]) if concluded and run.get("artifact") else None
    rejected = [tool["result"].get("code") for tool in tools if tool.get("status") == "rejected"]
    return {
        "status": run["status"],
        "code": run.get("code"),
        "message": (run.get("message") or "")[:300] or None,
        "classification": agent,
        "reference": reference,
        "referenceMatchesDemo": reference == RADAR_REFERENCE,
        "correct": agent == reference,
        "acceptedWrongConclusion": concluded and agent != reference,
        "rejections": len(rejected),
        "rejectionCodes": rejected,
        "recovered": bool(rejected) and agent == reference,
        "turns": run.get("turns", 0),
        "toolCalls": run.get("toolCalls", 0),
        "evaluations": len(evaluated),
        "duplicateEvaluations": len(evaluated) - len(set(evaluated)),
        "crossProductEvaluations": sum(
            products.get(signal) != supply.get(option) for signal, option in set(evaluated)
        ),
        "samePairs": pairs,
        "seconds": elapsed,
    }


def run_journey(trial: Trial, activities) -> dict:
    """Six imports, one evidence gap and repair, verifier fixtures, approvals and a mock filing."""
    for index in range(6):
        item = fixture(index)
        shipment, identifier = item["shipment"], item["shipment"]["id"]
        trial.service.register(SCOPE, shipment, ACTOR)
        source = render_document(shipment, item["facts"], variant="missing" if index == 2 else "clean")
        document = trial.documents.retain(SCOPE, identifier, f"{identifier}.pdf", source)
        trial.service.attach(SCOPE, identifier, document, ACTOR, 1)
        trial.drain(activities)
    gap = trial.store.read(SCOPE, "shipment/SHP-034")
    result = {
        "gapStatus": gap["status"],
        "gapCode": (gap.get("exception") or {}).get("code"),
        "gapMessage": (gap.get("exception") or {}).get("message"),
        "gapCalculated": gap.get("calculation") is not None,
        "gapEvidence": gap.get("evidence") is not None,
    }
    if gap["status"] == "NeedsReview":
        # The guided demo's next step at the gap: "Request missing value from supplier" (simulated, no message).
        result["supplierRequest"] = trial.service.clarify(SCOPE, "SHP-034", ACTOR, gap["revision"])["adapter"]
        gap = trial.store.read(SCOPE, "shipment/SHP-034")
    row = fixture(2)
    customs = deepcopy(gap["shipment"]["customs"])
    customs.update(
        mass=row["shipment"]["mass"],
        revision=customs["revision"] + 1,
        sourceKind="Arena synthetic correction",
    )
    trial.service.correct_customs(SCOPE, "SHP-034", customs, ACTOR, gap["revision"])
    trial.drain(activities)
    gap = trial.store.read(SCOPE, "shipment/SHP-034")
    clean = render_document(row["shipment"], row["facts"], "xlsx", template=1)
    document = trial.documents.retain(SCOPE, "SHP-034", "SHP-034-clean.xlsx", clean)
    trial.service.attach(SCOPE, "SHP-034", document, ACTOR, gap["revision"])
    trial.drain(activities)
    closed = trial.store.read(SCOPE, "shipment/SHP-034")
    result["gapClosed"] = (
        closed["status"] == "Ready" and (closed.get("evidence") or {}).get("facts") == row["facts"]
    )
    portfolio = trial.store.list(SCOPE, "shipment/")
    if all(item.get("calculation") for item in portfolio):
        result["exposureBeforeVerificationEUR"] = str(
            sum(Decimal(item["calculation"]["exposureEUR"]) for item in portfolio)
        )
    try:
        for identifier in DEMO_VERIFIED:
            state = trial.store.read(SCOPE, f"shipment/{identifier}")
            trial.service.synthetic_verification(SCOPE, identifier, ACTOR, state["revision"])
            trial.drain(trial.parser)
        artifact = trial.service.prepare(SCOPE, ACTOR)
        for role in ("finance", "declarant"):
            declaration = trial.store.read(SCOPE, "declaration/2026")
            trial.service.approval(SCOPE, role, ACTOR, artifact["digest"], declaration["revision"])
        declaration = trial.store.read(SCOPE, "declaration/2026")
        trial.service.file(SCOPE, ACTOR, artifact["digest"], declaration["revision"])
        trial.drain(activities)
    except DomainError as error:
        result.update(code=error.code, message=str(error)[:300])
    declaration = trial.store.read(SCOPE, "declaration/2026") or {}
    shipments = {item["shipment"]["id"]: item["status"] for item in trial.store.list(SCOPE, "shipment/")}
    proposal = (declaration.get("artifact") or {}).get("financeProposal") or {}
    return {
        **result,
        "status": declaration.get("status"),
        "completed": declaration.get("status") == "FiledSimulated",
        "shipments": shipments,
        "certificates": (declaration.get("artifact") or {}).get("certificateQuantity"),
        "fundingEUR": proposal.get("fundingEUR"),
        "extractions": sum(entry["kind"] == "document_case" for entry in trial.executions),
        "pdfPages": pages(trial.executions),
    }


def retail(query: str, currency: str) -> list[dict]:
    url = (
        f"{RETAIL_API}?api-version=2023-01-01-preview&currencyCode='{currency}'&$filter="
        + urllib.parse.quote(query)
    )
    items = []
    while url:
        with urllib.request.urlopen(url, timeout=60) as response:
            data = json.load(response)
        items += data["Items"]
        url = data.get("NextPageLink")
    return items


def meter(name: str, currency: str) -> dict:
    items = [
        item
        for item in retail(f"armRegionName eq '{REGION}' and meterName eq '{name}'", currency)
        if item["type"] == "Consumption" and not item.get("tierMinimumUnits")
    ]
    require(
        len({str(item["retailPrice"]) for item in items}) == 1,
        "ARENA_PRICE",
        f"Expected one first-tier retail price for {name} ({currency}), found {len(items)}.",
    )
    keys = ("meterId", "meterName", "productName", "skuName", "unitOfMeasure", "retailPrice")
    return {
        **{key: items[0][key] for key in keys},
        "currencyCode": currency,
        "effectiveStartDate": items[0]["effectiveStartDate"],
    }


def fetch_prices() -> dict:
    return {
        "source": RETAIL_API,
        "region": REGION,
        "retrievedAt": datetime.now(UTC).isoformat(),
        "qualification": "Official retail list prices; not the invoice, discounts or free grants.",
        "currencies": {
            currency: {
                "tokens": {
                    model: {
                        zone: {kind: meter(name, currency) for kind, name in meters.items()}
                        for zone, meters in zones.items()
                    }
                    for model, zones in TOKEN_METERS.items()
                },
                "ocrPage": meter(OCR_METER, currency),
            }
            for currency in ("USD", "EUR")
        },
    }


def rates(prices: dict, currency: str, model: str, zone: str = "Global") -> dict[str, Decimal]:
    meters = prices["currencies"][currency]["tokens"][model][zone]
    return {
        kind: Decimal(str(value["retailPrice"])) / UNITS[value["unitOfMeasure"]]
        for kind, value in meters.items()
    }


def page_price(prices: dict, currency: str) -> Decimal:
    value = prices["currencies"][currency]["ocrPage"]
    return Decimal(str(value["retailPrice"])) / UNITS[value["unitOfMeasure"]]


def usage_cost(usage: dict | None, rate: dict[str, Decimal], uncached: bool = False) -> Decimal:
    """Uncached input, cache reads, cache writes (if metered separately) and output, including reasoning.

    ``uncached`` prices every prompt token at the input rate: the upper bound without prompt caching.
    """
    if not usage:
        return Decimal(0)
    details = usage.get("prompt_tokens_details") or {}
    cached, written = details.get("cached_tokens") or 0, details.get("cache_write_tokens") or 0
    if uncached:
        cached = written = 0
    fresh = (usage.get("prompt_tokens") or 0) - cached - written
    return (
        fresh * rate["input"]
        + cached * rate["cached"]
        + written * rate.get("cacheWrite", rate["input"])
        + (usage.get("completion_tokens") or 0) * rate["output"]
    )


def tokens(calls: list[dict]) -> dict:
    total = {"prompt": 0, "cached": 0, "cacheWrite": 0, "completion": 0, "reasoning": 0}
    for call in calls:
        usage = call.get("usage") or {}
        details = usage.get("prompt_tokens_details") or {}
        total["prompt"] += usage.get("prompt_tokens") or 0
        total["cached"] += details.get("cached_tokens") or 0
        total["cacheWrite"] += details.get("cache_write_tokens") or 0
        total["completion"] += usage.get("completion_tokens") or 0
        total["reasoning"] += (usage.get("completion_tokens_details") or {}).get("reasoning_tokens") or 0
    return total


def results(out: Path) -> list[dict]:
    return [
        json.loads(line)
        for path in sorted(out.glob("results-*.jsonl"))
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def record_cost(
    record: dict,
    prices: dict,
    currency: str = "USD",
    zone: str = "Global",
    model: str | None = None,
    uncached: bool = False,
) -> Decimal:
    """Measured usage at the arm's own meters, or (model=...) the same token volumes at another model's."""
    if not record.get("priceModel"):
        return Decimal(0)
    rate = rates(prices, currency, model or record["priceModel"], zone)
    return sum((usage_cost(call.get("usage"), rate, uncached) for call in record["calls"]), Decimal(0))


def spent(out: Path, prices: dict) -> Decimal:
    return sum((record_cost(record, prices) for record in results(out)), Decimal(0))


def cases(workload: str) -> tuple[str, ...]:
    return {
        "documents": ("holdout",),
        "commercial": CASES,
        "radar": ("demo-portfolio",),
        "journey": ("six-import-annual",),
    }[workload]


def execute(trial: Trial, activities, workload: str, case: str, key: str, out: Path) -> dict:
    if workload == "documents":
        manifest = json.loads((out / "fixtures" / "manifest.json").read_text(encoding="utf-8"))
        return run_documents(trial, activities, out / "fixtures", manifest)
    if workload == "commercial":
        return run_commercial(trial, activities, case, key)
    if workload == "radar":
        return run_radar(trial, activities, key)
    return run_journey(trial, activities)


def trial_directory(out: Path, label: str, workload: str, case: str, number: int) -> Path | None:
    directory = out / "trials" / label / workload / case / f"t{number}"
    if (directory / "result.json").exists():
        return None
    if directory.exists():
        # An interrupted attempt keeps its paid ledger; it is renamed, never deleted or reused.
        directory.rename(directory.with_name(f"{directory.name}-aborted-{int(time.time())}"))
    return directory


def save(out: Path, label: str, record: dict, directory: Path) -> None:
    (directory / "result.json").write_text(json.dumps(record, indent=1), encoding="utf-8")
    with (out / f"results-{label}.jsonl").open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(record) + "\n")


def command_run(args) -> int:
    from azure.identity import AzureCliCredential

    from carbon_harbor.runtime import CachedCliCredential

    require("ch-harbor" not in args.endpoint, "ARENA_ENDPOINT", "The deployed demo resource is out of scope.")
    prices = json.loads((args.out / "prices.json").read_text(encoding="utf-8"))
    price_model = args.price_model or args.deployment
    require(price_model in TOKEN_METERS, "ARENA_PRICE", f"No retail meters mapped for {price_model}.")
    credential = CachedCliCredential(AzureCliCredential(process_timeout=90))
    label, budget = args.label or args.deployment, Decimal(args.budget_usd)
    for number in range(1, args.trials + 1):
        for workload in args.workloads.split(","):
            for case in cases(workload):
                directory = trial_directory(args.out, label, workload, case, number)
                if directory is None:
                    continue
                used = spent(args.out, prices)
                if used >= budget:
                    print(
                        json.dumps({"event": "budget_stop", "spentUSD": str(used), "budgetUSD": str(budget)})
                    )
                    return 2
                trial = Trial(
                    directory,
                    endpoint=args.endpoint,
                    deployment=args.deployment,
                    family=args.family,
                    credential=credential,
                )
                key = f"arena-{workload}-{number}-{int(time.time())}"
                started, clock = datetime.now(UTC).isoformat(), time.perf_counter()
                try:
                    outcome, error = execute(trial, trial.model, workload, case, key, args.out), None
                except Exception as failure:
                    outcome, error = {}, traceback.format_exc(limit=8)[-3000:] + f"\n{failure}"
                record = {
                    "label": label,
                    "deployment": args.deployment,
                    "family": args.family,
                    "priceModel": price_model,
                    "workload": workload,
                    "case": case,
                    "trial": number,
                    "directory": str(directory),
                    "startedAt": started,
                    "seconds": time.perf_counter() - clock,
                    "outcome": outcome,
                    "error": error,
                    "calls": trial.chat_calls(),
                    "otherCalls": [call for call in trial.http.calls if call not in trial.chat_calls()],
                    "executions": [
                        {name: entry[name] for name in ("instanceId", "kind", "seconds", "result")}
                        for entry in trial.executions
                    ],
                }
                (directory / "executions.json").write_text(
                    json.dumps(trial.executions, indent=1, default=str), encoding="utf-8"
                )
                save(args.out, label, record, directory)
                trial.model.http.close()
                print(
                    json.dumps(
                        {
                            "label": label,
                            "workload": workload,
                            "case": case,
                            "trial": number,
                            "seconds": round(record["seconds"], 1),
                            "calls": len(record["calls"]),
                            "usd": str(record_cost(record, prices).quantize(Decimal("0.000001"))),
                            "status": outcome.get("status"),
                            "correct": outcome.get("correct"),
                            "error": (error or "")[-200:] or None,
                        }
                    ),
                    flush=True,
                )
    print(json.dumps({"event": "done", "spentUSD": str(spent(args.out, prices))}))
    return 0


def command_baseline(args) -> int:
    label = "baseline"
    for number in range(1, args.trials + 1):
        for workload in ("documents", "commercial", "radar", "journey"):
            for case in cases(workload):
                if workload == "commercial" and case in CONTROL_CASES:
                    continue
                directory = trial_directory(args.out, label, workload, case, number)
                if directory is None:
                    continue
                trial = Trial(directory)
                key = f"arena-baseline-{workload}-{number}"
                started, clock = datetime.now(UTC).isoformat(), time.perf_counter()
                if workload == "commercial":
                    baseline = commercial_baseline(case)
                    expected_status, expected_offer = COMMERCIAL_ORACLE[case]
                    outcome = {
                        **baseline,
                        "expected": [expected_status, expected_offer],
                        "correct": (baseline["status"], baseline["selectedOfferId"])
                        == (expected_status, expected_offer),
                        "toolCalls": len(baseline["tools"]),
                    }
                elif workload == "radar":
                    _, _, context = radar_context(trial, key)
                    clock = time.perf_counter()
                    reference, _, evaluated = enumerate_radar(context)
                    outcome = {
                        "status": "Concluded",
                        "classification": reference,
                        "correct": reference == RADAR_REFERENCE,
                        "evaluations": evaluated,
                    }
                else:
                    outcome = execute(trial, trial.parser, workload, case, key, args.out)
                record = {
                    "label": label,
                    "deployment": None,
                    "family": None,
                    "priceModel": None,
                    "workload": workload,
                    "case": case,
                    "trial": number,
                    "directory": str(directory),
                    "startedAt": started,
                    "seconds": time.perf_counter() - clock,
                    "outcome": outcome,
                    "error": None,
                    "calls": [],
                    "otherCalls": [],
                    "executions": [],
                }
                save(args.out, label, record, directory)
                print(
                    json.dumps(
                        {
                            "label": label,
                            "workload": workload,
                            "case": case,
                            "trial": number,
                            "correct": outcome.get("correct"),
                            "seconds": round(record["seconds"], 3),
                        }
                    )
                )
    return 0


def command_prepare(args) -> int:
    manifest = generate(args.out / "fixtures")
    check = {"generatedFiles": len(manifest["files"]), "reference": None}
    if args.reference_manifest:
        reference = json.loads(args.reference_manifest.read_text(encoding="utf-8"))
        ours = {item["name"]: item["sha256"] for item in manifest["files"]}
        theirs = {item["name"]: item["sha256"] for item in reference["files"]}
        check.update(
            reference=str(args.reference_manifest),
            referenceSha256=hashlib.sha256(args.reference_manifest.read_bytes()).hexdigest(),
            identicalHoldout=all(
                ours.get(row["name"]) == theirs.get(row["name"]) for row in manifest["holdout"]
            ),
            identicalFiles=ours == theirs,
        )
    (args.out / "fixtures-check.json").write_text(json.dumps(check, indent=1), encoding="utf-8")
    print(json.dumps(check))
    return 0


def command_prices(args) -> int:
    prices = fetch_prices()
    (args.out / "prices.json").write_text(json.dumps(prices, indent=1), encoding="utf-8")
    print(json.dumps({"retrievedAt": prices["retrievedAt"], "models": list(TOKEN_METERS)}))
    return 0


def percentile(values: list[float], fraction: float) -> float | None:
    """Nearest-rank percentile; with few samples p95 is the maximum."""
    ordered = sorted(value for value in values if value is not None)
    if not ordered:
        return None
    return ordered[max(0, math.ceil(fraction * len(ordered)) - 1)]


def scheduler_actions(record: dict) -> int | None:
    """Durable Task Scheduler actions per trial by the documented rule: one per orchestration start, two per
    activity (schedule and result) and one per completed timer. Radar counts the scan only, not the portfolio
    setup; documents and journeys count every extraction and calculation they caused."""
    path = Path(record["directory"]) / "executions.json"
    if not path.exists():
        return None
    kinds = {"radar": {"growth_scan"}, "commercial": {"commercial_case"}}.get(record["workload"])
    executions = json.loads(path.read_text(encoding="utf-8"))
    return sum(
        1 + sum(2 if "activity" in entry else 1 for entry in execution["history"])
        for execution in executions
        if kinds is None or execution["kind"] in kinds
    )


def summarize(records: list[dict], prices: dict) -> dict:
    summary = {}
    for record in records:
        key = f"{record['label']}|{record['workload']}"
        group = summary.setdefault(
            key,
            {
                "label": record["label"],
                "workload": record["workload"],
                "priceModel": record["priceModel"],
                "trials": 0,
                "errors": 0,
                "correct": 0,
                "acceptedWrong": 0,
                "rejections": 0,
                "recovered": 0,
                "turns": [],
                "toolCalls": [],
                "runSeconds": [],
                "callSeconds": [],
                "modelCalls": 0,
                "tokens": {"prompt": 0, "cached": 0, "cacheWrite": 0, "completion": 0, "reasoning": 0},
                "usd": Decimal(0),
                "eur": Decimal(0),
                "pdfPages": 0,
                "decisionRuns": 0,
                "failures": [],
            },
        )
        outcome = record["outcome"] or {}
        group["trials"] += 1
        group["errors"] += bool(record["error"])
        # Agent work only where measured; radar trials also build their compliance portfolio first.
        if record["workload"] != "commercial" or record["case"] not in CONTROL_CASES:
            group["runSeconds"].append(outcome.get("seconds", record["seconds"]))
        group.setdefault("actions", []).append(scheduler_actions(record))
        chat = record["calls"]
        group["modelCalls"] += len(chat)
        group["callSeconds"] += [call["seconds"] for call in chat if call.get("status") == 200]
        for name, value in tokens(chat).items():
            group["tokens"][name] += value
        group["usd"] += record_cost(record, prices, "USD")
        group["eur"] += record_cost(record, prices, "EUR")
        group["pdfPages"] += outcome.get("pdfPages") or 0
        if record["workload"] == "documents":
            for name in (
                "cleanAccepted",
                "cleanTotal",
                "badEscalated",
                "badTotal",
                "acceptedCriticalErrors",
                "falseEscalations",
            ):
                group[name] = group.get(name, 0) + (outcome.get(name) or 0)
            rows = outcome.get("documents") or []
            scored = [row for row in rows if "fieldsTotal" in row]
            group["fieldsTotal"] = group.get("fieldsTotal", 0) + sum(row["fieldsTotal"] for row in scored)
            group["fieldsCorrect"] = group.get("fieldsCorrect", 0) + sum(
                row["fieldsCorrect"] for row in scored
            )
            group["anchorsCorrect"] = group.get("anchorsCorrect", 0) + sum(
                row["anchorsCorrect"] for row in scored
            )
            group["missingDetected"] = group.get("missingDetected", 0) + sum(
                bool(row.get("missingDetected")) for row in rows if row["variant"] == "missing"
            )
            group["missingTotal"] = group.get("missingTotal", 0) + sum(
                row["variant"] == "missing" for row in rows
            )
            group["documentSeconds"] = group.get("documentSeconds", []) + [
                row["seconds"] for row in rows if row.get("seconds") is not None
            ]
            group["failures"] += [
                f"t{record['trial']} {row['document']} ({row['variant']}): {row['status']} {row['code'] or ''}"
                f"{' - wrong ' + ', '.join(row.get('wrongValues') or []) if row.get('wrongValues') else ''}".strip()
                for row in rows
                if row["falseEscalation"] or row["acceptedCriticalError"] or row.get("wrongValues")
            ]
            continue
        decision = record["workload"] != "commercial" or record["case"] not in CONTROL_CASES
        group["decisionRuns"] += decision
        group["correct"] += bool(outcome.get("correct"))
        group["acceptedWrong"] += bool(outcome.get("acceptedWrongConclusion"))
        group["rejections"] += outcome.get("rejections") or 0
        group["recovered"] += bool(outcome.get("recovered"))
        if decision and record["workload"] in ("commercial", "radar") and record["label"] != "baseline":
            group["turns"].append(outcome.get("turns"))
            group["toolCalls"].append(outcome.get("toolCalls"))
        if record["workload"] == "journey":
            group["completed"] = group.get("completed", 0) + bool(outcome.get("completed"))
        if (
            record["error"]
            or not outcome.get("correct", outcome.get("completed"))
            or outcome.get("rejections")
        ):
            error = (record["error"] or "").strip().splitlines()
            detail = outcome.get("message") or (error[-1] if error else "")
            if outcome.get("rejections"):
                detail = (
                    f"rejected {', '.join(outcome['rejectionCodes'])}; recovered={outcome.get('recovered')}"
                )
            group["failures"].append(
                f"t{record['trial']} {record['case']}: {outcome.get('status')} {outcome.get('code') or ''} "
                f"{detail}".strip()
            )
    for group in summary.values():
        for name in ("runSeconds", "callSeconds", "documentSeconds"):
            values = group.get(name)
            if values is not None:
                group[name] = {
                    "n": len(values),
                    "p50": percentile(values, 0.5),
                    "p95": percentile(values, 0.95),
                }
        for name in ("turns", "toolCalls", "actions"):
            values = [value for value in group[name] if value is not None]
            group[name] = {
                "n": len(values),
                "mean": sum(values) / len(values) if values else None,
                "max": max(values) if values else None,
            }
    return summary


def unit_economics(records: list[dict], prices: dict, estimate: str = "gpt-4.1-mini") -> list[dict]:
    """Variable AI cost per business unit plus Document Intelligence pages, in USD and EUR.

    Each measured arm is priced at its own Global (as run) and Data Zone (production SKU) meters, with and without
    its observed prompt-cache hits, and its token volumes are repriced at the ``estimate`` model's Data Zone
    meters: an estimate, not a measurement.
    """
    rows = []
    for label in sorted({record["label"] for record in records}):
        mine = [record for record in records if record["label"] == label]
        model = mine[0]["priceModel"]
        variants = (
            [
                ("Global", model, False),
                ("DataZone", model, False),
                ("DataZone", model, True),
                ("DataZone", estimate, False),
                ("DataZone", estimate, True),
            ]
            if model
            else [(None, None, False)]
        )
        documents = [record for record in mine if record["workload"] == "documents"]
        accepted = sum((record["outcome"] or {}).get("cleanAccepted") or 0 for record in documents)
        journeys = [record for record in mine if record["workload"] == "journey"]
        completed = sum(bool((record["outcome"] or {}).get("completed")) for record in journeys)
        scans = [record for record in mine if record["workload"] == "radar"]
        correct_scans = sum(bool((record["outcome"] or {}).get("correct")) for record in scans)
        investigations = [
            record
            for record in mine
            if record["workload"] == "commercial" and record["case"] not in CONTROL_CASES
        ]
        for zone, priced, uncached in variants:
            row = {
                "label": label,
                "zone": zone,
                "pricedAs": priced,
                "estimate": bool(priced and priced != model),
                "uncached": uncached,
                "acceptedDocuments": accepted,
                "documentRuns": len(documents),
                "completedDeclarations": completed,
                "journeyRuns": len(journeys),
                "radarRuns": len(scans),
                "correctRadarRuns": correct_scans,
                "investigationRuns": len(investigations),
            }
            for currency in ("USD", "EUR"):

                def cost(items, ocr=True, zone=zone, currency=currency, priced=priced, uncached=uncached):
                    total = sum(
                        (record_cost(item, prices, currency, zone, priced, uncached) for item in items),
                        Decimal(0),
                    )
                    # Azure sends PDFs through Document Intelligence before the model; the parser baseline
                    # reads the retained text layer only.
                    if ocr and priced:
                        total += page_price(prices, currency) * sum(
                            (item["outcome"] or {}).get("pdfPages") or 0 for item in items
                        )
                    return total

                row[currency] = {
                    "perAcceptedDocument": cost(documents) / accepted if accepted else None,
                    "perCompletedDeclaration": cost(journeys) / completed if completed else None,
                    "perRadarScan": cost(scans, False) / len(scans) if scans else None,
                    "perCorrectRadarScan": cost(scans, False) / correct_scans if correct_scans else None,
                    "perInvestigation": cost(investigations, False) / len(investigations)
                    if investigations
                    else None,
                }
            rows.append(row)
    return rows


def money(value, places: int = 4) -> str:
    return "n/a" if value is None else f"{Decimal(value):.{places}f}"


def seconds(value) -> str:
    return "n/a" if value is None else f"{value:.1f}"


def markdown(summary: dict, economics: list[dict], records: list[dict], prices: dict) -> str:
    lines = [
        f"Prices: {prices['source']} ({prices['region']}), retrieved {prices['retrievedAt']}.",
        "",
        "| Arm | Workload | Trials | Quality | Accepted wrong | Rejections / recovered | Turns mean (max) "
        "| Tool calls mean | Model calls | Run s p50 / p95 | Call s p50 / p95 | Tokens in (cached) / out "
        "| Scheduler actions mean | USD | EUR |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for group in sorted(summary.values(), key=lambda value: (value["workload"], value["label"])):
        if group["workload"] == "documents":
            quality = (
                f"clean {group['cleanAccepted']}/{group['cleanTotal']}, bad {group['badEscalated']}/"
                f"{group['badTotal']}, fields {group.get('fieldsCorrect', 0)}/{group.get('fieldsTotal', 0)}, "
                f"anchors {group.get('anchorsCorrect', 0)}/{group.get('fieldsTotal', 0)}, missing detected "
                f"{group.get('missingDetected', 0)}/{group.get('missingTotal', 0)}"
            )
            wrong = str(group["acceptedCriticalErrors"])
        elif group["workload"] == "journey":
            quality = f"completed {group.get('completed', 0)}/{group['trials']}"
            wrong = "0" if not group["acceptedWrong"] else str(group["acceptedWrong"])
        else:
            quality = f"correct {group['correct']}/{group['trials']}"
            wrong = str(group["acceptedWrong"])
        lines.append(
            f"| {group['label']} | {group['workload']} | {group['trials']} | {quality} | {wrong} | "
            f"{group['rejections']} / {group['recovered']} | "
            f"{seconds(group['turns']['mean'])} ({group['turns']['max'] or 'n/a'}) | "
            f"{seconds(group['toolCalls']['mean'])} | {group['modelCalls']} | "
            f"{seconds(group['runSeconds']['p50'])} / {seconds(group['runSeconds']['p95'])} | "
            f"{seconds(group['callSeconds']['p50'])} / {seconds(group['callSeconds']['p95'])} | "
            f"{group['tokens']['prompt']} ({group['tokens']['cached']}) / {group['tokens']['completion']} | "
            f"{seconds(group['actions']['mean'])} | {money(group['usd'])} | {money(group['eur'])} |"
        )
    lines += [
        "",
        "Unit cost, USD / EUR (count of units in brackets). Documents and declarations include Document "
        "Intelligence pages for the PDFs at the retail page price.",
        "",
        "| Arm | Zone | Priced as | Prompt cache | Per accepted document | Per completed declaration "
        "| Per radar scan | Per correct radar scan | Per commercial investigation |",
        "|---|---|---|---|---|---|---|---|---|",
    ]

    def pair(row: dict, name: str) -> str:
        return f"{money(row['USD'][name], 5)} / {money(row['EUR'][name], 5)}"

    for row in economics:
        priced = row["pricedAs"] or "-"
        cache = "-" if not row["pricedAs"] else "none (upper bound)" if row["uncached"] else "as observed"
        lines.append(
            f"| {row['label']} | {row['zone'] or '-'} | {priced}{' (estimate)' if row['estimate'] else ''} | "
            f"{cache} | {pair(row, 'perAcceptedDocument')} ({row['acceptedDocuments']}) | "
            f"{pair(row, 'perCompletedDeclaration')} ({row['completedDeclarations']}/{row['journeyRuns']}) | "
            f"{pair(row, 'perRadarScan')} ({row['radarRuns']}) | "
            f"{pair(row, 'perCorrectRadarScan')} ({row['correctRadarRuns']}) | "
            f"{pair(row, 'perInvestigation')} ({row['investigationRuns']}) |"
        )
    lines += [
        "",
        "| Arm | Workload | Case | Trial | Status | Correct | Rejections (codes) | Turns | Tools | Model calls "
        "| Run s | USD | Directory |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for record in sorted(
        records, key=lambda value: (value["workload"], value["label"], value["case"], value["trial"])
    ):
        outcome = record["outcome"] or {}
        if record["workload"] == "documents":
            status = (
                f"clean {outcome.get('cleanAccepted')}/{outcome.get('cleanTotal')}, bad "
                f"{outcome.get('badEscalated')}/{outcome.get('badTotal')}, critical {outcome.get('acceptedCriticalErrors')}"
            )
            correct = str(
                outcome.get("cleanAccepted") == outcome.get("cleanTotal")
                and outcome.get("badEscalated") == outcome.get("badTotal")
            )
        else:
            status = str(outcome.get("status") or "error")
            correct = str(outcome.get("correct", outcome.get("completed")))
        codes = ", ".join(outcome.get("rejectionCodes") or [])
        lines.append(
            f"| {record['label']} | {record['workload']} | {record['case']} | {record['trial']} | {status} | "
            f"{correct} | {outcome.get('rejections', 0) or 0}{f' ({codes})' if codes else ''} | "
            f"{outcome.get('turns', '-')} | {outcome.get('toolCalls', '-')} | {len(record['calls'])} | "
            f"{outcome.get('seconds', record['seconds']):.1f} | {money(record_cost(record, prices), 5)} | "
            f"`{Path(record['directory']).relative_to(Path(record['directory']).parents[4])}` |"
        )
    failures = [
        f"- {group['label']} {group['workload']}: {failure}"
        for group in summary.values()
        for failure in group["failures"]
    ]
    lines += ["", "Failure modes observed:", *(failures or ["- none"])]
    return "\n".join(lines) + "\n"


def command_report(args) -> int:
    prices = json.loads((args.out / "prices.json").read_text(encoding="utf-8"))
    records = results(args.out)
    summary, economics = summarize(records, prices), unit_economics(records, prices)
    (args.out / "summary.json").write_text(
        json.dumps({"summary": summary, "economics": economics}, indent=1, default=str), encoding="utf-8"
    )
    (args.out / "summary.md").write_text(markdown(summary, economics, records, prices), encoding="utf-8")
    print(json.dumps({"records": len(records), "spentUSD": str(spent(args.out, prices))}))
    return 0


def command_unstructured(args) -> int:
    from evaluation.unstructured import (
        run_unstructured_doc_baseline,
        run_unstructured_model_arm,
        run_unstructured_rfq_baseline,
    )

    output: dict = {
        "date": datetime.now(UTC).isoformat(),
        "baselines": {
            "documents": run_unstructured_doc_baseline(),
            "rfqs": run_unstructured_rfq_baseline(),
        },
        "trials": [],
    }
    if args.endpoint:
        from azure.identity import AzureCliCredential

        from carbon_harbor.runtime import CachedCliCredential

        require(
            "ch-harbor" not in args.endpoint, "ARENA_ENDPOINT", "The deployed demo resource is out of scope."
        )
        credential = CachedCliCredential(AzureCliCredential(process_timeout=90))
        try:
            for number in range(1, args.trials + 1):
                res = run_unstructured_model_arm(
                    endpoint=args.endpoint,
                    deployment=args.deployment,
                    credential=credential,
                    family=args.family,
                )
                output["trials"].append({"trial": number, **res})
                print(
                    json.dumps(
                        {
                            "trial": number,
                            "arm": args.family,
                            "docsClean": f"{res['documents']['cleanAccepted']}/{res['documents']['cleanTotal']}",
                            "docsBad": f"{res['documents']['badEscalated']}/{res['documents']['badTotal']}",
                            "criticalErrors": res["documents"]["acceptedCriticalErrors"],
                            "rfqs": f"{res['rfqs']['correct']}/{res['rfqs']['total']}",
                            "modelCalls": res["modelCalls"],
                            "promptTokens": res["promptTokens"],
                            "completionTokens": res["completionTokens"],
                        }
                    ),
                    flush=True,
                )
        finally:
            credential.close()
    (args.out / "unstructured.json").write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(
        json.dumps(
            {
                "baselineDocs": f"{output['baselines']['documents']['cleanAccepted']}/{output['baselines']['documents']['cleanTotal']} clean, {output['baselines']['documents']['badEscalated']}/{output['baselines']['documents']['badTotal']} bad",
                "baselineRfqs": f"{output['baselines']['rfqs']['correct']}/{output['baselines']['rfqs']['total']}",
                "trials": len(output["trials"]),
            }
        )
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m evaluation.arena", description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("prepare", "prices", "baseline", "run", "report", "unstructured"):
        command = commands.add_parser(name)
        command.add_argument("--out", type=Path, required=True)
        if name == "prepare":
            command.add_argument("--reference-manifest", type=Path)
        if name in ("baseline", "run", "unstructured"):
            command.add_argument("--trials", type=int, default=3)
        if name in ("run", "unstructured"):
            command.add_argument("--endpoint", required=(name == "run"))
            command.add_argument("--deployment", required=(name == "run"), default="gpt-6-luna")
            command.add_argument("--family", choices=list(FAMILIES), default=DEFAULT_FAMILY)
        if name == "run":
            command.add_argument("--price-model")
            command.add_argument("--label")
            command.add_argument("--workloads", default=",".join(WORKLOADS))
            command.add_argument("--budget-usd", default="25")
    args = parser.parse_args(argv)
    args.out.mkdir(parents=True, exist_ok=True)
    return {
        "prepare": command_prepare,
        "prices": command_prices,
        "baseline": command_baseline,
        "run": command_run,
        "report": command_report,
        "unstructured": command_unstructured,
    }[args.command](args)


if __name__ == "__main__":
    sys.exit(main())
