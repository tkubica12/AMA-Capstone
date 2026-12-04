"""Non-deterministic I/O lives here, outside replayed orchestration code."""

from __future__ import annotations

import json
import logging
import math
import time
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import urlparse

import httpx
from opentelemetry.trace import SpanKind, Status, StatusCode

from .commercial import TOOLS, commercial_dependencies, execute_tool
from .config import Config
from .documents import (
    LABELS,
    Documents,
    extraction_request,
    local_fields,
    pdf_lines,
    validate_extraction,
    workbook_lines,
)
from .domain import DomainError, calculation_result, digest, now, require
from .growth import RECOVERABLE as GROWTH_RECOVERABLE
from .growth import TOOLS as GROWTH_TOOLS
from .growth import ConclusionRejected, progress_tool_entry, progress_update
from .growth import current_dependencies as growth_dependencies
from .growth import execute_tool as growth_execute
from .models import model_identity, model_request
from .store import Store, Transaction
from .telemetry import agent_identity, get_instruments

LOG = logging.getLogger("carbon_harbor.activities")
_GEN_AI_PROVIDER = "azure.ai.openai"


def _chat_input_summary(work: dict, step: str, body: dict) -> str:
    kind = work.get("kind", "workflow")
    inputs = work.get("input") or {}
    if kind == "document_case":
        shipment = inputs.get("shipment") or {}
        doc = inputs.get("document") or {}
        return (
            f"CBAM evidence extraction for {shipment.get('id', 'shipment')} "
            f"(type={doc.get('type', 'unknown')}, step={step})"
        )
    if kind == "growth_scan":
        context = inputs.get("context") or {}
        signals = len(context.get("signals") or [])
        supply = len(context.get("supply") or [])
        return (
            f"CBAM Opportunity Radar scan run={inputs.get('runId', '')} "
            f"step={step} (signals={signals}, supply={supply}, messages={len(body.get('messages') or [])})"
        )
    if kind == "commercial_case":
        return (
            f"CBAM commercial feasibility advisor run={inputs.get('runId', '')} "
            f"step={step} (messages={len(body.get('messages') or [])})"
        )
    return f"CBAM workflow {kind} step={step}"


def _chat_output_parts(payload: dict) -> list[dict[str, Any]]:
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        return [{"type": "text", "content": "No choices returned"}]
    choice = choices[0] if isinstance(choices[0], dict) else {}
    message = choice.get("message") if isinstance(choice.get("message"), dict) else {}
    tool_calls = message.get("tool_calls")
    parts: list[dict[str, Any]] = []
    if isinstance(tool_calls, list) and tool_calls:
        for call in tool_calls[:12]:
            if isinstance(call, dict):
                fn = call.get("function") if isinstance(call.get("function"), dict) else {}
                parts.append(
                    {
                        "type": "tool_call",
                        "id": str(call.get("id") or ""),
                        "name": str(fn.get("name") or ""),
                    }
                )
    if not parts:
        finish = str(choice.get("finish_reason") or "unknown")
        content = message.get("content")
        summary = f"Structured response (finish_reason={finish}, chars={len(content) if isinstance(content, str) else 0})"
        parts.append({"type": "text", "content": summary})
    return parts


def _compact_tool_result(result: Any) -> dict[str, Any]:
    if not isinstance(result, dict):
        return {"type": type(result).__name__}
    summary: dict[str, Any] = {}
    for key in (
        "status",
        "rejected",
        "code",
        "feasible",
        "opportunityId",
        "signalId",
        "offerId",
        "marginPercent",
        "exposureEUR",
        "shortlisted",
        "declined",
    ):
        if key in result:
            val = result[key]
            summary[key] = len(val) if isinstance(val, list) else val
    if not summary:
        summary = {"keys": list(result.keys())[:10]}
    return summary


def _agent_usage_totals(result: dict) -> tuple[int, int]:
    prompt_total = 0
    completion_total = 0
    trace_entries = result.get("trace")
    if isinstance(trace_entries, list):
        for entry in trace_entries:
            usage = entry.get("usage") if isinstance(entry, dict) else None
            if isinstance(usage, dict):
                prompt_total += int(usage.get("prompt_tokens") or 0)
                completion_total += int(usage.get("completion_tokens") or 0)
    evidence = result.get("evidence")
    if isinstance(evidence, dict) and isinstance(evidence.get("usage"), dict):
        usage = evidence["usage"]
        prompt_total += int(usage.get("prompt_tokens") or 0)
        completion_total += int(usage.get("completion_tokens") or 0)
    return prompt_total, completion_total


