"""Lightweight OpenTelemetry tracing, metrics and structured JSON logging.

Correlates requests across the four Carbon Harbor boundaries (API -> outbox/Service Bus ->
business consumer -> Durable execution -> Foundry/Document Intelligence) using W3C Trace Context
(``traceparent``). Never emits document bodies, tokens or personal data in spans or logs; only
identifiers, hashes, status codes, token counts and durations are recorded.
"""

from __future__ import annotations

import json
import logging
import threading
from collections import OrderedDict
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from opentelemetry import _logs, metrics, trace
from opentelemetry.context import Context
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk._logs import LoggerProvider, LoggingHandler
from opentelemetry.sdk._logs.export import (
    BatchLogRecordProcessor,
    LogRecordExporter,
    SimpleLogRecordProcessor,
)
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import MetricReader, PeriodicExportingMetricReader
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor, SimpleSpanProcessor, SpanExporter
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator

from .config import Config

PROPAGATOR = TraceContextTextMapPropagator()
SERVICE_NAMESPACE = "carbon-harbor"
SERVICE_VERSION = "1.0.0"
_OTEL_LOG_EXCLUSIONS = ("azure.monitor", "azure.core", "opentelemetry", "urllib3")
_OTEL_LOGGERS = ("carbon_harbor", "durabletask-worker")
_MAX_DELIVERY_TRACES = 2048
_DELIVERY_TRACES: OrderedDict[str, dict[str, str]] = OrderedDict()
_DELIVERY_LOCK = threading.Lock()

AGENT_IDENTITIES: dict[str, tuple[str, str, str]] = {
    "document_case": (
        "cbam-evidence-extractor",
        f"cbam-evidence-extractor:{SERVICE_VERSION}",
        "Grounded CBAM supplier certificate extractor (Document Intelligence + Foundry gpt-6-luna).",
    ),
    "growth_scan": (
        "cbam-opportunity-radar",
        f"cbam-opportunity-radar:{SERVICE_VERSION}",
        "Bounded CBAM commercial opportunity radar scanning synthetic Iberian tenders and RFQs.",
    ),
    "commercial_case": (
        "cbam-commercial-advisor",
        f"cbam-commercial-advisor:{SERVICE_VERSION}",
        "Bounded CBAM supplier offer comparator and commercial feasibility advisor.",
    ),
}


def agent_identity(kind: str) -> tuple[str, str, str]:
    return AGENT_IDENTITIES.get(
        kind,
        (
            "carbon-harbor-agent",
            f"carbon-harbor-agent:{SERVICE_VERSION}",
            "Carbon Harbor CBAM workflow agent.",
        ),
    )

# Operational SLO targets explicitly separated from observed pilot timings in docs/cbam/verification.md.
OPERATIONAL_SLOS = (
    {
        "metric": "API read latency (p95)",
        "target": "<= 250 ms",
        "scope": "GET /api/portfolio, /api/operations, /api/growth",
    },
    {
        "metric": "API command acceptance (p95)",
        "target": "<= 500 ms",
        "scope": "POST command commit (SQL event + projection + outbox)",
    },
    {
        "metric": "Document extraction E2E (p95)",
        "target": "<= 15 s",
        "scope": "Attachment to EvidenceExtracted (Foundry + OCR)",
    },
    {
        "metric": "Opportunity radar scan E2E (p95)",
        "target": "<= 75 s",
        "scope": "Managed Durable execution + bounded Foundry loop",
    },
    {
        "metric": "Ledger digest audit job",
        "target": "0 failed hourly runs",
        "scope": "Azure Monitor alert ch-*-ledger-failed",
    },
    {
        "metric": "Dead outbox deliveries",
        "target": "0 unresolved",
        "scope": "GET /api/operations dead outbox count",
    },
)


def current_trace_id() -> str | None:
    span = trace.get_current_span()
    context = span.get_span_context() if span else None
    if context and context.is_valid:
        return format(context.trace_id, "032x")
    return None


def current_span_id() -> str | None:
    span = trace.get_current_span()
    context = span.get_span_context() if span else None
    if context and context.is_valid:
        return format(context.span_id, "016x")
    return None


def inject_traceparent() -> dict[str, str]:
    carrier: dict[str, str] = {}
    PROPAGATOR.inject(carrier)
    return carrier


def remember_delivery_trace(delivery_id: str) -> None:
    carrier = inject_traceparent()
    if not carrier or not delivery_id:
        return
    with _DELIVERY_LOCK:
        _DELIVERY_TRACES[delivery_id] = carrier
        _DELIVERY_TRACES.move_to_end(delivery_id)
        while len(_DELIVERY_TRACES) > _MAX_DELIVERY_TRACES:
            _DELIVERY_TRACES.popitem(last=False)


def recall_delivery_trace(delivery_id: str) -> Context:
    if not delivery_id:
        return Context()
    with _DELIVERY_LOCK:
        carrier = _DELIVERY_TRACES.get(delivery_id)
        if carrier is None and delivery_id.startswith("result/"):
            carrier = _DELIVERY_TRACES.get(delivery_id.removeprefix("result/"))
    return extract_context(carrier)


