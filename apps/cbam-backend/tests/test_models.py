"""Explicit model-family request semantics and the invented-absent-field regression."""

import json
import re
from copy import deepcopy
from dataclasses import replace
from types import SimpleNamespace

import httpx
import pytest
from conftest import Harness, actor

from carbon_harbor.activities import Activities
from carbon_harbor.config import Config
from carbon_harbor.documents import LABELS, extraction_request, local_fields, pdf_lines, validate_extraction
from carbon_harbor.domain import DomainError
from carbon_harbor.fixtures import fixture, render_document
from carbon_harbor.models import DEFAULT_FAMILY, FAMILIES, model_identity, model_request

SCOPE = "importer-a"
LUNA = "gpt-6-luna-2026-09-22"


def rejected(code, function, *args, **kwargs):
    with pytest.raises(DomainError) as error:
        function(*args, **kwargs)
    assert error.value.code == code
    return error.value


class Credential:
    def get_token(self, *scopes, **kwargs):
        return SimpleNamespace(token="unit-only", expires_on=4_102_444_800)


def test_each_family_has_explicit_request_semantics_and_unknown_families_fail_closed(monkeypatch):
    body = {"messages": [{"role": "user", "content": "x"}], "tools": []}
    assert DEFAULT_FAMILY == "gpt-6-luna" and Config().model_family == "gpt-6-luna"
    assert model_request("gpt-6-luna", body, 1800) == {
        **body,
        "max_completion_tokens": 1800,
        "reasoning_effort": "none",
    }
    assert model_request("gpt-4.1-mini", body, 4000) == {**body, "max_tokens": 4000, "temperature": 0}
    assert set(FAMILIES) == {"gpt-6-luna", "gpt-4.1-mini"}
    assert rejected("MODEL_FAMILY", model_request, "gpt-5.6-luna", body, 1800).status == 503
    rejected("MODEL_FAMILY", model_request, "gpt-6-luna", {**body, "temperature": 0}, 1800)
    monkeypatch.setenv("MODEL_FAMILY", "gpt-5.6-luna")
    rejected("CONFIGURATION", Config.load)
    monkeypatch.setenv("MODEL_FAMILY", "gpt-4.1-mini")
    assert Config.load().model_family == "gpt-4.1-mini"
    monkeypatch.delenv("MODEL_FAMILY")
    assert Config.load().model_family == "gpt-6-luna"


def test_a_deployment_answering_as_another_model_is_not_used():
    model_identity("gpt-6-luna", {"model": LUNA})
    model_identity("gpt-6-luna", {"model": "gpt-6-luna"})
    model_identity("gpt-4.1-mini", {"model": "gpt-4.1-mini-2025-04-14"})
    for identity in (
        "gpt-5.6-luna-2026-07-09",
        "gpt-4.1-mini-2025-04-14",
        None,
        "gpt-6-lunatic",
        "gpt-6-luna-mini-2026-09-22",
    ):
        assert rejected("MODEL_IDENTITY", model_identity, "gpt-6-luna", {"model": identity}).status == 502


def test_evidence_names_how_the_source_was_read_including_older_payloads():
    item = fixture(0)
    data = render_document(item["shipment"], item["facts"])
    lines = pdf_lines(data)
    fields = local_fields(lines["lines"])
    pdf, xlsx = {"digest": "unit", "type": "pdf"}, {"digest": "unit", "type": "xlsx"}
    model = {"model": LUNA, "usage": {}, "id": "unit"}
    cases = (
        (pdf, {**lines, "reader": "pdf-text"}, "Local PDF text layer (no OCR) + Foundry"),
        (pdf, lines, "Local PDF text layer (no OCR) + Foundry"),
        (pdf, {**lines, "ready": True}, "Document Intelligence + Foundry"),
        (pdf, {**lines, "ready": True, "reader": "document-intelligence"}, "Document Intelligence + Foundry"),
        (xlsx, {"lines": lines["lines"], "documentPages": None}, "XLSX parser + Foundry"),
    )
    for document, opened, label in cases:
        evidence = validate_extraction(document, item["shipment"], opened, fields, mode="local", model=model)
        assert evidence["extractor"] == label


