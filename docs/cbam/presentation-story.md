# Carbon Harbor: presentation story

Revision 2026-10-31 (candidate on a worktree branch, see "Results and business case",
"Close" and "Executive hook"). This file is the durable source of truth for the Present
mode built into Carbon Harbor (`apps\carbon-harbor\src\presentation.mjs`). Continue
here after compaction. The opening argument approved on 2026-10-16 is kept; the
demo, results, growth and motion were reworked on the owner's direction below.
The architecture chapter is unchanged and will be tuned jointly with the owner.

## Owner decisions, 2026-10-29

| Topic | Decision |
|---|---|
| Motion | Camera travel between scenes stays. Inside a scene the camera starts briskly, decelerates for about 5.5 s and stops on a resting shot. The camera then stays locked; only the small ambient life below moves. |
| Slide size | Slides cover a substantial, fixed share of the screen at any resolution (1080p, 1440p, 4K): narrative content about two thirds of the width, architecture diagrams about 87%. The 3D stays visible beside and behind the slide. |
| Ambient life | Permanent, subtle motion in Present and Work mode: water and clouds, container cranes working, berthed vessels swelling, an occasional departure and return, and occasional local animals walking through a port. Pure procedural 3D like the rest of the world, no photo sprites or textures. |
| Demo storytelling | No error-driven role demos. Introduce the goal and the people first, start as Mariana, hand over to the next person when the work needs another authority, and continue to the end. Show the value of every step. |
| Results | The demo ends by confirming the business opening: measured saving on this run, then a business case on the brief's numbers. |
| Growth | After the business case, a bridge ("now take it further") and a live Opportunity radar demo: same evidence, new revenue. Architecture follows growth. |
| Qualifications | One persistent "Synthetic pilot data" badge. Qualify on screen only where a number could mislead; the rest is spoken or for Q&A. |
| Business case | The agent estimates the investment side with explicit, labelled assumptions (see below). |
| Slot | 60 minutes including Q&A. Target 30-45 minutes of talk including architecture. |
| Venue | Undecided. The demo runs locally; the same build is also deployed to Azure. |
| Review | Demo: hands-on walkthrough with the owner. Other scenes: comments in the document-review canvas on a generated static copy, then applied back to the product. |
| Demo robustness (2026-10-30) | One obvious fresh start that deletes nothing; prepared files only in Present mode, processed for real; every click named and outlined; a visible **Complete with prepared result** button that appears only after a failure or timeout and records the known-good result, marked in the trace. |

## Structure and target timing

36 scenes + 2 concise Teams cutaways (**Barnacle** & **Albatross** reusing live Entra accounts **Adam** as Procurement & Supplier Onboarding Lead and **Emma** as Iberia Key Account Manager — no directory edits needed). Timings are targets for rehearsal, not observed results.

