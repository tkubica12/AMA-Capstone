"""Seed a temporary local showcase store with deterministic production data and serve the UI read-only.

Used exclusively by ``apps/carbon-harbor/scripts/capture-docs-media.mjs`` to render real persisted
compliance, verified exposure, Opportunity Radar and presentation states without needing an external
Durable task hub or making any paid model calls.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from pathlib import Path

import uvicorn

from carbon_harbor.api import create_app
from carbon_harbor.auth import Actor
from carbon_harbor.config import Config
from carbon_harbor.demo import prepared_scan
from carbon_harbor.documents import Documents
from carbon_harbor.fixtures import fixture, render_document
from carbon_harbor.growth import Growth, current_state
from carbon_harbor.process import ProcessManager
from carbon_harbor.store import Store
from evaluation.arena import DEMO_VERIFIED, Trial

SCOPE = "importer-a"
ACTOR = Actor(
    "showcase-seeder",
    [f"{SCOPE}.{role}" for role in ("operator", "commercial", "finance", "declarant")],
    "Synthetic local showcase identity",
)


def seed_showcase(directory: Path) -> tuple[Config, Store, Documents]:
    trial = Trial(directory)
    # 1. Compliance journey: 6 imports, 4 verified, filed mock declaration
    for index in range(6):
        item = fixture(index)
        shipment, sid = item["shipment"], item["shipment"]["id"]
        trial.service.register(SCOPE, shipment, ACTOR)
        doc = trial.documents.retain(SCOPE, sid, f"{sid}.pdf", render_document(shipment, item["facts"]))
        trial.service.attach(SCOPE, sid, doc, ACTOR, 1)
        trial.drain(trial.parser)
        if sid == "SHP-034":
            gap = trial.store.read(SCOPE, "shipment/SHP-034")
            customs = deepcopy(gap["shipment"]["customs"])
            customs.update(
                mass=shipment["mass"],
                revision=customs["revision"] + 1,
                sourceKind="Showcase synthetic correction",
            )
            trial.service.correct_customs(SCOPE, "SHP-034", customs, ACTOR, gap["revision"])
            trial.drain(trial.parser)
        if sid in DEMO_VERIFIED:
            state = trial.store.read(SCOPE, f"shipment/{sid}")
            trial.service.synthetic_verification(SCOPE, sid, ACTOR, state["revision"])
            trial.drain(trial.parser)
    artifact = trial.service.prepare(SCOPE, ACTOR)
    for role in ("finance", "declarant"):
        decl = trial.store.read(SCOPE, "declaration/2026")
        trial.service.approval(SCOPE, role, ACTOR, artifact["digest"], decl["revision"])
    decl = trial.store.read(SCOPE, "declaration/2026")
    trial.service.file(SCOPE, ACTOR, artifact["digest"], decl["revision"])
    trial.drain(trial.parser)

    # 2. Opportunity radar: 8 Iberian signals + deterministic prepared scan + approved top offer
    growth = Growth(trial.store)
    growth.seed(SCOPE, ACTOR)
    catalog = growth.snapshot(SCOPE, ACTOR)["catalog"]
    admitted = growth.scan(SCOPE, "showcase-scan-1", ACTOR, 12, catalog["revision"])
    with trial.store.transaction(SCOPE) as tx:
        cat, rules_state, options, _ = current_state(tx)
        execution = tx.get(f"execution/{admitted['instanceId']}")
        scan_result = prepared_scan(
            execution["input"]["context"], SCOPE, "Deterministic showcase scan (no paid model call)."
        )
        ProcessManager().accept(
            tx,
            admitted["instanceId"],
            {"status": "Concluded", **scan_result},
            "showcase-scan-hash",
        )
    snap = growth.snapshot(SCOPE, ACTOR)
    run = snap["runs"][0]
    top = run["artifact"]["opportunities"][0]
    growth.prepare_offer(SCOPE, run["id"], top["id"], run["artifact"]["digest"], ACTOR)
    offer = growth.snapshot(SCOPE, ACTOR)["offers"][0]
    growth.submit_offer(SCOPE, offer["id"], offer["digest"], ACTOR)
    growth.approve_offer(SCOPE, offer["id"], offer["digest"], ACTOR)

    public = Path(__file__).resolve().parents[1] / "public"
    config = Config(mode="local", role="api", directory=directory, public=public)
    return config, trial.store, Documents(config)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--port", type=int, default=18089)
    args = parser.parse_args()
    config, store, documents = seed_showcase(args.data)
    app = create_app(config, store, documents)
    uvicorn.run(app, host="127.0.0.1", port=args.port, access_log=False, proxy_headers=False)


if __name__ == "__main__":
    main()
