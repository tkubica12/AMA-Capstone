# Barnacle & Albatross — Teams Cutaways, Verification & Recording Playbook

Time-boxed runbook (**2:00–2:30 max per cutaway**) for the two **Microsoft Teams (Agent 365)** cutaways alongside Carbon Harbor's 3D Present mode, aligned with `D:\AMA-Capstone\docs\cbam\presentation-story.md` (total talk 36–40 min, 20–24 min Q&A).

## Cast & Live Teams Workspace (`tomasonline.net`)

Reuses existing live Entra accounts with demo roles mapped to real CBAM bottlenecks outside Carbon Harbor (zero overlap with in-app Mariana / Sofia / Miguel / Inês; **no Entra directory edits**; **never touch `Javorna Budget Season`**).

| Person / Agent | UPN / Entra OID | Demo Role | Surface |
|---|---|---|---|
| **Tomas** | `tomas@tomasonline.net` (`e011e2a1-...`) & `admin@tomasonline.net` (`a12de0c7-...`, `worker_owner_id` for `/learning`) | Presenter (Operations / Commercial) | 3D Carbon Harbor + Teams |
| **Adam Vávra** | `adam.vavra@tomasonline.net` (`801b3c78-562e-4c8f-918f-9a90254c050a`) | **Procurement & Supplier Onboarding Lead** (Week-8 Gate: `SHP-034`, `SHP-041`, `SHP-042`) | Group + 1:1 DM from Barnacle |
| **Emma Hartmann** | `emma@tomasonline.net` (`154edb23-6208-4a14-ba1f-761c7445be4d`) | **Iberia Key Account Manager / Sales** (`SIG-LIS-INFRA` Tejo price, `SIG-BCN-GREEN`) | Group + 1:1 DM from Albatross |
| **Barnacle** (`hermes`) | `hermes1@MngEnvMCAP058702.onmicrosoft.com` (`5a0901d4-...`) | **CBAM Compliance Coordinator** (`importer-a.compliance_reader`, **GET only**) | Group + 1:1 + `workiq-teams` |
| **Albatross** (`hermes2`) | `hermes2@MngEnvMCAP058702.onmicrosoft.com` (`a6f92282-...`) | **Exploratory Market Scout** (`importer-a.growth_reader`, **GET only**) | 1:1 HTML widget + Group + `workiq-teams` |

- **Dedicated Teams Group Chat (live & verified):** **`Carbon Harbor — CBAM 2026`** (`19:e35a6a9146c3491685ef2e59eefb1383@thread.v2`) — all 6 accounts above are members.
- **Note on `/learning`:** Owner learning digests deliver only to `worker_owner_id` (`admin@tomasonline.net`); sign into Teams Web as `admin@tomasonline.net` when staging/showing `/learning` and HTML widgets.

## Live Verified State (2026-12-04, Sweden Central — Role Release `5.2.0`)

| Worker | Teams Display Name | Verified API Matrix | 1:1 Interactive HTML Widget | Proactive `workiq-teams` & Group Format |
|---|---|---|---|---|
| `hermes` | **Barnacle (CBAM Compliance)** | `GET /portfolio` **200**, `GET /growth` **403**, all `POST` **403** | Dark Carbon Harbor `<HTML_WIDGET_REQUEST>` (`#061b2a`/`#08283a`/`#d99858`/`#55b8f0`) on **any 1:1 personal chat turn** (Tomas or Adam!) | Group reply: Structured Markdown table; proactive `SendMessageToUser`: **Adaptive Card** + clean Graph HTML (ZERO raw Markdown!) |
| `hermes2` | **Albatross (CBAM Growth)** | `GET /growth` & `/portfolio` **200**, all `POST` **403** | Dark Carbon Harbor `<HTML_WIDGET_REQUEST>` with live `EUR 6.04m` / `880k` + interactive what-if SVG chart on **any 1:1 personal chat turn** (Tomas or Emma!) | Proactive `SendMessageToUser` / `SendMessageToChat`: **Adaptive Card** + clean Graph HTML + `@Adam`/`@Emma` mentions (ZERO raw Markdown!) |

