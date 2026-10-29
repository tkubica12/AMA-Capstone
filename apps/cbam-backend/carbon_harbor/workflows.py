"""Versioned, deterministic Durable orchestrations; all I/O is delegated to activities."""

from __future__ import annotations

import json
import math
from datetime import timedelta

from durabletask.task import OrchestrationContext, RetryPolicy, TaskFailedError

from .commercial import SYSTEM
from .domain import DomainError, require
from .growth import SYSTEM as GROWTH_SYSTEM
from .growth import TOOL_LIMIT as GROWTH_TOOL_LIMIT
from .growth import tool_status


def retry() -> RetryPolicy:
    return RetryPolicy(
        first_retry_interval=timedelta(seconds=10),
        max_number_of_attempts=3,
        backoff_coefficient=2,
        max_retry_interval=timedelta(seconds=30),
        retry_timeout=timedelta(seconds=90),
    )


def failed(error: TaskFailedError | DomainError) -> dict:
    if isinstance(error, DomainError):
        code, message = error.code, str(error)
    else:
        code = (error.details.properties or {}).get("code", "EXECUTION_FAILED")
        message = error.details.message
    return {
        "status": "Superseded"
        if code == "CASE_SUPERSEDED"
        else "OutcomeUnknown"
        if "OUTCOME_UNKNOWN" in code
        else "Capped"
        if code in ("OPERATION_CAP", "OPERATION_RETRY_CAP", "PAID_RETRY_WINDOW", "RUN_EXPIRED")
        else "Failed",
        "code": code,
        "message": message[:2000],
    }


def paid_activity(context: OrchestrationContext, name: str, inputs: dict):
    waited = 0.0
    for attempt in range(3):
        try:
            return (yield context.call_activity(name, input=inputs))
        except (TaskFailedError, DomainError) as error:
            properties = (
                {"code": error.code, "retryAfterSeconds": error.retry_after_seconds}
                if isinstance(error, DomainError)
                else error.details.properties or {}
            )
            if properties.get("code") not in ("AI_RATE_LIMIT", "RATE_LIMIT_WAIT") or attempt == 2:
                raise
            seconds = properties.get("retryAfterSeconds")
            require(
                isinstance(seconds, (int, float))
                and not isinstance(seconds, bool)
                and math.isfinite(seconds)
                and seconds >= 0
                and waited + seconds <= 120,
                "PAID_RETRY_WINDOW",
                "Provider retry exceeds the 120-second durable wait budget. No early paid retry.",
                429,
            )
            waited += seconds
            context.set_custom_status(
                {
                    "stage": "provider-rate-limit",
                    "activity": name,
                    "waitSeconds": seconds,
                    "totalWaitSeconds": waited,
                }
            )
            yield context.create_timer(timedelta(seconds=seconds))


def document_case(context: OrchestrationContext, work: dict):
    try:
        if not (yield context.call_activity("case_current", input=work, retry_policy=retry())):
            result = {"status": "Superseded"}
        else:
            opened = yield from paid_activity(context, "document_open", work)
            if "operation" in opened:
                for _ in range(30):
                    yield context.create_timer(timedelta(seconds=2))
                    polled = yield context.call_activity(
                        "document_poll",
                        input={
                            "work": work,
                            "operation": opened["operation"],
                        },
                        retry_policy=retry(),
                    )
                    if polled["ready"]:
                        opened = polled
                        break
                require(
                    "lines" in opened, "OCR_TIMEOUT", "OCR did not finish in its bounded polling window.", 504
                )
            extracted = yield from paid_activity(
                context,
                "document_model",
                {
                    "work": work,
                    "opened": opened,
                },
            )
            evidence = yield context.call_activity(
                "document_validate",
                input={
                    "work": work,
                    "opened": opened,
                    "extracted": extracted,
                },
                retry_policy=retry(),
            )
            result = {"status": "Completed", "evidence": evidence}
    except (TaskFailedError, DomainError) as error:
        result = failed(error)
    yield context.call_activity("retain_result", input={"work": work, "result": result}, retry_policy=retry())
    return {"status": result["status"]}


