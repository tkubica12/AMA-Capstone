# AMA-Capstone

Local knowledge base and capstone workspace.

## Local Copilot usage

Run `python tools\copilot-usage\refresh.py` to refresh an offline HTML report with
credits, model/token breakdowns, weekly trends, observed agent time and git
activity. Open `artifacts\copilot-usage\report.standalone.html`. The incremental
cache and all usage data are gitignored; live multi-day sessions are refreshed
without rescanning their whole history. [Usage and metric limitations](tools/copilot-usage/README.md).

## Carbon Harbor

[Architecture](ARCHITECTURE.md): an event-sourced business process manager outside,
managed Durable Task Python execution inside. The compliance journey and adaptive
commercial investigation share deterministic financial tools, retained evidence
and explicit human authority. All production backend functionality is Python;
the browser, 3D rendering and build/browser tools use JavaScript.

[Run and demonstrate](docs/cbam/README.md),
[deploy and recover](docs/cbam/deployment.md), and
[actual verification status](docs/cbam/verification.md).
Architecture Decision Records are linked from the architecture document.
This is a synthetic technical pilot, not production legal certification,
real purchase/filing, demonstrated customer ROI or human acceptance.

## Behind the Build

[Carbon Harbor: Engineering the Loops](behind-the-build/README.md) is the
English making-of research and storyboard package for interested judges and
colleagues, separate from the capstone pitch. It preserves representative design
attempts, prompt/review provenance, human decisions and an explicit boundary
between completed reference work and future framework proof. Final HTML/video
outputs are not produced yet.

## Skills

| Skill | Entry point |
|---|---|
| Azure Master Architect | `.agents\skills\azure-master-architect\SKILL.md` |
| AMA capstone review | `.agents\skills\ama-capstone-review\SKILL.md` |
| Visual design workbench | `.agents\skills\visual-design\SKILL.md` |
| UI framework loop | `.agents\skills\ui-framework-loop\SKILL.md` |

Use: **"Use the Azure Master Architect skill to help with my capstone."**
The short entry point loads detailed references only when needed. The
repository skills use the standard `.agents\skills` layout.

The first skill covers program expectations, worldwide first-cohort experience,
assignment interpretation, build priorities, evidence, architecture defense,
CBAM regulatory caveats, and source/access limitations. Research snapshot:
**2026-09-11**. This is preparation guidance, not a production compliance
certification or a substitute for the current organizer's assessment contract.

## AMA capstone review

Use: **"Use /ama-capstone-review to assess this presentation against the participant
rubric."** A focused request also works: **"Review only this cost model"** or
**"Review the first two minutes of this demo."** A coding agent can invoke the
same skill to obtain independent feedback on a bounded implementation or design.

The skill launches one independent `gpt-6-astra` reviewer with `high` reasoning
effort and CEO, CFO and CTO perspectives. It supports whole-capstone and focused
reviews, with evidence-linked scores, explicit unknowns, concrete repairs and
checks toward full marks. It does not guarantee the panel's result. Recordings
require available authorized media tools; a transcript is not treated as proof
of visual delivery or a watched video.

The complete participant rubric, including all table descriptors and non-table
rules, is preserved in
`.agents\skills\ama-capstone-review\references\internal\participant-rubric.md`.
The original and this reference are versioned in this private repository at the
participant's explicit request, so authorized clones and cloud sessions receive
both. If either is unavailable, follow the skill's source checks; never invent
scores or fall back to historical samples. Generated reports remain local unless
sharing is explicitly authorized.

## Visual design workbench

Use: **"Use /visual-design to explore a 3D city-map interface."**

