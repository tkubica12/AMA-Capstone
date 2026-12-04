"""OpenTelemetry tracing, metrics, W3C traceparent propagation and structured logging."""

from __future__ import annotations

import json
import logging
from dataclasses import replace
from types import SimpleNamespace

import httpx
import pytest
from conftest import Harness, actor
from fastapi.testclient import TestClient
from opentelemetry.sdk._logs.export import InMemoryLogRecordExporter
from opentelemetry.sdk.metrics.export import InMemoryMetricReader
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from carbon_harbor.activities import Activities
from carbon_harbor.api import create_app
from carbon_harbor.config import Config
from carbon_harbor.domain import DomainError
from carbon_harbor.fixtures import fixture, render_document
from carbon_harbor.telemetry import (
    JsonFormatter,
    configure_telemetry,
    extract_context,
    get_instruments,
    inject_traceparent,
    recall_delivery_trace,
    remember_delivery_trace,
)


class _Cred:
    def get_token(self, *scopes, **kwargs):
        return SimpleNamespace(token="unit-only", expires_on=4_102_444_800)


def _metric_sum(reader: InMemoryMetricReader, name: str) -> float:
    data = reader.get_metrics_data()
    if not data:
        return 0.0
    total = 0.0
    for resource_metric in data.resource_metrics:
        for scope_metric in resource_metric.scope_metrics:
            for metric in scope_metric.metrics:
                if metric.name == name:
                    for point in metric.data.data_points:
                        total += getattr(point, "value", getattr(point, "count", 0))
    return float(total)


def test_api_propagates_traceparent_sets_header_and_exposes_observability(tmp_path):
    spans = InMemorySpanExporter()
    metrics_reader = InMemoryMetricReader()
    telemetry = configure_telemetry(
        Config(mode="local", role="api", directory=tmp_path),
        span_exporter=spans,
        metric_reader=metrics_reader,
        configure_logging=False,
    )
    try:
        harness = Harness(tmp_path / "app")
        app = create_app(harness.config, harness.store, harness.documents)
        client = TestClient(app)
        trace_id = "4bf92f3577b34da6a3ce929d0e0e4736"
        traceparent = f"00-{trace_id}-00f067aa0ba902b7-01"

        token = client.post("/api/local-session", json={"role": "operator", "importer": "importer-a"}).json()[
            "token"
        ]
        response = client.get(
            "/api/operations",
            headers={"Authorization": f"Bearer {token}", "traceparent": traceparent},
        )
        assert response.status_code == 200
        assert response.headers["x-trace-id"] == trace_id
        body = response.json()
        assert body["observability"]["exporter"] == "custom"
        assert body["observability"]["serviceName"] == "carbon-harbor-api"
        assert body["observability"]["traceId"] == trace_id
        assert len(body["observability"]["sloTargets"]) >= 5

        finished = spans.get_finished_spans()
        ops_span = next(span for span in finished if span.name == "http GET /api/operations")
        assert format(ops_span.context.trace_id, "032x") == trace_id
        assert ops_span.attributes["http.response.status_code"] == 200
        assert _metric_sum(metrics_reader, "cbam.api.duration_ms") >= 2
    finally:
        telemetry.shutdown()


def test_traceparent_roundtrip_handles_amqp_bytes_and_structured_json_logs():
    spans = InMemorySpanExporter()
    telemetry = configure_telemetry(
        Config(mode="local", role="business"), span_exporter=spans, configure_logging=False
    )
    try:
        tracer = get_instruments().tracer
        formatter = JsonFormatter(role="business", mode="local")
        with tracer.start_as_current_span("outbox.relay business") as parent:
            parent_trace_id = format(parent.get_span_context().trace_id, "032x")
            carrier = inject_traceparent()
            assert "traceparent" in carrier
            record = logging.LogRecord(
                "carbon_harbor.runtime", logging.INFO, __file__, 1, "event_accepted id=%s", ("msg-1",), None
            )
            parsed = json.loads(formatter.format(record))
            assert parsed["trace_id"] == parent_trace_id
            assert parsed["role"] == "business"
            assert parsed["message"] == "event_accepted id=msg-1"

        amqp_props = {key.encode("utf-8"): value.encode("utf-8") for key, value in carrier.items()}
        with tracer.start_as_current_span("servicebus.consume business", context=extract_context(amqp_props)):
            pass

        child = next(
            span for span in spans.get_finished_spans() if span.name == "servicebus.consume business"
        )
        assert format(child.context.trace_id, "032x") == parent_trace_id
    finally:
        telemetry.shutdown()


