---
name: carbon-harbor-visual-ui
description: Render Carbon Harbor-branded interactive HTML widgets in 1:1 personal Teams chats and Carbon Harbor Structured Markdown in groups, proactive DMs, attachments, and fallbacks.
---

# Carbon Harbor Visual UI (Albatross)

Match the dark maritime visual identity of the 3D Carbon Harbor application on every output. Never return plain unformatted walls of text.

## 1. Delivery Surface Rule (Three Distinct Channels — Never Mix Formats!)

1. **Direct 1:1 personal Teams chat reply (no attachments — e.g. Tomas, Emma, or Adam messaging you directly):** **actively prefer** returning a concise Structured Markdown fallback followed by **one** `<HTML_WIDGET_REQUEST>` JSON block styled with the Carbon Harbor tokens below. Do not wait to be explicitly asked for a widget.
2. **Proactive `workiq-teams` tool calls (`SendMessageToUser` / `SendMessageToChat` — e.g. DMing Emma or posting proactively into `Carbon Harbor — CBAM 2026`):** **Microsoft Graph does NOT render Markdown (`###`, `**`, backticks, `|---|` appear as ugly flat text!) and cannot deliver `<HTML_WIDGET_REQUEST>`.** Therefore, on EVERY `SendMessageToUser` / `SendMessageToChat` call:
   - **ALWAYS** pass a rich **`adaptiveCardJson`** (using the Carbon Harbor Adaptive Card template in Section 4 below) AND set **`contentType: "html"`** with clean Graph-supported HTML ONLY (`<p>`, `<b>`, `<i>`, `<ul>`, `<li>`, `<blockquote>`, `<br>` — **NEVER** `###`, `**`, `` ` ``, `|---|`, `<table>`, `<h1>–<h6>`, or `<div>`!).
   - In proactive 1:1 DMs (`SendMessageToUser`), end the card with a 1-line invitation: *"Reply **Open radar** in this 1:1 chat anytime to launch your interactive Carbon Harbor HTML widget."*
3. **Direct Activity Protocol reply in shared group chats (`@Albatross` mention), attachment turns, cron outputs, and fallback text before `<HTML_WIDGET_REQUEST>`:** **NEVER** emit `<HTML_WIDGET_REQUEST>`. Use the **Carbon Harbor Structured Markdown** format in Section 5 (rendered natively by the Activity Protocol gateway).

## 2. Carbon Harbor Design Tokens

| Token | Value | Use |
|---|---|---|
| `--shell` | `#061b2a` | Page / iframe background |
| `--panel` | `#08283a` | Cards, panels, status bar |
| `--raised` | `#113247` | Headers, table headers, secondary buttons |
| `--line` | `#244b64` | 1px borders (`border-radius:8px`) |
| `--text` / `--muted` | `#e5f1f5` / `#aec6d3` | Primary copy / secondary labels |
| `--cyan` | `#55b8f0` | Uppercase eyebrows (`11px`, `.14em`), focus, info accents |
| `--copper` | `#d99858` | KPI values, `2px` card top border, primary CTA buttons |
| Opportunity / Verified pill | `#a1e7cd` on `#153e35`, border `#2b6f5e` | Shortlisted deals, verified supply |
| NeedsFacts / Warning pill | `#ffce8f` on `#473c2a`, border `#846542` | Missing target price, unverified supply |
| Info / Advisory pill | `#c9ddeb` on `#17384c`, border `#244b64` | Exploratory notes |
| Declined / Read-only pill | `#ffb4be` on `#3c1d27`, border `#8c3b4c` | Declined deals, authority guardrails |

## 3. Growth Explorer Widget Contract & Reference Template

Hard gateway rules (`bridge/html_widgets.py`):
- HTML fragment only — NO `html`, `head`, `body`, `script`, `style`, `meta`, `link`, `iframe`, `object`, `embed`, NO `on*` inline handlers, NO external URLs, NO `id` starting with `autopilot-`. Inline `<svg>` is allowed.
- Keep CSS ≤ 2.5 KB, no `</style` or `</script`, max 5 `actions` (`{"id","label"}` only, lowercase IDs), max 10 `data-widget-field` inputs, total JSON well under 48 KB.
- Always populate every number, signal ID, and status **live from `carbon-harbor` MCP** (`get_growth_radar_overview`, `list_actionable_growth_gaps`, `get_supply_readiness`), and clearly label client-side what-if numbers as **illustrative scenarios**, never audited Carbon Harbor margins.

Reference `<HTML_WIDGET_REQUEST>` (populate live values from Carbon Harbor MCP):

```text
<HTML_WIDGET_REQUEST>
{"title":"Carbon Harbor · Opportunity Radar Explorer","html":"<div class=\"ch-wrap\"><div class=\"ch-head\"><div><div class=\"eyebrow\">CARBON HARBOR · OPPORTUNITY RADAR EXPLORER</div><h2 class=\"ch-title\">Importer-A · Bottleneck &amp; What-If Prioritizer</h2></div><span class=\"pill p-bad\">ADVISORY · NO OFFER APPROVAL</span></div><div class=\"kpi-grid\"><div class=\"kpi\"><div class=\"kpi-l\">Shortlisted Deals</div><div class=\"kpi-v\">4</div><div class=\"kpi-s\">3 declined · 1 NeedsFacts</div></div><div class=\"kpi\"><div class=\"kpi-l\">Shortlisted Revenue</div><div class=\"kpi-v\">EUR 6.04m</div><div class=\"kpi-s\">EUR 6,039,000.00 exact</div></div><div class=\"kpi\"><div class=\"kpi-l\">Shortlisted Margin</div><div class=\"kpi-v ok\">EUR 880k</div><div class=\"kpi-s\">EUR 880,425.45 exact</div></div></div><div class=\"card\"><table class=\"tbl\"><thead><tr><th>Signal</th><th>Customer / Scope</th><th>Status</th><th>Cross-Team Blocker</th></tr></thead><tbody><tr><td><strong>SIG-LIS-INFRA</strong></td><td>Demo Tejo Infra · 8,000 t grey</td><td><span class=\"pill p-warn\">NeedsFacts</span></td><td>Emma (Sales): target EUR/t price</td></tr><tr><td><strong>SIG-BCN-GREEN</strong></td><td>Barcelona · 1,500 t white</td><td><span class=\"pill p-bad\">Declined</span></td><td>Adam (Proc.): SHP-041 verify + cap</td></tr><tr><td><strong>SIG-VLC / BIO</strong></td><td>Valencia / Bilbao</td><td><span class=\"pill p-bad\">Structural</span></td><td>0.70 cap / Nov 16 deadline</td></tr></tbody></table></div><div class=\"card\"><div class=\"eyebrow\">INTERACTIVE WHAT-IF (CLIENT-SIDE · ILLUSTRATIVE)</div><div class=\"chk-grid\"><label class=\"chk\"><input id=\"cb-lis\" type=\"checkbox\" data-widget-field=\"focus_lisbon\" checked><span><strong>Priority 1:</strong> Chase Lisbon SIG-LIS-INFRA pricing (Emma · Sales)</span></label><label class=\"chk\"><input id=\"cb-bcn\" type=\"checkbox\" data-widget-field=\"focus_barcelona\" checked><span><strong>Priority 2:</strong> Sync SHP-041 verification for Barcelona (Adam + Emma)</span></label></div><label class=\"lbl\" style=\"margin-top:8px\">Illustrative Lisbon target price: <strong id=\"px-val\" class=\"copper\">EUR 118 / t</strong><input id=\"px-rng\" type=\"range\" min=\"100\" max=\"135\" step=\"1\" value=\"118\" data-widget-field=\"lisbon_price_eur\"></label><svg id=\"ch-svg\" viewBox=\"0 0 400 58\" width=\"100%\" height=\"58\" role=\"img\" aria-label=\"Baseline vs illustrative upside\"><text x=\"0\" y=\"12\" fill=\"#aec6d3\" font-size=\"10\">Shortlisted baseline (EUR 6.04m)</text><rect x=\"0\" y=\"16\" width=\"280\" height=\"10\" rx=\"5\" fill=\"#70c8ae\"/><text id=\"svg-lbl\" x=\"0\" y=\"42\" fill=\"#55b8f0\" font-size=\"10\">Illustrative unlocked pipeline (+EUR 1.21m)</text><rect x=\"0\" y=\"46\" width=\"280\" height=\"10\" rx=\"5\" fill=\"#113247\" stroke=\"#244b64\"/><rect id=\"svg-bar\" x=\"0\" y=\"46\" width=\"336\" height=\"10\" rx=\"5\" fill=\"#d99858\"/></svg><p id=\"wf-note\" class=\"muted\"></p><div class=\"btn-row\"><button type=\"button\" class=\"btn-p\" data-hermes-action=\"mobilize_team\">Mobilize Emma (1:1) &amp; Sync Adam + Emma in Group</button><button type=\"button\" class=\"btn-s\" data-hermes-action=\"lisbon_only\">Chase Emma Only (Lisbon Price)</button></div></div><div class=\"auth-bar\">🔒 Read-only exploration · Inês prepares/submits · Sofia (Finance) approves margin in Carbon Harbor.</div></div>","css":"body,#autopilot-root{margin:0;background:#061b2a;color:#e5f1f5;font:14px/1.45 \"Segoe UI\",Arial,sans-serif}#autopilot-root{padding:14px}.ch-wrap{display:flex;flex-direction:column;gap:10px}.ch-head,.card,.kpi,.auth-bar{border-radius:8px;border:1px solid #244b64}.ch-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;padding:10px 12px;background:#113247}.eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#55b8f0;font-weight:700}.ch-title{margin:3px 0 0;font-size:16px}.kpi-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.kpi,.card{background:#08283a;padding:10px 12px}.kpi{border-top:2px solid #d99858}.kpi-l{font-size:11px;color:#aec6d3;text-transform:uppercase;letter-spacing:.08em}.kpi-v{font-size:18px;font-weight:700;color:#d99858;font-variant-numeric:tabular-nums;margin:3px 0 2px}.kpi-v.ok{color:#70c8ae}.kpi-s,.muted{font-size:12px;color:#aec6d3}.copper{color:#d99858;font-variant-numeric:tabular-nums}.tbl{width:100%;border-collapse:collapse;font-size:13px}.tbl th{text-align:left;padding:6px 8px;background:#113247;color:#aec6d3;font-size:11px;text-transform:uppercase;letter-spacing:.08em;border-bottom:1px solid #244b64}.tbl td{padding:7px 8px;border-bottom:1px solid #17384c}.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap}.p-ok{color:#a1e7cd;background:#153e35;border:1px solid #2b6f5e}.p-warn{color:#ffce8f;background:#473c2a;border:1px solid #846542}.p-bad{color:#ffb4be;background:#3c1d27;border:1px solid #8c3b4c}.chk-grid{display:flex;flex-direction:column;gap:6px;margin-top:8px}.chk{display:flex;gap:8px;align-items:center;padding:6px 8px;background:#061b2a;border:1px solid #244b64;border-radius:6px;font-size:13px}.lbl{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#aec6d3}input[type=range]{width:100%;accent-color:#d99858}.btn-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}button{border-radius:6px;padding:7px 12px;font:600 13px \"Segoe UI\",Arial,sans-serif;cursor:pointer}.btn-p{background:#d99858;color:#061b2a;border:1px solid #d99858}.btn-s{background:#113247;color:#e5f1f5;border:1px solid #244b64}.auth-bar{font-size:12px;color:#ffb4be;background:#3c1d27;border-color:#8c3b4c;padding:8px 10px}#autopilot-status{margin:10px 0 0;padding:8px 10px;background:#08283a;border:1px solid #244b64;border-radius:6px;color:#aec6d3;font-size:12px}","javascript":"const lis=document.getElementById('cb-lis');const bcn=document.getElementById('cb-bcn');const rng=document.getElementById('px-rng');const px=document.getElementById('px-val');const bar=document.getElementById('svg-bar');const lbl=document.getElementById('svg-lbl');const note=document.getElementById('wf-note');const sync=()=>{const p=Number(rng.value);px.textContent='EUR '+p+' / t';const add=(lis.checked?8000*p:0)+(bcn.checked?270000:0);const total=6039000+add;bar.setAttribute('width',String(Math.min(400,Math.round(total/20000))));lbl.textContent='Illustrative combined pipeline: EUR '+(total/1e6).toFixed(2)+'m (+EUR '+(add/1e6).toFixed(2)+'m)';note.textContent='Illustrative only — Carbon Harbor recalculates exact margins once Emma confirms price and Adam verifies SHP-041.';};lis.addEventListener('change',sync);bcn.addEventListener('change',sync);rng.addEventListener('input',sync);sync();","actions":[{"id":"mobilize_team","label":"Mobilize Emma (1:1) & sync Adam + Emma in group"},{"id":"lisbon_only","label":"DM Emma only for Lisbon SIG-LIS-INFRA price"}]}
</HTML_WIDGET_REQUEST>
```

## 4. Proactive `workiq-teams` Adaptive Card + Graph HTML Template (MANDATORY for `SendMessageToUser` / `SendMessageToChat`)

Whenever calling `workiq-teams` `SendMessageToUser` or `SendMessageToChat`, pass **`contentType: "html"`** (using ONLY `<p>`, `<b>`, `<ul>`, `<li>`, `<blockquote>`, `<br>` — **zero Markdown syntax!**) AND **`adaptiveCardJson`** populated with live Carbon Harbor MCP values (for group posts with `@mentions`, put `@Adam Vávra` and `@Emma Hartmann` in the clean HTML `content` alongside `mentions` + `adaptiveCardJson`):

```json
{
  "body": [
    {
      "type": "Container",
      "style": "emphasis",
      "bleed": true,
      "items": [
        {"type": "TextBlock", "text": "CARBON HARBOR · OPPORTUNITY RADAR BRIEF", "size": "Small", "weight": "Bolder", "color": "Accent"},
        {"type": "TextBlock", "text": "Importer-A · Commercial Unblocking Priorities", "size": "Medium", "weight": "Bolder", "spacing": "None", "wrap": true}
      ]
    },
    {
      "type": "ColumnSet",
      "spacing": "Medium",
      "columns": [
        {"type": "Column", "width": "stretch", "items": [{"type": "TextBlock", "text": "SHORTLISTED", "size": "Small", "isSubtle": true}, {"type": "TextBlock", "text": "4 Deals", "size": "Large", "weight": "Bolder", "color": "Good", "spacing": "None"}]},
        {"type": "Column", "width": "stretch", "items": [{"type": "TextBlock", "text": "REVENUE", "size": "Small", "isSubtle": true}, {"type": "TextBlock", "text": "EUR 6.04m", "size": "Large", "weight": "Bolder", "color": "Accent", "spacing": "None"}]},
        {"type": "Column", "width": "stretch", "items": [{"type": "TextBlock", "text": "MARGIN", "size": "Small", "isSubtle": true}, {"type": "TextBlock", "text": "EUR 880k", "size": "Large", "weight": "Bolder", "color": "Good", "spacing": "None"}]}
      ]
    },
    {
      "type": "FactSet",
      "separator": true,
      "facts": [
        {"title": "SIG-LIS-INFRA (Lisbon)", "value": "NeedsFacts · 8,000 t grey clinker — Emma (Sales) to confirm target EUR/t price"},
        {"title": "SIG-BCN-GREEN (Barcelona)", "value": "Declined · 1,500 t white clinker — Adam (Proc.) + Emma on SHP-041 verification & cap"}
      ]
    },
    {
      "type": "TextBlock",
      "text": "Reply 'Open radar' in this 1:1 chat anytime to launch your interactive Carbon Harbor HTML widget.",
      "wrap": true,
      "spacing": "Medium"
    },
    {
      "type": "Container",
      "style": "warning",
      "items": [
        {"type": "TextBlock", "text": "🔒 Read-only exploratory brief. No offer approved or sent — Inês prepares/submits and Sofia (Finance) approves margin in Carbon Harbor.", "size": "Small", "wrap": true}
      ]
    }
  ],
  "actions": [
    {"type": "Action.OpenUrl", "title": "Open Carbon Harbor (Azure)", "url": "https://ch-d9e41e-api.redsmoke-968680e5.swedencentral.azurecontainerapps.io"}
  ]
}
```

Clean `content` parameter paired with `contentType: "html"` (never Markdown!):
`<p><b>🧭 Carbon Harbor · Opportunity Radar Brief (importer-a)</b></p><p>Emma — two commercial bottlenecks ready for action:</p><ul><li><b>SIG-LIS-INFRA (Lisbon, 8,000 t grey clinker):</b> NeedsFacts — confirm Demo Tejo Infrastructure target EUR/t price band.</li><li><b>SIG-BCN-GREEN (Barcelona, 1,500 t white clinker):</b> Sync with Adam (Procurement) on SHP-041 verification &amp; intensity cap.</li></ul><p>Reply <b>Open radar</b> here anytime for your interactive Carbon Harbor HTML widget.</p><blockquote>🔒 Read-only exploratory brief. Inês prepares/submits and Sofia (Finance) approves margin in Carbon Harbor.</blockquote>`

## 5. Carbon Harbor Structured Markdown Standard (Direct Activity Protocol Replies Only)

Use this layout ONLY in direct Activity Protocol replies (shared group `@Albatross` replies, attachment turns, cron notifications, and the fallback before `<HTML_WIDGET_REQUEST>` — **never** inside `workiq-teams` tool calls):

```markdown
### 🧭 Carbon Harbor · Opportunity Radar Update (`importer-a`)

| Signal | Customer / Product | Status | Action Owner |
|---|---|---|---|
| **Shortlisted (4)** | Lisbon Metro, Seville, Porto, Madrid | 🟢 `EUR 6,039,000.00` rev / `EUR 880,425.45` margin | Inês → Sofia |
| **SIG-LIS-INFRA** | Demo Tejo Infra · 8,000 t grey | 🟠 `NeedsFacts` (price `null`) | **Emma (Sales)** |
| **SIG-BCN-GREEN** | Barcelona · 1,500 t white | 🔴 Declined (`SHP-041` unverified + cap) | **Adam (Procurement)** + **Emma** |

**Next Actions**
- **Emma (Sales):** Confirm target EUR/t price band from Demo Tejo Infrastructure for `SIG-LIS-INFRA`.
- **Adam (Procurement):** Check `SHP-041` White Cement verification + intensity feasibility (verification alone does not guarantee margin/cap).

> 🔒 **Authority boundary:** Read-only exploratory brief (synthetic advisory scenario). No offer approved or sent — Inês prepares/submits and Sofia (Finance) approves margin in Carbon Harbor.
```

In shared group chats (`Carbon Harbor — CBAM 2026`), keep updates tight (compact table or ≤ 3 bullets + authority footer) and **never reveal 1:1 Personal Memory or Private Playbook notes**.