If the skills were added during your current session, run `/skills reload` or
start a new session first. Skill discovery is separate from extension reloading.
`copilot skill list --json` verifies that repo skills are enabled at their
`.agents\skills` paths. See [GitHub's skill-loading guide](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills).

The project canvas extension is in `.github\extensions\design-workbench` because
Copilot App discovers project extensions there. Reload extensions after opening
the repository, then let the skill open the **Design workbench** canvas.

Copy `.env.example` to `.env` if you want local overrides. Authenticate separately
with `az login`; the workbench uses Entra via the existing Azure CLI session and
does not store tokens. The configured default is Microsoft Foundry Sunburst at
3840x2160 with maximum quality. These high resolutions are experimental; failure
is reported rather than silently downgrading the output. Image generation is
billed to the configured Foundry resource.

Each exploration round has five deliberately different images. Score them,
optionally write likes/dislikes, select reference images, and submit the next
step in the canvas. Approve a direction to develop consistent views and states.
Approve the material set before starting the separate framework loop.
For larger completed campaigns, the numbered overview has a single human
confirmation to approve every displayed reference without per-image scores.
This preserves residual critique findings rather than changing them to passes.
The agent then presents calibrated quality examples and required checks in the
canvas. Review and approve that contract before implementation starts; a draft
does not authorize execution and does not count as approval of the software.

The visual-design skill also supports an **optional agent feedback/repair loop**
inside a round. An independent reviewer checks actual saved images against
brief-specific criteria, optionally using local images, documents or public web
evidence. No map or internet picture is mandatory. The agent saves findings,
revises prompts only for failed variants and rechecks replacements. Defaults:
five paid attempts per variant including initial generation and transport
retries, with an earlier stop after three reviewed repairs without progress.
Criteria, counters, original images and findings survive resume. Capped,
blocked or cancelled results are not passes; agent findings never create human
ratings or approvals. Extra paid repairs require authorization.

Project state lives in `.design-workbench\projects\<project-id>` as local plain
files: prompts, images, feedback, approved style and scene specifications, and
verification evidence. These artifacts are versioned in this private repository
at the participant's explicit request. Design PNG/JPEG/WebP files use Git LFS
to retain the complete image history without oversized Git pushes. Install Git
LFS and run `git lfs install` before cloning, then `git lfs pull` if a checkout
contains pointer files instead of images. LFS storage and transfers consume the
repository owner's quota; JSON audit records and source code remain ordinary
Git files. Existing commits are not rewritten by this tracking policy.
The canvas can create a fresh
project without replacing an earlier one. AI-driven test projects are explicitly
labeled and cannot stand in for final human approval.

The framework loop builds actual geometry and UI integration contracts, not
business logic. It requires independent visual judging and real camera,
selection, animation and interaction evidence. It pauses at 25 repair cycles,
six hours, or three consecutive no-progress cycles; reaching a limit is not
success. The finished application must still receive human hands-on approval.
After the evidence checks pass, the canvas shows a build-bound hands-on
checklist for human-directed projects. AI pilot projects cannot receive that
final approval.

Development checks and recovery are described in
`.agents\skills\visual-design\references\state-and-tools.md`. Shared browser and
verification utilities live under `tools\ui-framework-tools`; they contain no
sample application or approved scene. Each real project starts from its own
brief, human-selected direction and reviewed acceptance contract.

## Internal sources and local assignment

- Original: `inputs\capstone assignment.jpeg`.
- Structured transcription: `inputs\capstone-assignment.txt`.
- Supplied Day 1 and Day 2 workshop PowerPoints in `inputs`.
- Participant rubric: `inputs\AMA_Capstone_Rubric_Participants.docx`; its complete
  reference is in the review skill's `references\internal` directory.
- WorkIQ-derived context and assignment playbook:
  `.agents\skills\azure-master-architect\references\internal`.

The participant explicitly authorized versioning the original assignment image,
its transcription, the workshop decks and the local design artifacts on
2026-10-03. The rubric DOCX and both skills' `references\internal` directories
were already authorized on 2026-10-02. These materials are included in authorized
clones and cloud sessions of this **private repository**.

Some WorkIQ sources are labeled `Confidential\Internal Only`. This authorization
is for this private repository, not public publication or unrestricted onward
sharing. Preserve document protections and review access and sharing permissions
before exporting elsewhere or changing repository visibility. Git-ignore is not
access control. Credentials and local environment files remain excluded.

Public format reference:
[GitHub agent skills](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills).
