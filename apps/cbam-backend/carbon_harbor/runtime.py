from __future__ import annotations

import json
import logging
import signal
import threading
import time
from datetime import UTC, datetime
from urllib.parse import urlparse

import grpc
from azure.core.exceptions import AzureError
from azure.identity import AzureCliCredential, ManagedIdentityCredential
from azure.servicebus import ServiceBusClient, ServiceBusMessage, TransportType
from azure.servicebus.exceptions import ServiceBusError
from durabletask.azuremanaged.client import DurableTaskSchedulerClient
from durabletask.azuremanaged.worker import DurableTaskSchedulerWorker
from durabletask.client import OrchestrationStatus
from durabletask.internal.orchestrator_service_pb2 import OrchestrationIdReusePolicy
from durabletask.worker import (
    ConcurrencyOptions,
    VersionFailureStrategy,
    VersioningOptions,
    VersionMatchStrategy,
)
from opentelemetry.trace import SpanKind, Status, StatusCode

from . import workflows
from .activities import Activities, FailureProperties
from .config import Config
from .documents import Documents
from .domain import DomainError, canonical, digest, importer_of, require, valid_partition
from .service import Service
from .store import SCOPES, Store
from .telemetry import extract_context, get_instruments, inject_traceparent, recall_delivery_trace

LOG = logging.getLogger("carbon_harbor.runtime")
VERSION = "1.0.0"


class CachedCliCredential:
    """Local-only: reuse CLI tokens and retry transient CLI start failures; one CLI call per scope per token."""

    def __init__(self, inner=None, attempts: int = 3, margin: int = 300):
        self.inner, self.attempts, self.margin = inner or AzureCliCredential(), attempts, margin
        self.tokens, self.lock = {}, threading.Lock()

    def get_token(self, *scopes, **kwargs):
        key = (scopes, kwargs.get("tenant_id"))
        with self.lock:
            token = self.tokens.get(key)
            if token and token.expires_on - time.time() > self.margin:
                return token
            for attempt in range(self.attempts):
                try:
                    token = self.inner.get_token(*scopes, **kwargs)
                    break
                except AzureError:
                    if attempt == self.attempts - 1:
                        raise
                    time.sleep(1 + attempt)
            self.tokens[key] = token
            return token

    def close(self) -> None:
        self.inner.close()