def extract_context(carrier: Mapping[Any, Any] | None) -> Context:
    if not carrier:
        return Context()
    normalized: dict[str, str] = {}
    for key, value in carrier.items():
        name = key.decode("utf-8", errors="ignore") if isinstance(key, bytes) else str(key)
        text_value = value.decode("utf-8", errors="ignore") if isinstance(value, bytes) else str(value)
        normalized[name.lower()] = text_value
    return PROPAGATOR.extract(normalized)


class JsonFormatter(logging.Formatter):
    """Single-line JSON log formatter enriched with the active OpenTelemetry trace/span IDs."""

    def __init__(self, *, role: str, mode: str):
        super().__init__()
        self.role, self.mode = role, mode

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "role": self.role,
            "mode": self.mode,
            "message": record.getMessage(),
        }
        trace_id = current_trace_id()
        if trace_id:
            payload["trace_id"] = trace_id
            payload["span_id"] = current_span_id()
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, separators=(",", ":"), ensure_ascii=False)


@dataclass
class Instruments:
    tracer: trace.Tracer
    api_duration: metrics.Histogram
    ai_duration: metrics.Histogram
    ai_tokens: metrics.Counter
    ai_calls: metrics.Counter
    business_events: metrics.Counter
    outbox_deliveries: metrics.Counter


def _build_instruments(tracer_provider: TracerProvider, meter_provider: MeterProvider) -> Instruments:
    tracer = tracer_provider.get_tracer(SERVICE_NAMESPACE, SERVICE_VERSION)
    meter = meter_provider.get_meter(SERVICE_NAMESPACE, SERVICE_VERSION)
    return Instruments(
        tracer=tracer,
        api_duration=meter.create_histogram(
            "cbam.api.duration_ms", unit="ms", description="HTTP API request duration."
        ),
        ai_duration=meter.create_histogram(
            "cbam.ai.call.duration_ms", unit="ms", description="Paid AI/OCR provider call duration."
        ),
        ai_tokens=meter.create_counter(
            "cbam.ai.tokens", unit="1", description="Observed Foundry prompt, completion and cached tokens."
        ),
        ai_calls=meter.create_counter(
            "cbam.ai.paid_calls", unit="1", description="Paid-call ledger outcomes."
        ),
        business_events=meter.create_counter(
            "cbam.business.events", unit="1", description="Append-only business domain events recorded."
        ),
        outbox_deliveries=meter.create_counter(
            "cbam.outbox.deliveries", unit="1", description="Outbox relay outcomes by target."
        ),
    )


