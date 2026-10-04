# Editorial selection guide

## Select turning points, not a highlight reel

The core visual story needs approximately twelve main frames, two compact
comparisons and a few evidence inserts. The snapshot manifest resolves each
alias below to its **exact original file, round, image ID, attempt number,
SHA-256, prompt file and review**. Use those bindings, not a variant's mutable
current image path or a thumbnail whose attempt identity is unknown.

`artifacts\snapshots\design-study-2026-10-04-r595\index.md` is the generated
clickable source index. `assets.json` is the editing manifest.

| Alias | Why this belongs in the story | What to show |
|---|---|---|
| `origin-porcelain` | The starting brief was not the eventual aesthetic | Pale ceramic terrain, restrained atlas and large industrial models; one of five hypotheses, not a previous implementation |
| `origin-selected` | Human taste established the direction | Round 1 / variant 3: visibly raised terrain, working-port models and depth; human score 6/10 |
| `floating-geography-failure` | Beauty and correctness diverged | Round 2 / variant 1: photorealistic texture and floating panels, but broken North African land continuity; human score 3/10 |
| `port-detail-selected` | Preserve what the human liked | Round 2 / variant 3: local installation card, map plus fixed inspector; human score 7/10 |
| `balanced-layout` | A successful layout could still lose depth | Round 3 / variant 1: the near-final control arrangement, flatter world and excessive inland vegetation; human score 8/10 |
| `rejected-light-chrome` | A real branch was deliberately abandoned | Round 3 / variant 3: light application chrome; human feedback rejected this blend |
| `oblique-atlas` | Layout and 3D depth converged | Round 4 / variant 1 / selected attempt 3: stronger oblique map and dry southern terrain; preserve the recorded residual failures |
| `regression-best` / `regression-last` | Latest is not best | Round 4 / variant 4 / attempts 4 and 5: 5/6 checks falls to 3/6; show the strait/route/vegetation findings |
| `approved-direction` | Approval was precise and limited | Round 5 / variant 5 / attempt 2: five raised port scenes, dark shell, illustrative vessel; human 10/10, critic 7/8, direction approval only |
| `sines-last` | A prompt did not guarantee its numeric intent | Last attempt of the approved variant; pair with its earlier selected attempt to explain oscillation and preserved history, not a measured size improvement |
| `finance-before` / `finance-after` | Task semantics mattered more than decoration | Materials 03 / attempts 4 and 5: a shipment overview becomes finance-focused, with an explicit annual-scenario review; shipment components remain |
| `material-08` | Not every screen needed a map | Original document, extracted fields and provenance in a precise 2D work surface |
| `material-14` | The 3D world was not a compulsory interaction barrier | Nonspatial shipment work, keyboard/reduced-motion intent; artwork is not functional accessibility proof |
| `stakes-before` / `stakes-focused` | Human feedback changed the specification | Presentation 16: dashboard-with-headline becomes quiet atlas, large claim and one relevant exposure illustration |
| `value-before` / `value-focused` | Remove distractions without removing qualifications | Presentation 18: operational shell disappears while conditional value, chart and assumptions remain |
| `stakes-last` / `value-last` | A cleaner design still regressed | Later repairs lost geography, focus, fixture consistency or controls; both best-focused images remain 9/10, not passes |
| `material-19` | Keep an honest unfinished endpoint | Focused proof-and-gate concept with 7/10 checks; label unresolved issues and concept status |
| `overview-original` / `overview-focused` | Show breadth without twenty full slides | Historical 20-screen overview versus focused redesign; preserve the old status labels in the old image |
| `canvas-proof` | Feedback was a persisted interface, not chat sentiment | Historical full-page live-canvas capture; crop the image cards and human controls, not the lengthy Czech brief |
| `geography-coastlines` | A critic could use external evidence without hardcoding maps | Saved Natural Earth-derived comparison image; label generalized reference, not current land-cover survey |

## The three essential evidence pairs

**Regression:** `regression-best` then `regression-last`. The earlier 5/6 is
still imperfect: the Bosporus water connection was closed. The last image
introduced additional topology, route-connection and inland vegetation defects.
The canvas subsequently displayed the best reviewed attempt instead of the last.
The human reviewed that displayed identity.

**Finance:** `finance-before` then `finance-after`. Attempt 4 first passed 8/8
under the earlier review, then received 7/8 in an explicitly expanded business
review. The right inspector was about SHP-026, not the annual financial scenario.
Attempt 5 received 8/8 in that expanded scope. Its right panel still carries
SHP-026 component context, but now has a Finance review tab and an explicit
annual EUR34m scenario-review action. Do not describe it as removing every
shipment detail. This is not "the score arbitrarily
changed": show both report IDs and scope provenance.

**Presentation focus:** `stakes-before` then `stakes-focused`, supported by
`value-before` then `value-focused`. The before images passed 10/10 under the
previous requirements. The human changed the audience-facing requirements.
The focused best attempts received 9/10 under the new scope. The new score
cannot be plotted as deterioration from the old score because the contract
changed. Composition improved in the requested direction while defects remained.

## Non-image inserts

Use short, freshly typeset English extracts with source labels:

- Original two-skill/canvas request: origin session turn 0.
- Human feedback: five saved records, summarized in `story\prompt-cases.md`.
- Exact generation prompt and reference lineage: the selected attempt JSON,
  not the variant's latest prompt text.
- Critic observation and targeted repair: finance before/after case.
- Approval boundary: direction score 10/10 beside remaining 7/8 critic checks.
- Budget amendment: original five attempts/three no-progress checks becomes
  twenty-five lifetime attempts/four no-progress checks by explicit authorization.
- Design revision: specification 438 becomes 527 for presentation screens only.
- Citation recovery amendment: same workflow run, accounting and judgments;
  malformed evidence citation recovery was not a fresh design retry.
- Future framework contract: a **planned** insert, visually distinct from
  completed design stages.

Do not put a dense raw JSON file on screen. Highlight a small authentic excerpt,
then make the underlying source available in the eventual reading view.

## Inspection and preservation

This research inspected all five exploration contact sheets, both historical
20-screen overviews, the live-canvas capture, native/derived examples and the
exact review records for the strongest comparisons. Snapshot previews are
additional editorial derivatives, not substitutes for original 4K inspection.

The September Harborlight renders and recording are not present in the current
design tree. Do not reconstruct them as if they were recovered originals.
A commit or session extract can explain the tooling rehearsal without showing
unsupported "pilot footage".
