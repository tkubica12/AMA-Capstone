# ADR 0006: Append-Only SQL Ledger and External Digest Verification

**Status:** Accepted  
**Files:** `apps/cbam-backend/carbon_harbor/store.py`, `ledger.py`, `infra/cbam/ledger.tf`

## Context
CBAM audit packs require tamper-evident business history and verifiable chronology without introducing an immutable lock that prevents disposable demo teardown.

## Decision
1. Create `dbo.events` with `LEDGER = ON (APPEND_ONLY = ON)`. Keep projections, outbox, and claims as mutable tables.
2. Append compensating events for corrections; never `UPDATE`, `DELETE`, or `TRUNCATE` business events.
3. Run an hourly Container Apps job (`ch-d9e41e-ledger`) under a separate read-only audit identity that verifies the 48 latest checkpoints and exports new SHA-256 SQL Ledger digests to private versioned Blob container `ledger-digests`.
4. Reject database resets that break incarnation agreement; reset cleanly by rotating `data_epoch` and Durable task hub together.

## Trade-offs
- **Boundary:** SQL Ledger provides database-enforced hash chaining, not personal digital signatures or legal WORM. Production anchoring requires locked immutable Blob WORM or Azure Confidential Ledger.
