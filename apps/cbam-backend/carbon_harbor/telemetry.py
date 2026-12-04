"""Lightweight OpenTelemetry tracing, metrics and structured JSON logging.

Correlates requests across the four Carbon Harbor boundaries (API -> outbox/Service Bus ->
business consumer -> Durable execution -> Foundry/Document Intelligence) using W3C Trace Context
(``traceparent``). Never emits document bodies, tokens or personal data in spans or logs; only
identifiers, hashes, status codes, token counts and durations are recorded.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from opentelemetry import metrics, trace
from opentelemetry.context import Context
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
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


class Telemetry:
    def __init__(
        self,
        *,
        exporter: str,
        service_name: str,
        tracer_provider: TracerProvider,
        meter_provider: MeterProvider,
    ):
        self.exporter = exporter
        self.service_name = service_name
        self.tracer_provider = tracer_provider
        self.meter_provider = meter_provider
        self.instruments = _build_instruments(tracer_provider, meter_provider)

    def summary(self) -> dict[str, Any]:
        return {
            "exporter": self.exporter,
            "serviceName": self.service_name,
            "traceId": current_trace_id(),
            "sloTargets": list(OPERATIONAL_SLOS),
        }

    def shutdown(self) -> None:
        self.tracer_provider.shutdown()
        self.meter_provider.shutdown()


_ACTIVE: Telemetry | None = None


def active_telemetry() -> Telemetry:
    global _ACTIVE
    if _ACTIVE is None:
        _ACTIVE = configure_telemetry(Config(), configure_logging=False)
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
            handler.setFormatter(formatter)
    logging.getLogger("azure").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)


def configure_telemetry(
    config: Config,
    credential: Any = None,
    *,
    span_exporter: SpanExporter | None = None,
    metric_reader: MetricReader | None = None,
    configure_logging: bool = True,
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
    metric_readers: list[MetricReader] = []
    exporter_kind = "in-process"

    if span_exporter is not None or metric_reader is not None:
        exporter_kind = "custom"
        if span_exporter is not None:
            tracer_provider.add_span_processor(SimpleSpanProcessor(span_exporter))
        if metric_reader is not None:
            metric_readers.append(metric_reader)
    elif config.appinsights_connection_string:
        from azure.monitor.opentelemetry.exporter import (
            AzureMonitorMetricExporter,
            AzureMonitorTraceExporter,
        )

        kwargs: dict[str, Any] = {"connection_string": config.appinsights_connection_string}
        if credential is not None and config.mode == "azure":
            kwargs["credential"] = credential
        tracer_provider.add_span_processor(BatchSpanProcessor(AzureMonitorTraceExporter(**kwargs)))
        metric_readers.append(
            PeriodicExportingMetricReader(AzureMonitorMetricExporter(**kwargs), export_interval_millis=30_000)
        )
        exporter_kind = "azure-monitor"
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
        exporter_kind = "otlp-http"

    meter_provider = MeterProvider(resource=resource, metric_readers=metric_readers)
    if configure_logging:
        configure_structured_logging(role=config.role, mode=config.mode)
    telemetry = Telemetry(
        exporter=exporter_kind,
        service_name=service_name,
        tracer_provider=tracer_provider,
        meter_provider=meter_provider,
    )
    _ACTIVE = telemetry
    return telemetry