def test_paid_post_records_ai_spans_tokens_cache_and_failure_metrics(tmp_path):
    spans = InMemorySpanExporter()
    metrics_reader = InMemoryMetricReader()
    telemetry = configure_telemetry(
        Config(mode="local", role="execution", directory=tmp_path),
        span_exporter=spans,
        metric_reader=metrics_reader,
        configure_logging=False,
    )
    try:
        calls = {"n": 0}

        def respond(request: httpx.Request) -> httpx.Response:
            calls["n"] += 1
            if "rate-limit" in str(request.url):
                return httpx.Response(429, headers={"retry-after": "5"}, json={"error": "rate"})
            if "timeout" in str(request.url):
                raise httpx.ReadTimeout("simulated timeout")
            return httpx.Response(
                200,
                json={
                    "id": "resp-1",
                    "model": "gpt-6-luna-2026-09-22",
                    "usage": {
                        "prompt_tokens": 120,
                        "completion_tokens": 30,
                        "prompt_tokens_details": {"cached_tokens": 80},
                    },
                    "choices": [{"finish_reason": "stop", "message": {"content": "{}"}}],
                },
            )

        harness = Harness(tmp_path / "exec")
        item = fixture(0)
        shipment = item["shipment"]
        harness.service.register("importer-a", shipment, actor())
        doc = harness.documents.retain(
            "importer-a", shipment["id"], f"{shipment['id']}.pdf", render_document(shipment, item["facts"])
        )
        harness.service.attach("importer-a", shipment["id"], doc, actor(), 1)
        execution = harness.store.list("importer-a", "execution/")[0]
        work = {key: execution[key] for key in ("instanceId", "scope", "kind", "input")}
        activities = Activities(
            replace(harness.config, foundry_endpoint="https://unit.example"),
            harness.store,
            harness.documents,
            _Cred(),
            httpx.Client(transport=httpx.MockTransport(respond)),
        )
        first = activities.paid_post(work, "otel-step", "https://unit.example/ok", body={"x": 1})
        second = activities.paid_post(work, "otel-step", "https://unit.example/ok", body={"x": 1})
        assert first == second and calls["n"] == 1

        with pytest.raises(DomainError) as err_429:
            activities.paid_post(work, "otel-429", "https://unit.example/rate-limit", body={"x": 2})
        assert err_429.value.code == "AI_RATE_LIMIT"

        with pytest.raises(DomainError) as err_timeout:
            activities.paid_post(work, "otel-timeout", "https://unit.example/timeout", body={"x": 3})
        assert err_timeout.value.code == "AI_OUTCOME_UNKNOWN"

        ai_spans = [span for span in spans.get_finished_spans() if span.name.startswith("ai.paid_post")]
        assert len(ai_spans) == 4
        assert any(span.attributes.get("ai.prompt_tokens") == 120 for span in ai_spans)
        assert any(span.attributes.get("cbam.cached") is True for span in ai_spans)
        assert _metric_sum(metrics_reader, "cbam.ai.tokens") == 230
        assert _metric_sum(metrics_reader, "cbam.ai.paid_calls") == 4
        assert _metric_sum(metrics_reader, "cbam.business.events") >= 1
    finally:
        telemetry.shutdown()