class Runtime:
    def __init__(self, config: Config):
        self.config = config
        self.credential = (
            ManagedIdentityCredential(client_id=config.identity_client_id)
            if config.mode == "azure"
            else CachedCliCredential()
        )
        self.store = (
            Store(server=config.sql_server, database=config.sql_database, credential=self.credential)
            if config.mode == "azure"
            else Store(config.directory / "events.sqlite")
        )
        if config.mode == "local":
            self.store.initialize()
        self.documents, self.service = Documents(config, self.credential), Service(self.store)
        self.activities = Activities(config, self.store, self.documents, self.credential)
        self.stopping = threading.Event()
        self.threads: list[threading.Thread] = []
        self.worker, self.client, self.bus = None, None, None
        self.last_error: str | None = None

    def start(self) -> None:
        config = self.config
        require(
            config.scheduler_endpoint,
            "CONFIGURATION",
            "Set DURABLE_TASK_ENDPOINT to the managed scheduler or a local Durable Task emulator.",
        )
        endpoint = urlparse(config.scheduler_endpoint)
        local_emulator = (
            config.mode == "local"
            and endpoint.scheme == "http"
            and endpoint.hostname in ("localhost", "127.0.0.1", "::1")
        )
        require(
            endpoint.scheme == "https" or local_emulator,
            "CONFIGURATION",
            "Only HTTPS managed scheduling or an explicit loopback emulator is supported.",
        )
        options = {
            "host_address": config.scheduler_endpoint,
            "taskhub": config.taskhub,
            "token_credential": None if local_emulator else self.credential,
            "secure_channel": not local_emulator,
        }
        if config.role in ("api", "execution"):
            self.client = DurableTaskSchedulerClient(**options, default_version=VERSION)
        if config.mode == "azure" and config.role in ("api", "business"):
            self.bus = ServiceBusClient(
                config.bus_namespace,
                self.credential,
                transport_type=TransportType.AmqpOverWebsocket,
                retry_total=2,
            )
        if config.role == "execution" or config.mode == "local":
            self.worker = DurableTaskSchedulerWorker(
                **options,
                concurrency_options=ConcurrencyOptions(
                    maximum_concurrent_activity_work_items=2,
                    maximum_concurrent_orchestration_work_items=2,
                    maximum_thread_pool_workers=6,
                ),
                exception_properties_provider=FailureProperties(),
            )
            self.worker.use_versioning(
                VersioningOptions(
                    version=VERSION,
                    default_version=VERSION,
                    match_strategy=VersionMatchStrategy.STRICT,
                    failure_strategy=VersionFailureStrategy.FAIL,
                )
            )
            for name in ("document_case", "calculation_case", "commercial_case", "growth_scan"):
                self.worker.add_orchestrator(getattr(workflows, name))
            for name in (
                "case_current",
                "document_open",
                "document_poll",
                "document_model",
                "document_validate",
                "calculate_case",
                "commercial_model",
                "commercial_tool",
                "growth_model",
                "growth_tool",
                "retain_result",
            ):
                self.worker.add_activity(getattr(self.activities, name))
            self.worker.start()
        if config.role == "api":
            self.spawn(self.relay, "outbox-relay")
        if config.role == "business":
            self.spawn(self.consume, "business-consumer")

    def spawn(self, function, name: str) -> None:
        def supervised():
            try:
                function()
            except Exception:
                self.last_error = f"{name} stopped unexpectedly"
                LOG.exception("runtime_thread_failed name=%s", name)
                self.stopping.set()

        thread = threading.Thread(target=supervised, name=name, daemon=True)
        self.threads.append(thread)
        thread.start()

    def healthy(self) -> bool:
        return not self.stopping.is_set() and all(thread.is_alive() for thread in self.threads)

    def schedule(self, message: dict) -> None:
        body, scope = message["body"], message["scope"]
        instruments = get_instruments()
        with instruments.tracer.start_as_current_span(
            f"durable.schedule {body.get('action', 'unknown')}",
            kind=SpanKind.PRODUCER,
            attributes={
                "cbam.scope": scope,
                "cbam.action": str(body.get("action", "")),
                "cbam.instance_id": str(
                    body.get("instanceId") or (body.get("work") or {}).get("instanceId") or ""
                ),
            },
        ):
            if body["action"] == "terminate":
                state = self.client.get_orchestration_state(body["instanceId"], fetch_payloads=False)
                if state and state.runtime_status in (
                    OrchestrationStatus.RUNNING,
                    OrchestrationStatus.PENDING,
                    OrchestrationStatus.SUSPENDED,
                ):
                    self.client.terminate_orchestration(body["instanceId"], recursive=True)
                return
            require(body["action"] == "start", "WORK_ACTION", "Unknown Durable intent.")
            work = body["work"]
            require(work["scope"] == scope, "EXECUTION_SCOPE", "Work belongs to another importer.", 403)
            execution = self.store.read(scope, f"execution/{work['instanceId']}")
            require(
                execution and execution["payloadHash"] == digest(work),
                "EXECUTION_SCOPE",
                "Durable intent has no exact business owner.",
                403,
            )
            if execution["status"] != "Requested":
                return
            state = self.client.get_orchestration_state(work["instanceId"])
            if state is None:
                try:
                    self.client.schedule_new_orchestration(
                        work["kind"],
                        input=work,
                        instance_id=work["instanceId"],
                        version=VERSION,
                        reuse_id_policy=OrchestrationIdReusePolicy(replaceableStatus=[]),
                    )
                    LOG.info(
                        "durable_scheduled kind=%s instance=%s scope=%s",
                        work["kind"],
                        work["instanceId"],
                        scope,
                    )
                    return
                except grpc.RpcError as error:
                    if error.code() != grpc.StatusCode.ALREADY_EXISTS:
                        raise
                    state = self.client.get_orchestration_state(work["instanceId"])
            require(
                state and state.name == work["kind"] and digest(state.get_input()) == digest(work),
                "EXECUTION_ID_CONFLICT",
                "A scheduler instance exists with different work.",
                409,
            )

    def held(self, message: dict, cache: dict[str, tuple[bool, list[str]]]) -> str | None:
        """Closed epochs start no new work; rehearsal faults hold work unpublished to simulate a stall."""
        scope = message["scope"]
        if scope not in cache:
            cache[scope] = (
                self.store.partition(importer_of(scope)) == scope,
                self.store.demo_faults(scope),
            )
        current, faults = cache[scope]
        body = message["body"]
        starts_work = message["target"] == "durable" and body.get("action") == "start"
        if not current:
            # Faults of a closed epoch can no longer be cleared; never let them hold its messages.
            return "closed" if starts_work else None
        if starts_work:
            return "stalled" if "stall-processing" in faults else None
        if body.get("kind") in ("filing", "filing-reconcile") and "stall-filing" in faults:
            return "stalled"
        return None

    def relay(self) -> None:
        sender = self.bus.get_queue_sender("business") if self.bus else None
        last_reconciliation = 0
        instruments = get_instruments()
        try:
            while not self.stopping.is_set():
                cache: dict[str, tuple[bool, list[str]]] = {}
                for message in self.store.pending(100):
                    parent_context = recall_delivery_trace(message["id"])
                    relay_attrs: dict[str, str] = {
                        "cbam.delivery_id": message["id"],
                        "cbam.scope": message["scope"],
                        "cbam.target": message["target"],
                    }
                    if message["target"] == "business":
                        relay_attrs["messaging.system"] = "azure.servicebus"
                        relay_attrs["messaging.destination.name"] = "business"
                    with instruments.tracer.start_as_current_span(
                        f"outbox.relay {message['target']}",
                        context=parent_context,
                        kind=SpanKind.PRODUCER,
                        attributes=relay_attrs,
                    ) as span:
                        try:
                            hold = self.held(message, cache)
                            if hold == "stalled":
                                instruments.outbox_deliveries.add(
                                    1, {"target": message["target"], "outcome": "held"}
                                )
                                continue
                            if hold == "closed":
                                self.store.published(message["id"])
                                instruments.outbox_deliveries.add(
                                    1, {"target": message["target"], "outcome": "closed"}
                                )
                                continue
                            if message["target"] == "durable":
                                self.schedule(message)
                            elif sender:
                                sender.send_messages(
                                    ServiceBusMessage(
                                        canonical(
                                            {
                                                "id": message["id"],
                                                "scope": message["scope"],
                                                "body": message["body"],
                                            }
                                        ),
                                        message_id=message["id"],
                                        content_type="application/json",
                                        application_properties=inject_traceparent(),
                                    )
                                )
                            else:
                                self.service.process(message)
                            self.store.published(message["id"])
                            instruments.outbox_deliveries.add(
                                1, {"target": message["target"], "outcome": "published"}
                            )
                            LOG.info(
                                "outbox_published id=%s target=%s scope=%s",
                                message["id"],
                                message["target"],
                                message["scope"],
                            )
                        except (AzureError, grpc.RpcError, DomainError) as error:
                            span.set_status(Status(StatusCode.ERROR, type(error).__name__))
                            self.store.failed(message["id"], error)
                            instruments.outbox_deliveries.add(
                                1, {"target": message["target"], "outcome": "failed"}
                            )
                            LOG.exception("outbox_delivery_failed id=%s", message["id"])
                            self.stopping.wait(min(2 ** message["attempts"], 16))
                if time.monotonic() - last_reconciliation >= 30:
                    self.reconcile_executions()
                    last_reconciliation = time.monotonic()
                self.stopping.wait(1)
        finally:
            if sender:
                sender.close()

    def reconcile_executions(self) -> None:
        for importer in SCOPES:
            scope = self.store.partition(importer)
            for execution in self.store.list(scope, "execution/"):
                if execution["status"] != "Requested":
                    continue
                requested = datetime.fromisoformat(execution["requestedAt"].replace("Z", "+00:00"))
                if (datetime.now(UTC) - requested).total_seconds() < 180:
                    continue
                state = self.client.get_orchestration_state(execution["instanceId"], fetch_payloads=False)
                if state and state.runtime_status in (
                    OrchestrationStatus.FAILED,
                    OrchestrationStatus.TERMINATED,
                ):
                    if self.store.operation(scope, f"result/{execution['instanceId']}"):
                        continue
                    work = {key: execution[key] for key in ("instanceId", "scope", "kind", "input")}
                    self.store.publish_result(
                        work,
                        {
                            "status": "Failed",
                            "code": "DURABLE_RUNTIME_TERMINAL",
                            "message": "The scheduler stopped before publishing a business result. Inspect execution history; "
                            "paid calls must not be blindly restarted.",
                        },
                    )
                    LOG.error(
                        "terminal_execution_reconciled instance=%s status=%s",
                        execution["instanceId"],
                        state.runtime_status.name,
                    )

    def consume(self) -> None:
        instruments = get_instruments()
        with self.bus.get_queue_receiver("business", max_wait_time=5, prefetch_count=0) as receiver:
            while not self.stopping.is_set():
                for message in receiver.receive_messages(max_message_count=1, max_wait_time=5):
                    parent_context = extract_context(message.application_properties)
                    with instruments.tracer.start_as_current_span(
                        "servicebus.consume business",
                        context=parent_context,
                        kind=SpanKind.CONSUMER,
                        attributes={
                            "messaging.system": "azure.servicebus",
                            "messaging.destination.name": "business",
                            "messaging.operation.type": "receive",
                            "messaging.message.id": str(message.message_id or ""),
                        },
                    ) as span:
                        try:
                            value = json.loads(str(message))
                            require(
                                isinstance(value, dict)
                                and set(value) == {"id", "scope", "body"}
                                and isinstance(value["id"], str)
                                and len(value["id"]) <= 160
                                and valid_partition(value["scope"])
                                and isinstance(value["body"], dict),
                                "BUS_SCHEMA",
                                "Invalid business message envelope.",
                            )
                            span.set_attribute("cbam.scope", value["scope"])
                            self.service.process(value)
                            receiver.complete_message(message)
                            LOG.info(
                                "business_message_processed id=%s scope=%s kind=%s",
                                value["id"],
                                value["scope"],
                                value["body"].get("kind", "unknown"),
                            )
                        except (ValueError, DomainError) as error:
                            span.set_status(Status(StatusCode.ERROR, getattr(error, "code", "BUS_SCHEMA")))
                            LOG.exception("business_message_rejected id=%s", message.message_id)
                            if isinstance(error, DomainError) and error.status >= 500:
                                self.stopping.wait(min(2**message.delivery_count, 20))
                                receiver.abandon_message(message)
                            else:
                                receiver.dead_letter_message(
                                    message,
                                    reason=getattr(error, "code", "BUS_SCHEMA"),
                                    error_description=str(error)[:2000],
                                )
                        except ServiceBusError:
                            span.set_status(Status(StatusCode.ERROR, "ServiceBusError"))
                            LOG.exception("business_settlement_failed id=%s", message.message_id)
                            raise

    def run_worker(self) -> None:
        for name in ("SIGINT", "SIGTERM"):
            signal.signal(getattr(signal, name), lambda *_: self.stopping.set())
        self.start()
        try:
            while not self.stopping.wait(1):
                pass
            require(not self.last_error, "RUNTIME_FAILED", self.last_error or "Runtime failed.", 503)
        finally:
            self.stop()

    def stop(self) -> None:
        self.stopping.set()
        if self.worker:
            self.worker.stop()
        for thread in self.threads:
            thread.join(timeout=30)
        if self.bus:
            self.bus.close()
        self.activities.http.close()
        self.credential.close()
