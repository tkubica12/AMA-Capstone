from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass

import pytest

from carbon_harbor import workflows
from carbon_harbor.activities import Activities
from carbon_harbor.auth import Actor
from carbon_harbor.config import Config
from carbon_harbor.documents import Documents
from carbon_harbor.domain import DomainError
from carbon_harbor.fixtures import fixture, render_document
from carbon_harbor.service import Service
from carbon_harbor.store import Store


def actor(role="operator", scope="importer-a"):
    return Actor(
        f"test-{role}",
        [f"{scope}.operator"] + ([f"{scope}.{role}"] if role != "operator" else []),
        "Synthetic local test identity",
    )


@dataclass
class Call:
    name: str
    input: dict


class Context:
    """Unit-test driver only. Managed scheduler behavior is verified separately in Azure."""

    def call_activity(self, name, *, input, retry_policy=None):
        return Call(name, deepcopy(input))

    def create_timer(self, value):
        return Call("test_timer", {"seconds": value.total_seconds()})

    def set_custom_status(self, value):
        self.status = deepcopy(value)


def drive(function, work, activities, history=None):
    recorded, cursor = [], 0
    generator = function(Context(), deepcopy(work))
    try:
        task = next(generator)
        while True:
            if history is not None:
                previous = history[cursor]
                assert previous["call"] == task
                value = deepcopy(previous["result"])
                cursor += 1
            else:
                try:
                    value = (
                        None
                        if task.name == "test_timer"
                        else getattr(activities, task.name)(None, task.input)
                    )
                except DomainError as error:
                    task = generator.throw(error)
                    continue
            recorded.append({"call": task, "result": deepcopy(value)})
            task = generator.send(deepcopy(value))
    except StopIteration as completed:
        if history is not None:
            assert cursor == len(history)
        return completed.value, recorded


class Harness:
    def __init__(self, directory):
        self.config = Config(directory=directory, public=directory / "public")
        self.store = Store(directory / "events.sqlite")
        self.store.initialize()
        self.documents = Documents(self.config)
        self.service = Service(self.store)
        self.activities = Activities(self.config, self.store, self.documents)
        self.histories = {}

    def drain(self, limit=1000):
        processed = 0
        while messages := self.store.pending():
            for message in messages:
                assert processed < limit
                if message["target"] == "durable":
                    body = message["body"]
                    if body["action"] == "start":
                        work = body["work"]
                        function = getattr(workflows, work["kind"])
                        _, history = drive(function, work, self.activities)
                        self.histories[work["instanceId"]] = history
                else:
                    self.service.process(message)
                self.store.published(message["id"])
                processed += 1
        return processed

    def ingest(self, item=None, actual=False):
        item = deepcopy(item or fixture())
        shipment, scope, identifier = item["shipment"], item["shipment"]["importer"], item["shipment"]["id"]
        self.service.register(scope, shipment, actor(scope=scope))
        document = self.documents.retain(
            scope, identifier, f"{identifier}.pdf", render_document(shipment, item["facts"])
        )
        self.service.attach(scope, identifier, document, actor(scope=scope), 1)
        self.drain()
        if actual:
            state = self.store.read(scope, f"shipment/{identifier}")
            self.service.synthetic_verification(scope, identifier, actor(scope=scope), state["revision"])
            self.drain()
        return self.store.read(scope, f"shipment/{identifier}")

    def approved(self):
        self.ingest()
        artifact = self.service.prepare("importer-a", actor())
        self.service.approval("importer-a", "finance", actor("finance"), artifact["digest"], 1)
        self.service.approval("importer-a", "declarant", actor("declarant"), artifact["digest"], 2)
        return artifact


@pytest.fixture
def harness(tmp_path):
    return Harness(tmp_path)