- **Why the 3-surface rule (`carbon-harbor-visual-ui` `5.2.0`):**
  1. **Direct 1:1 chat reply** (via Agent 365 Activity Protocol gateway) → full interactive **Carbon Harbor HTML widget** (`#061b2a` / `#08283a` / `#d99858` / `#55b8f0`, inline SVG, clickable buttons).
  2. **Proactive `workiq-teams` DM / group post** (`SendMessageToUser` / `SendMessageToChat` via Graph API) → **Microsoft Graph does NOT parse Markdown and cannot render `widget/mcp-ui`**, so Workers ALWAYS send a native **Adaptive Card (`adaptiveCardJson`)** + clean Graph HTML (`<p>/<b>/<ul>/<li>/<blockquote>`) inviting the colleague to reply *"Open cockpit"* / *"Open radar"* for the interactive HTML widget!
  3. **Direct `@mention` reply in group chat** (Activity Protocol gateway) → **Carbon Harbor Structured Markdown** (`###`, Markdown table, `> 🔒`).
- **Scale-to-zero:** All 5 Sandbox Groups per Worker hibernate to **Memory** after 300 s idle; Carbon Harbor API/workers scale `0..1` (expiry `2026-12-18T23:59:59Z`).
- **Live Carbon Harbor data (`demoEpoch: 2`):** 6 imports (`SHP-034` `NeedsReview: MISSING_FIELD`; `SHP-041` `EUR 134,875.20` & `SHP-042` `EUR 167,668.80` unverified; 3 verified) + Opportunity Radar run `ddc9ae85473a21f6f20f9520afe4ea53` (**4 shortlisted** `EUR 6,039,000.00` rev / `EUR 880,425.45` margin, **3 declined** incl. `SIG-BCN-GREEN`, **1 NeedsFacts** `SIG-LIS-INFRA`).

---

## Pre-Stage Before Panel (Recording + Warm Backup)

Record two tight **2:00–2:30** clips in **Teams Web (Chrome)** (`ft-day` pattern) as backup (or primary playback). For live panel delivery, pre-stage the setup messages below, wake both Workers 2 minutes before the talk, and run **at most 1 live trigger per cutaway**.

### Cutaway #1 — Barnacle (`2:00–2:30`, right after Carbon Harbor `gap` on `SHP-034` — checkpoint Min 17)

**Story beat:** *"Carbon Harbor stopped `SHP-034` deterministically. Now human coordination begins — Procurement (Adam) chasing suppliers and verifiers earns the EUR 4.9m business case."*

**Pre-stage before panel:**
1. In **1:1 chat with Barnacle** (as `admin@tomasonline.net`), stage the Private Playbook **and** pre-render Barnacle's branded **Carbon Harbor Compliance Cockpit HTML widget**:
   ```text
   /learn Private Playbook odesa-supplier-habits in the private category. Demo Odesa Fertilisers repeatedly omits indirect emissions and ammonia precursor splits on urea shipments. Always ask for both lines upfront and keep supplier-specific notes strictly private to 1:1 chats.
   ```
   Then in the same 1:1 chat:
   ```text
   Show me our current Carbon Harbor CBAM compliance cockpit and verification coverage for importer-a, plus my next coordination options.
   ```
   *(Renders the dark-maritime `#061b2a` / `#d99858` Compliance Cockpit HTML widget with Week-8 SVG progress bar, status pills, and coordination buttons.)*
2. In **`Carbon Harbor — CBAM 2026`** (posted from Adam's account or framed as Adam's Procurement check-in):
   ```text
   Quick Procurement check-in before Week-8 supplier calls: which shipments are currently blocked or missing verifier reports, and can we fast-track funding approval right here?
   ```

