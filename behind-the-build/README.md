# Behind the Build

## Carbon Harbor: Engineering the Loops

An evidence-backed making-of companion for interested judges and colleagues,
**not part of the capstone pitch**. The story is how a human-directed design
process acquired reusable skills, a feedback canvas, independent critics,
bounded repair loops and durable evidence.

This is a **research and storyboard package**, not a finished presentation or
video. All authored narrative is in English. Historical Czech feedback remains
unaltered in its original location; English translations and paraphrases are
explicitly labelled.

Start with [the story](story/story-outline.md), then
[the selected evidence](artifacts/selection-guide.md) and
[the storyboard](story/storyboard.md).

The [source index](artifacts/snapshots/design-study-2026-10-04-r595/index.md)
links to every selected original and retained prompt. The
[story contact sheet](artifacts/snapshots/design-study-2026-10-04-r595/previews/story-contact-sheet.jpg)
shows the visual evolution and before/after cases; the
[material contact sheet](artifacts/snapshots/design-study-2026-10-04-r595/previews/materials-contact-sheet.jpg)
shows the twenty scenario selections.

| Directory | Purpose |
|---|---|
| `story` | Argument, chapters, narration, prompt cases and motion strategy |
| `artifacts` | Curated source register, hash-bound selections, exact image prompts and review excerpts |
| `progress` | Dated research checkpoint, chronology, open evidence gaps and continuation rules |
| `outputs` | Reserved for the eventual HTML companion, video and exports; no final deliverable yet |
| `scripts` | Local evidence extraction, integrity verification and editorial preview generation |

## Research baseline

The first snapshot is `design-study-2026-10-04-r595`, based on Carbon Harbor
project revision **595** and repository source commit **e5df625**. It covers the
September tool-building history and the October 2-4 design process.

At this baseline, Carbon Harbor has **an approved visual direction, not approved
materials or a completed framework**. Its phase is `materials`; the selected
presentation-focus concepts still have unresolved checks. The September
Harborlight pilot is a different project and survives here only as historical
session/commit evidence, not as Carbon Harbor implementation proof.

During this study, parallel work subsequently advanced the live project to
`handoff` with explicit human approval of the twenty materials. That later
milestone is recorded in the research checkpoint; the original baseline remains
unchanged. Neither milestone is final software acceptance.

The subsequent framework run and user-directed request to retain the rough
first implementation and each comparison cycle are tracked in
[Framework capture and preservation](progress/framework-capture-plan.md).

The recommended eventual form is an **English browser-based visual essay with
a short guided slide mode**, plus a roughly five-minute video derived from the
same storyboard. Use the Carbon Harbor visual identity and authentic historical
images; explain the process rather than replaying every request.

## Working with the evidence

From the repository root:

```powershell
node behind-the-build\scripts\collect-evidence.mjs verify design-study-2026-10-04-r595
node behind-the-build\scripts\collect-evidence.mjs previews design-study-2026-10-04-r595
```

The snapshot contains a machine-readable asset manifest, review-linked case
evidence, an English curation index and exact retained English prompts. Early
requests did not retain per-attempt prompt text; those assets explicitly cite
the initial immutable round plan instead.
Original 4K images are **referenced, not copied**. Small JPEG editorial previews
and a contact sheet are derived locally and are not original model outputs.
Future research uses a new snapshot name rather than replacing this baseline.

The collector makes no model calls, launches no design workflow, changes no
project state and installs no packages. Preview generation uses the existing
repository Playwright dependency and installed Edge.

The first collection used the explicit historical baseline:

```powershell
node behind-the-build\scripts\collect-evidence.mjs snapshot design-study-2026-10-04-r595 e5df625
```

This command refuses to overwrite an existing snapshot. Text sources bind to
that commit; verification reports later working-copy changes separately.

## Evidence and sharing boundaries

Keep human scores, critic check counts and software acceptance separate.
Do not portray `capped`, an exhausted budget or the best available attempt as
success. A smoother editing transition is not proof of a working application.
Do not use an old score to validate a redesigned image or a new review scope.

This package stays in the existing private repository. It does not authorize
public publication, upload to a video service or export of internal assignment
materials. Review sharing permissions before producing an external companion.
No credentials, complete session dumps or internal workshop slides are copied.