def model(sent: list, identity: str = LUNA, invent: bool = False):
    """Unit-only extraction stand-in: reads labelled lines and optionally invents the absent Indirect value."""

    def respond(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        sent.append(body)
        source = body["messages"][1]["content"].split("SOURCE:\n", 1)[1]
        lines = [
            {"anchor": anchor, "text": text}
            for anchor, text in re.findall(r"^\[([^\]]+)\] (.*)$", source, re.M)
        ]
        fields = {
            field["name"]: {"value": field["value"], "anchor": field["anchor"]}
            for field in local_fields(lines)
        }
        if invent and fields["indirect"]["value"] is None:
            direct = next(line for line in lines if line["text"].startswith("Direct:"))
            fields["indirect"] = {"value": "Indirect: 0.4", "anchor": direct["anchor"]}
        return httpx.Response(
            200,
            json={
                "id": "unit-extraction",
                "model": identity,
                "usage": {"prompt_tokens": 1, "completion_tokens": 1},
                "choices": [
                    {"finish_reason": "stop", "message": {"content": json.dumps({"fields": fields})}}
                ],
            },
        )

    return respond


def foundry(harness: Harness, respond, family: str = "gpt-6-luna") -> Harness:
    harness.activities = Activities(
        replace(harness.config, foundry_endpoint="https://unit.example", model_family=family),
        harness.store,
        harness.documents,
        Credential(),
        httpx.Client(transport=httpx.MockTransport(respond)),
    )
    return harness


def gap(harness: Harness) -> dict:
    item = fixture(2)
    shipment = item["shipment"]
    harness.service.register(SCOPE, shipment, actor())
    source = render_document(shipment, item["facts"], variant="missing")
    document = harness.documents.retain(SCOPE, shipment["id"], f"{shipment['id']}.pdf", source)
    harness.service.attach(SCOPE, shipment["id"], document, actor(), 1)
    harness.drain()
    return harness.store.read(SCOPE, "shipment/SHP-034")


def test_extraction_requests_use_the_family_semantics_and_reject_another_model(tmp_path):
    sent = []
    harness = foundry(Harness(tmp_path / "luna"), model(sent))
    harness.ingest(fixture(0))
    assert harness.store.read(SCOPE, "shipment/SHP-026")["status"] == "Ready"
    assert sent[0]["max_completion_tokens"] == 1800 and sent[0]["reasoning_effort"] == "none"
    assert "max_tokens" not in sent[0] and "temperature" not in sent[0]
    evidence = harness.store.read(SCOPE, "shipment/SHP-026")["evidence"]
    assert evidence["modelIdentity"] == LUNA and evidence["promptVersion"] == "evidence-fields-v5"
    assert evidence["extractor"] == "Local PDF text layer (no OCR) + Foundry"
    other = foundry(Harness(tmp_path / "other"), model([], identity="gpt-5.6-luna-2026-07-09"))
    other.ingest(fixture(0))
    state = other.store.read(SCOPE, "shipment/SHP-026")
    assert state["status"] == "NeedsReview" and state["exception"]["code"] == "MODEL_IDENTITY"
    assert state["evidence"] is None and state["calculation"] is None


def test_absent_label_admits_only_null_in_the_extraction_schema():
    item = fixture(2)
    lines = pdf_lines(render_document(item["shipment"], item["facts"], variant="missing"))["lines"]
    schema = extraction_request(lines)["response_format"]["json_schema"]["schema"]["properties"]["fields"]
    assert schema["properties"]["indirect"]["properties"] == {
        "value": {"type": "null"},
        "anchor": {"type": ["string", "null"], "enum": [None]},
    }
    declared = next(line["anchor"] for line in lines if line["text"].startswith("Direct:"))
    assert schema["properties"]["direct"]["properties"]["anchor"]["enum"] == [declared, None]
    assert set(schema["required"]) == set(LABELS)


def test_an_invented_absent_value_is_the_same_evidence_gap_as_a_missing_value(tmp_path):
    item = fixture(2)
    data = render_document(item["shipment"], item["facts"], variant="missing")
    opened = {**pdf_lines(data), "reader": "pdf-text"}
    document = {"digest": "unit", "type": "pdf"}
    absent = local_fields(opened["lines"])
    direct = next(line for line in opened["lines"] if line["text"].startswith("Direct:"))
    precursor = next(line for line in opened["lines"] if line["text"].startswith("Precursor indirect:"))
    expected = rejected(
        "MISSING_FIELD", validate_extraction, document, item["shipment"], opened, absent, mode="local"
    )
    for value, anchor in (
        ("Indirect: 0.4", direct["anchor"]),
        ("Indirect", precursor["anchor"]),
        ("0.09", None),
    ):
        invented = deepcopy(absent)
        next(field for field in invented if field["name"] == "indirect").update(value=value, anchor=anchor)
        error = rejected(
            "MISSING_FIELD", validate_extraction, document, item["shipment"], opened, invented, mode="local"
        )
        assert str(error) == str(expected) == "Missing critical field indirect."
    present = local_fields(pdf_lines(render_document(item["shipment"], item["facts"]))["lines"])
    forged = deepcopy(present)
    next(field for field in forged if field["name"] == "indirect")["value"] = "0.01"
    opened_present = pdf_lines(render_document(item["shipment"], item["facts"]))
    rejected(
        "UNSOURCED_FIELD",
        validate_extraction,
        document,
        item["shipment"],
        opened_present,
        forged,
        mode="local",
    )

    genuine = gap(Harness(tmp_path / "genuine"))
    sent = []
    harness = foundry(Harness(tmp_path / "invented"), model(sent, invent=True))
    invented = gap(harness)
    assert sent and sent[0]["response_format"]["json_schema"]["strict"] is True
    for state in (genuine, invented):
        assert state["status"] == "NeedsReview" and state["evidence"] is None and state["calculation"] is None
    assert invented["exception"]["code"] == genuine["exception"]["code"] == "MISSING_FIELD"
    assert invented["exception"]["message"] == genuine["exception"]["message"]
    request = harness.service.clarify(SCOPE, "SHP-034", actor(), invented["revision"])
    assert request["adapter"] == "MOCK_SUPPLIER_REQUEST_NO_MESSAGE_SENT"
    state = harness.store.read(SCOPE, "shipment/SHP-034")
    customs = {**state["shipment"]["customs"], "mass": item["shipment"]["mass"], "revision": 2}
    harness.service.correct_customs(SCOPE, "SHP-034", customs, actor(), state["revision"])
    harness.drain()
    state = harness.store.read(SCOPE, "shipment/SHP-034")
    clean = render_document(item["shipment"], item["facts"], "xlsx", template=1)
    document = harness.documents.retain(SCOPE, "SHP-034", "SHP-034-clean.xlsx", clean)
    harness.service.attach(SCOPE, "SHP-034", document, actor(), state["revision"])
    harness.drain()
    state = harness.store.read(SCOPE, "shipment/SHP-034")
    assert state["status"] == "Ready" and state["evidence"]["facts"] == item["facts"]
    assert state["evidence"]["discardedWithoutSource"] == []


def test_surrounding_whitespace_is_layout_but_content_must_match_exactly():
    item = fixture(0)
    opened = {**pdf_lines(render_document(item["shipment"], item["facts"])), "reader": "pdf-text"}
    document = {"digest": "unit", "type": "pdf"}
    padded = [
        {**field, "value": f" {field['value']} " if field["value"] is not None else None}
        for field in local_fields(opened["lines"])
    ]
    evidence = validate_extraction(document, item["shipment"], opened, padded, mode="local")
    assert evidence["facts"] == item["facts"]
    assert all(field["value"] == field["value"].strip() for field in evidence["fields"] if field["value"])
    altered = deepcopy(padded)
    next(field for field in altered if field["name"] == "direct")["value"] = " 0.75 "
    rejected(
        "UNSOURCED_FIELD", validate_extraction, document, item["shipment"], opened, altered, mode="local"
    )