def _agent_output_summary(work: dict, result: dict) -> str:
    kind = work.get("kind", "")
    status = str(result.get("status") or "Unknown")
    if kind == "document_case":
        shipment_id = ((work.get("input") or {}).get("shipment") or {}).get("id", "")
        code = result.get("code")
        return f"Shipment {shipment_id} extraction status={status}" + (f" code={code}" if code else "")
    if kind == "growth_scan":
        artifact = result.get("artifact") or {}
        opps = len(artifact.get("opportunities") or [])
        declined = len(artifact.get("declined") or [])
        facts = len(artifact.get("factRequests") or [])
        return (
            f"Opportunity Radar status={status} turns={result.get('turns', 0)} "
            f"tools={result.get('toolCalls', 0)} shortlisted={opps} declined={declined} needsFacts={facts}"
        )
    if kind == "commercial_case":
        return (
            f"Commercial Advisor status={status} turns={result.get('turns', 0)} "
            f"tools={result.get('toolCalls', 0)}"
        )
    return f"Workflow {kind} status={status}"


class FailureProperties:
    def get_exception_properties(self, exception: Exception) -> dict | None:
        if isinstance(exception, DomainError):
            properties = {"code": exception.code, "httpStatus": exception.status}
            if exception.retry_after_seconds is not None:
                properties["retryAfterSeconds"] = exception.retry_after_seconds
            return properties
        return None


def retry_delay(headers: httpx.Headers) -> float:
    value = headers.get("retry-after-ms") or headers.get("retry-after", "10")
    try:
        seconds = float(value) / (1000 if "retry-after-ms" in headers else 1)
    except ValueError:
        try:
            date = parsedate_to_datetime(value)
            require(date.tzinfo is not None, "AI_RETRY_AFTER", "Retry-After date must have a time zone.", 502)
            seconds = max(0, (date - datetime.now(UTC)).total_seconds())
        except (ValueError, TypeError, OverflowError) as error:
            raise DomainError(
                "AI_RETRY_AFTER", "Malformed provider retry window; automatic paid retry is disabled.", 502
            ) from error
    require(
        math.isfinite(seconds) and 0 <= seconds <= 86400,
        "AI_RETRY_AFTER",
        "Unsupported provider retry window; automatic paid retry is disabled.",
        502,
    )
    return seconds