class _OtelLogFilter(logging.Filter):
    """Prevent recursive export of telemetry SDK / HTTP transport logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        return not any(record.name.startswith(prefix) for prefix in _OTEL_LOG_EXCLUSIONS)


def _detach_otel_log_handlers() -> None:
    for logger_name in _OTEL_LOGGERS:
        logger = logging.getLogger(logger_name)
        for handler in list(logger.handlers):
            if getattr(handler, "_carbon_harbor_otel", False):
                logger.removeHandler(handler)


def _attach_otel_log_handler(logger_provider: LoggerProvider) -> logging.Handler:
    _detach_otel_log_handlers()
    handler = LoggingHandler(level=logging.INFO, logger_provider=logger_provider)
    handler.addFilter(_OtelLogFilter())
    handler._carbon_harbor_otel = True  # type: ignore[attr-defined]
    for logger_name in _OTEL_LOGGERS:
        logger = logging.getLogger(logger_name)
        if logger.level == logging.NOTSET or logger.level > logging.INFO:
            logger.setLevel(logging.INFO)
        logger.addHandler(handler)
    return handler


class Telemetry:
    def __init__(
        self,
        *,
        exporter: str,
        service_name: str,
        tracer_provider: TracerProvider,
        meter_provider: MeterProvider,
        logger_provider: LoggerProvider,
        log_handler: logging.Handler | None = None,
    ):
        self.exporter = exporter
        self.service_name = service_name
        self.tracer_provider = tracer_provider
        self.meter_provider = meter_provider
        self.logger_provider = logger_provider
        self._log_handler = log_handler
        self.instruments = _build_instruments(tracer_provider, meter_provider)

    def summary(self) -> dict[str, Any]:
        return {
            "exporter": self.exporter,
            "serviceName": self.service_name,
            "traceId": current_trace_id(),
            "sloTargets": list(OPERATIONAL_SLOS),
        }

    def shutdown(self) -> None:
        if self._log_handler is not None:
            for logger_name in _OTEL_LOGGERS:
                logger = logging.getLogger(logger_name)
                if self._log_handler in logger.handlers:
                    logger.removeHandler(self._log_handler)
            self._log_handler = None
        try:
            self.tracer_provider.force_flush(timeout_millis=5_000)
        except Exception:
            pass
        try:
            self.logger_provider.force_flush(timeout_millis=5_000)
        except Exception:
            pass
        self.tracer_provider.shutdown()
        self.meter_provider.shutdown()
        self.logger_provider.shutdown()


_ACTIVE: Telemetry | None = None


def active_telemetry() -> Telemetry:
    global _ACTIVE
    if _ACTIVE is None:
        _ACTIVE = configure_telemetry(Config(), configure_logging=False, register_global=False)
    return _ACTIVE


def get_instruments() -> Instruments:
    return active_telemetry().instruments


def configure_structured_logging(*, role: str, mode: str, level: int = logging.INFO) -> None:
    root = logging.getLogger()
    root.setLevel(level)
    formatter = JsonFormatter(role=role, mode=mode)
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(formatter)
        root.addHandler(handler)
    else:
        for handler in root.handlers:
            if not getattr(handler, "_carbon_harbor_otel", False):
                handler.setFormatter(formatter)
    logging.getLogger("azure").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)


def configure_telemetry(
    config: Config,
    credential: Any = None,
    *,
    span_exporter: SpanExporter | None = None,
    metric_reader: MetricReader | None = None,
    log_exporter: LogRecordExporter | None = None,
    configure_logging: bool = True,
    register_global: bool | None = None,
) -> Telemetry:
    global _ACTIVE
    service_name = f"{SERVICE_NAMESPACE}-{config.role}"
    resource = Resource.create(
        {
            "service.name": service_name,
            "service.namespace": SERVICE_NAMESPACE,
            "service.version": SERVICE_VERSION,
            "deployment.environment": config.mode,
        }
    )
    tracer_provider = TracerProvider(resource=resource)
    logger_provider = LoggerProvider(resource=resource)
    metric_readers: list[MetricReader] = []
    exporter_kind = "in-process"
    attach_logs = False

    if span_exporter is not None or metric_reader is not None or log_exporter is not None:
        exporter_kind = "custom"
        if span_exporter is not None:
            tracer_provider.add_span_processor(SimpleSpanProcessor(span_exporter))
        if metric_reader is not None:
            metric_readers.append(metric_reader)
        if log_exporter is not None:
            logger_provider.add_log_record_processor(SimpleLogRecordProcessor(log_exporter))
            attach_logs = True
    elif config.appinsights_connection_string:
        from azure.monitor.opentelemetry.exporter import (
            AzureMonitorLogExporter,
            AzureMonitorMetricExporter,
            AzureMonitorTraceExporter,
        )

        kwargs: dict[str, Any] = {"connection_string": config.appinsights_connection_string}
        if credential is not None and config.mode == "azure":
            kwargs["credential"] = credential
        tracer_provider.add_span_processor(
            BatchSpanProcessor(AzureMonitorTraceExporter(tracer_provider=tracer_provider, **kwargs))
        )
        metric_readers.append(
            PeriodicExportingMetricReader(AzureMonitorMetricExporter(**kwargs), export_interval_millis=30_000)
        )
        logger_provider.add_log_record_processor(BatchLogRecordProcessor(AzureMonitorLogExporter(**kwargs)))
        exporter_kind = "azure-monitor"
        attach_logs = True
    elif config.otlp_endpoint:
        endpoint = config.otlp_endpoint.rstrip("/")
        tracer_provider.add_span_processor(
            BatchSpanProcessor(OTLPSpanExporter(endpoint=f"{endpoint}/v1/traces"))
        )
        metric_readers.append(
            PeriodicExportingMetricReader(
                OTLPMetricExporter(endpoint=f"{endpoint}/v1/metrics"), export_interval_millis=30_000
            )
        )
        try:
            from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter

            logger_provider.add_log_record_processor(
                BatchLogRecordProcessor(OTLPLogExporter(endpoint=f"{endpoint}/v1/logs"))
            )
            attach_logs = True
        except ImportError:
            pass
        exporter_kind = "otlp-http"

    meter_provider = MeterProvider(resource=resource, metric_readers=metric_readers)

    should_register_global = (
        register_global
        if register_global is not None
        else (span_exporter is None and metric_reader is None and log_exporter is None)
    )
    if should_register_global:
        if not isinstance(trace.get_tracer_provider(), TracerProvider):
            trace.set_tracer_provider(tracer_provider)
        if not isinstance(metrics.get_meter_provider(), MeterProvider):
            metrics.set_meter_provider(meter_provider)
        if not isinstance(_logs.get_logger_provider(), LoggerProvider):
            _logs.set_logger_provider(logger_provider)

    if configure_logging:
        configure_structured_logging(role=config.role, mode=config.mode)
    log_handler = _attach_otel_log_handler(logger_provider) if attach_logs else None
    telemetry = Telemetry(
        exporter=exporter_kind,
        service_name=service_name,
        tracer_provider=tracer_provider,
        meter_provider=meter_provider,
        logger_provider=logger_provider,
        log_handler=log_handler,
    )
    _ACTIVE = telemetry
    return telemetry
