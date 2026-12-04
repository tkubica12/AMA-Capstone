from __future__ import annotations

import base64
import binascii
import ipaddress
import json
import logging
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from opentelemetry.trace import SpanKind, Status, StatusCode
from starlette.concurrency import run_in_threadpool

from .auth import Auth, authorize, authorize_any
from .commercial import Commercial
from .config import Config
from .demo import Demo
from .documents import Documents, pdf_lines, workbook_lines
from .domain import DomainError, require
from .growth import TURN_LIMIT as GROWTH_TURN_LIMIT
from .growth import Growth
from .service import Service, expected_revision
from .store import Store
from .telemetry import active_telemetry, current_trace_id, extract_context, get_instruments

LOG = logging.getLogger("carbon_harbor.api")
MIME = {"pdf": "application/pdf", "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline'; worker-src 'self' blob:; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    "connect-src 'self' https://login.microsoftonline.com; object-src 'none'; "
    "base-uri 'self'; frame-ancestors 'none'"
)


def reject_constant(value):
    raise ValueError(f"Non-finite JSON number {value} is not supported.")


async def json_body(request: Request) -> dict:
    chunks, length = [], 0
    async for chunk in request.stream():
        length += len(chunk)
        require(length <= 3_000_000, "BODY_SIZE", "Request exceeds the bounded upload size.", 413)
        chunks.append(chunk)
    try:
        value = json.loads(b"".join(chunks), parse_constant=reject_constant)
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as error:
        raise DomainError("INVALID_JSON", "Invalid JSON body.", 400) from error
    require(isinstance(value, dict), "INVALID_JSON", "A JSON object is required.", 400)
    return value


def decoded_upload(value: dict) -> bytes:
    require(isinstance(value.get("base64"), str), "DOCUMENT_ENCODING", "Base64 document is required.")
    try:
        return base64.b64decode(value["base64"], validate=True)
    except (binascii.Error, ValueError) as error:
        raise DomainError("DOCUMENT_ENCODING", "Invalid base64 document.") from error