class Activities:
    def __init__(
        self,
        config: Config,
        store: Store,
        documents: Documents,
        credential=None,
        http: httpx.Client | None = None,
    ):
        self.config, self.store, self.documents, self.credential = config, store, documents, credential
        self.http = http or httpx.Client(timeout=httpx.Timeout(60, connect=15), follow_redirects=False)

    def case_current(self, context, work: dict) -> bool:
        with self.store.transaction(work["scope"]) as transaction:
            return self.current(transaction, work)

    @staticmethod
    def current(transaction: Transaction, work: dict) -> bool:
        scope, inputs = work["scope"], work["input"]
        require(
            transaction.scope == scope,
            "EXECUTION_SCOPE",
            "Execution scope differs from the transaction.",
            403,
        )
        execution = transaction.get(f"execution/{work['instanceId']}")
        require(
            execution and execution.get("payloadHash") == digest(work),
            "EXECUTION_SCOPE",
            "No exact business request owns this execution.",
            403,
        )
        if execution.get("status") != "Requested":
            return False
        if not transaction.partition_current():
            return False
        if work["kind"] == "commercial_case":
            run = transaction.get(f"commercial/run/{inputs['runId']}")
            return run.get("status") in ("Queued", "Investigating") and run[
                "dependencies"
            ] == commercial_dependencies(transaction.get("commercial/catalog"), transaction.get("rules"))
        if work["kind"] == "growth_scan":
            run = transaction.get(f"growth/run/{inputs['runId']}")
            return run.get("status") in ("Queued", "Investigating") and run[
                "dependencies"
            ] == growth_dependencies(transaction)
        shipment = transaction.get(f"shipment/{inputs['shipment']['id']}")
        return bool(
            shipment.get("revision")
            and shipment["inputRevision"] == inputs["inputRevision"]
            and (
                work["kind"] != "calculation_case"
                or transaction.get("rules")["revision"] == inputs["rulesRevision"]
            )
        )

    def guard(self, work: dict, transaction: Transaction | None = None) -> None:
        if self.config.expires_at:
            require(
                datetime.now(UTC) < datetime.fromisoformat(self.config.expires_at.replace("Z", "+00:00")),
                "RUN_EXPIRED",
                "Demo expiry reached; no further paid work.",
                410,
            )
        require(
            self.current(transaction, work) if transaction is not None else self.case_current(None, work),
            "CASE_SUPERSEDED",
            "Inputs changed or the owner cancelled the case; no new paid call.",
            409,
        )

    def paid_post(
        self,
        work: dict,
        step: str,
        url: str,
        *,
        body: dict | None = None,
        data: bytes | None = None,
        content_type: str = "application/json",
    ) -> dict:
        self.guard(work)
        require(
            self.credential,
            "AZURE_MODEL_REQUIRED",
            "A real Azure credential is required; no canned substitute.",
            503,
        )
        operation_id = f"{work['instanceId']}/{step}"
        inputs = {
            "url": url,
            "request": body if body is not None else {"sourceDigest": digest(data or b"")},
            "contentType": content_type,
        }
        instruments = get_instruments()
        is_llm = isinstance(body, dict) and "messages" in body
        parsed_url = urlparse(url)
        agent_name, agent_id, _ = agent_identity(work["kind"])
        span_name = f"chat {self.config.model_family}" if is_llm else f"ai.paid_post {step}"
        span_attrs: dict[str, Any] = {
            "cbam.instance_id": work["instanceId"],
            "cbam.step": step,
            "cbam.model_family": self.config.model_family,
            "cbam.scope": work["scope"],
        }
        if parsed_url.hostname:
            span_attrs["server.address"] = parsed_url.hostname
            span_attrs["server.port"] = parsed_url.port or (443 if parsed_url.scheme == "https" else 80)
        if is_llm:
            span_attrs.update(
                {
                    "gen_ai.operation.name": "chat",
                    "gen_ai.system": _GEN_AI_PROVIDER,
                    "gen_ai.provider.name": _GEN_AI_PROVIDER,
                    "gen_ai.request.model": self.config.model_family,
                    "gen_ai.agent.name": agent_name,
                    "gen_ai.agent.id": agent_id,
                    "gen_ai.conversation.id": work["instanceId"],
                    "gen_ai.input.messages": json.dumps(
                        [
                            {
                                "role": "user",
                                "parts": [{"type": "text", "content": _chat_input_summary(work, step, body)}],
                            }
                        ],
                        separators=(",", ":"),
                    ),
                }
            )
            max_tokens = body.get("max_completion_tokens") or body.get("max_tokens")
            if isinstance(max_tokens, int):
                span_attrs["gen_ai.request.max_tokens"] = max_tokens
        elif step == "ocr-submit":
            span_attrs.update(
                {
                    "http.request.method": "POST",
                    "url.full": url,
                    "az.namespace": "Microsoft.CognitiveServices",
                }
            )
        with instruments.tracer.start_as_current_span(
            span_name,
            kind=SpanKind.CLIENT,
            attributes=span_attrs,
        ) as span:
            claim = self.store.claim(
                work["scope"],
                operation_id,
                inputs,
                cap=self.config.max_paid_calls,
                validate=lambda transaction: self.guard(work, transaction),
            )
            if "cached" in claim:
                span.set_attribute("cbam.cached", True)
                instruments.ai_calls.add(1, {"step": step, "outcome": "cached"})
                return claim["cached"]
            span.set_attribute("cbam.cached", False)
            token = self.credential.get_token("https://cognitiveservices.azure.com/.default").token
            started = time.perf_counter()
            try:
                response = self.http.post(
                    url,
                    json=body,
                    content=data,
                    headers={"Authorization": f"Bearer {token}", "Content-Type": content_type},
                )
            except httpx.TransportError as error:
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                instruments.ai_duration.record(
                    elapsed_ms, {"step": step, "model_family": self.config.model_family}
                )
                instruments.ai_calls.add(1, {"step": step, "outcome": "unknown"})
                span.set_attribute("error.type", type(error).__name__)
                span.set_status(Status(StatusCode.ERROR, "AI_OUTCOME_UNKNOWN"))
                self.store.finish(
                    work["scope"],
                    operation_id,
                    {
                        "code": "AI_OUTCOME_UNKNOWN",
                        "message": "Transport failed after a paid operation was claimed.",
                    },
                    "OutcomeUnknown",
                )
                raise DomainError(
                    "AI_OUTCOME_UNKNOWN", "The provider may have processed the request. No blind retry.", 502
                ) from error
            elapsed_ms = (time.perf_counter() - started) * 1000.0
            span.set_attribute("http.response.status_code", response.status_code)
            instruments.ai_duration.record(
                elapsed_ms, {"step": step, "model_family": self.config.model_family}
            )
            try:
                payload = response.json() if response.content else None
            except json.JSONDecodeError:
                payload = {"unparsed": response.text[:24_000]}
            prompt_tokens = 0
            completion_tokens = 0
            cached_tokens = 0
            if isinstance(payload, dict):
                if isinstance(payload.get("id"), str):
                    span.set_attribute("gen_ai.response.id", payload["id"])
                if isinstance(payload.get("model"), str):
                    span.set_attribute("gen_ai.response.model", payload["model"])
                if is_llm:
                    choices = payload.get("choices")
                    if isinstance(choices, list) and choices and isinstance(choices[0], dict):
                        finish_reason = choices[0].get("finish_reason")
                        if isinstance(finish_reason, str):
                            span.set_attribute("gen_ai.response.finish_reasons", [finish_reason])
                    span.set_attribute(
                        "gen_ai.output.messages",
                        json.dumps(
                            [{"role": "assistant", "parts": _chat_output_parts(payload)}],
                            separators=(",", ":"),
                        ),
                    )
                if isinstance(payload.get("usage"), dict):
                    usage = payload["usage"]
                    prompt_tokens = int(usage.get("prompt_tokens") or 0)
                    completion_tokens = int(usage.get("completion_tokens") or 0)
                    cached_tokens = int((usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0)
                    span.set_attribute("ai.prompt_tokens", prompt_tokens)
                    span.set_attribute("ai.completion_tokens", completion_tokens)
                    span.set_attribute("ai.cached_tokens", cached_tokens)
                    span.set_attribute("gen_ai.usage.input_tokens", prompt_tokens)
                    span.set_attribute("gen_ai.usage.output_tokens", completion_tokens)
                    if cached_tokens:
                        span.set_attribute("gen_ai.usage.cache_read.input_tokens", cached_tokens)
                    if prompt_tokens:
                        instruments.ai_tokens.add(
                            prompt_tokens, {"kind": "input", "model_family": self.config.model_family}
                        )
                    if completion_tokens:
                        instruments.ai_tokens.add(
                            completion_tokens, {"kind": "output", "model_family": self.config.model_family}
                        )
                    if cached_tokens:
                        instruments.ai_tokens.add(
                            cached_tokens, {"kind": "cached", "model_family": self.config.model_family}
                        )
            result = {
                "status": response.status_code,
                "body": payload,
                "observedAt": now(),
                "requestId": response.headers.get("apim-request-id") or response.headers.get("x-request-id"),
                "operationLocation": response.headers.get("operation-location"),
            }
            if response.status_code == 429:
                instruments.ai_calls.add(1, {"step": step, "outcome": "retryable_429"})
                span.set_attribute("error.type", "rate_limited")
                span.set_status(Status(StatusCode.ERROR, "AI_RATE_LIMIT"))
                try:
                    seconds = retry_delay(response.headers)
                except DomainError:
                    self.store.finish(work["scope"], operation_id, result)
                    raise
                result["retryNotBefore"] = (datetime.now(UTC) + timedelta(seconds=seconds)).isoformat()
                self.store.finish(work["scope"], operation_id, result, "Retryable")
                raise DomainError(
                    "AI_RATE_LIMIT",
                    "Known rejected request; bounded durable retry respects Retry-After.",
                    429,
                    retry_after_seconds=seconds,
                )
            instruments.ai_calls.add(
                1, {"step": step, "outcome": "completed" if response.is_success else "error"}
            )
            if not response.is_success:
                span.set_attribute("error.type", f"HTTP_{response.status_code}")
                span.set_status(Status(StatusCode.ERROR, f"HTTP_{response.status_code}"))
            elif is_llm:
                LOG.info(
                    "genai_chat_completed step=%s agent=%s instance=%s model=%s input_tokens=%d output_tokens=%d cached_tokens=%d duration_ms=%.1f",
                    step,
                    agent_name,
                    work["instanceId"],
                    payload.get("model") if isinstance(payload, dict) else self.config.model_family,
                    prompt_tokens,
                    completion_tokens,
                    cached_tokens,
                    elapsed_ms,
                )
            elif step == "ocr-submit":
                LOG.info(
                    "ocr_submitted instance=%s scope=%s status=%d duration_ms=%.1f",
                    work["instanceId"],
                    work["scope"],
                    response.status_code,
                    elapsed_ms,
                )
            self.store.finish(work["scope"], operation_id, result)
            return result

    def document_open(self, context, work: dict) -> dict:
        self.guard(work)
        document = work["input"]["document"]
        data = self.documents.read(document)
        if document["type"] == "xlsx":
            return {"lines": workbook_lines(data), "documentPages": None, "reader": "xlsx"}
        if self.config.mode == "local" and not self.config.document_endpoint:
            # Local verification without Document Intelligence reads the PDF text layer; evidence says so.
            return {**pdf_lines(data), "reader": "pdf-text"}
        endpoint = self.config.document_endpoint.rstrip("/")
        response = self.paid_post(
            work,
            "ocr-submit",
            endpoint + "/documentintelligence/documentModels/prebuilt-read:analyze?api-version=2024-11-30",
            data=data,
            content_type="application/pdf",
        )
        require(
            response["status"] == 202,
            "OCR_REQUEST",
            f"Document Intelligence rejected the request ({response['status']}).",
            502,
        )
        operation = response["operationLocation"]
        require(
            isinstance(operation, str)
            and urlparse(operation).scheme == "https"
            and urlparse(operation).netloc == urlparse(endpoint).netloc
            and urlparse(operation).path.startswith("/documentintelligence/"),
            "OCR_OPERATION",
            "Unexpected OCR operation endpoint.",
            502,
        )
        return {"operation": operation}

    def document_poll(self, context, envelope: dict) -> dict:
        work = envelope["work"]
        self.guard(work)
        operation = envelope["operation"]
        parsed = urlparse(operation)
        require(
            parsed.scheme == "https" and parsed.netloc == urlparse(self.config.document_endpoint).netloc,
            "OCR_OPERATION",
            "Unexpected polling host.",
            502,
        )
        token = self.credential.get_token("https://cognitiveservices.azure.com/.default").token
        with get_instruments().tracer.start_as_current_span(
            "document_intelligence.poll",
            kind=SpanKind.CLIENT,
            attributes={
                "http.request.method": "GET",
                "server.address": parsed.hostname or "",
                "az.namespace": "Microsoft.CognitiveServices",
                "cbam.instance_id": work["instanceId"],
                "cbam.scope": work["scope"],
            },
        ) as span:
            response = self.http.get(operation, headers={"Authorization": f"Bearer {token}"})
            span.set_attribute("http.response.status_code", response.status_code)
            require(response.is_success, "OCR_RESPONSE", f"OCR polling failed ({response.status_code}).", 502)
            result = response.json()
            require(
                result.get("status") != "failed", "OCR_FAILED", "Document Intelligence reported failure.", 502
            )
            if result.get("status") != "succeeded":
                span.set_attribute("cbam.ocr.ready", False)
                return {"ready": False}
            pages = result.get("analyzeResult", {}).get("pages")
            require(
                isinstance(pages, list) and 0 < len(pages) <= 10,
                "DOCUMENT_SIZE",
                "OCR must return 1-10 pages.",
            )
            lines = [
                {
                    "anchor": f"p{page['pageNumber']}:l{index}",
                    "text": line["content"],
                    "polygon": line.get("polygon"),
                }
                for page in pages
                for index, line in enumerate(page.get("lines", []), 1)
            ]
            span.set_attribute("cbam.ocr.ready", True)
            span.set_attribute("cbam.ocr.pages", len(pages))
            span.set_attribute("cbam.ocr.lines", len(lines))
            LOG.info(
                "ocr_completed instance=%s scope=%s pages=%d lines=%d",
                work["instanceId"],
                work["scope"],
                len(pages),
                len(lines),
            )
            return {
                "ready": True,
                "lines": lines,
                "documentPages": len(pages),
                "reader": "document-intelligence",
            }

    def document_model(self, context, envelope: dict) -> dict:
        work, opened = envelope["work"], envelope["opened"]
        self.guard(work)
        self.demo_fault(
            work, "extraction-error", "Injected demo fault: the AI extraction service did not answer."
        )
        request = model_request(self.config.model_family, extraction_request(opened["lines"]), 1800)
        if self.config.mode == "local" and not self.config.foundry_endpoint:
            return {"fields": local_fields(opened["lines"]), "model": None}
        response = self.paid_post(work, "evidence-model", self.model_url(), body=request)
        model = self.valid_model(response, ("stop",))
        try:
            fields = json.loads(model["choices"][0]["message"]["content"])["fields"]
        except (json.JSONDecodeError, KeyError, TypeError) as error:
            raise DomainError(
                "EXTRACTION_SCHEMA", "Model returned malformed extraction JSON.", 502
            ) from error
        require(
            isinstance(fields, dict)
            and set(fields) == set(LABELS)
            and all(
                isinstance(value, dict) and set(value) == {"value", "anchor"} for value in fields.values()
            ),
            "EXTRACTION_SCHEMA",
            "Model must return the complete named field inventory, including absent fields.",
            502,
        )
        return {"fields": [{"name": name, **fields[name]} for name in LABELS], "model": model}

    def document_validate(self, context, envelope: dict) -> dict:
        work = envelope["work"]
        self.guard(work)
        agent_name, agent_id, _ = agent_identity(work["kind"])
        with get_instruments().tracer.start_as_current_span(
            "execute_tool validate_cbam_evidence",
            kind=SpanKind.INTERNAL,
            attributes={
                "gen_ai.operation.name": "execute_tool",
                "gen_ai.system": _GEN_AI_PROVIDER,
                "gen_ai.provider.name": _GEN_AI_PROVIDER,
                "gen_ai.agent.name": agent_name,
                "gen_ai.agent.id": agent_id,
                "gen_ai.conversation.id": work["instanceId"],
                "gen_ai.tool.name": "validate_cbam_evidence",
                "gen_ai.tool.type": "function",
                "cbam.instance_id": work["instanceId"],
                "cbam.scope": work["scope"],
            },
        ) as span:
            evidence = validate_extraction(
                work["input"]["document"],
                work["input"]["shipment"],
                envelope["opened"],
                envelope["extracted"]["fields"],
                mode=self.config.mode,
                model=envelope["extracted"]["model"],
            )
            span.set_attribute(
                "gen_ai.tool.call.result",
                json.dumps(
                    {
                        "extractor": evidence.get("extractor"),
                        "fieldCount": len(evidence.get("facts") or {}),
                    },
                    separators=(",", ":"),
                ),
            )
            LOG.info(
                "evidence_validated instance=%s shipment=%s extractor=%s",
                work["instanceId"],
                work["input"]["shipment"]["id"],
                evidence.get("extractor", ""),
            )
            return evidence

    def calculate_case(self, context, work: dict) -> dict:
        self.guard(work)
        inputs = work["input"]
        with get_instruments().tracer.start_as_current_span(
            "cbam.calculate_exposure",
            kind=SpanKind.INTERNAL,
            attributes={
                "cbam.instance_id": work["instanceId"],
                "cbam.scope": work["scope"],
                "cbam.shipment_id": inputs["shipment"]["id"],
            },
        ) as span:
            result = calculation_result(inputs["shipment"], inputs["evidence"], inputs["rules"])
            span.set_attribute("cbam.route", str(result.get("route") or ""))
            LOG.info(
                "exposure_calculated instance=%s shipment=%s route=%s exposure_eur=%s",
                work["instanceId"],
                inputs["shipment"]["id"],
                result.get("route", ""),
                result.get("exposureEUR", ""),
            )
            return result

    def demo_fault(self, work: dict, fault: str, message: str) -> None:
        """Injected, recorded one-shot demo failure for rehearsing the visible fallback; never silent."""
        with self.store.transaction(work["scope"]) as transaction:
            if fault not in transaction.get("demo/faults").get("faults", []):
                return
            transaction.append(
                "demo/faults",
                "DemoFaultConsumed",
                {"fault": fault, "instanceId": work["instanceId"], "at": now()},
            )
        raise DomainError("DEMO_FAULT_INJECTED", message, 503)

    def commercial_model(self, context, envelope: dict) -> dict:
        self.guard(envelope["work"])
        require(
            self.config.foundry_endpoint,
            "AZURE_MODEL_REQUIRED",
            "Configure a real Foundry model; no local agent fallback.",
            503,
        )
        request = model_request(
            self.config.model_family,
            {
                "messages": envelope["messages"],
                "tools": TOOLS,
                "tool_choice": "auto",
                "parallel_tool_calls": True,
            },
            1800,
        )
        require(
            len(json.dumps(request)) <= 160_000,
            "COMMERCIAL_CONTEXT_CAP",
            "Investigation context exceeded its cap.",
        )
        response = self.paid_post(
            envelope["work"], f"commercial-turn-{envelope['turn']}", self.model_url(), body=request
        )
        model = self.valid_model(response, ("stop", "tool_calls"))
        message = model["choices"][0]["message"]
        return {
            "message": message,
            "usage": model.get("usage"),
            "model": model.get("model"),
            "requestId": model.get("id"),
            "observedAt": response["observedAt"],
        }

    def commercial_tool(self, context, envelope: dict) -> dict:
        work = envelope["work"]
        self.guard(work)
        run, call = envelope["run"], envelope["call"]
        tool_name = str((call.get("function") or {}).get("name") or "unknown")
        agent_name, agent_id, _ = agent_identity(work["kind"])
        with get_instruments().tracer.start_as_current_span(
            f"execute_tool {tool_name}",
            kind=SpanKind.INTERNAL,
            attributes={
                "gen_ai.operation.name": "execute_tool",
                "gen_ai.system": _GEN_AI_PROVIDER,
                "gen_ai.provider.name": _GEN_AI_PROVIDER,
                "gen_ai.agent.name": agent_name,
                "gen_ai.agent.id": agent_id,
                "gen_ai.conversation.id": work["instanceId"],
                "gen_ai.tool.name": tool_name,
                "gen_ai.tool.type": "function",
                "gen_ai.tool.call.id": str(call.get("id") or ""),
                "gen_ai.tool.call.arguments": str((call.get("function") or {}).get("arguments") or "{}")[
                    :1024
                ],
                "cbam.instance_id": work["instanceId"],
                "cbam.scope": work["scope"],
            },
        ) as span:
            try:
                result = execute_tool(work["input"]["context"], run, call, work["scope"])
            except DomainError as error:
                if error.code not in {
                    "COMMERCIAL_UNSUPPORTED",
                    "COMMERCIAL_UNINVESTIGATED",
                    "COMMERCIAL_FACT_REQUEST",
                    "COMMERCIAL_READ_REQUIRED",
                    "COMMERCIAL_LIST_REQUIRED",
                }:
                    span.set_status(Status(StatusCode.ERROR, error.code))
                    raise
                LOG.warning("commercial_tool_rejected code=%s", error.code)
                result = {
                    "rejected": True,
                    "code": error.code,
                    "message": str(error),
                    "next": "Correct the tool choice using recorded facts within the remaining turn/tool budget. "
                    "No conclusion or external effect was accepted.",
                }
            if isinstance(result, dict) and result.get("rejected"):
                span.set_attribute("cbam.tool.rejected", True)
            span.set_attribute(
                "gen_ai.tool.call.result",
                json.dumps(_compact_tool_result(result), separators=(",", ":"))[:1024],
            )
            LOG.info(
                "genai_tool_executed agent=%s tool=%s instance=%s rejected=%s",
                agent_name,
                tool_name,
                work["instanceId"],
                bool(isinstance(result, dict) and result.get("rejected")),
            )
            return {"run": run, "result": result}

    def growth_model(self, context, envelope: dict) -> dict:
        work = envelope["work"]
        self.guard(work)
        self.demo_fault(
            work, "scan-error", "Injected demo fault: the AI model did not answer the radar scan."
        )
        require(
            self.config.foundry_endpoint,
            "AZURE_MODEL_REQUIRED",
            "Configure a real Foundry model; no local agent fallback.",
            503,
        )
        request = model_request(
            self.config.model_family,
            {
                "messages": envelope["messages"],
                "tools": GROWTH_TOOLS,
                "tool_choice": "auto",
                "parallel_tool_calls": True,
            },
            4000,
        )
        require(
            len(json.dumps(request)) <= 240_000,
            "GROWTH_CONTEXT_CAP",
            "Radar context exceeded its cap.",
        )
        run_id, turn = work["input"]["runId"], envelope["turn"]
        self.progress(work, lambda value: progress_update(value, run_id, turn))
        response = self.paid_post(work, f"growth-turn-{turn}", self.model_url(), body=request)
        model = self.valid_model(response, ("stop", "tool_calls"))
        result = {
            "message": model["choices"][0]["message"],
            "usage": model.get("usage"),
            "model": model.get("model"),
            "requestId": model.get("id"),
            "observedAt": response["observedAt"],
        }
        self.progress(work, lambda value: progress_update(value, run_id, turn, model=result))
        return result

    def growth_tool(self, context, envelope: dict) -> dict:
        work = envelope["work"]
        self.guard(work)
        run, call = envelope["run"], envelope["call"]
        tool_name = str((call.get("function") or {}).get("name") or "unknown")
        agent_name, agent_id, _ = agent_identity(work["kind"])
        with get_instruments().tracer.start_as_current_span(
            f"execute_tool {tool_name}",
            kind=SpanKind.INTERNAL,
            attributes={
                "gen_ai.operation.name": "execute_tool",
                "gen_ai.system": _GEN_AI_PROVIDER,
                "gen_ai.provider.name": _GEN_AI_PROVIDER,
                "gen_ai.agent.name": agent_name,
                "gen_ai.agent.id": agent_id,
                "gen_ai.conversation.id": work["instanceId"],
                "gen_ai.tool.name": tool_name,
                "gen_ai.tool.type": "function",
                "gen_ai.tool.call.id": str(call.get("id") or ""),
                "gen_ai.tool.call.arguments": str((call.get("function") or {}).get("arguments") or "{}")[
                    :1024
                ],
                "cbam.instance_id": work["instanceId"],
                "cbam.scope": work["scope"],
                "cbam.turn": envelope["turn"],
            },
        ) as span:
            try:
                result = growth_execute(work["input"]["context"], run, call, work["scope"])
            except DomainError as error:
                if error.code not in GROWTH_RECOVERABLE:
                    span.set_status(Status(StatusCode.ERROR, error.code))
                    raise
                LOG.warning("growth_tool_rejected code=%s", error.code)
                result = {
                    "rejected": True,
                    "code": error.code,
                    "message": str(error),
                    **({"problems": error.problems} if isinstance(error, ConclusionRejected) else {}),
                    "next": "Correct every listed problem in one next tool choice using recorded facts within the "
                    "remaining turn/tool budget. No conclusion or external effect was accepted.",
                }
            if isinstance(result, dict) and result.get("rejected"):
                span.set_attribute("cbam.tool.rejected", True)
            span.set_attribute(
                "gen_ai.tool.call.result",
                json.dumps(_compact_tool_result(result), separators=(",", ":"))[:1024],
            )
            LOG.info(
                "genai_tool_executed agent=%s tool=%s instance=%s turn=%d rejected=%s",
                agent_name,
                tool_name,
                work["instanceId"],
                envelope["turn"],
                bool(isinstance(result, dict) and result.get("rejected")),
            )
            entry = progress_tool_entry(call, result)
            self.progress(
                work, lambda value: progress_update(value, work["input"]["runId"], envelope["turn"], called=entry)
            )
            return {"run": run, "result": result}

    def progress(self, work: dict, update) -> None:
        try:
            self.store.progress(work["scope"], f"progress/growth/{work['input']['runId']}", update)
        except Exception:
            LOG.exception("growth_progress_not_recorded instance=%s", work["instanceId"])

    def _record_agent_invocation(self, work: dict, result: dict) -> None:
        if work.get("kind") not in ("document_case", "growth_scan", "commercial_case"):
            return
        agent_name, agent_id, description = agent_identity(work["kind"])
        start_time_ns: int | None = None
        try:
            execution = self.store.read(work["scope"], f"execution/{work['instanceId']}")
            requested_at = (execution or {}).get("requestedAt")
            if isinstance(requested_at, str):
                requested_dt = datetime.fromisoformat(requested_at.replace("Z", "+00:00"))
                now_dt = datetime.now(UTC)
                delta = (now_dt - requested_dt).total_seconds()
                if 0 <= delta <= 3600:
                    start_time_ns = int(requested_dt.timestamp() * 1_000_000_000)
        except Exception:
            start_time_ns = None
        input_tokens, output_tokens = _agent_usage_totals(result)
        attrs: dict[str, Any] = {
            "gen_ai.operation.name": "invoke_agent",
            "gen_ai.system": _GEN_AI_PROVIDER,
            "gen_ai.provider.name": _GEN_AI_PROVIDER,
            "gen_ai.agent.name": agent_name,
            "gen_ai.agent.id": agent_id,
            "gen_ai.agent.description": description,
            "gen_ai.conversation.id": work["instanceId"],
            "gen_ai.request.model": self.config.model_family,
            "gen_ai.input.messages": json.dumps(
                [
                    {
                        "role": "user",
                        "parts": [{"type": "text", "content": _chat_input_summary(work, "run", {})}],
                    }
                ],
                separators=(",", ":"),
            ),
            "gen_ai.output.messages": json.dumps(
                [
                    {
                        "role": "assistant",
                        "parts": [{"type": "text", "content": _agent_output_summary(work, result)}],
                    }
                ],
                separators=(",", ":"),
            ),
            "cbam.instance_id": work["instanceId"],
            "cbam.scope": work["scope"],
            "cbam.kind": work["kind"],
            "cbam.status": str(result.get("status") or ""),
        }
        if input_tokens:
            attrs["gen_ai.usage.input_tokens"] = input_tokens
        if output_tokens:
            attrs["gen_ai.usage.output_tokens"] = output_tokens
        tracer = get_instruments().tracer
        span = tracer.start_span(
            f"invoke_agent {agent_name}",
            kind=SpanKind.INTERNAL,
            attributes=attrs,
            start_time=start_time_ns,
        )
        try:
            if result.get("status") in ("Failed", "OutcomeUnknown", "Capped"):
                span.set_attribute("error.type", str(result.get("code") or result.get("status")))
                span.set_status(Status(StatusCode.ERROR, str(result.get("code") or "AGENT_FAILED")))
        finally:
            span.end()
        LOG.info(
            "agent_run_completed agent=%s kind=%s instance=%s scope=%s status=%s input_tokens=%d output_tokens=%d",
            agent_name,
            work["kind"],
            work["instanceId"],
            work["scope"],
            result.get("status", ""),
            input_tokens,
            output_tokens,
        )

    def retain_result(self, context, envelope: dict) -> dict:
        work, result = envelope["work"], envelope["result"]
        retained = self.store.publish_result(work, result)
        self._record_agent_invocation(work, result)
        return retained

    def model_url(self) -> str:
        return (
            self.config.foundry_endpoint.rstrip("/")
            + f"/openai/deployments/{self.config.model_deployment}/chat/completions?api-version=2024-10-21"
        )

    def valid_model(self, response: dict, finish_reasons: tuple[str, ...]) -> dict:
        require(
            response["status"] == 200,
            "MODEL_RESPONSE",
            f"Foundry request failed ({response['status']}); no fallback was substituted.",
            502,
        )
        model = response["body"]
        require(
            isinstance(model, dict)
            and isinstance(model.get("choices"), list)
            and model["choices"]
            and model["choices"][0].get("finish_reason") in finish_reasons
            and isinstance(model["choices"][0].get("message"), dict),
            "MODEL_INCOMPLETE",
            "Model response was refused, incomplete or malformed.",
            502,
        )
        model_identity(self.config.model_family, model)
        return model
