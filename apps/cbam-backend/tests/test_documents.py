import io
import time
import zipfile

import pytest
from pypdf import PdfWriter

from carbon_harbor.documents import (
    LABELS,
    extraction_request,
    local_fields,
    pdf_lines,
    validate_extraction,
    workbook_lines,
)
from carbon_harbor.domain import DomainError, digest
from carbon_harbor.fixtures import fixture, generate, render_document, spreadsheet


def test_fixture_bytes_and_holdout_truth_are_deterministic(tmp_path):
    first = generate(tmp_path / "first")
    time.sleep(1.1)
    second = generate(tmp_path / "second")
    assert first == second
    assert len(first["holdout"]) == 12 and len(first["demo"]) == 6 and len(first["annual"]) == 200
    assert all(
        digest((tmp_path / "second" / row["name"]).read_bytes()) == row["sha256"] for row in first["files"]
    )


@pytest.mark.parametrize("index", range(12))
def test_frozen_unseen_local_holdout_schema_and_exact_provenance(harness, tmp_path, index):
    row = generate(tmp_path / "fixtures")["holdout"][index]
    data = (tmp_path / "fixtures" / row["name"]).read_bytes()
    source = harness.documents.retain("importer-a", row["shipment"]["id"], row["name"], data)
    opened = (
        {"lines": workbook_lines(data), "documentPages": None}
        if row["name"].endswith(".xlsx")
        else pdf_lines(data)
    )
    if row["expected"] == "REVIEW":
        with pytest.raises(DomainError):
            validate_extraction(source, row["shipment"], opened, local_fields(opened["lines"]), mode="local")
    else:
        evidence = validate_extraction(
            source, row["shipment"], opened, local_fields(opened["lines"]), mode="local"
        )
        assert evidence["facts"] == row["facts"]
        assert evidence["verification"] is None
        assert all(field["anchor"] is not None for field in evidence["fields"] if field["value"] is not None)


def test_forged_anchor_duplicated_label_and_cross_scope_facts_are_not_accepted(harness):
    row = fixture()
    data = render_document(row["shipment"], row["facts"])
    source = harness.documents.retain("importer-a", row["shipment"]["id"], "evidence.pdf", data)
    opened = pdf_lines(data)
    fields = local_fields(opened["lines"])
    fields[0]["anchor"] = "p1:l999"
    with pytest.raises(DomainError):
        validate_extraction(source, row["shipment"], opened, fields, mode="local")
    opened["lines"].append({"anchor": "p2:l1", "text": "Direct: 9.99"})
    with pytest.raises(DomainError):
        validate_extraction(source, row["shipment"], opened, local_fields(opened["lines"]), mode="local")


def test_model_schema_requires_absent_precursor_fields_without_weakening_provenance(harness, monkeypatch):
    row = fixture()
    harness.ingest(row)
    execution = next(
        item for item in harness.store.list("importer-a", "execution/") if item["kind"] == "document_case"
    )
    work = {key: execution[key] for key in ("instanceId", "scope", "kind", "input")}
    opened = pdf_lines(render_document(row["shipment"], row["facts"]))
    fields = local_fields(opened["lines"])
    schema = extraction_request(opened["lines"])["response_format"]["json_schema"]["schema"]["properties"][
        "fields"
    ]
    assert schema["type"] == "object" and set(schema["required"]) == set(LABELS)
    assert all(set(value["required"]) == {"value", "anchor"} for value in schema["properties"].values())
    import json
    from dataclasses import replace

    harness.activities.config = replace(harness.config, mode="azure")
    response = {
        "status": 200,
        "body": {
            "model": "gpt-6-luna-2026-09-22",
            "choices": [
                {
                    "finish_reason": "stop",
                    "message": {
                        "content": json.dumps(
                            {
                                "fields": {
                                    field["name"]: {key: field[key] for key in ("value", "anchor")}
                                    for field in fields
                                }
                            }
                        )
                    },
                }
            ],
        },
    }
    monkeypatch.setattr(harness.activities, "guard", lambda _: None)
    monkeypatch.setattr(harness.activities, "paid_post", lambda *args, **kwargs: response)
    assert harness.activities.document_model(None, {"work": work, "opened": opened})["fields"] == fields
    response["body"]["choices"][0]["message"]["content"] = '{"fields":{}}'
    with pytest.raises(DomainError) as error:
        harness.activities.document_model(None, {"work": work, "opened": opened})
    assert error.value.code == "EXTRACTION_SCHEMA"


def test_formulas_external_zip_paths_and_oversized_workbooks_are_rejected():
    with pytest.raises(DomainError) as error:
        workbook_lines(spreadsheet([("Direct", "=SUM(1,2)")]))
    assert error.value.code == "WORKBOOK_FORMULA"
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        archive.writestr("../escape.xml", b"untrusted")
    with pytest.raises(DomainError) as error:
        workbook_lines(output.getvalue())
    assert error.value.code == "WORKBOOK_ZIP"
    with pytest.raises(DomainError) as error:
        workbook_lines(spreadsheet([("row", index) for index in range(101)]))
    assert error.value.code == "WORKBOOK_SIZE"


def test_oversized_and_encrypted_pdf_are_rejected_before_retention_or_ocr(harness):
    writer = PdfWriter()
    for _ in range(11):
        writer.add_blank_page(width=200, height=200)
    output = io.BytesIO()
    writer.write(output)
    with pytest.raises(DomainError) as error:
        harness.documents.retain("importer-a", "SHP-026", "too-many.pdf", output.getvalue())
    assert error.value.code == "DOCUMENT_SIZE"
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.encrypt("synthetic-test-password")
    output = io.BytesIO()
    writer.write(output)
    with pytest.raises(DomainError) as error:
        harness.documents.retain("importer-a", "SHP-026", "encrypted.pdf", output.getvalue())
    assert error.value.code == "DOCUMENT_ENCRYPTED"
