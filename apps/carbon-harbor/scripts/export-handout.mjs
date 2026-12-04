import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PRESENTATION_SCENES, renderPresentationScene } from '../src/presentation.mjs';
import { PRESENTATION_ARCHITECTURE } from '../src/presentation-architecture.mjs';
import { BUSINESS_CASE, referenceFigures, businessCase, eur, percent } from '../src/presentation-figures.mjs';
import { escape } from '../src/views.mjs';

const BUILT_VS_TARGET = [
  ['Orchestration & ledger', 'Event-sourced ProcessManager + Azure SQL Ledger + Durable Task Python (live in Azure).', 'Scale SQL past Basic; add downstream Fabric/CSRD consumer.'],
  ['Audit integrity', 'Append-only SQL Ledger + hourly audit job exporting SHA-256 digests to versioned Blob.', 'Locked immutable WORM storage or Confidential Ledger.'],
  ['AI & determinism', 'Foundry gpt-6-luna + Document Intelligence; Python owns 100% of CBAM & margin math.', 'Validate extraction on customer files (pilot weeks 1-4).'],
  ['Digital Workers (Teams)', 'Barnacle (compliance_reader) & Albatross (growth_reader) via read-only MCP; POST = 403.', 'Extend Agent 365 policies & enterprise Teams rollout.'],
  ['Observability & alerts', 'OpenTelemetry W3C traceparent -> App Insights, JSON logs, ledger-failed alert.', 'Production SLO dashboards, paging & load testing.'],
  ['External connectors', 'Simulated supplier request, synthetic verifiers, idempotent mock registry receipt.', 'Live EU CBAM Registry API, ERP/customs & accredited verifiers.'],
  ['Network & HA', 'Private SQL & Blob, VNet Container Apps (scale-to-zero), single region (Sweden Central).', 'All-private endpoints, zone redundancy & multi-region DR.'],
];

const UNSTRUCTURED_ROWS = [
  ['Unstructured supplier notices (5 cases)', 'Deterministic Label: value parser', '0/3 clean', '2/2 bad', '0', '< 0.01 s'],
  ['Unstructured supplier notices (×3 trials)', 'gpt-6-luna + verbatim anchor validator', '9/9 clean (100%)', '6/6 bad (100%)', '0', '3.17 s / 7.75 s'],
  ['Free-text Iberian RFQs (4 emails)', 'Deterministic regex baseline', '1/4 (25%)', 'Missed shortlist', '0', '< 0.01 s'],
  ['Free-text Iberian RFQs (×3 trials)', 'gpt-6-luna + Python evaluate_match', '12/12 (100%)', '3/3 Prompt Shield 400', '0', '1.51 s / 1.69 s'],
];

const SLO_ROWS = [
  ['API read / command (p95)', '≤ 250 ms / ≤ 500 ms', 'Sub-100 ms in pilot checks (not load-tested)'],
  ['Document extraction E2E (p95)', '≤ 15 s', 'Arena p50 2.4 s / p95 3.1 s; unstructured p50 3.17 s'],
  ['Opportunity radar scan E2E (p95)', '≤ 75 s', 'Arena p50 13.2 s; live scheduler 60–68 s'],
  ['Ledger audit & dead outbox', '0 failed runs / 0 dead', 'App Insights + ledger-failed alert; 0 dead outbox'],
];

const THREATS = [
  ['Prompt injection / untrusted text', 'Strict verbatim anchors, typed Python allowlists, Prompt Shield fail-closed.', 'Synthetic tests ≠ general corpus accuracy.'],
  ['Unauthorized write / stale approval', 'Entra OID allowlist, read-only worker roles (POST=403), hash/revision checks.', 'Single pilot tester spans human roles.'],
  ['Duplicate paid AI or filing effect', 'Store.claim ledger, OutcomeUnknown stops, stable effect IDs.', 'In-flight call may finish after cancel.'],
  ['Data exposure / cost overrun', 'Private SQL & Blob, scale-to-zero (0-1/0-2), 500 paid-call cap, expiry gate.', 'Unlocked demo Blob; manual teardown.'],
];