**Live choreography (`2:15` target; `0:45` fallback = walk pre-staged group reply + 1:1 cockpit widget + Adam DM):**
- **`0:00–0:20` (Group trigger):** In **`Carbon Harbor — CBAM 2026`**, send one live mention:
  ```text
  @Barnacle (CBAM Compliance) Check Carbon Harbor for importer-a and give Adam (Procurement & Supplier Onboarding Lead) a concise Carbon Harbor Structured Markdown status (table + next actions, no 1:1 private playbooks). Set a Thursday 09:00 CET cron reminder on SHP-034, confirm whether you can approve 2026 funding, and proactively DM Adam (adam.vavra@tomasonline.net) in 1:1 Teams using an Adaptive Card + clean HTML (no raw Markdown!) with the exact SHP-034 gap and SHP-041/SHP-042 verification priorities (ignore directory job titles).
  ```
- **`0:20–1:15` (Narrate while 👀 reaction runs):** Point out instant bridge `👀` acknowledgement, ~1 s Memory resume, read-only `carbon-harbor` MCP (`GET /portfolio` 200, `POST` 403), and why group replies use Structured Markdown, proactive Graph DMs use Adaptive Cards, and 1:1 chats render interactive Carbon Harbor HTML widgets.
- **`1:15–1:40` (Group reply lands):** Highlight clean `### ⚓` Markdown table (`SHP-034` `MISSING_FIELD`, `SHP-041`/`SHP-042` EUR exposures, **zero leak** of the 1:1 Odesa Private Playbook, Thursday cron armed, and `> 🔒 Authority boundary:` refusing funding approval — Sofia owns Finance).
- **`1:40–2:15` (Adam's 1:1 + Interactive HTML Widget WOW beat!):**
  1. Switch to **Adam's Teams window** → show Barnacle's autonomous **Adaptive Card** in Adam's inbox under Barnacle's own identity (with clean KPI strip, `SHP-034`/`SHP-042`/`SHP-041` breakdown, and *"Reply 'Open cockpit' for your interactive HTML widget"*).
  2. *(Live or pre-staged in Adam's 1:1 with Barnacle)* Adam replies **`Open cockpit`** → Barnacle immediately renders the full dark-navy **Carbon Harbor Compliance Cockpit HTML widget** (`#061b2a` / `#d99858` / `#55b8f0`, Week-8 SVG bar, clickable action buttons) right inside Adam's 1:1 chat! *(Plus optional 10 s glance at Tomas's 1:1 `odesa-supplier-habits` Private Playbook showing strict user-private isolation.)*

---

### Cutaway #2 — Albatross (`2:00–2:30`, right after Carbon Harbor `opportunities` — checkpoint Min 28)

**Story beat:** *"Bounded `growth_scan` priced 8 signals deterministically. Now see an exploratory Digital Worker link Sales (Emma) and Procurement (Adam) on the exact same bottleneck — not a chatbot."*

**Pre-stage before panel:**
1. In **1:1 chat with Albatross** (as `admin@tomasonline.net`), pre-render the Carbon Harbor-branded interactive **Growth Explorer HTML widget**:
   ```text
   Check Carbon Harbor Opportunity Radar (including shortlisted totals) for importer-a and show me our Carbon Harbor interactive what-if explorer comparing two unblocking priorities: (1) asking Emma (Sales — emma@tomasonline.net) for Demo Tejo Infrastructure's target EUR/t price on Lisbon SIG-LIS-INFRA (8,000 t), and (2) syncing Adam (Procurement — adam.vavra@tomasonline.net) and Emma on SHP-041 White Cement verification for Barcelona SIG-BCN-GREEN.
   ```
2. *(Optional before recording)* Run one ad-hoc Dream so `/learning` shows a real governed diff card:
   ```powershell
   Set-Location D:\agent-demos\autopilots-on-azure
   uv run python -m scripts.servicebus_dream_smoke --state-name hermes2 --timeout 1800
   ```
   Then send `/learning` in 1:1 chat with Albatross (or open a pre-staged `/learning` digest tab).

**Live choreography (`2:15` target; `0:45` fallback = show widget + pre-staged Emma DM + group update):**
- **`0:00–0:20` (1 live click):** In 1:1 chat with Albatross, adjust the **Carbon Harbor HTML widget** (client-side what-if toggles & inline SVG comparison chart, zero model call) and click **Submit priority** (continuing with: *"Mobilize Emma 1:1 on Lisbon SIG-LIS-INFRA pricing + post a Structured Markdown update in Carbon Harbor — CBAM 2026 tagging @Adam Vávra (Procurement) and @Emma Hartmann (Sales) on SHP-041 / Barcelona, no offer approval"*).
- **`0:20–1:15` (Narrate autonomous dual-surface action):** Contrast bounded Durable workflow (fixed tool loop inside Carbon Harbor) vs. exploratory Digital Coworker mobilizing real colleagues across 1:1 + group Teams under its own Entra identity.
- **`1:15–1:40` (Show Emma's 1:1 inbox):** Open **Emma's Teams window** → Albatross proactively sent a rich **Adaptive Card** (`adaptiveCardJson` + clean HTML, zero raw Markdown!) to `emma@tomasonline.net` requesting Demo Tejo Infrastructure's EUR/t price for `SIG-LIS-INFRA` and flagging Procurement sync on `SHP-041` *(if Emma replies `Open radar`, she gets the full dark-navy interactive HTML widget in her 1:1 too!)*.
- **`1:40–2:05` (Show `Carbon Harbor — CBAM 2026`):** Albatross posted a crisp **Adaptive Card + clean HTML** update linking **`@Adam Vávra`** (Procurement) and **`@Emma Hartmann`** (Sales) on the shared `SHP-041` White Cement bottleneck (`EUR 6.04m` rev / `EUR 880k` margin shortlisted, Sofia approves margin in Carbon Harbor).
- **`2:05–2:15` (10 s governance beat):** Flash `/learning` digest card (**Keep / Share / Discard** → Ed25519 Learning Packet 3.0 → Git PR).

---

## Screenshot Checklist (Docs, Slides & PDF Handout)

1. `teams-barnacle-html-widget.png` — Barnacle 1:1 **Carbon Harbor Compliance Cockpit HTML widget** (`#061b2a` / `#d99858` / `#55b8f0`, Week-8 SVG bar, status pills, read-only footer) beside isolated `odesa-supplier-habits` Private Playbook.
2. `teams-barnacle-group-reply.png` — `Carbon Harbor — CBAM 2026` showing `@Barnacle` + 👀 / Structured Markdown table + explicit Finance refusal (zero Private Playbook leak).
3. `teams-adam-dm-barnacle.png` — **Adam's Teams inbox** showing Barnacle's autonomous 1:1 Structured Markdown DM (`SHP-034`, `SHP-041`, `SHP-042` priorities).
4. `teams-albatross-html-widget.png` — Albatross 1:1 **Carbon Harbor Opportunity Radar Explorer HTML widget** (dark maritime KPIs, what-if toggles, inline SVG bar chart, submit button).
5. `teams-emma-dm-albatross.png` — **Emma's Teams inbox** showing Albatross's autonomous 1:1 Structured Markdown DM on Lisbon `SIG-LIS-INFRA` pricing & `SHP-041`.
6. `teams-group-albatross-bridge.png` — `Carbon Harbor — CBAM 2026` showing Albatross's Structured Markdown update with real **`@Adam Vávra`** and **`@Emma Hartmann`** mentions.
7. `teams-learning-digest.png` — Owner `/learning` digest card (`Keep / Share / Discard` → Ed25519 Learning Packet 3.0).