| Part | Scenes / Surface | Target | Hard checkpoint (60-min slot) |
|---|---|---|---|
| Opening & demo intro | `opening`, `economics`, `foundation`, `cast` (hook < 2 min) | 4.5–5 min | Min 5 |
| Compliance demo (3D) | `arrive`, `gap` → *(Cutaway #1)* → `repair`, `customs`, `verified`, `draft`, `funding`, `sign`, `file` | 8–9 min | — |
| **Teams Cutaway #1 (Barnacle)** | Shared group `Carbon Harbor — CBAM 2026` (`@Barnacle` + 👀 + funding refusal) + proactive 1:1 DM to **Adam (Procurement)** on `SHP-034` / `SHP-041` / `SHP-042` + 20 s glance at 1:1 Private Playbook | **2–2.5 min** | Min 17 (if behind: show pre-staged thread + Adam DM in 45 s) |
| Results & business case | `results`, `business-case` | 3 min | Min 20 |
| Growth demo (3D) | `next-level`, `radar`, `scan`, `opportunities` → *(Cutaway #2)* → `offer`, `offer-approval`, `growth-result` | 5.5–6.5 min | — |
| **Teams Cutaway #2 (Albatross)** | 1:1 interactive HTML widget click → autonomous 1:1 DM to **Emma (Iberia Sales)** on Lisbon `SIG-LIS-INFRA` pricing + group update connecting **@Adam (Procurement)** & **@Emma (Sales)** on `SHP-041` / Barcelona `SIG-BCN-GREEN` + 10 s `/learning` digest | **2–2.5 min** | Min 28 (if behind: show pre-staged widget + sent outreach in 45 s) |
| Architecture | 12 technical scenes (brisk pass on `T01`–`T10`, dwell on `ledger`, `paid-io`, `two-patterns`, `alternatives`; expand rest in Q&A) | 7–8 min | Min 36 |
| Close | `options`, `decision` (never compress) | 2.5 min | Min 39 |

Total talk **36–40 minutes**, leaving **20–24 minutes** for Q&A inside a 60-minute panel.

### Teams cutaways cast & time-boxed choreography (Barnacle & Albatross)

Reuses existing live Entra accounts in `tomasonline.net` with demo roles aligned cleanly to the real CBAM bottlenecks outside Carbon Harbor (zero overlap with Carbon Harbor's 4 in-app roles Mariana/Sofia/Miguel/Inês; no Entra directory changes needed; dedicated Teams group **`Carbon Harbor — CBAM 2026`**, keeping `Javorna Budget Season` untouched):

- **Tomas (`tomas@tomasonline.net`):** Operations / Commercial lead presenting Carbon Harbor and directing the workers.
- **Adam (`adam.vavra@tomasonline.net`) — Procurement & Supplier Onboarding Lead:** owns supplier follow-ups and accredited verifier onboarding (Week-8 Gate owner: `SHP-034` Odesa indirect-emissions gap + `SHP-041` White Cement & `SHP-042` Dnipro Urea).
- **Emma (`emma@tomasonline.net`) — Iberia Key Account Manager (Sales):** owns Iberian customer relationships (`SIG-LIS-INFRA` Tejo Infrastructure missing target EUR/t price + `SIG-BCN-GREEN` Barcelona green white-clinker tender).

**Why this cast lands with executives:** Procurement (**Adam**) and Sales (**Emma**) intersect on the exact same bottleneck (`SHP-041` White Cement verification) — **Barnacle** flags it to Adam for compliance savings, and **Albatross** connects Adam's verification queue to Emma's declined Barcelona tender while chasing Emma 1:1 for Lisbon pricing, all under their own `Agent User` identities without write access to Carbon Harbor.

**Visual craft & pacing rule (B3/B5):** Both Barnacle and Albatross share the Carbon Harbor dark maritime visual system (`#061b2a` / `#08283a` / `#d99858` copper / `#55b8f0` cyan): in 1:1 personal chats they default to interactive `<HTML_WIDGET_REQUEST>` cards matching Carbon Harbor's UI, while in the shared group and proactive 1:1 DMs (where Teams widgets are unsupported) they use structured Markdown tables, status badges and explicit authority footers — never bare text walls. Pre-stage background messages, the 1:1 Private Playbook, the rendered HTML widgets, and `/learning` before the panel. Run **at most one live trigger per cutaway** (narrating during the ~2 s Memory resume + ~20 s turn while the bridge shows 👀) and keep a recorded 2-minute clip as fallback. Full copy-paste prompts live in [`docs/cbam/teams-demo-playbook.md`](teams-demo-playbook.md) (and blueprints + read-only MCP in `apps/digital-workers/`).

## Demo script

Personas are fictional local demo people (`personas.mjs`). Each live scene names
its person. If the active person differs, the guide shows a hand-over card with
a **Switch to ...** button that performs the normal local identity switch. In
Azure, Entra assigns roles; the presentation cannot grant any.

| Scene | Person | Presenter action | What the audience sees | Value shown |
|---|---|---|---|---|
| `cast` | - | Explain the goal, state the reference-run outcome, introduce the four people | Goal strip, a **Reference run** strip (recorded 29 Oct 2026, not live: EUR 2.78m on default values vs EUR 1.26m with 4 of 6 imports verified) and four role cards | The "so what" lands before the live demo; each role has only the authority it needs |
| `arrive` | Mariana | **Load the six demo imports** | Imports appear; AI (Document Intelligence + Foundry) reads supplier files; five calculate, SHP-034 stops | Files read and anchored automatically; hours of retyping avoided (estimate) |
| `gap` | Mariana | **Request missing value from supplier** | Retained supplier file with line anchors; the indirect-emissions line is absent; nothing is calculated or defaulted | A gap is caught, not guessed |
| `repair` | Mariana | **Upload corrected file (prepared: SHP-034-clean.xlsx)** | New source revision extracted with cell anchors | One upload reruns extraction, validation and calculation |
| `customs` | Mariana | **Review customs correction**, then **Record reviewed correction** (prefilled with the supplier's 5,200 t) | Customs reconciled | Five of six lines matched automatically |
| `verified` | Mariana | **Attach 4 received reports** | Exposure falls from EUR 2.78m on default values to EUR 1.26m verified | Same imports, rules and prices; only the evidence differs |
| `draft` | Mariana | **Prepare annual draft**, then hand over | Draft bound to source hashes | One click instead of manual assembly |
| `funding` | Sofia | **Switch to Sofia**, **Approve funding / finance** | Funding need and purchase window | Funding EUR 1.52m below the default-value case |
| `sign` | Miguel | **Switch to Miguel**, **Approve exact draft / declarant** | Hash-bound declarant approval | Any later change voids the signature |
| `file` | Miguel | **File to mock registry**, **Export evidence pack**, **Close** | Simulated receipt and evidence pack | Audit-ready pack in one export |
| `radar` | Ines | **Switch to Inês**, **Load market signals**, **Start AI opportunity scan** | Eight Iberian signals as beacons on the map; supply options inherit verified status from compliance | Compliance evidence can become a sales asset |
| `scan` | Ines | Watch | Live tool calls: list, read (one hostile tender flagged), evaluate, record missing fact, conclude | The model chooses; tools own every euro |
| `opportunities` | Ines | Explain | Four opportunities, about EUR 6.0m revenue and EUR 0.9m margin; two of them lose money on default values; three declines and one needs-facts with reasons | Verified evidence qualifies opportunities (pipeline, not revenue) |
| `offer` | Ines | **Prepare offer**, **Submit to Finance** | Offer with price, volume and embedded-emissions statement | Evidence-backed offer in one step |
| `offer-approval` | Sofia | **Switch to Sofia**, **Approve offer** | Approved, ready to send; nothing sent | Finance owns the margin |

Live state drives the guide: it reads persisted results and never clicks, uploads,
approves or starts a model on the presenter's behalf.

### Executive hook (candidate, 2026-10-31, owner to confirm)

The rubric asks the demo to land its "so what" within two minutes. `cast` therefore
states the outcome right after the goal and before the people: a strip labelled
**Reference run**, "Recorded 29 Oct 2026, not live", with the same six imports
costing EUR 2.78m on default values and EUR 1.26m with 4 of 6 imports verified, and
"The difference is eligible evidence; AI did not verify it and bought nothing."
The figures come from `REFERENCE_RUN` in `presentation-figures.mjs`. The owner
decision stands: goal and people first, then the live demo starts as Mariana; the
reference outcome is part of the goal statement, never shown as a live result. If
the owner prefers the earlier intro, remove the strip in `castVisual`, the reference
sentences in the `cast` note and the cast-hook test in `presentation.test.mjs`.

### Fresh start (2026-10-30)

**Start fresh demo** is on the `cast` slide's control bar and in the account panel
(Work mode, also the register controls). It asks for confirmation, then starts a
new **data epoch** for the importer: portfolio, declaration, market signals,
scans, offers and commercial data start empty, the session returns to Mariana and
the guide returns to the demo intro. Nothing is deleted: the append-only ledger,
earlier epochs and retained documents stay in the audit history, partitioned by
epoch (`importer-a`, `importer-a-e1`, ...). Authorization stays on the importer;
the request names the current epoch, so a repeated click cannot reset twice.
Work started in a closed epoch never starts new paid calls and cannot write into
the new one. Use it between rehearsals instead of a new data folder.

### Guided clicks

Every live state names exactly one real control (**Click ...** in the guide) and
outlines it, scrolled into view, as soon as it is actionable: the hand-over
button, prepared uploads, dialog buttons, approvals, filing, growth actions and,
when a step is done, the control bar's **Next scene**. The outline moves after
each action; **Show next action** still focuses it. If an earlier live step was
skipped, a later step offers that step's real action in the guide (with the right
person) instead of a dead end, for example **Attach 2 received reports** before
the draft. Errors are worded calmly with the next click (**Refresh recorded
state**) and keep the server code.

### Prepared files, real processing

The demo never asks the presenter to find a file. The imports and the corrected
SHP-034 file are prepared demo files (`./demo/`, built by
`tools\cbam-tests\build.mjs`) uploaded through the same API, storage, Document
Intelligence/Foundry extraction and validation as any file. Present mode offers
only the prepared file; Work mode offers it first, with **Choose another file...**
as a secondary option. The customs dialog is prefilled with the supplier mass and
remains editable.

### Visible fallback only after failure or timeout

Owner decision: a visible guide button that appears only after a failure or a
timeout. The backend decides when it is offered and records it; the guide shows
**Complete with prepared result** only then.

| Step | Offered when | Prepared result (recorded through the normal path) |
|---|---|---|
| AI extraction (imports, corrected file) | error, or not finished after 60 s | Deterministic parse of the retained prepared file, accepted only if it matches the fixture ground truth (`fixtures.py`); SHP-034's original yields the same evidence gap |
| Calculation / recalculation | error, or not finished after 30 s | The deterministic calculator run inline on the recorded evidence |
| Filing receipt | not received after 30 s | The mock registry receipt read by the same idempotency key |
| AI opportunity scan | failed, capped, or not finished after 150 s | Every same-product pair through `evaluate_match`, classified by the documented rule and validated by the same `conclude` check |

Draft, approvals, offers and market signals are synchronous and need no
fallback. Every prepared result is marked `source: prepared-demo-result` with the
reason (error code or measured wait) in the event, the evidence and the trace;
late AI results are recorded as ignored. Calculations, savings, approvals,
results, business case and growth then work identically: the rehearsal check
compares a normal and a forced-failure journey and gets the same exposures,
certificates, funding, pipeline and approved offer.

Rehearsal faults (operator, `POST /api/pilot/fault`): `extraction-error` and
`scan-error` fail the next AI call once; `stall-processing` and `stall-filing`
hold durable work or the filing receipt until `clear`. A fresh start clears them.

## Results and business case

When some imports still lack calculations, Results shows **Results so far**.
Both bars, verified coverage and the displayed tonnage use the same calculated
imports. Tonnes come from the calculator's `massTonnes`, not from a raw `kg` or
`t` shipment field. Pending imports are excluded, not counted as zero exposure.
If actual emissions cost more than defaults, Insights and the guide show the
increase; the business case shows the additional cost and the absence of break-even.
No live calculations still means a clearly labelled reference slide, not a live saving.

Revision 2026-10-31 (candidate). Every number on both slides is computed in
`presentation-figures.mjs`; the charts are inline SVG (`presentation-charts.mjs`)
authored in pixels of the 1920x1080 slide canvas and scaled with the slide.

`results` shows **Same portfolio, different evidence**: one bar on default values,
one with verified supplier data, each split into the imports with verifier reports
and the imports without (identical in both bars). Held constant: imports, tonnes,
rules and import-quarter prices; changed: the attached verifier reports. Beside it:
verified coverage (imports and share of default-value exposure: 4 of 6, 89% in the
reference run), effort and the people's decisions. It reads this session's
persisted calculations. If the session has none it shows the **reference run**
(recorded 29 Oct 2026: the six demo imports, four verified), labelled "Reference
run, recorded 29 Oct 2026. Not this session" with the title "What the reference run
delivered.", never as live. `REFERENCE_RUN` stores the per-import exposures; they
equal the backend's independent Decimal oracle (`fixtures.py`): EUR 2,780,643.20 on
default values, EUR 1,262,214.01 with verified data (55% lower in total, 61.3% lower
per verified euro). Effort is an estimate from the stated time model (manual 80
minutes per import, 30 per exception, 8 hours for the declaration; assisted 13, 20
and 60), not an observed timing: about 80% lower on the demo run.

`business-case` shows two charts:

- **From the pilot to your business case**: EUR 40m exposure (brief) x 20% of it
  verified in year 1 (assumption) x 61% lower per verified euro (synthetic result:
  measured in this session, otherwise the reference run) = EUR 4.9m a year, 12.3% of
  exposure, inside the brief's 10-15% (EUR 4-6m). That the reduction transfers to the
  customer's suppliers is marked **to validate**.
- **Downside: what if fewer suppliers verify?** First-cycle saving against the
  first-cycle cost of EUR 1.08m (build EUR 650k + one year's run EUR 430k). Break-even
  at 4.4% of default-value exposure verified; at 5% the first cycle saves EUR 1.23m
  and nets only EUR 145k; at the planned 20% it nets EUR 3.8m.

Below the charts a **Who earns it** strip separates the two investments: verified
supplier data earns the saving in any option (EUR 4.7m in the first cycle net of the
EUR 250k verification programme); the platform adds EUR 830k in the first cycle (build
plus a year of platform and operations) and EUR 180k a year after, and its own case is
effort (EUR 210k a year of freed capacity, assumed, not cash) and control, tested at the
pilot gates, and reuse, tested in weeks 9-12. The lead names "the stated cost estimates", not every cost: internal
staff time, adviser fees during the transition and ongoing legal review are not modelled.

The title is computed from the same figures: "Cash-positive in the first declaration
cycle, if 20% of exposure is verified." only when first-cycle savings exceed
first-cycle cost, otherwise "Not cash-positive in the first declaration cycle at this
reduction." A measured zero or negative reduction is shown as measured, never
replaced by the reference. The scene picker shows the neutral "Your business case,
on stated assumptions."

| Input | Value | Basis |
|---|---|---|
| Annual CBAM exposure on default values | EUR 40m | Brief |
| Expected reduction | 10-15% of exposure (EUR 4-6m) | Brief |
| Share of default-value exposure covered by verified data: year 1 / year 2 / stress | 20% / 40% / 5% | Assumption: largest suppliers first |
| Reduction per verified euro | measured live; otherwise 61.3% from the reference run | Synthetic pilot calculation |
| Freed team capacity | EUR 210k per year, not counted as cash | Assumption: 70% target on a 4-person team |
| Build and roll-out | EUR 650k one-off | Assumption: about 6 months, 4-5 people incl. integration, security, domain and legal review |
| Pilot cap | about EUR 200k of platform work, proposed as the first tranche of the EUR 650k, not additional; supplier verification co-funding decided separately at week 8 | Estimate; owner to confirm |
| Platform and AI | EUR 60k per year | Assumption scaled from pilot unit costs |
| Support and operations | EUR 120k per year | Assumption |
| Supplier verification programme | EUR 250k per year | Assumption: co-funding about 10 installations; needed in every option |

Result at the reference reduction: EUR 4.9m lower certificate cost in the first
cycle (12.3% of exposure), EUR 1.08m first-cycle cost, net about EUR 3.8m. No payback
period is claimed. Cash: certificates for 2026 imports are bought from February 2027
and surrendered by 30 September 2027, so first-cycle savings settle in that window,
and only if verified 2026 supplier data arrives in time (to validate with suppliers).
From 2027 imports, quarterly holdings spread the cash across the year. The next cycle
at 40% coverage nets about EUR 9.4m on run costs only, assuming the verification
programme still costs EUR 250k a year at that coverage. The brief's EUR 4-6m needs about
16-24% coverage at this reduction. If a pilot gate fails, platform spending stops at the pilot
cap. Against manual work with an adviser and the same verification programme, the
platform is not cash-positive in the first cycle on its own (EUR 830k against EUR 210k
a year of freed capacity, plus adviser fees avoided, to validate); the business-case
notes carry this sentence for Q&A. Spoken caveats: default values are not always higher; the pilot portfolio is
synthetic and its product mix is not proven to match the customer's.

## Growth story

You asked for lower compliance cost. Verified emissions per supplier can also be a
commercial advantage: low-carbon tenders with intensity thresholds, Scope 3
programmes that pay a premium for documented data, and price competition against
importers on default values where those defaults exceed actual emissions (higher
CBAM cost per tonne). The growth phase of the pilot tests whether customers reward it.

The Opportunity radar (`apps\cbam-backend\carbon_harbor\growth.py`) is a bounded
agent on the same durable runtime as the order investigation. The model chooses
tools: list signals and supply, read sources (untrusted data), evaluate each
signal and compatible supply option, record missing facts, and conclude. Python
owns CBAM, landed cost, margin, premium eligibility and the default-value
benchmark. Supply options inherit Verified, Unverified or Missing status from the
current compliance portfolio; with an all-unverified portfolio nothing qualifies.
Conclusions are validated (every compatible option evaluated, highest-margin
feasible choice, every signal classified once). Commercial prepares and submits
an offer; only Finance approves it; nothing is sent. Changed evidence makes runs
and offers stale. Market signals, prices and terms are synthetic.

Reference run (local, real Foundry gpt-4.1-mini and managed Durable scheduler,
2026-10-29): 7 model turns, 30 tool calls, four opportunities (Lisbon Metro via
Sokhna 21.6%, Seville urea via Anatolia 10.0%, Porto Scope 3 via Sokhna 19.7%,
Madrid precast via Tangier 8.6%), declines for Valencia (0.70 threshold), Barcelona
(white clinker supplier unverified) and Bilbao (delivery window), Lisbon
infrastructure needs a price. Since 2026-11-01 the model is gpt-6-luna; its local
and Azure runs reach the same 4 / 3 / 1 outcome (see [model evaluation](model-evaluation.md)).

## Motion and 3D

`presentationSettlePose` (`motion.mjs`) moves from the current camera to the
scene's resting shot along an orbit path with a Beta(2,6) progress curve: peak
speed about one second in, zero speed and acceleration at rest after 5.5 s.
Long hops between ports lift the camera mid-flight. Resting shots are authored per
scene (`SHOTS` in `presentation.mjs`): port shots by azimuth, distance and
elevation, geographic shots for Iberia, and atlas presets. Consecutive scenes
always have different shots. Slides shift the 3D focus into the right third
(`offset .32` of the viewport width); live scenes keep `.23` beside the product panels.
**Pause 3D**, **Reduce motion** and the system preference stop all movement.
Growth scenes add demand beacons at customer locations and supply arcs from
supplier origins; they are illustrative, not live tracking.
The atlas renders through a cinematic pipeline (ambient occlusion, a filmic grade
and, for port close-ups in live scenes and Work, a miniature depth of field; never
behind slides). `?fx=off|low|high` pins its level; the default steps down
automatically on a slow GPU. See the Carbon Harbor README.

### Data storytelling layers (2026-10-31)

The 3D carries the business argument, not only orientation. Both layers read only the
persisted read-backs (`story-data.mjs` maps them; unit-tested); without a backend nothing is shown.

- **Carbon made visible** (`evidence-volumes.mjs`; scenes `arrive` to `business-case`): one stack per
  import at its destination port (PT: Sines, ES: Barcelona). Height is the persisted CBAM exposure,
  one block per EUR 100k (constant footprint, so the height reads linearly and can be counted).
  Amber hatched blocks are default values, teal blocks verified data; a verified import keeps an
  amber outline at its default-value height (before verification), so the saving stays visible at
  rest. A missing value (SHP-034 at `arrive`) is an open coral frame with a question mark and no
  blocks. While an import recalculates, its last persisted value is held and pulses; new evidence
  shrinks the stacks one after another (eased, staggered). `results` replays that change once the
  camera rests. One short tag per port gives the persisted total (`Sines, 3 imports: CBAM EUR 1.43m
  -> EUR 0.64m`); the caption key lists only the encodings on screen. Stacks are map symbols: their
  size follows the camera distance (about 14 px per block at 1080p), equal for all stacks in a frame.
  A cluster mostly behind product panels moves to a free side of its port, otherwise it is skipped
  (at 1080p the live compliance panels cover the 3D; the beat lands on `results` and
  `business-case`, and on live scenes at 4K).
- **Radar choreography** (`radar-choreography.mjs`; growth scenes and the Growth workspace): beacon
  state follows the agent's recorded tool calls (`run.trace` plus the live `progress.lastTools`):
  blue open, haloed when read, amber pulsing while evaluated, with one dot per evaluated supply
  option (feasible, infeasible, missing fact). Taller beacons mean more tonnes (square-root scale).
  A small procedural probe flies to each signal the agent touches (new calls only, queued and
  staggered; never a replay of history on entry) and a pulse runs along the evaluated supply route.
  A read flagged as hostile source text gets its own unhurried beat: the probe shakes its head, a red
  shield pops and the tag reads `Bilbao: hidden instruction ignored`. The conclusion colours every
  beacon: opportunity (with its supply arc), declined with a short reason tag (`Above carbon cap`,
  `Supplier unverified`, `Misses delivery date`), needs facts (`Needs price`). Co-located signals (the
  two Lisbon RFQs) are spread apart for display only. A beacon mostly behind product panels is not
  drawn; reason tags appear on live scenes only, not behind narrative slides.

Resting shots changed for these layers: `results` frames Sines and Barcelona in the right third
(Iberian view) instead of the whole network, and `radar`, `scan` and `opportunities` pull back so all
eight signals sit between the 1080p product panels. Pause 3D, Reduce motion and deterministic
capture show the final recorded state without animation.

### Slide canvas

Narrative and technical slides are authored in pixels of the 1920x1080 story area
(1836x936 beside the 84 px rail, below the 68 px header and above the 76 px footer).
`slideScale` (`presentation.mjs`) sets `--slide-scale` from the window, and
`presentation.css` zooms the slide by it from 1001 px wide, so a slide covers the
same share of a 1080p, 1440p or 4K screen. The tighter axis limits the scale, so a
slide always fits above the footer. Narrower windows keep the fluid tablet and
mobile rules. `presentation-check.mjs` asserts the whole slide fits at 1920x1080,
2560x1440, 3840x2160 and 1366x768, and that its share varies by at most 3 points
across the three large screens.

### Ambient life

One ambient clock (`world.ambient`) drives everything that lives after the camera
stops. It runs in Present and Work mode and stops on Pause 3D, Reduce motion and a
deterministic capture (`cityFramework.capture` holds it at zero). Every motion is a
pure function of that clock and is exactly zero at time 0, so resting captures are
unchanged. Ambient-only frames render at up to 30 fps.

- **Container cranes** (`craneMotion`, `containerCraneLoads`, `container-cranes.mjs`): each
  gantry crane carries one container (a procedural cargo-container box) in a 32 s half cycle,
  staggered: the spreader lowers .64 units onto the box on the waterside apron, locks, hoists,
  trolleys landside, sets it down on the truck lane under the portal and returns; the next half
  brings it back. Hoist ropes stretch with the spreader; the box changes hands only with the
  spreader fully down.
- **Harbour cranes** (`harbour-machines.mjs`): a slewing pedestal crane at Sines, Odesa,
  Ain Sokhna and (multipurpose) Tangier turns slowly between a landside big-bag stack and a
  closed hatch of the berthed ship (about 170 degrees, 8 s each way), luffing its lattice boom
  to the reach, lowering and hoisting the bag; the bag rides the ship's swell on the hatch. A
  34 s half cycle, 68 s for the round trip. Sites come from a swept collision search over the
  actual coarse and detailed models (tests repeat the sweep): clear of conveyors, buildings,
  lamps and the ship superstructure, and of the animals' quay walk below the local animal's
  head height. Work pauses while the ship is away on a voyage.
- **Radars**: every berthed ship carries a small open-array scanner on its aft mast top (one
  turn per 3.6 s); each port has a slim VTS lattice mast on a roof with a slower scanner
  (8.5 s per turn).
- **Berthed vessels** (`berthMotion`, `ambient.mjs`): heave, roll and pitch about the vessel's
  own axes plus a sideways sway along the beam, a little surge and yaw, different per port and
  faded in over 6 s. Mooring lines stay made fast ashore and follow the hull's fairleads.
- **Departures** (`berthVoyage`, `voyageHeading`): every 10 minutes per port,
  staggered, a vessel casts off, drifts out, turns, sails out and fades, stays away,
  then returns and berths. A lane is used only where the coastline polygons leave
  room for the drift, the swept turn and a 3.2-unit course (Sines, Tangier and Odesa
  today). Barcelona's islet and Ain Sokhna's narrow gulf keep their vessels berthed.
  Mooring lines are hidden while the vessel is away.
- **Local animals** (`animals.mjs`, `animalVisit` in `ambient.mjs`, `SpatialViewport.setAnimals`):
  a Portuguese Water Dog at Sines, a ginger cat at Odesa, a Barbary macaque at Tangier,
  a young brown bear at Barcelona and a dromedary at Ain Sokhna. They are pure procedural
  skinned 3D models (owner decision: no photo sprites or textures), playful "diorama giants"
  of about 30-60 px at 1080p (70-120 px at 4K). Every 40 s per port, staggered, the animal
  walks in, slows down, turns to look at the audience, sits (the camel stands chewing) with a
  small signature beat, gets up and leaves. Gait phase comes from distance travelled, so
  planted feet do not slide. Animals fade in and out with an ordered dither (no see-through
  limbs), carry a soft contact shadow and a small constant fill light so faces read.
- **Where they walk**: candidate routes (the waterside quay, land strips behind and beside the
  port) are validated once against the coastline, terrain slope and port structures. For each
  shot the world scores them from the resting camera: whole body visible, not under a slide or
  product panel, not hidden by structures, a stop with a clean silhouette on open ground, and
  entrances at the less visible end. A port out of shot, or one covered by live product panels,
  gets no visit. Plans are prepared in short slices after the camera settles and cached per
  shot, so camera travel never stutters; a visit only starts at its scheduled moment and keeps
  its route if the scene changes mid-visit. On the Work map the same scoring uses the current
  camera.
- **Build-time bake**: generating the five animals takes seconds, so `scripts\build.mjs`
  writes them once to `data\animals.bin` (about 1.6 MB, deterministic). The app fetches it
  after start-up; the world assembles the meshes in milliseconds, compiles shaders
  asynchronously and probes routes in short slices. A missing file only means no animals.
- **Port previews** (`miniatures.mjs`, `portPreviewMotion` and `smoothOrbitFit` in
  `motion.mjs`): a selected port's inspector preview (and the Story evidence harbour) circles
  the port endlessly, one revolution per 96 s, with a gentle breathing zoom-out (37 s period,
  14% deep) instead of the earlier back-and-forth arc. The whole-model fit is sampled around
  the turn and low-passed, then lowered until it never exceeds the sampled fit, so framing
  breathes without kinks and the port stays whole. The same harbour life runs on the preview's
  own clock (thumbnails stay at rest), and the port's animal strolls the quay walk now and then
  (the app hands the baked `animals.bin` to the previews too). Preview shadows stay baked; moving
  parts receive but do not cast there.
- **Quality loop** (AI-judged pilot, not owner-accepted): fresh blind gpt-6-astra judges scored
  against licensed reference photos and a frozen rubric; evidence stays outside the repository.
  The asset gate (four capped cycles) passed the cat (mean 8.0); the dog (7.7), camel (7.8),
  bear (7.2) and macaque (5.7, the face remains the weakest) did not reach its mean of 8. The
  integrated gate (in-scene captures at 1080p and 4K, three capped cycles) passed all five
  species in its final cycle (means 8.0-8.5). The camel's couched rest was replaced by the
  contract's standing, chewing beat. The owner's hands-on review decides.

## Static review copy

With the Python backend running and a completed demo, capture every scene, then
build an html-docs article (one card per scene: screenshot, on-screen copy, talk
track) outside the repository:

```powershell
node apps\carbon-harbor\scripts\presentation-capture.mjs http://127.0.0.1:8080 "<shots dir>"
node apps\carbon-harbor\scripts\presentation-review.mjs "<review dir>" "<shots dir>" "<html-docs skill dir>"
```

Comments made in the document-review canvas are applied to `presentation.mjs`,
then the copy is regenerated. The copy is a review aid, not a second presentation.

## Technical chapter: principles before products

Explain mechanisms the audience has just experienced, rather than introducing
an unrelated technology lecture. Each technical scene carries one claim, one
small connected diagram, three short benefit cues and a visible limitation.
Visible copy is capped at 45 words, including diagram labels, benefits and the
limitation; explanatory detail lives in scene notes and the talk track below.
The first eight scenes explain application mechanisms without Azure product
names. Only the last two map those mechanisms to actual services.

| Scene | One claim | Visual and depth |
|---|---|---|
| T01 `mechanisms`: separate business decisions from AI execution | Two lifecycles need two histories. | Business process and business facts above case execution and recorded step results. The outer manager requests work and accepts results; it retains business authority across days or months. |
| T02 `history`: record facts; rebuild state | Audit and reconstruction need more than a mutable latest value. | Solid paths show the atomic write; a separate dashed rebuild-only path reaches the read model, never next work. Rebuilding projections does not repeat model calls or filing. |
| T03 `ledger`: append-only and tamper-evident history | Evidence must survive more than an application promise not to edit it. | Business events -> hash chain -> external digest -> verification. Database enforcement, historical checkpoints and compensating events; hashes are not personal signatures and the demo anchor is unlocked. |
| T04 `extension`: orchestrated core; independent observers later | New capabilities need not decentralize core control. | Manager requests a case, accepts the result and appends facts. A dashed proposed feed leads to a future observer. Distinguish current orchestration from optional later choreography. |
| T05 `agent-runtime`: resume without rerunning completed AI | Durable execution records outcomes, not an assumption of repeatable inference. | Deterministic orchestration schedules model/tool activities. Recorded results feed replay. Explain activity boundaries, saved timers and managed execution history. |
| T06 `paid-io`: reconcile unknown outcomes before retrying | Durable replay does not make a provider POST exactly-once. | Claimed request -> provider -> saved response, with a crash-gap branch into Unknown. Reuse known responses; stop/reconcile uncertainty; automatic bounded retry is only for a known HTTP 429 rejection. |
| T07 `scaling`: zero idle workers; demand-driven execution | The platform must observe work while workers are absent. | Backlog -> platform scaler -> workers -> zero replicas. Explain wake-up, bounded capacity, cold starts and costs that remain outside worker compute. |
| T08 `resilience`: disposable workers do not own progress | Persistence and stable identities enable recovery. | Committed intent -> restart -> resume, with saved results reused. Outbox/inbox, duplicate containment and platform restarts support resilience, not a production HA/DR guarantee. |
| T09 `azure-data`: map business guarantees to Azure | Storage and work delivery have different jobs. | Azure SQL Ledger/outbox, Service Bus, private evidence Blob, separate audit identity/job and digest Blob. The auditor reads prior checkpoints as well as exporting the next one; storage stays unlocked. |
| T10 `azure`: map execution guarantees to Azure | Managed services own dispatch, history and replay. | Explicitly a dispatch view: API, business worker and execution worker on Container Apps; Service Bus and Durable Task Scheduler. Results return as retained facts to business acceptance. No Durable Functions Function App is deployed. |

### Speaker thread and alternatives

Start with the evidence just inspected: a correction changed an input revision,
recalculated a result and invalidated old authority. A plain mutable status row
cannot explain that entire chronology. Business events retain those facts and
their provenance; projections make the current portfolio convenient to query.
The next work intent must commit with the event so a crash cannot leave an
accepted decision with silently missing work. Retention and schema/version
management are the cost of that history.

Then strengthen the history, without promising absolute irreversibility.
Native SQL Ledger blocks ordinary event rewrites, including administrator DML,
and native verification checks chained hashes against retained external roots.
The audit identity verifies earlier roots before publishing another; merely
generating a new hash and checking it against itself would not establish an
independent anchor. A production destination can be independently governed
immutable Blob or Confidential Ledger. This demo deliberately has no locked
retention: it remains fully disposable. Ledger does not establish who legally
signed an event, the truth of an input or regulatory compliance.

The Ledger scene also shows a real bounded result: native verification rejected
a deliberately altered digest (37368), while the valid externally anchored
history through block 2 verified. These are retained results on the current
Ledger cloud generation, identified in [verification.md](verification.md);
editing or navigating this local presentation does not rerun that experiment.

Use extension as a platform argument, not a claim that all extensions exist.
The business manager can acquire more case types while preserving its routing
authority. A future observer can react independently to published semantic
facts through its own subscription. That is choreography around the core,
not a chain of workers choosing each other's next stage. Current deployment
has one business work queue, not that fan-out. CDC would be optional plumbing;
it is neither the semantic contract nor a worker wake-up mechanism.

Move into the AI case. An LLM is nondeterministic; repeated input may yield a
different output. Idempotency concerns repeated effects, not equal text.
Deterministic orchestration schedules activities; managed execution history
records their actual results and timers. Replay restores that control flow
without rerunning completed inference. The alternative is implementing and
operating this execution journal, replay engine and timer service ourselves.
Neither option removes the provider crash gap: a paid effect can happen before
its result is durably acknowledged. Application-owned request claims and raw
responses therefore complement, rather than duplicate, execution history.
Only a reliably known HTTP 429 rejection qualifies for this implementation's
bounded automatic retry; other known errors are not a blanket retry permission.

Finally connect durability to elasticity. Worker memory is not the source of
truth, so compute can be replaced or removed while idle. Platform scalers,
not sleeping application loops, watch Service Bus or scheduler backlogs.
Replica limits, cold starts and polling/cooldown delays remain real. Only the
idle worker compute disappears; the always-on API, SQL, broker, storage and
other services still cost money. SQL tier and worker scale-to-zero are separate
decisions. Managed state and restarts improve recovery; production availability
still needs an explicit SLO, RTO/RPO, redundancy and tested failover. The pilot
is single-region, with one API replica and no zone-redundant SQL or multi-region DR.

Only now show product names. Use **Durable Task Python SDK + managed Durable
Task Scheduler**, not a claim that the application is hosted in Azure Durable
Functions. Original evidence and digest checkpoints have different containers
and scoped identities. SQL/Blob are private; scheduler, Service Bus and AI are
authenticated public TLS endpoints. Match source/configuration to evidence
identities instead of describing the diagrams as a live resource inventory.

Keep the distinctions explicit:

- **Deterministic operations** validate inputs, calculate regulated results,
  reconcile records and enforce allowed state changes.
- **Analytical insights** aggregate exposure, compare counterfactuals and show
  declared sensitivities. They need not be LLM-generated or agentic.
- **Agentic decision support** chooses investigative actions and explores
  alternatives using authorized tools. It cannot change arithmetic or approve
  its own recommendation.

Preserve all five required CBAM responsibilities; they do not imply five LLMs
or five services. Explain the alternative and cost of important choices:
mutable state versus retained history, synchronous processing versus durable
handoffs, fixed policies versus bounded adaptive investigation. Include failure
boundaries, identity, hostile-input controls and residual risks.

The Azure overlay must match the final running deployment, including the
commercial runtime. A feasibility-probe Logic App is not automatically the
production business tool. Do not describe every endpoint as private or add
unimplemented monitoring products for visual completeness.

### Technical explanation and claims

`Store.write` commits domain events, folded stream state and outgoing work in
one database transaction. SQL uses an importer-scoped consistency guard; SQLite
uses `BEGIN IMMEDIATE`. Expected stream revisions reject stale writes. This is
a deliberate consistency/throughput trade-off, not unlimited parallel processing.

The persisted handoff survives worker restarts. A relay can publish twice before
its published marker is committed, so delivery is at-least-once. Consumer inbox
keys contain duplicate domain changes; durable effect keys and reconciliation
guard retries of external effects. An interrupted claimed extraction can require
human review rather than a blind paid retry. Do not claim exactly-once model calls.

Event history retains how evidence, interpretations, calculations and authority
changed, not just the latest value. `Store.rebuild` folds retained events into
current projections with zero external calls. Replaying history does not rerun
a model, contact a supplier or file anything. Changed source/rule revisions
invalidate exact-artifact approvals. Schema evolution, storage, projection lag
and the importer-wide lock are real costs.

For the SQL choice, lead with the atomic transaction and directly queryable
business history: process counts, waiting states, chronology and elapsed time.
The current `events` table is a native append-only SQL Ledger table, not just an
application convention. Corrections/compensation append new events. A separate
hourly audit job verifies earlier exported hashes, publishes a new native digest
to private Blob storage and reads/verifies it back. This operational sidecar is
described in [ADR 0006](adr/0006-append-only-ledger-and-external-digests.md) and
drawn as an audit sidecar in `azure-data`, not another business-routing agent.
Explain SHA256/Merkle integrity, not a personal signature on every event, input
truth or automatic legal compliance. The demo's versioned digest container is
unlocked, not WORM; stronger independent anchoring is a production decision.
SQL Basic does not support CDC, so existing outbox/Service Bus dispatch remains.
Reset replaces the disposable SQL database and main Durable hub together.

The current deployment reuses one pinned Python image as API, business consumer
and Durable execution worker, each with a separate managed identity. Business
scales 0-1 from Service Bus; execution scales 0-2 from managed Durable
orchestration/activity metrics. SQL and original Blob documents use private
endpoints. Scheduler, Service Bus and AI are authenticated public TLS endpoints.
This is not a Foundry-hosted agent service or five autonomous LLM agents.

The central business manager admits an immutable commercial case and records its
stable Durable intent. `commercial_case` selects the next model/tool activity
from recorded results. Every tool output is individually durable, not committed
only after the whole model turn. Tools own deterministic finances; the model
chooses investigation, not approvals. Separate mutable SQL paid-call records prevent
blind re-POST after unknown outcomes, including the crash gap before Durable
activity completion. Cancellation and current-input guards prevent stale
business acceptance. Only the outer manager accepts the retained result through
the business queue. Source/rule/input digests bind human review and approval.

Implementation sources: `apps\cbam-backend\carbon_harbor\process.py`,
`store.py`, `service.py`, `workflows.py`, `activities.py`, `commercial.py`,
and `infra\cbam\apps.tf` / `durable.tf`. See the authoritative
[architecture and ADRs](../../ARCHITECTURE.md). General rationale and trade-offs:
[Microsoft Learn: Event Sourcing pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing).
Repository evidence governs what this application actually implements.


## Close

Revision 2026-10-31 (candidate; thresholds, owners and the pilot tranche need the
owner's decision). Both scene notes start with the spoken talk track (about 2-3
minutes together) and end with "Q&A detail" that is not read out.

`options` compares three ways to meet CBAM **at equal evidence quality**: manual
with an adviser, an off-the-shelf CBAM product with integration, and the own
controlled platform (recommended, gated). Verified supplier data is the same lever
in all three: the euro saving needs the supplier verification programme (EUR 250k a
year in the business case), not a tool. The table therefore separates three values:
supplier verification (shared row), automation (effort: about 80% lower by the time
model, measured in the pilot) and the adaptive agent (built; incremental value not
yet proven). Every comparative claim without evidence is marked **to validate**
(dashed cell); this is not a vendor evaluation. Talk track: off-the-shelf is the
better recommendation if a vendor trial on real documents matches the effort
reduction, exports evidence and approvals in an open format and costs less over
three years than EUR 1.19m (build plus three years of platform and operations), or
if our week-4 gate fails. Manual with an adviser remains the first-declaration fallback.

`decision`: "A 12-week pilot with hard go/no-go gates." Approve up to
about EUR 200k (estimate) of platform work, proposed as the first tranche of the EUR
650k build rather than an additional cost; supplier verification co-funding is decided
separately at the week-8 gate; sponsor CFO office. Weeks 1-4 real imports and baseline,
5-8 top suppliers into verification, 9-12 the radar on real demand, only after the
week-8 gate and compared with a deterministic baseline. Gates (`PILOT_GATES` in
`presentation.mjs`; thresholds are proposals to agree):

| Week | Gate | Baseline (how measured) | Proposed threshold | Owner | If missed |
|---|---|---|---|---|---|
| 4 | Critical-field extraction | Today's keying error rate, double-entry sample of real supplier files, weeks 1-2 | At least 98% of critical fields correct and no worse than today; no silent error | Operations lead | Keep manual entry; stop automation |
| 4 | Human effort, incl. exceptions | Time study of today's process, weeks 1-2: hours per import, exception, declaration | At least 50% below today's measured hours (the brief targets 70% at scale) | Operations lead | Re-scope, or trial an off-the-shelf product |
| 8 | Verified coverage committed | Assumed 0% today (brief: EUR 40m on default values), confirmed in weeks 1-4 | At least 10% of default-value exposure (break-even 4.4%) | Procurement, supplier onboarding with accredited verifiers | No build tranche; the supplier programme can continue alone |
| 10 | Control tests and evidence pack | Written control list: missing evidence stops, no silent default, changed inputs void approvals, no blind retry of unknown paid outcomes, separate Finance and Declarant people, reproducible evidence pack | All pass; legal accepts the evidence pack | Compliance and legal counsel | No filing use; fix or stop |
| 12 | Unit cost at your volume | Measured Azure and model cost per import and per declaration, scaled to annual volume | Platform and AI at most EUR 60k a year | IT platform owner | Re-plan, or buy instead |

Recommendation, not a commitment by the customer.

## Evidence rules

- Keep assignment economics, synthetic calculated outcomes and real customer
  results separate. The business case is an estimate on stated assumptions.
- The reference run is recorded data, always labelled "Reference run" with its date
  and never presented as this session's live result.
- The radar and order investigation use real model calls on synthetic data. They
  never invent prices, verification, win probability or willingness to pay.
- Verifier reports and registry filing are simulated; extraction is not accredited
  verification.
- Local persona switching is a local-demo convenience. Azure uses Entra roles; a
  single tester with all roles is not independent segregation of duties.
- A prepared result is recorded data from prepared ground truth or deterministic
  code, offered only after a failure or timeout and always marked
  `prepared-demo-result` in the trace. Say so if you use it; it is not an AI result.
- Owner acceptance of the presentation is separate and never inferred from
  automated checks or screenshots.
