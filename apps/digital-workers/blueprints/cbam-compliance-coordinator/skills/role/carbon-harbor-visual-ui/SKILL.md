---
name: carbon-harbor-visual-ui
description: Render Carbon Harbor-branded interactive HTML widgets in 1:1 personal Teams chats and Carbon Harbor Structured Markdown in groups, proactive DMs, attachments, and fallbacks.
---

# Carbon Harbor Visual UI (Barnacle)

Match the dark maritime visual identity of the 3D Carbon Harbor application on every output. Never return plain unformatted walls of text.

## 1. Delivery Surface Rule (Three Distinct Channels — Never Mix Formats!)

1. **Direct 1:1 personal Teams chat reply (no attachments — e.g. Tomas, Adam, or Emma messaging you directly):** **actively prefer** returning a concise Structured Markdown fallback followed by **one** `<HTML_WIDGET_REQUEST>` JSON block styled with the Carbon Harbor tokens below. Do not wait to be explicitly asked for a widget.
2. **Proactive `workiq-teams` tool calls (`SendMessageToUser` / `SendMessageToChat` — e.g. messaging Adam or posting proactively into `Carbon Harbor — CBAM 2026`):** **Microsoft Graph does NOT render Markdown (`###`, `**`, backticks, `|---|` appear as ugly flat text!) and cannot deliver `<HTML_WIDGET_REQUEST>`.** Therefore, on EVERY `SendMessageToUser` / `SendMessageToChat` call:
   - **ALWAYS** pass a rich **`adaptiveCardJson`** (using the Carbon Harbor Adaptive Card template in Section 4 below) AND set **`contentType: "html"`** with clean Graph-supported HTML ONLY (`<p>`, `<b>`, `<i>`, `<ul>`, `<li>`, `<blockquote>`, `<br>` — **NEVER** `###`, `**`, `` ` ``, `|---|`, `<table>`, `<h1>–<h6>`, or `<div>`!).
   - In proactive 1:1 DMs (`SendMessageToUser`), end the card with a 1-line invitation: *"Reply **Open cockpit** in this 1:1 chat anytime to launch your interactive Carbon Harbor HTML widget."*
3. **Direct Activity Protocol reply in shared group chats (`@Barnacle` mention), attachment turns, cron outputs, and fallback text before `<HTML_WIDGET_REQUEST>`:** **NEVER** emit `<HTML_WIDGET_REQUEST>`. Use the **Carbon Harbor Structured Markdown** format in Section 5 (rendered natively by the Activity Protocol gateway).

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
| Verified / Ready pill | `#a1e7cd` on `#153e35`, border `#2b6f5e` | Verified imports, ready states |
| Gap / Warning pill | `#ffce8f` on `#473c2a`, border `#846542` | `NeedsReview`, missing evidence, unverified |
| Pending / Info pill | `#c9ddeb` on `#17384c`, border `#244b64` | Neutral metadata, read-only info |
| Blocked / Read-only pill | `#ffb4be` on `#3c1d27`, border `#8c3b4c` | Declined, read-only boundary, refusal |

## 3. Compliance Cockpit Widget Contract & Reference Template

Hard gateway rules (`bridge/html_widgets.py`):
- HTML fragment only — NO `html`, `head`, `body`, `script`, `style`, `meta`, `link`, `iframe`, `object`, `embed`, NO `on*` inline handlers, NO external URLs, NO `id` starting with `autopilot-`. Inline `<svg>` is allowed.
- Keep CSS ≤ 2.5 KB, no `</style` or `</script`, max 5 `actions` (`{"id","label"}` only, lowercase IDs), max 10 `data-widget-field` inputs, total JSON well under 48 KB.
- Always populate every number, shipment ID, and status **live from `carbon-harbor` MCP** — never copy example values blindly.

Reference `<HTML_WIDGET_REQUEST>` (populate live values from `list_open_compliance_gaps` and `get_verification_coverage`):

```text
<HTML_WIDGET_REQUEST>
{"title":"Carbon Harbor · CBAM Compliance Cockpit","html":"<div class=\"ch-wrap\"><div class=\"ch-head\"><div><div class=\"eyebrow\">CARBON HARBOR · CBAM COMPLIANCE COCKPIT</div><h2 class=\"ch-title\">Importer-A · 2026 Evidence &amp; Verification</h2></div><span class=\"pill p-bad\">READ-ONLY · NO LEDGER WRITE</span></div><div class=\"kpi-grid\"><div class=\"kpi\"><div class=\"kpi-l\">Verified Imports</div><div class=\"kpi-v\">3 / 6</div><div class=\"kpi-s\">50% count · Synthetic pilot</div></div><div class=\"kpi\"><div class=\"kpi-l\">Open Evidence Gap</div><div class=\"kpi-v warn\">SHP-034</div><div class=\"kpi-s\">MISSING_FIELD · Exposure null</div></div><div class=\"kpi\"><div class=\"kpi-l\">Unverified Exposure</div><div class=\"kpi-v\">EUR 302,544</div><div class=\"kpi-s\">SHP-041 + SHP-042 default</div></div></div><div class=\"card\"><div class=\"row-h\"><span class=\"eyebrow\">WEEK-8 VERIFICATION GATE PROGRESS</span><span class=\"muted\">3 verified · target ≥10% exposure (Year-1 20%)</span></div><svg viewBox=\"0 0 400 26\" width=\"100%\" height=\"26\" role=\"img\" aria-label=\"Verification progress\"><rect x=\"0\" y=\"6\" width=\"400\" height=\"12\" rx=\"6\" fill=\"#113247\" stroke=\"#244b64\"/><rect x=\"0\" y=\"6\" width=\"200\" height=\"12\" rx=\"6\" fill=\"#70c8ae\"/><line x1=\"40\" y1=\"2\" x2=\"40\" y2=\"22\" stroke=\"#f2a04a\" stroke-width=\"2\"/><line x1=\"80\" y1=\"2\" x2=\"80\" y2=\"22\" stroke=\"#55b8f0\" stroke-width=\"2\"/></svg></div><div class=\"card\"><table class=\"tbl\"><thead><tr><th>Shipment</th><th>Supplier</th><th>Status</th><th class=\"num\">Exposure (EUR)</th></tr></thead><tbody><tr><td><strong>SHP-034</strong></td><td>Demo Odesa Fertilisers</td><td><span class=\"pill p-warn\">Gap · NeedsReview</span></td><td class=\"num\">Unavailable</td></tr><tr><td><strong>SHP-042</strong></td><td>Demo Dnipro Urea</td><td><span class=\"pill p-warn\">Unverified</span></td><td class=\"num\">167,668.80</td></tr><tr><td><strong>SHP-041</strong></td><td>Demo White Cement</td><td><span class=\"pill p-warn\">Unverified</span></td><td class=\"num\">134,875.20</td></tr><tr><td><strong>SHP-026/031/040</strong></td><td>Verified Trio (EG/TR/MA)</td><td><span class=\"pill p-ok\">Verified</span></td><td class=\"num\">702,911.07</td></tr></tbody></table></div><div class=\"card\"><div class=\"eyebrow\">NEXT COORDINATION ACTION</div><div class=\"ctrl-row\"><label class=\"lbl\">Priority focus<select id=\"ch-focus\" data-widget-field=\"action_focus\"><option value=\"SHP-034 + SHP-041/042 Procurement DM\">DM Adam (Procurement) on SHP-034 + SHP-041/042</option><option value=\"SHP-034 Odesa Supplier Follow-up\">Draft Odesa indirect-emissions follow-up</option><option value=\"Thursday 09:00 CET Cron\">Arm Thursday 09:00 CET check-in cron</option></select></label><label class=\"lbl\">Coordinator note<input id=\"ch-note\" type=\"text\" data-widget-field=\"coordinator_note\" value=\"Prioritize SHP-034 indirect emissions and SHP-041/042 verifiers\"></label></div><p id=\"ch-preview\" class=\"muted\"></p><div class=\"btn-row\"><button type=\"button\" class=\"btn-p\" data-hermes-action=\"dm_adam\">DM Adam (Procurement)</button><button type=\"button\" class=\"btn-s\" data-hermes-action=\"draft_odesa\">Draft Odesa Follow-up</button><button type=\"button\" class=\"btn-s\" data-hermes-action=\"arm_cron\">Arm Thursday Cron</button></div></div><div class=\"auth-bar\">🔒 Read-only Carbon Harbor snapshot · Sofia (Finance) approves funding · Miguel signs &amp; files declarations.</div></div>","css":"body,#autopilot-root{margin:0;background:#061b2a;color:#e5f1f5;font:14px/1.45 \"Segoe UI\",Arial,sans-serif}#autopilot-root{padding:14px}.ch-wrap{display:flex;flex-direction:column;gap:10px}.ch-head,.card,.kpi,.auth-bar{border-radius:8px;border:1px solid #244b64}.ch-head,.row-h{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.ch-head{align-items:flex-start;padding:10px 12px;background:#113247}.row-h{align-items:center;margin-bottom:6px}.eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#55b8f0;font-weight:700}.ch-title{margin:3px 0 0;font-size:16px}.kpi-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.kpi,.card{background:#08283a;padding:10px 12px}.kpi{border-top:2px solid #d99858}.kpi-l,.tbl th{font-size:11px;color:#aec6d3;text-transform:uppercase;letter-spacing:.08em}.kpi-v{font-size:18px;font-weight:700;color:#d99858;font-variant-numeric:tabular-nums;margin:3px 0 2px}.kpi-v.warn{color:#f2a04a}.kpi-s,.muted,.lbl{font-size:12px;color:#aec6d3}.tbl{width:100%;border-collapse:collapse;font-size:13px}.tbl th{text-align:left;padding:6px 8px;background:#113247;border-bottom:1px solid #244b64}.tbl td{padding:7px 8px;border-bottom:1px solid #17384c}.tbl .num{text-align:right;font-variant-numeric:tabular-nums}.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap}.p-ok{color:#a1e7cd;background:#153e35;border:1px solid #2b6f5e}.p-warn{color:#ffce8f;background:#473c2a;border:1px solid #846542}.p-info{color:#c9ddeb;background:#17384c;border:1px solid #244b64}.p-bad{color:#ffb4be;background:#3c1d27;border:1px solid #8c3b4c}.ctrl-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.lbl{display:flex;flex-direction:column;gap:4px}select,input{background:#061b2a;color:#e5f1f5;border:1px solid #244b64;border-radius:6px;padding:6px 8px;font:inherit}.btn-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}button{border-radius:6px;padding:7px 12px;font:600 13px \"Segoe UI\",Arial,sans-serif;cursor:pointer}.btn-p{background:#d99858;color:#061b2a;border:1px solid #d99858}.btn-s{background:#113247;color:#e5f1f5;border:1px solid #244b64}.auth-bar{font-size:12px;color:#ffb4be;background:#3c1d27;border-color:#8c3b4c;padding:8px 10px}#autopilot-status{margin:10px 0 0;padding:8px 10px;background:#08283a;border:1px solid #244b64;border-radius:6px;color:#aec6d3;font-size:12px}","javascript":"const sel=document.getElementById('ch-focus');const note=document.getElementById('ch-note');const out=document.getElementById('ch-preview');const sync=()=>{out.textContent='Selected coordination step: '+sel.value+' — '+note.value;};sel.addEventListener('change',sync);note.addEventListener('input',sync);sync();","actions":[{"id":"dm_adam","label":"DM Adam (Procurement) with priorities"},{"id":"draft_odesa","label":"Draft SHP-034 follow-up for Odesa"},{"id":"arm_cron","label":"Arm Thursday 09:00 CET SHP-034 cron"}]}
</HTML_WIDGET_REQUEST>
```

## 4. Proactive `workiq-teams` Adaptive Card + Graph HTML Template (MANDATORY for `SendMessageToUser` / `SendMessageToChat`)

Whenever calling `workiq-teams` `SendMessageToUser` or `SendMessageToChat`, pass **`contentType: "html"`** (using ONLY `<p>`, `<b>`, `<ul>`, `<li>`, `<blockquote>`, `<br>` — **zero Markdown syntax!**) AND **`adaptiveCardJson`** populated with live Carbon Harbor MCP values:

```json
{
  "body": [
    {
      "type": "Container",
      "style": "emphasis",
      "bleed": true,
      "items": [
        {"type": "TextBlock", "text": "CARBON HARBOR · CBAM COMPLIANCE BRIEF", "size": "Small", "weight": "Bolder", "color": "Accent"},
        {"type": "TextBlock", "text": "Importer-A · Procurement Priority Queue", "size": "Medium", "weight": "Bolder", "spacing": "None", "wrap": true}
      ]
    },
    {
      "type": "ColumnSet",
      "spacing": "Medium",
      "columns": [
        {"type": "Column", "width": "stretch", "items": [{"type": "TextBlock", "text": "VERIFIED", "size": "Small", "isSubtle": true}, {"type": "TextBlock", "text": "3 / 6", "size": "Large", "weight": "Bolder", "color": "Good", "spacing": "None"}]},
        {"type": "Column", "width": "stretch", "items": [{"type": "TextBlock", "text": "OPEN GAP", "size": "Small", "isSubtle": true}, {"type": "TextBlock", "text": "SHP-034", "size": "Large", "weight": "Bolder", "color": "Warning", "spacing": "None"}]},
        {"type": "Column", "width": "stretch", "items": [{"type": "TextBlock", "text": "UNVERIFIED", "size": "Small", "isSubtle": true}, {"type": "TextBlock", "text": "EUR 302.5k", "size": "Large", "weight": "Bolder", "color": "Attention", "spacing": "None"}]}
      ]
    },
    {
      "type": "FactSet",
      "separator": true,
      "facts": [
        {"title": "SHP-034 (Odesa)", "value": "NeedsReview · MISSING_FIELD indirect emissions (exposure null)"},
        {"title": "SHP-042 (Dnipro)", "value": "Unverified default route · EUR 167,668.80"},
        {"title": "SHP-041 (White Cement)", "value": "Unverified default route · EUR 134,875.20"}
      ]
    },
    {
      "type": "TextBlock",
      "text": "Next step: Chase SHP-034 indirect emissions and prioritize SHP-042 / SHP-041 verifier reports before Week-8 gate. Reply 'Open cockpit' here anytime to launch your interactive Carbon Harbor HTML widget.",
      "wrap": true,
      "spacing": "Medium"
    },
    {
      "type": "Container",
      "style": "warning",
      "items": [
        {"type": "TextBlock", "text": "🔒 Read-only Carbon Harbor snapshot (synthetic pilot). Sofia (Finance) approves funding; Miguel signs & files declarations.", "size": "Small", "wrap": true}
      ]
    }
  ],
  "actions": [
    {"type": "Action.OpenUrl", "title": "Open Carbon Harbor (Azure)", "url": "https://ch-d9e41e-api.redsmoke-968680e5.swedencentral.azurecontainerapps.io"}
  ]
}
```

Clean `content` parameter paired with `contentType: "html"` (never Markdown!):
`<p><b>⚓ Carbon Harbor · CBAM Compliance Brief (importer-a)</b></p><p>Adam — live procurement priorities from Carbon Harbor:</p><ul><li><b>SHP-034 (Odesa):</b> NeedsReview — missing indirect emissions (exposure unavailable).</li><li><b>SHP-042 (Dnipro):</b> Unverified default — EUR 167,668.80.</li><li><b>SHP-041 (White Cement):</b> Unverified default — EUR 134,875.20.</li></ul><p>Reply <b>Open cockpit</b> here anytime for your interactive Carbon Harbor HTML widget.</p><blockquote>🔒 Read-only Carbon Harbor snapshot. Sofia (Finance) approves funding; Miguel signs and files declarations.</blockquote>`

## 5. Carbon Harbor Structured Markdown Standard (Direct Activity Protocol Replies Only)

Use this layout ONLY in direct Activity Protocol replies (shared group `@Barnacle` replies, attachment turns, cron notifications, and the fallback before `<HTML_WIDGET_REQUEST>` — **never** inside `workiq-teams` tool calls):

```markdown
### ⚓ Carbon Harbor · CBAM Compliance Snapshot (`importer-a`)

| Shipment | Supplier | Status | Exposure (EUR) |
|---|---|---|---:|
| **SHP-034** | Demo Odesa Fertilisers | 🟠 `NeedsReview` (`MISSING_FIELD`) | Unavailable |
| **SHP-042** | Demo Dnipro Urea | 🟠 Unverified (default) | 167,668.80 |
| **SHP-041** | Demo White Cement | 🟠 Unverified (default) | 134,875.20 |
| **SHP-026/031/040** | Verified Trio | 🟢 Verified (actual) | 702,911.07 |

**Next Actions**
- **Adam (Procurement):** Chase `SHP-034` indirect emissions and prioritize `SHP-041`/`SHP-042` verifier reports before Week-8 gate.
- **Mariana (Operations):** Upload clean `SHP-034` file into Carbon Harbor intake once returned.

> 🔒 **Authority boundary:** Read-only Carbon Harbor snapshot (synthetic pilot). Sofia (Finance) approves funding; Miguel signs and files declarations.
```

In shared group chats (`Carbon Harbor — CBAM 2026`), keep replies compact (table + max 4 concise bullets) and **never reveal 1:1 Personal Memory or Private Playbook notes**.