def calculation_case(context: OrchestrationContext, work: dict):
    try:
        if not (yield context.call_activity("case_current", input=work, retry_policy=retry())):
            result = {"status": "Superseded"}
        else:
            calculation = yield context.call_activity("calculate_case", input=work, retry_policy=retry())
            result = {"status": "Completed", "calculation": calculation}
    except (TaskFailedError, DomainError) as error:
        result = failed(error)
    yield context.call_activity("retain_result", input={"work": work, "result": result}, retry_policy=retry())
    return {"status": result["status"]}


def commercial_case(context: OrchestrationContext, work: dict):
    inputs = work["input"]
    run = {
        "status": "Investigating",
        "turns": 0,
        "toolCalls": 0,
        "listed": False,
        "readOffers": [],
        "evaluations": [],
        "factRequests": [],
        "trace": [],
    }
    messages = [
        {"role": "system", "content": SYSTEM},
        {
            "role": "user",
            "content": json.dumps(
                {
                    "order": inputs["context"]["order"],
                    "qualification": "Synthetic advisory goal; no external effect authorized.",
                }
            ),
        },
    ]
    try:
        for turn in range(inputs["turnLimit"]):
            if not (yield context.call_activity("case_current", input=work, retry_policy=retry())):
                run.update(
                    status="Stale", code="CASE_SUPERSEDED", message="Inputs changed or the owner cancelled."
                )
                break
            model = yield from paid_activity(
                context,
                "commercial_model",
                {
                    "work": work,
                    "messages": messages,
                    "turn": turn + 1,
                },
            )
            run["turns"] += 1
            message = model["message"]
            require(
                isinstance(message.get("tool_calls"), list) and message["tool_calls"],
                "COMMERCIAL_NO_TOOL",
                "The model did not choose an allowlisted tool.",
            )
            calls = message["tool_calls"]
            require(
                len(calls) <= 24 - run["toolCalls"],
                "COMMERCIAL_TOOL_CAP",
                "Investigation exceeded 24 tool calls.",
            )
            require(
                all(
                    isinstance(call, dict) and isinstance(call.get("id"), str) and 0 < len(call["id"]) <= 160
                    for call in calls
                )
                and len({call["id"] for call in calls}) == len(calls),
                "COMMERCIAL_ARGUMENTS",
                "Tool call IDs must be bounded and unique within a turn.",
            )
            messages.append({"role": "assistant", "content": message.get("content"), "tool_calls": calls})
            trace = {
                "turn": turn + 1,
                "model": model["model"],
                "usage": model["usage"],
                "requestId": model["requestId"],
                "observedAt": model["observedAt"],
                "tools": [],
            }
            for index, call in enumerate(calls):
                require(
                    run["status"] == "Investigating",
                    "COMMERCIAL_TERMINAL",
                    "No tool may follow a conclusion.",
                )
                if call.get("function", {}).get("name") == "conclude":
                    require(index == len(calls) - 1, "COMMERCIAL_TERMINAL", "Conclude must be the last tool.")
                executed = yield context.call_activity(
                    "commercial_tool",
                    input={
                        "work": work,
                        "run": run,
                        "call": call,
                    },
                    retry_policy=retry(),
                )
                run, result = executed["run"], executed["result"]
                run["toolCalls"] += 1
                trace["tools"].append(
                    {
                        "id": call["id"],
                        "name": call["function"]["name"],
                        "arguments": json.loads(call["function"]["arguments"]),
                        "result": result,
                    }
                )
                messages.append({"role": "tool", "tool_call_id": call["id"], "content": json.dumps(result)})
            run["trace"].append(trace)
            if run["status"] != "Investigating":
                break
        if run["status"] == "Investigating":
            run.update(
                status="Capped",
                code="INVESTIGATION_CAP",
                message="The explicit model-turn budget was reached.",
            )
    except (TaskFailedError, DomainError) as error:
        run.update(failed(error))
    yield context.call_activity("retain_result", input={"work": work, "result": run}, retry_policy=retry())
    return {"status": run["status"], "turns": run["turns"], "toolCalls": run["toolCalls"]}