def create_app(config: Config, store: Store, documents: Documents, *, runtime=None) -> FastAPI:
    auth, service, commercial, growth = Auth(config), Service(store), Commercial(store), Growth(store)
    demo = Demo(store, documents, config.mode)

    @asynccontextmanager
    async def lifespan(application):
        if runtime:
            await run_in_threadpool(runtime.start)
        try:
            yield
        finally:
            if runtime:
                await run_in_threadpool(runtime.stop)

    app = FastAPI(title="Carbon Harbor", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.state.auth, app.state.service, app.state.commercial = auth, service, commercial
    app.state.growth, app.state.demo = growth, demo

    @app.exception_handler(DomainError)
    async def domain_error(request: Request, error: DomainError):
        LOG.warning("request_rejected code=%s path=%s", error.code, request.url.path)
        return JSONResponse(
            {"code": error.code, "message": str(error)},
            status_code=error.status,
            headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
        )

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, error: Exception):
        LOG.error("unexpected_request_failure", exc_info=(type(error), error, error.__traceback__))
        return JSONResponse(
            {"code": "INTERNAL_ERROR", "message": "The operation failed. Inspect the correlated server log."},
            status_code=500,
            headers={"Cache-Control": "no-store"},
        )

    @app.middleware("http")
    async def response_headers(request, call_next):
        if request.url.path in ("/healthz", "/readyz"):
            response = await call_next(request)
            if response.status_code >= 500:
                LOG.warning("probe_unhealthy path=%s status=%d", request.url.path, response.status_code)
            headers = {
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "DENY",
                "Referrer-Policy": "no-referrer",
                "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
                "Content-Security-Policy": CSP,
            }
            if "cache-control" not in response.headers:
                headers["Cache-Control"] = "no-store"
            response.headers.update(headers)
            return response

        instruments = get_instruments()
        parent_context = extract_context(request.headers)
        started = time.perf_counter()
        route_label = re.sub(r"SHP-\d{3,6}|[a-f0-9]{32}", ":id", request.url.path)
        span_attributes = {
            "http.request.method": request.method,
            "http.route": route_label,
            "url.path": route_label,
            "url.scheme": request.url.scheme,
            "cbam.role": config.role,
        }
        if request.url.hostname:
            span_attributes["server.address"] = request.url.hostname
        with instruments.tracer.start_as_current_span(
            f"http {request.method} {route_label}",
            context=parent_context,
            kind=SpanKind.SERVER,
            attributes=span_attributes,
        ) as span:
            response = await call_next(request)
            elapsed_ms = (time.perf_counter() - started) * 1000.0
            span.set_attribute("http.response.status_code", response.status_code)
            if response.status_code >= 500:
                span.set_status(Status(StatusCode.ERROR))
            instruments.api_duration.record(
                elapsed_ms,
                {
                    "http.request.method": request.method,
                    "url.path": route_label,
                    "status": response.status_code,
                },
            )
            if request.url.path.startswith("/api/") or response.status_code >= 400:
                log_fn = LOG.warning if response.status_code >= 400 else LOG.info
                log_fn(
                    "api_request method=%s path=%s status=%d duration_ms=%.1f",
                    request.method,
                    route_label,
                    response.status_code,
                    elapsed_ms,
                )
            trace_id = current_trace_id()
            headers = {
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "DENY",
                "Referrer-Policy": "no-referrer",
                "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
                "Content-Security-Policy": CSP,
            }
            if trace_id:
                headers["X-Trace-Id"] = trace_id
            if "cache-control" not in response.headers:
                headers["Cache-Control"] = "no-store"
            response.headers.update(headers)
            return response

    @app.get("/healthz")
    def health():
        if runtime:
            require(runtime.healthy(), "RUNTIME_FAILED", "A required runtime component stopped.", 503)
        return {
            "status": "up",
            "role": config.role,
            "mode": config.mode,
            "qualification": "Synthetic pilot",
            "architecture": "Python business process + Durable Task SDK",
        }

    @app.get("/readyz")
    def ready():
        if runtime:
            require(runtime.healthy(), "NOT_READY", "Runtime is not ready; inspect operational logs.", 503)
        store.read("importer-a", "rules")
        return {"status": "ready"}

    @app.api_route("/api/{path:path}", methods=["GET", "POST"])
    async def api(path: str, request: Request):
        payload = await json_body(request) if request.method == "POST" else {}
        return await run_in_threadpool(dispatch, path, request, payload)

    def dispatch(path: str, request: Request, value: dict):
        method, query = request.method, request.query_params
        scope = query.get("importer", "importer-a")
        if path == "config" and method == "GET":
            return {
                "mode": config.mode,
                "tenantId": config.tenant_id,
                "clientId": config.client_id,
                "simulated": True,
                "expiresAt": config.expires_at,
                "reviewerEnabled": bool(config.reviewer_passcode),
                "execution": "Azure Durable Task Scheduler / Python SDK",
            }
        if path == "reviewer-session" and method == "POST":
            return {"token": auth.reviewer_session(str(value.get("passcode") or ""), value.get("importer", scope))}
        if path == "local-session" and method == "POST":
            require(config.mode == "local", "LOCAL_ONLY", "Local identities are disabled in Azure.", 403)
            client = request.client.host if request.client else ""
            require(
                client == "testclient" or ipaddress.ip_address(client).is_loopback,
                "LOCAL_ONLY",
                "Synthetic sessions are available on loopback only.",
                403,
            )
            return {"token": auth.session(value.get("role"), value.get("importer"))}
        principal = auth.actor(request.headers.get("Authorization"))
        if path == "me" and method == "GET":
            return principal.json()
        require(scope in ("importer-a", "importer-b"), "IMPORTER", "Unknown importer.", 404)
        if method != "GET":
            authorize(principal, scope)
        else:
            authorize_any(principal, scope, ("operator", "compliance_reader", "growth_reader"))
        if path == "demo" and method == "GET":
            return demo.status(scope, principal)
        if path == "demo/reset" and method == "POST":
            return demo.reset(scope, principal, value.get("epoch"))
        # Business data lives in the importer's current data epoch; authority stays on the importer.
        epoch = store.epoch(scope)
        scope = epoch["partition"]
        if path == "portfolio" and method == "GET":
            cutoff = query.get("cutoff")
            snapshot = service.snapshot(scope, principal, cutoff)
            if cutoff is None:
                demo.annotate_portfolio(scope, snapshot)
            return {**snapshot, "demo": {"epoch": epoch["epoch"], "startedAt": epoch["startedAt"]}}
        if path == "shipments" and method == "POST":
            return JSONResponse(service.register(scope, value, principal), status_code=201)
        match = re.fullmatch(
            r"shipments/(SHP-\d{3,6})/(document|verification|customs|customs-document|trace|source-lines|source|"
            r"clarification|prepared-result)",
            path,
        )
        if match:
            identifier, action = match.groups()
            item = store.read(scope, f"shipment/{identifier}")
            require(item, "NOT_FOUND", "Shipment not found.", 404)
            if action == "trace" and method == "GET":
                authorize_any(principal, scope, ("operator", "compliance_reader"))
                return store.history(scope, f"shipment/{identifier}")
            if action == "source-lines" and method == "GET":
                authorize_any(principal, scope, ("operator", "compliance_reader"))
                document = item.get("document")
                require(document, "SOURCE_MISSING", "No retained source.", 404)
                data = documents.read(document)
                lines = workbook_lines(data) if document["type"] == "xlsx" else pdf_lines(data)["lines"]
                return {
                    "name": document["name"],
                    "type": document["type"],
                    "digest": document["digest"],
                    "lines": [{"anchor": line["anchor"], "text": line["text"]} for line in lines],
                    "qualification": "Local text view of the retained original; no paid call.",
                }
            if action == "source" and method == "GET":
                authorize(principal, scope)
                document = (
                    item["shipment"]["customs"].get("document")
                    if query.get("kind") == "customs"
                    else item.get("document")
                )
                require(document, "SOURCE_MISSING", "No retained source.", 404)
                return Response(
                    documents.read(document),
                    media_type=MIME[document["type"]],
                    headers={"Content-Disposition": f'inline; filename="{Path(document["name"]).name}"'},
                )
            require(method == "POST", "METHOD", "This action requires POST.", 405)
            if action in ("document", "customs-document"):
                document = documents.retain(scope, identifier, value.get("name"), decoded_upload(value))
                if action == "document":
                    result = service.attach(scope, identifier, document, principal, value.get("revision"))
                else:
                    customs = documents.customs(document, item["shipment"])
                    result = service.correct_customs(
                        scope, identifier, customs, principal, value.get("revision")
                    )
                return JSONResponse(result, status_code=202)
            if action == "verification":
                return JSONResponse(
                    service.synthetic_verification(scope, identifier, principal, value.get("revision")),
                    status_code=202,
                )
            if action == "customs":
                return JSONResponse(
                    service.correct_customs(
                        scope, identifier, value.get("customs"), principal, value.get("revision")
                    ),
                    status_code=202,
                )
            if action == "clarification":
                return service.clarify(scope, identifier, principal, value.get("revision"))
            if action == "prepared-result":
                return demo.complete_shipment(scope, identifier, principal, value.get("revision"))
        if path.startswith("declaration/") and method == "POST":
            action = path.split("/", 1)[1]
            if action == "prepared-result":
                return demo.complete_filing(scope, principal, value.get("digest"), value.get("revision"))
            if action == "prepare":
                return service.prepare(scope, principal)
            if action in ("finance", "approve"):
                return service.approval(
                    scope,
                    "finance" if action == "finance" else "declarant",
                    principal,
                    value.get("digest"),
                    value.get("revision"),
                )
            if action == "file":
                return JSONResponse(
                    service.file(scope, principal, value.get("digest"), value.get("revision")),
                    status_code=202,
                )
        if path == "evidence-pack" and method == "GET":
            authorize(principal, scope)
            snapshot = service.snapshot(scope, principal)
            return {
                "qualification": "Synthetic evidence pack; no real filing or accredited verification.",
                "snapshot": snapshot,
                "events": {
                    item["streamId"]: store.history(scope, item["streamId"]) for item in store.list(scope, "")
                },
                "effects": store.effects(scope),
                "operations": store.operations(scope),
            }
        if path == "operations" and method == "GET":
            authorize_any(principal, scope, ("operator", "compliance_reader"))
            operations = store.operations(scope)
            return {
                **operations,
                "paidOperations": next(
                    (row["used"] for row in operations["counters"] if row["id"] == "paid-ai-and-document"), 0
                ),
                "effects": len(store.effects(scope)),
                "limits": {"paidOperations": config.max_paid_calls},
                "execution": store.list(scope, "execution/"),
                "observability": active_telemetry().summary(),
            }
        if path == "operations/redrive" and method == "POST":
            return service.redrive(scope, value, principal)
        if path == "pilot/rebuild" and method == "POST":
            return store.rebuild(scope)
        if path == "pilot/rules" and method == "POST":
            return JSONResponse(
                service.install_rules(scope, value.get("rules", value), principal), status_code=202
            )
        if path == "pilot/fault" and method == "POST":
            return service.arm_fault(scope, principal, value.get("fault"))
        if path == "commercial" and method == "GET":
            return commercial.snapshot(scope, principal)
        if path == "commercial/seed" and method == "POST":
            return commercial.seed(scope, value.get("caseName"), principal)
        if path == "commercial/order" and method == "POST":
            return commercial.save_order(scope, value.get("order"), principal, value.get("revision"))
        if path == "commercial/start" and method == "POST":
            expected_revision(value.get("catalogRevision"))
            return JSONResponse(
                commercial.start(
                    scope, value.get("key"), principal, value.get("turnLimit", 8), value["catalogRevision"]
                ),
                status_code=202,
            )
        match = re.fullmatch(r"commercial/runs/([a-f0-9]{32})/(cancel|review|approve)", path)
        if match and method == "POST":
            identifier, action = match.groups()
            return (
                commercial.cancel(scope, identifier, principal)
                if action == "cancel"
                else commercial.review(scope, identifier, principal, value.get("digest"), action == "approve")
            )
        match = re.fullmatch(r"commercial/offers/([A-Z0-9-]{2,32})", path)
        if match and method == "POST":
            return commercial.revise_offer(
                scope, match[1], value.get("offer"), principal, value.get("revision")
            )
        if path == "growth" and method == "GET":
            return demo.annotate_growth(growth.snapshot(scope, principal))
        if path == "growth/seed" and method == "POST":
            return growth.seed(scope, principal)
        if path == "growth/scan" and method == "POST":
            expected_revision(value.get("catalogRevision"))
            return JSONResponse(
                growth.scan(
                    scope,
                    value.get("key"),
                    principal,
                    value.get("turnLimit", GROWTH_TURN_LIMIT),
                    value["catalogRevision"],
                ),
                status_code=202,
            )
        match = re.fullmatch(r"growth/runs/([a-f0-9]{32})/(cancel|prepared-result)", path)
        if match and method == "POST":
            if match[2] == "prepared-result":
                return demo.complete_scan(scope, match[1], principal, value.get("revision"))
            return growth.cancel(scope, match[1], principal)
        if path == "growth/offers" and method == "POST":
            result = growth.prepare_offer(
                scope, value.get("runId"), value.get("opportunityId"), value.get("digest"), principal
            )
            return JSONResponse(result, status_code=200 if result.get("duplicate") else 201)
        match = re.fullmatch(r"growth/offers/(OFR-[A-F0-9]{8})/(submit|approve)", path)
        if match and method == "POST":
            identifier, action = match.groups()
            return (
                growth.submit_offer(scope, identifier, value.get("digest"), principal)
                if action == "submit"
                else growth.approve_offer(scope, identifier, value.get("digest"), principal)
            )
        raise DomainError("NOT_FOUND", "API resource not found.", 404)

    @app.get("/{path:path}")
    def static(path: str):
        public = config.public.resolve()
        target = (public / (path or "index.html")).resolve()
        require(target.is_relative_to(public) and target.is_file(), "NOT_FOUND", "Resource not found.", 404)
        if target == public / "index.html":
            document = target.read_text(encoding="utf-8")
            require("</head>" in document, "STATIC_CONFIGURATION", "The UI entrypoint has no head.", 500)
            return HTMLResponse(
                document.replace("</head>", '<meta name="cbam-api" content="/api"></head>', 1)
            )
        suffix = target.suffix
        media_type = "text/javascript" if suffix in (".mjs", ".js") else None
        return FileResponse(
            Path(target),
            media_type=media_type,
            headers={"Cache-Control": "public, max-age=300, must-revalidate"},
        )

    return app
