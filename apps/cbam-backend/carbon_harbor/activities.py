"""Non-deterministic I/O lives here, outside replayed orchestration code."""

from __future__ import annotations

import json
import logging
import math
import time
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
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
from .telemetry import get_instruments

LOG = logging.getLogger("carbon_harbor.activities")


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
        with instruments.tracer.start_as_current_span(
            f"ai.paid_post {step}",
            kind=SpanKind.CLIENT,
            attributes={
                "cbam.instance_id": work["instanceId"],
                "cbam.step": step,
                "cbam.model_family": self.config.model_family,
                "cbam.scope": work["scope"],
            },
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
            if isinstance(payload, dict) and isinstance(payload.get("usage"), dict):
                usage = payload["usage"]
                prompt_tokens = int(usage.get("prompt_tokens") or 0)
                completion_tokens = int(usage.get("completion_tokens") or 0)
                cached_tokens = int((usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0)
                span.set_attribute("ai.prompt_tokens", prompt_tokens)
                span.set_attribute("ai.completion_tokens", completion_tokens)
                span.set_attribute("ai.cached_tokens", cached_tokens)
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
                span.set_status(Status(StatusCode.ERROR, f"HTTP_{response.status_code}"))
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
        self.guard(envelope["work"])
        operation = envelope["operation"]
        require(
            urlparse(operation).scheme == "https"
            and urlparse(operation).netloc == urlparse(self.config.document_endpoint).netloc,
            "OCR_OPERATION",
            "Unexpected polling host.",
            502,
        )
        token = self.credential.get_token("https://cognitiveservices.azure.com/.default").token
        response = self.http.get(operation, headers={"Authorization": f"Bearer {token}"})
        require(response.is_success, "OCR_RESPONSE", f"OCR polling failed ({response.status_code}).", 502)
        result = response.json()
        require(
            result.get("status") != "failed", "OCR_FAILED", "Document Intelligence reported failure.", 502
        )
        if result.get("status") != "succeeded":
            return {"ready": False}
        pages = result.get("analyzeResult", {}).get("pages")
        require(
            isinstance(pages, list) and 0 < len(pages) <= 10, "DOCUMENT_SIZE", "OCR must return 1-10 pages."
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
        return {"ready": True, "lines": lines, "documentPages": len(pages), "reader": "document-intelligence"}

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
        return validate_extraction(
            work["input"]["document"],
            work["input"]["shipment"],
            envelope["opened"],
            envelope["extracted"]["fields"],
            mode=self.config.mode,
            model=envelope["extracted"]["model"],
        )

    def calculate_case(self, context, work: dict) -> dict:
        self.guard(work)
        inputs = work["input"]
        return calculation_result(inputs["shipment"], inputs["evidence"], inputs["rules"])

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
        self.guard(envelope["work"])
        run = envelope["run"]
        try:
            result = execute_tool(
                envelope["work"]["input"]["context"], run, envelope["call"], envelope["work"]["scope"]
            )
        except DomainError as error:
            if error.code not in {
                "COMMERCIAL_UNSUPPORTED",
                "COMMERCIAL_UNINVESTIGATED",
                "COMMERCIAL_FACT_REQUEST",
                "COMMERCIAL_READ_REQUIRED",
                "COMMERCIAL_LIST_REQUIRED",
            }:
                raise
            LOG.warning("commercial_tool_rejected code=%s", error.code)
            result = {
                "rejected": True,
                "code": error.code,
                "message": str(error),
                "next": "Correct the tool choice using recorded facts within the remaining turn/tool budget. "
                "No conclusion or external effect was accepted.",
            }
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
        run = envelope["run"]
        try:
            result = growth_execute(work["input"]["context"], run, envelope["call"], work["scope"])
        except DomainError as error:
            if error.code not in GROWTH_RECOVERABLE:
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
        entry = progress_tool_entry(envelope["call"], result)
        self.progress(
            work, lambda value: progress_update(value, work["input"]["runId"], envelope["turn"], called=entry)
        )
        return {"run": run, "result": result}

    def progress(self, work: dict, update) -> None:
        try:
            self.store.progress(work["scope"], f"progress/growth/{work['input']['runId']}", update)
        except Exception:
            LOG.exception("growth_progress_not_recorded instance=%s", work["instanceId"])

    def retain_result(self, context, envelope: dict) -> dict:
        return self.store.publish_result(envelope["work"], envelope["result"])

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