def growth_scan(context: OrchestrationContext, work: dict):
    inputs = work["input"]
    run = {
        "status": "Investigating",
        "turns": 0,
        "toolCalls": 0,
        "signalsListed": False,
        "supplyListed": False,
        "readSignals": [],
        "evaluations": [],
        "factRequests": [],
        "artifact": None,
        "code": None,
        "message": None,
    }
    trace = []
    messages = [
        {"role": "system", "content": GROWTH_SYSTEM},
        {
            "role": "user",
            "content": json.dumps(
                {
                    "goal": "Scan the synthetic market signals and shortlist profitable orders where verified "
                    "low-carbon supplier evidence is a competitive advantage.",
                    "policy": inputs["context"]["policy"],
                    "limits": {"modelTurns": inputs["turnLimit"], "toolCalls": GROWTH_TOOL_LIMIT},
                    "qualification": "Synthetic advisory radar; no external effect authorized.",
                }
            ),
        },
    ]
    try:
        for turn in range(inputs["turnLimit"]):
            if not (yield context.call_activity("case_current", input=work, retry_policy=retry())):
                run.update(
                    status="Stale", code="CASE_SUPERSEDED", message="Inputs changed or the owner cancelled."
                )
                break
            model = yield from paid_activity(
                context,
                "growth_model",
                {
                    "work": work,
                    "messages": messages,
                    "turn": turn + 1,
                },
            )
            run["turns"] += 1
            message = model["message"]
            require(
                isinstance(message.get("tool_calls"), list) and message["tool_calls"],
                "GROWTH_NO_TOOL",
                "The model did not choose an allowlisted tool.",
            )
            calls = message["tool_calls"]
            require(
                len(calls) <= GROWTH_TOOL_LIMIT - run["toolCalls"],
                "GROWTH_TOOL_CAP",
                f"Radar scan exceeded {GROWTH_TOOL_LIMIT} tool calls.",
            )
            require(
                all(
                    isinstance(call, dict) and isinstance(call.get("id"), str) and 0 < len(call["id"]) <= 160
                    for call in calls
                )
                and len({call["id"] for call in calls}) == len(calls),
                "GROWTH_ARGUMENTS",
                "Tool call IDs must be bounded and unique within a turn.",
            )
            messages.append({"role": "assistant", "content": message.get("content"), "tool_calls": calls})
            content = message.get("content")
            entry = {
                "turn": turn + 1,
                "model": model["model"],
                "usage": model["usage"],
                "requestId": model["requestId"],
                "observedAt": model["observedAt"],
                "content": content[:2000] if isinstance(content, str) else None,
                "tools": [],
            }
            trace.append(entry)
            for index, call in enumerate(calls):
                require(
                    run["status"] == "Investigating",
                    "GROWTH_TERMINAL",
                    "No tool may follow a conclusion.",
                )
                if call.get("function", {}).get("name") == "conclude":
                    require(index == len(calls) - 1, "GROWTH_TERMINAL", "Conclude must be the last tool.")
                executed = yield context.call_activity(
                    "growth_tool",
                    input={
                        "work": work,
                        "run": run,
                        "call": call,
                        "turn": turn + 1,
                    },
                    retry_policy=retry(),
                )
                run, result = executed["run"], executed["result"]
                run["toolCalls"] += 1
                entry["tools"].append(
                    {
                        "id": call["id"],
                        "name": call["function"]["name"],
                        "arguments": json.loads(call["function"]["arguments"]),
                        "status": tool_status(call["function"]["name"], result),
                        "result": result,
                    }
                )
                messages.append({"role": "tool", "tool_call_id": call["id"], "content": json.dumps(result)})
            if run["status"] != "Investigating":
                break
        if run["status"] == "Investigating":
            run.update(
                status="Capped",
                code="RADAR_CAP",
                message="The explicit model-turn budget was reached.",
            )
    except (TaskFailedError, DomainError) as error:
        run.update(failed(error))
    run["trace"] = trace
    yield context.call_activity("retain_result", input={"work": work, "result": run}, retry_policy=retry())
    return {"status": run["status"], "turns": run["turns"], "toolCalls": run["toolCalls"]}