def test_genai_foundry_spans_otel_logs_and_health_probe_filtering(tmp_path):
    spans = InMemorySpanExporter()
    metrics_reader = InMemoryMetricReader()
    logs = InMemoryLogRecordExporter()
    telemetry = configure_telemetry(
        Config(mode="local", role="execution", directory=tmp_path),
        span_exporter=spans,
        metric_reader=metrics_reader,
        log_exporter=logs,
        configure_logging=False,
    )
    try:
        harness = Harness(tmp_path / "genai")
        app = create_app(harness.config, harness.store, harness.documents)
        client = TestClient(app)
        assert client.get("/healthz").status_code == 200
        assert client.get("/readyz").status_code == 200
        assert not any(
            span.name in ("http GET /healthz", "http GET /readyz") for span in spans.get_finished_spans()
        )

        # Delivery trace bridge preserves parent trace across outbox and result/<id> return path
        tracer = get_instruments().tracer
        with tracer.start_as_current_span("http POST /api/growth/scan") as root_span:
            root_trace_id = format(root_span.get_span_context().trace_id, "032x")
            remember_delivery_trace("ch-abc123")
        with tracer.start_as_current_span(
            "outbox.relay business", context=recall_delivery_trace("result/ch-abc123")
        ) as relayed:
            assert format(relayed.get_span_context().trace_id, "032x") == root_trace_id

        # Real chat payload emits OTel GenAI semconv spans + correlated OTel log records
        item = fixture(0)
        shipment = item["shipment"]
        harness.service.register("importer-a", shipment, actor())
        doc = harness.documents.retain(
            "importer-a", shipment["id"], f"{shipment['id']}.pdf", render_document(shipment, item["facts"])
        )
        harness.service.attach("importer-a", shipment["id"], doc, actor(), 1)
        execution = harness.store.list("importer-a", "execution/")[0]
        work = {key: execution[key] for key in ("instanceId", "scope", "kind", "input")}

        def respond(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={
                    "id": "chatcmpl-test-42",
                    "model": "gpt-6-luna-2026-09-22",
                    "usage": {
                        "prompt_tokens": 210,
                        "completion_tokens": 45,
                        "prompt_tokens_details": {"cached_tokens": 64},
                    },
                    "choices": [
                        {
                            "finish_reason": "tool_calls",
                            "message": {
                                "role": "assistant",
                                "content": None,
                                "tool_calls": [
                                    {
                                        "id": "call_1",
                                        "type": "function",
                                        "function": {"name": "list_signals", "arguments": "{}"},
                                    }
                                ],
                            },
                        }
                    ],
                },
            )

        activities = Activities(
            replace(harness.config, foundry_endpoint="https://ch-foundry.cognitiveservices.azure.com"),
            harness.store,
            harness.documents,
            _Cred(),
            httpx.Client(transport=httpx.MockTransport(respond)),
        )
        activities.paid_post(
            work,
            "evidence-model",
            "https://ch-foundry.cognitiveservices.azure.com/openai/deployments/evidence/chat/completions",
            body={"messages": [{"role": "user", "content": "extract"}], "max_completion_tokens": 1800},
        )
        activities.retain_result(None, {"work": work, "result": {"status": "Completed"}})

        finished = spans.get_finished_spans()
        chat_span = next(span for span in finished if span.name == "chat gpt-6-luna")
        assert chat_span.attributes["gen_ai.operation.name"] == "chat"
        assert chat_span.attributes["gen_ai.system"] == "azure.ai.openai"
        assert chat_span.attributes["gen_ai.provider.name"] == "azure.ai.openai"
        assert chat_span.attributes["gen_ai.request.model"] == "gpt-6-luna"
        assert chat_span.attributes["gen_ai.response.model"] == "gpt-6-luna-2026-09-22"
        assert chat_span.attributes["gen_ai.response.id"] == "chatcmpl-test-42"
        assert chat_span.attributes["gen_ai.usage.input_tokens"] == 210
        assert chat_span.attributes["gen_ai.usage.output_tokens"] == 45
        assert chat_span.attributes["gen_ai.usage.cache_read.input_tokens"] == 64
        assert chat_span.attributes["gen_ai.agent.name"] == "cbam-evidence-extractor"
        assert chat_span.attributes["gen_ai.conversation.id"] == work["instanceId"]
        assert "gen_ai.input.messages" in chat_span.attributes
        assert "gen_ai.output.messages" in chat_span.attributes

        agent_span = next(span for span in finished if span.name == "invoke_agent cbam-evidence-extractor")
        assert agent_span.attributes["gen_ai.operation.name"] == "invoke_agent"
        assert agent_span.attributes["gen_ai.system"] == "azure.ai.openai"
        assert agent_span.attributes["gen_ai.agent.id"] == "cbam-evidence-extractor:1.0.0"

        exported_logs = logs.get_finished_logs()
        assert any("genai_chat_completed" in str(entry.log_record.body) for entry in exported_logs)
        assert any("agent_run_completed" in str(entry.log_record.body) for entry in exported_logs)
    finally:
        telemetry.shutdown()