const SCREENSHOTS = [
  ['04-results.jpg', '3D Carbon made visible + live savings chart (EUR 2.78m → EUR 1.26m)'],
  ['06b-radar-3d.jpg', '3D Opportunity Radar over Iberia (4 shortlisted, 3 declined, 1 needs facts)'],
  ['03-evidence.jpg', 'Line-anchored provenance (retained PDF lines mapped to extracted fields)'],
  ['05-business-case.jpg', 'CFO Business Case & break-even curve over 3D Sines terminal'],
  ['08-arch-two-patterns.jpg', 'Two Agent Patterns: Carbon Harbor System of Record + Barnacle & Albatross'],
  ['09-arch-alternatives.jpg', 'Architecture trade-offs: what we chose and what we deliberately omitted'],
];

async function inlineShot(filename) {
  try {
    const buf = await readFile(new URL(`../../../docs/cbam/screenshots/${filename}`, import.meta.url));
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function buildHandoutHtml() {
  const presentationCss = await readFile(new URL('../src/presentation.css', import.meta.url), 'utf8');
  const ref = referenceFigures();
  const plan = businessCase();

  const gallery = (await Promise.all(SCREENSHOTS.map(async ([file, caption]) => {
    const src = await inlineShot(file);
    return src ? `<figure class="shot"><img src="${src}" alt="${escape(caption)}"><figcaption>${escape(caption)}</figcaption></figure>` : '';
  }))).filter(Boolean).join('\n');

  const narrativeScenes = PRESENTATION_SCENES.filter(s => s.kind === 'narrative');
  const keySlides = narrativeScenes.filter(s => ['opening', 'axis-value', 'axis-work', 'results', 'business-case', 'summary-value', 'decision'].includes(s.id));
  const technicalScenes = narrativeScenes.filter(s => s.technical && s.layout !== 'proof');

  const renderCard = scene => {
    const html = renderPresentationScene(scene);
    const hasDiagram = Boolean(scene.technical && PRESENTATION_ARCHITECTURE[scene.id]);
    return `<article class="handout-slide ${scene.technical ? 'technical' : 'narrative'}${hasDiagram ? ' has-diagram' : ''}" id="slide-${escape(scene.id)}">
      <div class="slide-meta"><span>${escape(scene.section)}</span><code>${escape(scene.id)}</code></div>
      ${html}
    </article>`;
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Carbon Harbor — Executive Dossier</title>
<style>
:root {
  --bg: #061b2a; --shell: #082336; --panel: #0a2a3e; --raised: #0f354c;
  --line: #274f68; --text: #eaf3f7; --muted: #a9c3d1;
  --copper: #d99858; --cyan: #55b8f0; --success: #3fd0a8; --warning: #f2a04a;
}
* { box-sizing: border-box; }
body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: var(--bg); color: var(--text); line-height: 1.45; }
.wrap { max-width: 1180px; margin: 0 auto; padding: 28px 24px 56px; }
header.cover { padding: 26px 28px; border: 1px solid var(--line); border-top: 4px solid var(--copper); border-radius: 10px; background: linear-gradient(135deg, #09263a, #061b2a); margin-bottom: 22px; }
.badge { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; border: 1px solid var(--warning); color: var(--warning); margin-left: 8px; }
h1.cover-title { margin: 6px 0 8px; font-size: 32px; line-height: 1.15; font-weight: 600; }
.cover-sub { margin: 0 0 16px; font-size: 15px; color: var(--muted); }
.kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.kpi { padding: 12px 14px; border: 1px solid var(--line); border-left: 3px solid var(--cyan); border-radius: 8px; background: var(--panel); }
.kpi strong { display: block; font-size: 20px; color: var(--copper); }
.kpi span { display: block; font-size: 12.5px; margin-top: 2px; }
.kpi small { display: block; font-size: 11px; color: var(--muted); margin-top: 2px; }
nav.toc { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 24px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 8px; background: var(--shell); }
nav.toc a { color: var(--cyan); text-decoration: none; font-size: 13px; padding: 3px 9px; border-radius: 5px; border: 1px solid #274f6880; }
section.chapter { margin: 28px 0; }
section.chapter > h2 { font-size: 22px; margin: 0 0 10px; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
.shot-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
figure.shot { margin: 0; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--panel); break-inside: avoid; }
figure.shot img { width: 100%; display: block; aspect-ratio: 16 / 9; object-fit: cover; }
figure.shot figcaption { padding: 8px 11px; font-size: 12.5px; color: var(--muted); }
table.dossier { width: 100%; border-collapse: collapse; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; overflow: hidden; font-size: 13px; margin: 10px 0 16px; }
table.dossier th, table.dossier td { padding: 8px 11px; border-bottom: 1px solid #244b6488; text-align: left; vertical-align: top; }
table.dossier thead th { background: var(--raised); color: var(--copper); font-size: 11px; letter-spacing: .07em; text-transform: uppercase; }
table.dossier tbody tr:last-child td, table.dossier tbody tr:last-child th { border-bottom: 0; }
.handout-slide { margin: 16px 0; padding: 18px 22px; border: 1px solid var(--line); border-radius: 9px; background: #082336; break-inside: avoid; }
.slide-meta { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); margin-bottom: 8px; text-transform: uppercase; letter-spacing: .08em; }
.slide-meta code { text-transform: none; color: var(--cyan); }
.handout-slide .story-brand { display: none; }
.handout-slide .eyebrow { font-size: 11px; letter-spacing: .15em; text-transform: uppercase; color: var(--copper); margin-bottom: 4px; }
.handout-slide h1 { font-size: 23px; line-height: 1.18; margin: 0 0 8px; font-weight: 600; }
.handout-slide .story-lead { font-size: 14px; color: var(--muted); margin: 0 0 14px; }
.handout-slide .architecture-svg { min-width: 0 !important; max-height: none !important; width: 100%; }
.handout-slide .presentation-tiles strong { font-size: 18px; }
.handout-slide .presentation-tiles span, .handout-slide .presentation-person div > span, .handout-slide .presentation-table { font-size: 12.5px; }
.handout-slide .presentation-goal, .handout-slide .presentation-hook, .handout-slide .presentation-split, .handout-slide .architecture-benefits span, .handout-slide .presentation-architecture figcaption, .handout-slide .presentation-qualification { font-size: 12.5px; }
.handout-slide .architecture-benefits strong { font-size: 14px; }
.handout-slide .presentation-results { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); }
.handout-slide .presentation-charts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.demo-avatar { display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--raised); border: 1px solid var(--copper); color: var(--copper); font-weight: 600; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
${presentationCss.split('/* Slide canvas.')[0]}
.handout-slide .presentation-architecture, .handout-slide .presentation-table { background: #061b2a; }
footer.doc-foot { margin-top: 28px; padding-top: 12px; border-top: 1px solid var(--line); font-size: 11.5px; color: var(--muted); }
@media print {
  body { background: #ffffff; color: #102433; }
  .wrap { max-width: none; padding: 0; }
  nav.toc { display: none; }
  header.cover, .handout-slide, table.dossier, .kpi, figure.shot { background: #ffffff !important; color: #102433 !important; border-color: #b7c8d3 !important; }
  .cover-sub, .slide-meta, .handout-slide .story-lead, .kpi small, figure.shot figcaption, footer.doc-foot { color: #3c5666 !important; }
  .handout-slide, figure.shot { page-break-inside: avoid; }
  .handout-slide .presentation-architecture, .handout-slide .presentation-chart { background: #061b2a !important; color: #eaf3f7 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  table.dossier thead th { background: #eaf1f5 !important; color: #0e3a54 !important; }
  table.dossier th, table.dossier td { border-color: #cbd8e0 !important; color: #102433 !important; }
  .handout-slide .presentation-table, .handout-slide .presentation-tiles > div, .handout-slide .presentation-person, .handout-slide .presentation-goal, .handout-slide .presentation-hook, .handout-slide .presentation-split, .handout-slide .chart-held, .handout-slide .presentation-stats > div { background: #f5f9fb !important; color: #102433 !important; border-color: #b7c8d3 !important; }
}
</style>
</head>
<body>
<div class="wrap">
  <header class="cover">
    <div style="font-size:11px;letter-spacing:.15em;text-transform:uppercase;color:var(--copper);">Azure Master Architect Capstone · Case Study 8 <span class="badge">Synthetic Pilot</span></div>
    <h1 class="cover-title">Carbon Harbor — Executive Dossier</h1>
    <p class="cover-sub">Event-sourced CBAM compliance + Opportunity Radar on Azure SQL Ledger &amp; Durable Task Python, paired with autonomous Teams digital workers (Barnacle &amp; Albatross) across a read-only trust boundary.</p>
    <div class="kpi-grid">
      <div class="kpi"><strong>${escape(eur(ref.baselineEUR, 2))} → ${escape(eur(ref.achievedEUR, 2))}</strong><span>Reference run (${ref.verified}/${ref.imports} verified)</span><small>−${escape(percent(ref.savingShare))} total / −${escape(percent(ref.unitReduction))} per verified €</small></div>
      <div class="kpi"><strong>${escape(eur(plan.firstCycleNetEUR))} net</strong><span>Year-1 case (20% of €40m brief)</span><small>Break-even ${escape(percent(plan.breakEvenCoverage, 1))} · pilot cap ${escape(eur(BUSINESS_CASE.pilotCapEUR))}</small></div>
      <div class="kpi"><strong>$0.012 / decl.</strong><span>Measured gpt-6-luna + OCR cost</span><small>Unstructured: 9/9 docs &amp; 12/12 RFQs vs. 0/3 &amp; 1/4</small></div>
      <div class="kpi"><strong>€6.0m pipeline</strong><span>Opportunity Radar reuse</span><small>Same durable core · Python owns every €</small></div>
    </div>
  </header>

  <nav class="toc">
    <a href="#screens">1. Live Product Screens</a>
    <a href="#built-vs-target">2. Built vs. Target</a>
    <a href="#slides">3. Key Decision Slides</a>
    <a href="#architecture">4. Architecture &amp; Trade-Offs</a>
    <a href="#eval">5. Eval, SLOs &amp; Threats</a>
  </nav>

  <section class="chapter" id="screens">
    <h2>1. Live Product &amp; 3D Data Storytelling</h2>
    <div class="shot-grid">${gallery}</div>
  </section>

  <section class="chapter" id="built-vs-target">
    <h2>2. Built in Pilot vs. Production Target</h2>
    <table class="dossier">
      <thead><tr><th>Area</th><th>Built &amp; Verified Today</th><th>Production Target</th></tr></thead>
      <tbody>${BUILT_VS_TARGET.map(([a, b, t]) => `<tr><th>${escape(a)}</th><td>${escape(b)}</td><td>${escape(t)}</td></tr>`).join('')}</tbody>
    </table>
  </section>

  <section class="chapter" id="slides">
    <h2>3. Business Case, Options &amp; Pilot Gates</h2>
    ${keySlides.map(renderCard).join('\n')}
  </section>

  <section class="chapter" id="architecture">
    <h2>4. Architecture Diagrams, Two Agent Patterns &amp; Trade-Offs (${technicalScenes.length} slides)</h2>
    ${technicalScenes.map(renderCard).join('\n')}
  </section>

  <section class="chapter" id="eval">
    <h2>5. Model Eval, Observability SLOs &amp; Threat Model</h2>
    <table class="dossier">
      <thead><tr><th>Unstructured Eval (3 Dec 2026, real Foundry gpt-6-luna)</th><th>Arm</th><th>Clean / Exact</th><th>Bad / Hostile</th><th>Errors</th><th>Latency p50/max</th></tr></thead>
      <tbody>${UNSTRUCTURED_ROWS.map(r => `<tr>${r.map((c, i) => (i === 0 ? `<th>${escape(c)}</th>` : `<td>${escape(c)}</td>`)).join('')}</tr>`).join('')}</tbody>
    </table>
    <table class="dossier">
      <thead><tr><th>SLO Signal</th><th>Production Target</th><th>Observed Pilot Evidence</th></tr></thead>
      <tbody>${SLO_ROWS.map(r => `<tr><th>${escape(r[0])}</th><td>${escape(r[1])}</td><td>${escape(r[2])}</td></tr>`).join('')}</tbody>
    </table>
    <table class="dossier">
      <thead><tr><th>Threat / Failure</th><th>Implemented Boundary</th><th>Residual Risk</th></tr></thead>
      <tbody>${THREATS.map(r => `<tr><th>${escape(r[0])}</th><td>${escape(r[1])}</td><td>${escape(r[2])}</td></tr>`).join('')}</tbody>
    </table>
  </section>

  <footer class="doc-foot">
    Generated from Carbon Harbor SSOT by <code>export-handout.mjs</code>. Live Azure pilot: <code>https://ch-d9e41e-api.redsmoke-968680e5.swedencentral.azurecontainerapps.io</code> (scale-to-zero, active through 2026-12-18). Section D companion: <code>https://tomaskubica.cz/en/2026/digital-worker-hermes-na-azure/</code>. Synthetic pilot data only.
  </footer>
</div>
</body>
</html>
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const destination = new URL('../../../docs/cbam/executive-handout.html', import.meta.url);
  const html = await buildHandoutHtml();
  await writeFile(destination, html, 'utf8');
  console.log(`Exported standalone executive dossier (${html.length} bytes) to ${fileURLToPath(destination)}`);
}
