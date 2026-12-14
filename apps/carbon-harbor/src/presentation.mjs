import { escape } from './views.mjs';
import { PRESENTATION_ARCHITECTURE, renderArchitecture } from './presentation-architecture.mjs';
import { TECHNICAL_SCENES } from './presentation-technical.mjs';
import { COWORKER_COMPLIANCE_SCENES, COWORKER_GROWTH_SCENES, renderWorkerIntro, renderWorkerVideo } from './presentation-workers.mjs';
import { PERSONAS, PERSONA_ORDER, avatar } from './personas.mjs';
import { portfolioFigures, referenceFigures, effortEstimate, businessCase, growthFigures, BUSINESS_CASE, VERIFIER_REPORT_IMPORTS, eur, percent, exposureChange } from './presentation-figures.mjs';
import { renderEvidenceChart, renderBridgeChart, renderBreakEvenChart } from './presentation-charts.mjs';
import { PREPARED_LABEL, PREPARED_EXPLANATION, fallbackSentence } from './demo-fallback.mjs';

const live = (scene, workspace, role, review, extra = {}) => ({ kind: 'live', workspace, role, review, ...extra, ...scene });

// Talk-track numbers come from the same figures as the slides: the recorded reference run and the business case on it.
const REFERENCE = referenceFigures(), REFERENCE_PLAN = businessCase(), REFERENCE_EFFORT = effortEstimate(REFERENCE.imports, REFERENCE.resolved);
const RUN_EUR = BUSINESS_CASE.runEUR, PLATFORM_RUN_EUR = RUN_EUR.platform + RUN_EUR.operations;
const EXPOSURE = eur(BUSINESS_CASE.annualDefaultExposureEUR, 0);
const TRANCHE = `${BUSINESS_CASE.pilotInOneOff ? 'the first tranche of' : 'in addition to'} the ${eur(BUSINESS_CASE.oneOffEUR)} build`;
const hours = value => `${value < 10 ? value.toFixed(1) : Math.round(value)} h`;
// Live figures when this session has calculated imports; otherwise the labelled reference run, never shown as live.
const resultFigures = business => {
  const figures = portfolioFigures(business?.snapshot);
  return figures?.calculated ? figures : REFERENCE;
};
const planFor = business => {
  const figures = portfolioFigures(business?.snapshot), plan = businessCase(figures?.unitReduction);
  return { plan, source: plan.measured ? figures : REFERENCE };
};
export const businessCaseTitle = plan => plan.cashPositiveInFirstCycle
  ? `Cash-positive in the first declaration cycle, if ${percent(plan.coverage)} of exposure is verified.`
  : 'Not cash-positive in the first declaration cycle at this reduction.';

// Hard go/no-go gates for the pilot. Thresholds are proposals to agree with the customer, not commitments.
export const PILOT_THRESHOLDS = Object.freeze({ extraction: .98, effortReduction: .5, coverage: .1 });
export const PILOT_GATES = Object.freeze([
  { week: 4, metric: 'Critical-field extraction', threshold: `\u2265${percent(PILOT_THRESHOLDS.extraction)} of critical fields correct and no worse than today; no silent error`, owner: 'Operations lead',
    missed: 'Keep manual entry; stop automation',
    baseline: 'today\'s keying error rate, from a double-entry sample of real supplier files in weeks 1-2' },
  { week: 4, metric: 'Human effort, incl. exceptions', threshold: `\u2265${percent(PILOT_THRESHOLDS.effortReduction)} below today's measured hours (brief: ${percent(BUSINESS_CASE.briefEffortReduction)} at scale)`, owner: 'Operations lead',
    missed: 'Re-scope, or trial an off-the-shelf product',
    baseline: 'a time study of today\'s process in weeks 1-2: hours per import, per exception and per declaration' },
  { week: 8, metric: 'Verified coverage committed', threshold: `\u2265${percent(PILOT_THRESHOLDS.coverage)} of default-value exposure (break-even ${percent(REFERENCE_PLAN.breakEvenCoverage, 1)})`,
    owner: 'Procurement, supplier onboarding with accredited verifiers', missed: 'No build tranche; the supplier programme can continue alone',
    baseline: `assumed 0% today, as the brief puts the full ${EXPOSURE} on default values; confirmed in weeks 1-4` },
  { week: 10, metric: 'Control tests and evidence pack', threshold: 'All pass; legal accepts the evidence pack', owner: 'Compliance and legal counsel',
    missed: 'No filing use; fix or stop',
    baseline: 'a written control list: missing evidence stops, no silent default, changed inputs void approvals, an unknown paid outcome is never blindly retried, Finance and Declarant are different people, the evidence pack recalculates to the same result' },
  { week: 12, metric: 'Unit cost at your volume', threshold: `Platform and AI \u2264${eur(RUN_EUR.platform)} a year`, owner: 'IT platform owner',
    missed: 'Re-plan, or buy instead',
    baseline: 'measured Azure and model cost per import and per declaration in the pilot, scaled to your annual volume' },
].map(gate => Object.freeze(gate)));

// Explicit architecture trade-offs: what we chose, what we deliberately omitted in the pilot, and when production adds it.
export const ARCHITECTURE_TRADEOFFS = Object.freeze([
  {
    area: 'System of record & audit',
    chosen: 'Azure SQL append-only Ledger + outbox',
    omitted: 'Microsoft Fabric / Cosmos DB as core store',
    why: 'Single ACID boundary for event, projection, revision and outbox plus DB-enforced tamper evidence.',
    when: 'Add Fabric downstream (CDC / event topic) for CSRD & Scope 3 analytics.',
  },
  {
    area: 'Agent orchestration',
    chosen: 'ProcessManager + Durable Task Python',
    omitted: 'Foundry Agent Service / LangGraph',
    why: 'Full control over Store.claim paid ledger, OutcomeUnknown stops and zero hidden SDK retries.',
    when: 'Keep durable outer/inner split; swap model or activity adapters by config.',
  },
  {
    area: 'Tool & agent boundary',
    chosen: 'Typed in-process Python tool allowlists',
    omitted: 'MCP / A2A servers for internal math',
    why: 'Zero extra network hop or auth surface for regulated CBAM and margin tools.',
    when: 'Add MCP / A2A when federating external systems or autonomous digital workers.',
  },
  {
    area: 'Model tier',
    chosen: 'Small model (gpt-6-luna) + validators',
    omitted: 'Frontier reasoning model (gpt-5.6-terra)',
    why: 'Measured 100% oracle match at 24–30× lower cost; beats parsers on messy prose (~USD 0.0015/run).',
    when: 'Re-run arena before any model upgrade; reserve larger tiers only if evals diverge.',
  },
  {
    area: 'IaC & observability',
    chosen: 'Terraform (AzAPI) + OpenTelemetry / App Insights',
    omitted: 'Bicep-only / ad-hoc console logs',
    why: 'AzAPI supports Durable scaler cleanly; W3C traceparent correlates API, Service Bus and Foundry.',
    when: 'Add locked immutable WORM anchor and multi-region failover for production SLA.',
  },
  {
    area: 'Digital Workers (Teams)',
    chosen: 'ACA Sandboxes (Memory hibernate) + Agent 365 + Read-only MCP',
    omitted: 'Always-on VMs / direct Ledger write / shared service account',
    why: '~1-2 s wake from idle, isolated Entra Agent Identity per coworker, governed Learning PRs, zero write path.',
    when: 'Expand role blueprints & enterprise Teams channels behind the same read-only contract (ADR 0007).',
  },
].map(row => Object.freeze(row)));

// Three options compared at equal evidence quality. Basis: 'validate' marks a comparative claim not yet evidenced.
export const OPTIONS = Object.freeze({
  columns: ['Manual + adviser', 'Off-the-shelf CBAM product', 'Own controlled platform'],
  shared: ['Verified supplier data', `Same lever in all three: a supplier verification programme (${eur(RUN_EUR.verification)} a year, estimate) drives the saving, not the tool.`],
  rows: [
    ['Effort per declaration', ['Today\'s baseline, measured in weeks 1-4', ''], ['Lower', 'validate'],
      [`About ${percent(REFERENCE_EFFORT.reduction)} lower`, 'time model']],
    ['Cost and time to start', ['Adviser fees', 'validate'], ['Licence + integration', 'validate'],
      [`${eur(BUSINESS_CASE.oneOffEUR)} build + ${eur(PLATFORM_RUN_EUR)} a year; about ${BUSINESS_CASE.buildMonths} months`, 'estimate']],
    ['Control and reuse', ['Spreadsheets, adviser files', ''], ['Depends on data export and API', 'validate'],
      ['Evidence, tools and approvals in your tenant', 'pilot build']],
    ['Adaptive agent', ['None', ''], ['Vendor roadmap', 'validate'], ['Built; added value not yet proven', 'validate']],
  ],
});

const OPENING = [
  { id: 'title', section: 'Azure Master Architect Capstone', title: 'Carbon Harbor.',
    lead: 'From CBAM compliance to commercial advantage.', visual: 'title',
    note: 'Opening title slide. Tomáš Kubica — Carbon Harbor: an auditable AI platform for EU CBAM compliance and commercial opportunity discovery, paired with autonomous Digital Workers in Microsoft Teams.' },
  { id: 'opening', section: 'First principles', title: 'CBAM is an information problem.',
    lead: 'Not knowing triggers default values. Getting it wrong risks penalties.', visual: 'opening',
    note: 'Start from first principles: CBAM compliance comes down to collecting, verifying, and proving supplier emissions data. Missing evidence falls back to EU default values (EUR 40m/yr exposure in the brief). Wrong or unprovable numbers create audit and penalty risk. The solution is one auditable system that acquires, verifies, and proves every fact and approval.' },
  { id: 'axis-value', section: 'From cost to growth', title: 'Defend margin first. Then compete to grow.',
    lead: 'Auditable compliance cuts cost. Verified advantage lets AI hunt new business.', visual: 'axis-value',
    note: 'Value horizon: first solve the obligation — verified supplier data targets EUR 4-6m/yr in certificate savings (10-15% of EUR 40m brief exposure; break-even at 4.4% verified against EUR 650k build + EUR 430k Year-1 run; EUR 200k pilot cap) and about 70% less manual effort. Then the twist: once we hold verified supply intelligence, unleash AI research and creativity to win low-carbon tenders, earn Scope 3 premiums, and explore new B2B models such as third-party low-carbon supply or transport. Commercial upside is tested in weeks 9-12.' },
  { id: 'axis-work', section: 'Two ways AI works', title: 'Formal AI platform. AI coworkers in between.',
    lead: 'Bounded AI runs milestones in the app. Digital workers coordinate teamwork in Teams.', visual: 'axis-work',
    note: 'Two complementary AI patterns: Carbon Harbor itself is an AI solution — using bounded AI extraction and opportunity scanning alongside deterministic math, SQL Ledger, and accountable approvals for formal milestones (contracts, filings, handoffs). Between those milestones, autonomous Digital Workers (AI juniors / autopilots — @Barnacle and @Albatross) join mixed human teams in Microsoft Teams, maintain persistent memory, communicate across chats/groups/email, and learn on the job while staying strictly read-only to the ledger.' },
  { id: 'cast', section: 'The demo', title: 'One year of CBAM, live.',
    lead: 'Accountable people with bounded AI — plus two AI juniors in Teams.', visual: 'cast',
    note: `Goal of the demo: take 2026 imports from raw supplier files to a filed declaration on verified data, then explore commercial opportunities. Reference outcome recorded on ${REFERENCE.recorded} (not live): ${eur(REFERENCE.baselineEUR, 2)} on defaults vs ${eur(REFERENCE.achievedEUR, 2)} with ${REFERENCE.verified} of ${REFERENCE.imports} verified. Mariana operates compliance, Sofia approves finance, Miguel signs and files, Ines drives commercial growth; @Barnacle and @Albatross assist in Teams.` },
];

const COMPLIANCE = [
  live({ id: 'arrive', section: 'Compliance · Evidence', title: 'Six imports arrive. AI extracts & anchors files.',
    cue: 'Load six imports — AI reads supplier PDFs and binds each value to its source.',
    note: 'Mariana (Compliance operator) loads the 2026 imports with supplier files and customs records. AI extraction runs asynchronously; every value keeps its exact page or cell anchor. Five pass cleanly; SHP-034 stops on a gap.' }, 'Trade', 'operator', 'arrive'),
  live({ id: 'gap', section: 'Compliance · Evidence', title: 'Missing indirect emissions caught — never guessed.',
    cue: 'SHP-034 lacks indirect emissions. Stop explicitly and ask the supplier.',
    note: 'Mariana inspects SHP-034 (Odesa). The supplier omitted indirect emissions. Carbon Harbor never invents values or silently applies defaults — it stops with an explicit exception. Next scenes show Barnacle handling the messy cross-team follow-up in Microsoft Teams.' }, 'Evidence', 'operator', 'gap', { shipment: 'SHP-034' }),
  ...COWORKER_COMPLIANCE_SCENES,
  live({ id: 'repair', section: 'Compliance · Evidence', title: 'Corrected supplier file closes the gap.',
    cue: 'Upload the corrected file — AI re-extracts and recalculates while keeping history.',
    note: 'Mariana uploads the corrected Odesa file as a new immutable source revision. Extraction, validation, and recalculation rerun automatically; the original gap remains preserved in audit history.' }, 'Evidence', 'operator', 'repair', { shipment: 'SHP-034' }),
  live({ id: 'customs', section: 'Compliance · Evidence', title: 'Customs reconciled. One mismatch needs review.',
    cue: 'Supplier says 5,200 t vs. customs 5,100 t — record the reviewed mass.',
    note: 'Mariana reviews the single customs mismatch on SHP-034. Five imports matched automatically; discrepancies require an explicit human decision before recalculation.' }, 'Trade', 'operator', 'customs', { shipment: 'SHP-034' }),
  live({ id: 'verified', section: 'Compliance · Evidence', title: 'Verified supplier data replaces default values.',
    cue: 'Attach four verifier reports and watch certificate exposure drop live.',
    note: 'Mariana attaches four received supplier verification reports (synthetic fixtures). Verified actual emissions replace EU defaults on the exact same imports, rules, and quarter prices.' }, 'Insights', 'operator', 'verified'),
  live({ id: 'draft', section: 'Compliance · Declaration', title: 'Assemble the hash-bound annual declaration.',
    cue: 'Prepare the 2026 draft and hand over to Sofia in Finance.',
    note: 'Mariana prepares the annual draft binding every line to source hashes, input revisions, and calculation versions. Mariana cannot approve funding — she hands off to Finance.' }, 'Declarations', 'operator', 'draft'),
  live({ id: 'funding', section: 'Compliance · Declaration', title: 'Finance approves funding for this exact draft.',
    cue: 'Review the funding need and timing, then approve funding.',
    note: 'Sofia (Finance) reviews the exact certificate cash requirement (bought Feb–Sep 2027 at import-quarter prices) and approves funding for this hash-bound draft.' }, 'Declarations', 'finance', 'funding'),
  live({ id: 'sign', section: 'Compliance · Declaration', title: 'Declarant signs this exact version.',
    cue: 'Approve the hash-bound draft — any later change voids both approvals.',
    note: 'Miguel (Authorised Declarant) signs the exact artifact Finance approved. Separation of duties is enforced server-side; any later input edit automatically stales both approvals.' }, 'Declarations', 'declarant', 'declarant'),
  live({ id: 'file', section: 'Compliance · Declaration', title: 'Filed, with receipt and audit evidence pack.',
    cue: 'File to the mock registry and export the verifier-ready evidence pack.',
    note: 'Miguel files the signed declaration to the simulated registry, records the receipt, and exports one self-contained audit pack with sources, calculations, and approvals.' }, 'Declarations', 'declarant', 'receipt'),
];

const RESULTS = [
  { id: 'results', section: 'Compliance · Outcome', title: 'What this run delivered.', lead: 'Same imports, rules, and prices — only verified evidence changed.', visual: 'results', layout: 'chart',
    adapt: business => {
      const figures = resultFigures(business);
      if (figures.reference) return { title: 'What the reference run delivered.',
        lead: `Recorded ${REFERENCE.recorded} on the same ${REFERENCE.imports} imports (not live).` };
      return figures.calculated < figures.imports ? { title: 'Results so far.',
        lead: `Calculated imports: ${figures.calculated} of ${figures.imports}. The rest stay excluded.` } : {};
    },
    note: `Same portfolio, different evidence: the imports, tonnes, rules and import-quarter prices are identical on both sides; only the verified supplier reports differ. The verified imports cost ${percent(REFERENCE.unitReduction)} less per verified euro in the reference run; imports without reports are unchanged. Cost figures are read from the persisted calculations of this run, or come from the reference run recorded on ${REFERENCE.recorded}, labelled as such, if this session has none. Effort is an estimate from the stated time model, not a measurement. The verifier reports are synthetic fixtures: AI read the files, it did not verify them. The pilot data is synthetic; the mechanism is real. Transition: now that compliance is audited and verified, we move to Opportunity Radar to turn this exact same verified advantage into commercial growth.` },
];

const GROWTH = [
  live({ id: 'radar', section: 'Commercial · Growth', title: 'Eight market signals. Which can we win profitably?',
    cue: 'Load Iberian tenders and launch the AI opportunity scan.',
    note: 'Ines (Commercial) loads eight tenders, customer requests, and sustainability programmes across Iberia and starts the opportunity scan on top of the verified compliance supply.' }, 'Growth', 'commercial', 'radar'),
  live({ id: 'scan', section: 'Commercial · Growth', title: 'AI explores signals; deterministic tools own the math.',
    cue: 'Watch the agent choose tools while Python calculates every euro and tonne.',
    note: 'Ines watches the bounded commercial agent inspect unstructured demand and check supply. Prompt injection stays data; Python tools own CBAM, landed cost, and margin; the evaluator rejects unsupported conclusions.' }, 'Growth', 'commercial', 'scan'),
  live({ id: 'opportunities', section: 'Commercial · Growth', title: 'Verified evidence qualifies four opportunities.',
    cue: 'Compare our margin vs. a default-value rival; inspect declines and NeedsFacts.',
    note: 'Ines reviews the qualified pipeline (not booked revenue): four shortlisted deals with verified CBAM advantage, three explicit declines, and one NeedsFacts. Next scenes show Albatross coordinating Sales & Procurement in Teams.' }, 'Growth', 'commercial', 'opportunities'),
  ...COWORKER_GROWTH_SCENES,
  live({ id: 'offer', section: 'Commercial · Growth', title: 'Build an evidence-backed customer offer.',
    cue: 'Assemble customer-safe offer (margin stays internal) and submit to Finance.',
    note: 'Ines prepares the offer from approved fields only (price, volume, delivery, verified emissions statement). Supplier cost and margin stay internal; Ines submits to Finance.' }, 'Growth', 'commercial', 'offer'),
  live({ id: 'offer-approval', section: 'Commercial · Growth', title: 'Finance approves the margin. Offer ready.',
    cue: 'Review margin and approve this exact offer version.',
    note: 'Sofia (Finance) approves the exact offer version. Changed supply or evidence stales the approval; sending to the customer stays an explicit human step outside the demo.' }, 'Growth', 'finance', 'offer-approval'),
];

const CLOSE = [
  { id: 'business-case', section: 'Business close', title: 'Your business case, on stated assumptions.',
    lead: `${EXPOSURE} exposure, measured reduction, and transparent cost estimates.`, visual: 'business-case', layout: 'chart',
    adapt: business => {
      const { plan } = planFor(business);
      return { title: businessCaseTitle(plan), lead: plan.measured ? `${EXPOSURE} exposure, session reduction, and stated cost estimates.`
        : `${EXPOSURE} exposure, reference reduction (${REFERENCE.recorded}), and stated cost estimates.` };
    },
    note: `Talk track at the reference reduction (a measured run changes the numbers on the slide). Three levels: the brief expects ${percent(BUSINESS_CASE.briefRange[0])}-${percent(BUSINESS_CASE.briefRange[1])} lower certificate cost; the pilot sample shows about ${percent(REFERENCE.savingShare)} (${REFERENCE.verified} of ${REFERENCE.imports} imports verified, ${percent(REFERENCE.unitReduction)} lower per verified euro); the plan assumes only ${percent(REFERENCE_PLAN.coverage)} of default-value exposure gets verified data in year 1, which gives ${percent(REFERENCE_PLAN.shareOfExposure, 1)} of exposure, inside the brief. That the reduction transfers to your suppliers is an assumption to validate. Downside: break-even is about ${percent(REFERENCE_PLAN.breakEvenCoverage, 1)} of exposure verified; at ${percent(BUSINESS_CASE.coverage.stress)} the first cycle nets only ${eur(REFERENCE_PLAN.stressNetEUR)}. Be clear who earns the saving: verified supplier data earns it in any option, ${eur(REFERENCE_PLAN.verificationNetEUR)} net of its programme in the first cycle. The platform adds ${eur(REFERENCE_PLAN.platformFirstCycleEUR)} in the first cycle and ${eur(REFERENCE_PLAN.platformRunEUR)} a year after; its own case is effort, control and reuse, not the saving: the gates test effort and control, weeks 9-12 test reuse. Q&A detail: the brief's EUR ${REFERENCE_PLAN.briefSavingEUR.map(value => value / 1e6).join('-')}m needs about ${percent(REFERENCE_PLAN.coverageForBrief[0])}-${percent(REFERENCE_PLAN.coverageForBrief[1])} coverage at this reduction; the pilot portfolio is synthetic and its product mix is not proven to match yours. At ${percent(BUSINESS_CASE.coverage.stress)} the first cycle saves ${eur(REFERENCE_PLAN.stressSavingsEUR, 2)}. Against manual work with an adviser and the same verification programme, the platform alone is not cash-positive in the first cycle: ${eur(REFERENCE_PLAN.platformFirstCycleEUR)} against ${eur(BUSINESS_CASE.capacityFreedEUR)} a year of freed capacity (assumed: a 4-person team at the brief's ${percent(BUSINESS_CASE.briefEffortReduction)} target, not cash) plus adviser fees avoided (to validate). If a pilot gate fails, platform spending stops at ${eur(BUSINESS_CASE.pilotCapEUR)}, proposed as ${TRANCHE}; supplier verification is decided separately. Costs are estimates: build, platform, operations and a supplier verification programme. Certificates for 2026 imports are bought February to September 2027, so first-cycle savings settle in that window, and only if verified 2026 supplier data arrives before the 30 September 2027 surrender; that timing is to validate with suppliers. From 2027 imports, quarterly holdings spread the cash across the year. At ${percent(BUSINESS_CASE.coverage.year2)} coverage the next cycle nets about ${eur(REFERENCE_PLAN.year2NetEUR)} on run costs, assuming the verification programme still costs ${eur(RUN_EUR.verification)} a year at that coverage. Freed team capacity (${eur(BUSINESS_CASE.capacityFreedEUR)} a year) is not counted as cash. Default values are not always higher, and the pilot data is synthetic.` },
  { id: 'summary-value', section: 'Business close', title: 'Why this wins: control, speed, and optionality.',
    lead: 'Verified data earns the saving. One owned platform protects margin and opens growth.', visual: 'summary-value',
    note: `Executive conclusion (keep Build-vs-Buy details ready for Q&A: verified supplier data drives the euro saving in every option; off-the-shelf is preferable if a vendor trial on real files matches our ~${percent(REFERENCE_EFFORT.reduction)} effort reduction, exports evidence/approvals openly, and costs under ${eur(BUSINESS_CASE.oneOffEUR + 3 * PLATFORM_RUN_EUR, 2)} over 3 years). Three pillars: (1) Defensible economics — break-even at ${percent(REFERENCE_PLAN.breakEvenCoverage, 1)} verified vs ${eur(REFERENCE_PLAN.year1Cost, 2)} Year-1 cost; (2) Dual-pattern AI — bounded AI + SQL Ledger for formal milestones, Teams Digital Workers for everyday teamwork; (3) De-risked path — ${eur(BUSINESS_CASE.pilotCapEUR)} gated pilot cap, full IP and audit evidence inside your Azure tenant.` },
  { id: 'decision', section: 'Business close', title: '12-week pilot with five hard go/no-go gates.',
    lead: `Approve up to ${eur(BUSINESS_CASE.pilotCapEUR)} (estimate), proposed as ${TRANCHE}. Sponsor: CFO office.`, visual: 'decision', layout: 'table',
    note: `Recommendation, not a commitment by the customer. Weeks 1-4: connect real imports and measure today's baseline. Weeks 5-8: onboard the top suppliers into verification. Weeks 9-12: run the opportunity radar on real demand, only after the week-8 gate, and compare it with a deterministic baseline. Each gate has an owner and a fixed consequence; the thresholds are proposals to agree with you. The pilot cap of about ${eur(BUSINESS_CASE.pilotCapEUR)} is an estimate and, as proposed, ${BUSINESS_CASE.pilotInOneOff ? `part of the ${eur(BUSINESS_CASE.oneOffEUR)} one-off build rather than an additional cost: if a gate fails, platform spending stops there` : `in addition to the ${eur(BUSINESS_CASE.oneOffEUR)} one-off build`}. Supplier onboarding (Procurement, with the suppliers' accredited verifiers), legal review of controls and the evidence pack (Compliance and legal counsel) and operations (Operations lead) need named owners before week 1. The cap covers the platform work; supplier verification co-funding is decided separately at the week-8 gate. Q&A detail: ${PILOT_GATES.map(gate => `week ${gate.week}, ${gate.metric.toLowerCase()}: baseline is ${gate.baseline}; proposed threshold: ${gate.threshold.replace(/^A/, 'a')}; owner: ${gate.owner}; if missed: ${gate.missed.toLowerCase()}.`).join(' ')}` },
  { id: 'closing', section: 'Carbon Harbor', title: 'Evidence into control. Control into growth.',
    lead: 'Thank you — Questions & Discussion.', visual: 'closing',
    note: 'Closing slide. Tomáš Kubica — Azure Master Architect Capstone. Ready for CEO, CFO, and CTO Q&A (live Azure environment and interactive Teams workers available if requested).' },
];
export const PRESENTATION_SCENES = Object.freeze([...OPENING, ...COMPLIANCE, ...RESULTS, ...GROWTH, ...TECHNICAL_SCENES, ...CLOSE]
  .map(scene => Object.freeze({ kind: 'narrative', ...scene })));

// Resting shots. Ports: azimuth (rad), distance (x model radius), elevation (height / distance).
// Geo shots aim at a longitude/latitude; presets reuse authored atlas views.
const port = (view, label, az, distance = 4.2, elevation = .68) => ({ view, label, az, distance, elevation });
const preset = (view, label, orbit = 0, zoom = 1) => ({ view, label, orbit, zoom });
const geo = (label, lon, lat, distance, az = 0, elevation = .9) => ({ view: 'geo', label, lon, lat, distance, az, elevation });
const SHOTS = {
  title: preset('overview', 'Carbon Harbor / Mediterranean trade', -.12, 1.04),
  opening: preset('overview', 'Mediterranean network'),
  'axis-value': { ...port('port-sines', 'Sines / cost saving to commercial growth', -1.03, 2.16, .42),
    arrival: { az: -1.92, distance: .76, elevation: .58 } },
  'axis-work': port('port-ain-sokhna', 'Ain Sokhna / formal ledger & Teams coworkers', .95, 2.85, .62),
  cast: preset('overview', 'Six imports / four origins', -.32, 1.12),
  arrive: port('port-sines', 'Sines / imports arriving', -.45, 4.4, .66),
  gap: port('port-odesa', 'Odesa / supplier evidence', .5, 3.8, .72),
  'dw-01-intro': port('port-odesa', 'Teams / Digital Workers', .72, 4.1, .68),
  'dw-01-video': port('port-odesa', 'Teams / live clip 01', .88, 4.2, .65),
  'dw-02-intro': port('port-sines', 'Teams / @Barnacle Compliance Autopilot', -.15, 4.3, .66),
  'dw-02-video': port('port-sines', 'Teams / live clip 02', -.02, 4.5, .64),
  'dw-03-intro': port('port-tangier', 'Teams / Adam Vávra Procurement brief', .12, 4.2, .68),
  'dw-03-video': port('port-tangier', 'Teams / live clip 03', .24, 4.3, .66),
  repair: port('port-odesa', 'Odesa / corrected source', 1.35, 4.6, .58),
  customs: port('port-sines', 'Sines / customs reconciliation', .95, 3.6, .74),
  verified: port('port-tangier', 'Tangier / verified installation data', .35, 4.4, .64),
  draft: port('port-barcelona', 'Barcelona / annual declaration', .3, 4.2, .66),
  funding: port('port-sines', 'Sines / accountable funding', 1.65, 4.4, .6),
  sign: port('port-barcelona', 'Barcelona / exact approval', 1.2, 3.6, .74),
  file: port('port-barcelona', 'Barcelona / evidence chain', 2.05, 4.8, .6),
  results: geo('Results / CBAM where the imports land', -4.1, 39.6, 46, -.3, .9),
  // Growth live scenes frame all eight signals inside the gap between the product panels (beside 1080p panels).
  radar: geo('Iberia / market signals', -1.4, 40.3, 44, -.15, 1),
  scan: geo('Iberia / agent investigation', -1.2, 39.9, 42, .25, .88),
  opportunities: geo('Iberia / opportunities', -1.6, 39.7, 40, -.3, .85),
  'dw-04-intro': geo('Teams / @Albatross Growth Autopilot', -2.4, 39.9, 38, .12, .88),
  'dw-04-video': geo('Teams / live clip 04', -2.8, 40.0, 39, .24, .86),
  'dw-05-intro': geo('Teams / outreach & on-the-job learning', -3.3, 40.2, 37, -.18, .9),
  'dw-05-video': geo('Teams / live clip 05', -3.6, 40.3, 38, -.06, .88),
  'dw-06-intro': port('port-barcelona', 'Teams / Adam Barcelona SHP-041 triage', .65, 4.1, .68),
  'dw-06-video': port('port-barcelona', 'Teams / live clip 06', .82, 4.3, .65),
  'dw-07-intro': port('port-sines', 'Teams / Emma Lisbon SIG-LIS-INFRA pricing', .22, 4.0, .68),
  'dw-07-video': port('port-sines', 'Teams / live clip 07', .38, 4.1, .67),
  offer: port('port-sines', 'Sines / Lisbon supply', .55, 4.2, .66),
  'offer-approval': port('port-sines', 'Sines / approved offer', 1.45, 3.8, .7),
  'two-patterns': geo('Architecture / formal AI platform & Teams workers', -3.7, 40.4, 38, .4, .92),
  mechanisms: preset('overview', 'Architecture / business facts vs AI execution', .15),
  ledger: port('port-ain-sokhna', 'Architecture / append-only SQL Ledger', 1.1, 3.8, .74),
  'agent-runtime': port('port-tangier', 'Architecture / durable execution & paid-I/O guard', .6, 4.2, .68),
  azure: preset('reverse-network', 'Azure / live deployment in Sweden Central', .3, 1.06),
  'azure-proof-infra': port('port-sines', 'Azure / live Sweden Central resources', -.3, 4.5, .64),
  'azure-proof-durable': port('port-odesa', 'Azure / Durable Task Scheduler traces', .9, 4.3, .66),
  'hermes-arch': port('port-barcelona', 'Azure / Hermes Digital Worker architecture', 1.1, 4.4, .66),
  alternatives: port('port-tangier', 'Architecture / ADRs & deliberate boundaries', 2.0, 4.4, .64),
  'business-case': port('port-sines', 'Sines / business case', -.85, 5, .55),
  'summary-value': { ...port('port-barcelona', 'Barcelona / why this wins', .69, 2.32, .51),
    arrival: { az: -.24, distance: .86, elevation: .48 } },
  decision: preset('overview', 'One foundation / next decision', 0, 1.02),
  closing: preset('reverse-network', 'Carbon Harbor / Thank you', -.15, 1.04),
};
const geoWorld = (lon, lat) => [2 * (lon - 15), 0, -2 * (lat - 36)];
export function presentationBackdrop(step, source, anchor) {
  const shot = SHOTS[step.id];
  if (!shot) throw new Error(`No 3D background for ${step.id}`);
  let pose, arrival;
  if (shot.view.startsWith('port-')) {
    const { target: center, radius, berth } = anchor(shot.view);
    const portPose = (angle, berthWeight, lift) => {
      const distance = radius * angle.distance;
      const target = berthWeight ? center.map((v, i) => v + (berth[i] - v) * berthWeight) : [...center];
      target[1] += lift * radius;
      return { target, position: [target[0] + Math.sin(angle.az) * distance, target[1] + distance * angle.elevation,
        target[2] + Math.cos(angle.az) * distance], zoom: 1 };
    };
    pose = shot.arrival ? portPose(shot, .16, -.048) : portPose(shot, 0, 0);
    if (shot.arrival) arrival = portPose(shot.arrival, .87, .10);
  } else if (shot.view === 'geo') {
    const target = geoWorld(shot.lon, shot.lat);
    pose = { target, position: [target[0] + Math.sin(shot.az) * shot.distance, shot.distance * shot.elevation, target[2] + Math.cos(shot.az) * shot.distance], zoom: 1 };
  } else {
    const base = source.cameraConventions.presets[shot.view];
    if (!base) throw new Error(`Unknown atlas preset ${shot.view}`);
    const [x, y, z] = base.position.map((value, index) => value - base.target[index]), c = Math.cos(shot.orbit), s = Math.sin(shot.orbit);
    pose = { target: [...base.target], position: [base.target[0] + x * c + z * s, base.target[1] + y, base.target[2] + z * c - x * s], zoom: base.zoom * shot.zoom };
  }
  // The two berth reveals use a narrower text column than the data-heavy slides.
  return { id: step.id, label: shot.label, pose, arrival, offset: step.kind === 'live' ? .23 : arrival ? .25 : .32 };
}
// Slides are authored for the story area of a 1920x1080 window (left rail 84 px, header + footer 144 px)
// and scaled uniformly, so a slide covers the same share of any screen.
export const SLIDE_REFERENCE = Object.freeze({ width: 1836, height: 936, rail: 84, chrome: 144 });
export const slideScale = (width, height) =>
  Math.min((width - SLIDE_REFERENCE.rail) / SLIDE_REFERENCE.width, (height - SLIDE_REFERENCE.chrome) / SLIDE_REFERENCE.height);

const control = (label, action, disabled = false, className = '') =>
  `<button data-presentation="${action}"${disabled ? ' disabled' : ''} class="${className}">${label}</button>`;
const tiles = (entries, className = '') => `<div class="presentation-tiles ${className}">${entries.map(([title, text, detail]) =>
  `<div><strong>${escape(title)}</strong><span>${escape(text)}</span>${detail ? `<small>${escape(detail)}</small>` : ''}</div>`).join('')}</div>`;
const note = text => `<p class="presentation-qualification">${escape(text)}</p>`;

function castVisual() {
  return `<div class="presentation-cast">${PERSONA_ORDER.map(role => {
      const person = PERSONAS[role];
      return `<div class="presentation-person${role === 'commercial' ? ' later' : ''}">${avatar(person)}<div><strong>${escape(person.name)}</strong><em>${escape(person.title)}</em><span>${escape(person.duty)}</span><small>${escape(person.ai)}</small></div></div>`;
    }).join('')}</div>
    <div class="presentation-shared">Plus in Teams: <strong>@Barnacle</strong> (Compliance Autopilot) &amp; <strong>@Albatross</strong> (Growth Autopilot)</div>`;
}
function resultsVisual(business) {
  const figures = resultFigures(business);
  const effort = effortEstimate(figures.imports, Math.max(figures.resolved, figures.exceptions));
  const list = items => `<ul>${items.map(item => `<li>${escape(item)}</li>`).join('')}</ul>`;
  const stats = [
    ['Verified coverage', `${figures.verified} of ${plural(figures.calculated, figures.calculated < figures.imports ? 'calculated import' : 'import')}${figures.baselineEUR > 0 ? `, ${percent(figures.verifiedBaselineEUR / figures.baselineEUR)} of default-value exposure` : '; default-value exposure is zero'}`],
    [`Effort about ${percent(effort.reduction)} lower`, `${hours(effort.manualHours)} manual to ${hours(effort.assistedHours)} assisted. Time model, not a measurement`],
    ['People decided', `${plural(figures.resolved, 'exception')}, ${plural(figures.approvals, 'approval')}, ${figures.filed ? 'receipt recorded' : 'filing pending'}`],
  ];
  return `<div class="presentation-results">${renderEvidenceChart(figures)}<div class="presentation-results-side">
    <div class="chart-held"><strong>Held constant</strong>${list([`Same ${plural(figures.calculated, 'import')}, ${figures.tonnes == null ? 'mass unavailable' : `${figures.tonnes.toLocaleString('en-GB', { maximumFractionDigits: 6 })} t`}`, 'Same rules and import-quarter prices'])}
    <strong>Changed</strong>${list([`${plural(figures.verified, 'verifier report')} attached (synthetic)`])}</div>
    <dl class="presentation-stats">${stats.map(([title, text]) => `<div><dt>${escape(title)}</dt><dd>${escape(text)}</dd></div>`).join('')}</dl></div></div>
    <div class="presentation-bridge"><strong>Next chapter</strong><span>Compliance is verified and filed. Now we turn this same verified advantage into commercial growth — <b>Opportunity Radar →</b></span></div>`;
}
function businessCaseVisual(business) {
  const { plan, source } = planFor(business);
  if (plan.reduction <= 0) {
    // The usual bridge explains a saving. With no saving, show the signed economics instead.
    return tiles([
      ['Measured in this session', `${exposureChange(source.savingEUR)} vs default values on the calculated imports.`],
      ['Year 1 assumption', `${percent(plan.coverage)} of exposure verified at that rate: ${eur(Math.abs(plan.year1SavingsEUR))} ${plan.reduction < 0 ? 'additional certificate cost' : 'certificate savings'}.`],
      ['First-cycle net', `${eur(plan.firstCycleNetEUR)} after ${eur(plan.year1Cost)} in build and running costs. No break-even at this rate.`],
    ]) + note('These are scenario costs, not a purchase. Accurate evidence is still required even when it does not lower exposure.');
  }
  const growth = growthFigures(business?.growth?.snapshot);
  const pipeRev = growth ? eur(growth.revenueEUR, 2) : 'EUR 6.04m';
  const pipeMargin = growth ? eur(growth.marginEUR, 0) : 'EUR 880k';
  return `<div class="presentation-charts">${renderBridgeChart(plan, source)}${renderBreakEvenChart(plan)}</div>
    <div class="presentation-kpis">
      <div class="kpi-saving"><em>Compliance saving (Year 1)</em><strong>${escape(eur(plan.year1SavingsEUR))} gross · ${escape(eur(plan.firstCycleNetEUR))} net</strong><span>20% verified · break-even at ${escape(percent(plan.breakEvenCoverage, 1))} (settles Feb–Sep 2027)</span></div>
      <div class="kpi-cost"><em>Investment</em><strong>${escape(eur(BUSINESS_CASE.oneOffEUR))} build · ${escape(eur(BUSINESS_CASE.pilotCapEUR))} pilot cap</strong><span>+${escape(eur(PLATFORM_RUN_EUR))}/yr platform &amp; ops · ${escape(eur(RUN_EUR.verification))}/yr verification</span></div>
      <div class="kpi-growth"><em>Growth upside* (pilot radar)</em><strong>${escape(pipeRev)} pipeline · ${escape(pipeMargin)} margin*</strong><span>*Illustrative synthetic pilot; validated in weeks 9–12, excluded from break-even.</span></div>
    </div>`;
}
function alternativesVisual() {
  return `<table class="presentation-table presentation-alternatives"><thead><tr><th scope="col">Boundary</th><th scope="col">Chosen for pilot</th><th scope="col">Deliberately omitted</th><th scope="col">Why &amp; when production adds it</th></tr></thead>
    <tbody>${ARCHITECTURE_TRADEOFFS.map(row => `<tr><th scope="row">${escape(row.area)}</th><td data-chosen="true">${escape(row.chosen)}</td><td>${escape(row.omitted)}</td><td>${escape(row.why)}<small>${escape(row.when)}</small></td></tr>`).join('')}</tbody></table>`
    + note('Documented in ADRs 0001–0007 and backed by measured evaluation runs.');
}
function proofVisual(items, layout = 'grid') {
  return `<div class="presentation-proof-grid proof-${layout}">${items.map(([file, title, caption]) =>
    `<figure class="proof-card"><button type="button" class="proof-trigger" data-proof-zoom="./azure-proof/${escape(file)}" data-proof-title="${escape(title)} — ${escape(caption)}">
      <img src="./azure-proof/${escape(file)}" alt="${escape(title)}" loading="eager">
      <figcaption><strong>${escape(title)}</strong><span>${escape(caption)}</span></figcaption>
    </button></figure>`).join('')}</div>`;
}
function optionsVisual() {
  const cell = ([text, basis]) => `<td${basis ? ` data-basis="${basis === 'validate' ? 'validate' : 'source'}"` : ''}>${escape(text)}${basis ? `<small>${escape(basis === 'validate' ? 'to validate' : basis)}</small>` : ''}</td>`;
  const [aspect, shared] = OPTIONS.shared;
  return `<table class="presentation-table presentation-options"><thead><tr><th scope="col"><span class="sr-only">Aspect</span></th>${OPTIONS.columns.map((column, index) =>
    `<th scope="col"${index === 2 ? ' data-recommended="true"' : ''}>${escape(column)}${index === 2 ? '<small>Recommended, gated</small>' : ''}</th>`).join('')}</tr></thead>
    <tbody><tr class="shared"><th scope="row">${escape(aspect)}</th><td colspan="3">${escape(shared)}</td></tr>
    ${OPTIONS.rows.map(([name, ...cells]) => `<tr><th scope="row">${escape(name)}</th>${cells.map(cell).join('')}</tr>`).join('')}</tbody></table>`
    + note('Dashed: a comparative claim not yet evidenced.');
}
function decisionVisual() {
  return `<table class="presentation-table presentation-gates"><thead><tr><th scope="col">Week</th><th scope="col">Gate</th><th scope="col">Proposed threshold</th><th scope="col">Owner</th><th scope="col">If missed</th></tr></thead>
    <tbody>${PILOT_GATES.map(gate => `<tr><td>${gate.week}</td><th scope="row">${escape(gate.metric)}</th><td>${escape(gate.threshold)}</td><td>${escape(gate.owner)}</td><td>${escape(gate.missed)}</td></tr>`).join('')}</tbody></table>`
    + note('We need 2026 imports, customs records and the top five suppliers\' evidence. Thresholds are proposals to agree; the growth radar starts only after week 8.');
}
function growthResultVisual(business) {
  const figures = portfolioFigures(business?.snapshot), growth = growthFigures(business?.growth?.snapshot);
  return tiles([
    ['Certificate cost', figures?.savingEUR != null ? `${exposureChange(figures.savingEUR)} vs default values on ${plural(figures.calculated, 'calculated import')}` : 'Verified evidence can lower the certificate bill'],
    ['Qualified pipeline', growth ? `${growth.opportunities} opportunities, ${eur(growth.revenueEUR)} revenue, ${eur(growth.marginEUR)} margin` : 'The radar turns verified evidence into qualified opportunities'],
    ['Controlled', growth ? `${growth.approvedOffers} offer approved by Finance; nothing sent automatically` : 'People approve every commitment'],
  ]) + (growth ? note('Pipeline, not booked revenue.') : '');
}

export function renderPresentationScene(scene, business = null) {
  if (scene.kind === 'video') return renderWorkerVideo(scene);
  const briefSaving = `EUR ${BUSINESS_CASE.briefRange.map(share => share * BUSINESS_CASE.annualDefaultExposureEUR / 1e6).join('-')}m / year`;
  const visuals = {
    title: () => `<div class="presentation-hero-meta">
      <div class="hero-presenter"><strong>Tomáš Kubica</strong><span>Solution Engineer, Czechia, EMEA</span></div>
      <div class="hero-pillars"><span>Auditable CBAM Platform</span><span>Opportunity Radar</span><span>Teams Digital Workers</span></div>
    </div>`,
    opening: () => tiles([
      ['No verified evidence', `${EXPOSURE} / year exposure on EU default values`],
      ['Unprovable records', 'Audit failure and penalty risk'],
      ['The solution', 'Collect, verify, and prove every fact'],
    ]),
    'axis-value': () => `<div class="presentation-two-uses presentation-axis">
      <div><em>1 · Protect &amp; Save</em><strong>${escape(briefSaving)} target</strong><span>Auditable compliance replaces defaults · ${percent(BUSINESS_CASE.briefEffortReduction)} less effort</span></div>
      <div class="accent"><em>2 · Compete &amp; Grow</em><strong>New tenders &amp; B2B models</strong><span>Use verified advantage for low-carbon bids, Scope 3 premiums &amp; third-party supply</span></div>
    </div>
    <div class="presentation-cfo-strip">
      <div><strong>${escape(EXPOSURE)}</strong><span>Annual default exposure</span></div>
      <div><strong>${escape(percent(REFERENCE_PLAN.breakEvenCoverage, 1))}</strong><span>Break-even coverage</span></div>
      <div><strong>${escape(eur(BUSINESS_CASE.pilotCapEUR))} cap</strong><span>Gated pilot (${escape(eur(BUSINESS_CASE.oneOffEUR))} build)</span></div>
    </div>`,
    'axis-work': () => `<div class="presentation-two-uses presentation-axis">
      <div><em>Formal AI platform</em><strong>Carbon Harbor</strong><span>Bounded AI extraction &amp; radar, deterministic math, SQL Ledger &amp; legal approvals</span></div>
      <div class="accent"><em>Teams coworkers</em><strong>AI Digital Workers</strong><span>Autopilots in mixed teams: long-term memory, multi-channel chats &amp; learning on the job</span></div>
    </div><div class="presentation-shared">Bounded AI commits formal milestones · Digital workers coordinate teamwork in between</div>`,
    cast: () => castVisual(),
    results: () => resultsVisual(business),
    'business-case': () => businessCaseVisual(business),
    'summary-value': () => tiles([
      ['Defensible economics', `Break-even at ${percent(REFERENCE_PLAN.breakEvenCoverage, 1)} verified; verified supplier data earns the saving.`],
      ['Dual-pattern AI', 'Bounded AI + SQL Ledger for compliance; Teams Digital Workers for everyday execution.'],
      ['De-risked path', `${eur(BUSINESS_CASE.pilotCapEUR)} gated pilot cap; owned IP and audit evidence in your Azure tenant.`],
    ]),
    closing: () => `<div class="presentation-closing-meta"><strong>Tomáš Kubica</strong><span>Carbon Harbor · Azure Master Architect Capstone</span></div>`,
    'worker-intro': () => renderWorkerIntro(scene),
    'azure-proof-infra': () => proofVisual([
      ['01-resources.jpg', 'Sweden Central Resource Group', 'SQL Ledger, Container Apps, Durable Scheduler, App Insights, Service Bus'],
      ['02-scale-to-zero.jpg', 'Scale-to-Zero Workers', 'ch-d9e41e-business idle at 0 replicas · SHA-256 pinned image'],
      ['03-ledger-audit.jpg', 'Hourly SQL Ledger Audit Job', '100/101 hourly digest verification runs succeeded (avg 37 s)'],
      ['04-durable-orchestrations.jpg', 'Durable Task Scheduler · Orchestrations', '15 completed (document_case, calculation_case, growth_scan), 0 failed, 0 idle workers'],
    ], 'grid'),
    'azure-proof-durable': () => proofVisual([
      ['05-durable-timeline.jpg', 'Durable Task Scheduler · 34 s growth_scan Timeline', 'Step-by-step growth_model turns interleaved with deterministic growth_tool calls'],
      ['06-appinsights-agents.jpg', 'Application Insights · Agents & GenAI Telemetry', '3 agents, gpt-6-luna model usage, 17× evaluate_match tool calls, 0 GenAI errors'],
    ], 'two'),
    alternatives: alternativesVisual,
    options: optionsVisual,
    decision: decisionVisual,
  };
  const render = scene.technical && PRESENTATION_ARCHITECTURE[scene.id] ? () => renderArchitecture(scene.id) : visuals[scene.visual];
  if (!render) throw new Error(`No presentation visual for ${scene.id}`);
  // Scenes whose claim depends on recorded data adapt their title and lead to it (e.g. a conditional business-case claim).
  const copy = { title: scene.title, lead: scene.lead, ...(scene.adapt?.(business) ?? {}) };
  const layout = scene.visual === 'cast' ? ' presentation-cast-scene'
    : SHOTS[scene.id]?.arrival ? ' presentation-port-scene'
    : scene.visual === 'title' || scene.visual === 'closing' ? ' presentation-hero-scene'
    : scene.visual === 'worker-intro' ? ' presentation-worker-scene'
    : scene.layout ? ` presentation-${scene.layout}-scene` : '';
  return `<div class="story-brand">CARBON HARBOR <span class="demo-label">Synthetic pilot data</span></div>
    <div class="story-content presentation-content${layout}"><div class="eyebrow">${escape(scene.section)}</div>
    <h1 tabindex="-1" id="presentation-heading">${escape(copy.title)}</h1><p class="story-lead">${escape(copy.lead)}</p>
    <div class="presentation-visual">${render()}</div></div>`;
}

const NEXT = '#context [data-presentation="next"]', GUIDE_ACTION = '#presentation-guide [data-guide-action]';
const DEMO_IMPORTS = 6, GAP = 'SHP-034', RUNNING = ['Queued', 'Scanning', 'Investigating'];
const report = (status, label, text, target = null, extra = {}) => ({ status, label, text, target, ...extra });
const processing = item => Boolean(item.document) && ['EvidenceQueued', 'CalculationQueued'].includes(item.status);
// A demo import is loaded once both its customs record and its supplier file are retained.
const loadedImport = item => Boolean(item.document && item.shipment.customs?.document);
const firstName = role => PERSONAS[role].name.split(' ')[0];
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const hasIndirect = item => Boolean(item?.evidence?.facts?.indirect != null && item.evidence.fields?.some(field => field.name === 'indirect' && field.value != null && field.anchor));
// Every live state names the one real control to click; it is outlined automatically. A completed step points at
// the presentation's own Next scene control, so the highlight always moves on.
const done = (text, target = NEXT, click = 'Next scene') => report('recorded', 'Done', text, target, { click });
const click = (text, target, label) => report('attention', 'Next step', text, target, { click: label });
const wait = (label, text) => report('pending', label, `${text} Nothing to click yet.`);
// A guide button runs the same business command as the workspace control: a skipped earlier step or a fallback.
const guideAction = (text, label, business, id = '', extra = {}) =>
  report('attention', extra.title ?? 'Earlier step needed', text, GUIDE_ACTION, { click: label, action: { label, business, id }, ...extra });
const fallback = (items, business = 'prepared-result', id = null) => {
  const ids = items.map(item => item.shipment?.id).filter(Boolean);
  return guideAction(`${fallbackSentence(items[0].demoFallback, ids.length > 2 ? `${ids.length} imports` : ids.join(', '))} ${PREPARED_EXPLANATION}`,
    PREPARED_LABEL, business, id ?? ids.join(','), { title: 'Step did not finish', fallback: true });
};
const DIALOGS = {
  customs: ['Review the prefilled mass from the supplier record, then record it.', '#detail [data-business="save-customs"]', 'Record reviewed correction'],
  replace: ['Replacing the draft clears both approvals; nothing is filed.', '#detail [data-business="prepare-replace"]', 'Prepare replacement and clear approvals'],
  reset: ['The demo starts empty. Nothing is deleted: earlier runs stay in the audit history.', '#detail [data-business="demo-reset-confirm"]', 'Start fresh demo'],
  export: ['The evidence pack is ready to download for verifiers and auditors. Close this window to continue.', '#detail [data-action="close-dialog"]', 'Close'],
};

function personaCheck(role, business, reason = '') {
  const person = PERSONAS[role];
  if (business.config.mode === 'local') return business.role === role ? null : report('handoff', `Hand over to ${person.name}`,
    `${reason}This step belongs to ${person.title}.`, `#presentation-guide [data-business="role-${role}"]`, { click: `Switch to ${firstName(role)}` });
  return business.principal.roles?.includes(`${business.importer}.${role}`) ? null : report('attention', `${person.title} role required`,
    `${reason}Sign in with an account that holds the ${person.title} role. The presentation cannot grant it.`, '[data-action="account"]', { click: 'Pilot account' });
}
// A skipped step that needs another person: hand over first, then run it from the guide.
function asRole(business, role, text, label, command, id = '', extra = {}) {
  if (business.config.mode === 'local' && business.role !== role)
    return guideAction(`${text} Switch to ${PERSONAS[role].name}, complete it, then continue.`, `Switch to ${firstName(role)}`, `role-${role}`);
  return personaCheck(role, business, `${text} `) ?? guideAction(text, label, command, id, extra);
}

function context(business) {
  const snapshot = business.snapshot, rows = snapshot.shipments, find = id => rows.find(row => row.shipment.id === id);
  const growth = business.growth?.snapshot ?? null;
  return { business, snapshot, rows, find, gap: find(GAP), review: business.declarationReview(), figures: portfolioFigures(snapshot),
    growth, run: growth ? business.growth.currentRun?.() ?? growth.runs?.[0] ?? null : null };
}
function processed(rows) {
  const stuck = rows.filter(row => row.demoFallback);
  if (stuck.length) return fallback(stuck);
  const busy = rows.filter(processing);
  return busy.length ? wait('Processing', `${busy.map(row => row.shipment.id).join(', ')} ${busy.length === 1 ? 'is' : 'are'} still being read and calculated.`) : null;
}
function scanState(run, inWorkspace) {
  const start = ['Start the agent: it reads every signal and evaluates each match with deterministic tools.', 'Start AI opportunity scan'];
  if (!run) return inWorkspace ? click(start[0], '#workspace [data-business="growth-scan"]', start[1]) : guideAction('The AI opportunity scan was not started yet (skipped earlier).', start[1], 'growth-scan');
  if (run.demoFallback) return fallback([run], 'growth-prepared', run.id);
  if (RUNNING.includes(run.status)) return wait('Agent investigating', `${run.progress?.toolCalls ?? run.toolCalls ?? 0} tool calls so far. Every number comes from a deterministic tool.`);
  if (run.status === 'Concluded') return null;
  const text = `The last scan ended ${run.status}${run.message ? `: ${run.message}` : ''}. Start a new scan on the current evidence.`;
  return inWorkspace ? click(text, '#workspace [data-business="growth-scan"]', 'Run a new scan') : guideAction(text, 'Run a new scan', 'growth-scan');
}

// Earlier steps in demo order; each returns guidance while that step is still open, otherwise null.
const STEPS = {
  loaded: ({ rows }) => {
    const loaded = rows.filter(loadedImport).length;
    return loaded >= DEMO_IMPORTS ? null : guideAction(rows.length ? `Only ${loaded} of ${DEMO_IMPORTS} demo imports are fully loaded.`
      : 'The demo imports are not loaded yet (skipped earlier).', rows.length ? 'Load the remaining demo imports' : 'Load the six demo imports', 'seed');
  },
  processed: ({ rows }) => processed(rows),
  repaired: ({ gap, business }) => {
    if (!gap || gap.evidence?.facts) return null;
    const file = business.preparedFile?.(gap);
    return file ? guideAction(`The corrected supplier file for ${GAP} was not uploaded yet (skipped earlier).`, `Upload corrected file (prepared: ${file})`, 'upload-prepared', GAP) : null;
  },
  customs: ({ gap }) => gap?.reconciliation?.status === 'Exception'
    ? guideAction(`The customs difference on ${GAP} was not reviewed yet (skipped earlier).`, 'Review customs correction', 'customs', GAP) : null,
  verified: ({ find }) => {
    const open = VERIFIER_REPORT_IMPORTS.map(find).filter(row => row?.evidence?.facts && !row.evidence.verification);
    return open.length ? guideAction(`${plural(open.length, 'received verification report')} ${open.length === 1 ? 'is' : 'are'} not attached yet (skipped earlier), so default values would still apply.`,
      `Attach ${plural(open.length, 'received report')}`, 'verify-received') : null;
  },
  draft: ({ review }) => review.artifact && !review.stale ? null : guideAction(review.stale ? 'Inputs changed after the draft; a replacement draft is needed.'
    : 'The annual draft was not prepared yet (skipped earlier).', review.stale ? 'Prepare replacement draft' : 'Prepare annual draft', 'prepare'),
  finance: ({ review, business }) => review.finance ? null : asRole(business, 'finance', 'Funding approval was skipped earlier.', 'Approve funding / finance', 'finance'),
  declarant: ({ review, business }) => review.approval ? null : asRole(business, 'declarant', 'Declarant approval was skipped earlier.', 'Approve exact draft / declarant', 'approve'),
  catalog: ({ growth, business }) => growth.catalog ? null : asRole(business, 'commercial', 'The market signals were not loaded yet (skipped earlier).', 'Load market signals', 'growth-seed'),
  scan: ({ run, business }) => {
    const state = scanState(run, false), action = state?.action;
    return action ? asRole(business, 'commercial', state.text, action.label, action.business, action.id, state.fallback ? { title: state.label, fallback: true } : {}) : state;
  },
  offer: ({ growth, run, business }) => {
    const offer = growth.offers?.[0], top = run?.artifact?.opportunities?.[0];
    if (offer && offer.status !== 'Draft') return null;
    if (!offer) return top ? asRole(business, 'commercial', 'The offer was not prepared yet (skipped earlier).', 'Prepare offer', 'growth-offer', `${run.id}:${top.id}`) : null;
    return asRole(business, 'commercial', 'The offer was not submitted to Finance yet (skipped earlier).', 'Submit to Finance', 'growth-submit', offer.id);
  },
};
const ROLE_STEPS = new Set(['finance', 'declarant', 'catalog', 'scan', 'offer']);
const COMPLIANCE_STEPS = ['loaded', 'processed', 'repaired', 'customs', 'verified'];
const EVIDENCE = ['loaded', 'processed', 'repaired', 'verified'];
const SCENES = {
  arrive: { steps: [], own: ({ rows, figures }) => {
    if (!rows.length) return click('Load the six imports with their supplier files and customs records. AI extraction starts automatically.',
      '#workspace [data-business="seed"]', 'Load the six demo imports');
    const open = STEPS.loaded({ rows }) ?? processed(rows);
    if (open) return open.status === 'pending' ? wait('AI is reading supplier files', `${rows.filter(processing).length} of ${rows.length} imports are still being extracted and calculated.`) : open;
    const attention = figures.imports - figures.ready;
    return done(`${figures.extracted} of ${figures.imports} supplier files read and anchored automatically. ${attention ? `${attention} import${attention === 1 ? ' needs' : 's need'} a look: ${GAP}.` : 'Every import is ready.'}`);
  } },
  gap: { steps: ['loaded'], own: ({ gap }) => {
    if (gap.demoFallback) return fallback([gap]);
    if (processing(gap)) return wait(`Reading ${GAP}`, 'The supplier file is still being read.');
    if (hasIndirect(gap)) return done(`${GAP} already has its corrected source. Its history keeps the original gap.`);
    if (gap.clarification) return done('Request for the missing value recorded for the supplier.');
    if (gap.exception) return click(`${gap.exception.message} Nothing is guessed or defaulted; ask the supplier.`, '#workspace [data-business="clarify"]', 'Request missing value from supplier');
    return wait(`Reading ${GAP}`, 'The extraction result is not recorded yet.');
  } },
  repair: { steps: ['loaded'], own: ({ gap, business }) => {
    if (gap.demoFallback) return fallback([gap]);
    if (processing(gap)) return wait('Processing the corrected file', 'Extraction, validation and recalculation are running; do not upload again.');
    if (hasIndirect(gap)) return done('Indirect emissions are now extracted with their source anchor.');
    const file = business.preparedFile?.(gap);
    return file ? click('Upload the corrected supplier file.',
      '#workspace [data-business="upload-prepared"]', `Upload corrected file (prepared: ${file})`)
      : report('attention', 'Prepared file unavailable', 'The prepared corrected file is not available in this build; skip this live step.');
  } },
  customs: { steps: ['loaded'], own: context => {
    const { gap, figures } = context;
    if (gap.demoFallback) return fallback([gap]);
    if (processing(gap)) return wait('Recalculating', 'The reviewed correction is being applied.');
    if (gap.reconciliation?.status === 'Matched') return done(`Customs and supplier records match. ${figures.matched} of ${figures.imports} imports reconciled.`);
    if ((gap.shipment.customs?.revision ?? 1) > 1 && !gap.evidence?.facts) return STEPS.repaired(context) ?? wait('Waiting for evidence', `${GAP} reconciles once its evidence is calculated.`);
    return click(`Supplier says ${Number(gap.shipment.mass).toLocaleString('en-GB')} t, customs says ${Number(gap.shipment.customs?.mass).toLocaleString('en-GB')} t. Review the difference; nothing is corrected silently.`,
      '#inspector [data-business="customs"]', 'Review customs correction');
  } },
  verified: { steps: ['loaded', 'processed', 'repaired'], own: ({ find, figures }) => {
    const rows = VERIFIER_REPORT_IMPORTS.map(find).filter(Boolean);
    const open = processed(rows);
    if (open) return open.status === 'pending' ? wait('Recalculating with verified data', 'Verified installation data is replacing default values.') : open;
    const missing = rows.filter(row => !row.evidence?.verification);
    if (!missing.length && rows.length) return done(`Exposure on these imports: ${eur(figures.baselineEUR, 2)} on default values, ${eur(figures.achievedEUR, 2)} verified.`);
    return click(`${plural(missing.length, 'supplier verification report')} received and waiting to be attached.`, '#workspace [data-business="verify-received"]', `Attach ${plural(missing.length, 'received report')}`);
  } },
  draft: { steps: COMPLIANCE_STEPS, own: ({ review, rows }) => {
    if (review.artifact && !review.stale) return done(`Annual draft prepared for ${review.artifact.lines.length} imports. Sofia approves the funding next.`);
    const open = rows.filter(row => row.status !== 'Ready' || row.reconciliation?.status !== 'Matched');
    if (open.length) return report('attention', 'Not ready yet', `${open.map(row => row.shipment.id).join(', ')} must be ready and reconciled before the annual draft.`);
    return click(review.stale ? 'Inputs changed. Prepare a replacement draft; both approvals are needed again.' : 'Every import is ready and reconciled.',
      '#workspace [data-business="prepare"]', review.stale ? 'Prepare replacement draft' : 'Prepare annual draft');
  } },
  funding: { steps: [...COMPLIANCE_STEPS, 'draft'], own: ({ review }) => review.finance ? done('Funding approval recorded for this exact draft. Miguel signs next.')
    : click(`Funding need ${eur(Number(review.artifact.financeProposal?.fundingEUR), 2)}, purchase window February to September 2027.`,
      '#workspace [data-business="finance"]', 'Approve funding / finance') },
  sign: { steps: [...COMPLIANCE_STEPS, 'draft', 'finance'], own: ({ review }) => review.approval ? done('Declarant approval recorded for this exact draft.')
    : click('Exact draft, separate Finance approval, hash-bound signature.', '#workspace [data-business="approve"]', 'Approve exact draft / declarant') },
  file: { steps: [...COMPLIANCE_STEPS, 'draft', 'finance', 'declarant'], own: ({ review, business }) => {
    const receipt = review.filed && `Receipt ${review.declaration.receipt.id} recorded${review.declaration.receipt.completion ? ' (prepared result, marked in the trace)' : ''}.`;
    if (receipt && business.exportedDigest === review.artifact.digest) return done(`${receipt} Evidence pack exported for auditors.`);
    if (receipt) return report('recorded', 'Done', `${receipt} Export the evidence pack for auditors, then continue.`, '#workspace [data-business="export"]', { click: 'Export evidence pack' });
    if (review.declaration?.demoFallback) return fallback([review.declaration], 'filing-prepared', '');
    if (review.locked) return wait('Waiting for the receipt', 'The registry is acknowledging the filing; do not submit again.');
    return click('Both approvals are recorded for this exact draft. File it to the registry.', '#workspace [data-business="file"]', 'File to mock registry');
  } },
  radar: { steps: EVIDENCE, own: ({ growth, run }) => {
    if (!growth.catalog) return click('Load eight tenders, customer requests and sustainability programmes.', '#workspace [data-business="growth-seed"]', 'Load market signals');
    if (!run) return scanState(null, true);
    return done(`Scan started: ${growth.catalog.signals.length} signals, ${growth.supply.length} supply options from the compliance portfolio.`);
  } },
  scan: { steps: [...EVIDENCE, 'catalog'], own: ({ run }) => scanState(run, true)
    ?? done(`${run.turns} model turns, ${run.toolCalls} tool calls${run.preparedResult ? ', completed with the prepared result' : ''}. Every number came from a tool.`) },
  opportunities: { steps: [...EVIDENCE, 'catalog'], own: ({ run }) => {
    const state = scanState(run, true);
    if (state) return state;
    const artifact = run.artifact ?? {}, count = artifact.opportunities?.length ?? 0;
    return done(count ? `${count} qualified, ${artifact.declined?.length ?? 0} declined, ${artifact.needsFacts?.length ?? 0} need facts.` : run.message ?? 'Nothing met the margin and evidence rules.');
  } },
  offer: { steps: [...EVIDENCE, 'catalog', 'scan'], own: ({ growth, run }) => {
    const offer = growth.offers?.[0], top = run?.artifact?.opportunities?.[0];
    if (!offer) return top ? click('Prepare the offer for the top opportunity.', `#workspace [data-business="growth-offer"][data-business-id="${run.id}:${top.id}"]`, 'Prepare offer')
      : report('attention', 'No opportunity', 'The scan found no qualified opportunity, so there is nothing to offer; skip this live step.');
    if (offer.status === 'Draft') return click('Check the customer view, then submit it for Finance approval.', '#workspace [data-business="growth-submit"]', 'Submit to Finance');
    if (offer.status === 'Stale') return click('Evidence changed after this offer. Start a new scan on the current evidence.', '#workspace [data-business="growth-scan"]', 'Run a new scan');
    return done(`${offer.id} submitted for Finance approval.`);
  } },
  'offer-approval': { steps: [...EVIDENCE, 'catalog', 'scan', 'offer'], own: ({ growth }) => {
    const offer = growth.offers?.[0];
    if (!offer) return report('attention', 'No offer', 'There is no submitted offer to approve; skip this live step.');
    if (offer.status === 'Approved') return done(`${offer.id} approved. Ready to send.`);
    return click(`Margin ${eur(Number(offer.internal?.marginEUR))} on ${eur(Number(offer.totalEUR))}.`, '#workspace [data-business="growth-approve"]', 'Approve offer');
  } },
};

export function presentationReport(scene, business, state, workspaces) {
  if (scene.kind !== 'live') return report('narrative', 'Story', 'Navigation changes views only.');
  if (!business?.config) return report('unavailable', 'Not demonstrated', 'This build has no connected pilot. No business result is invented.');
  if (!workspaces.includes(scene.workspace)) return report('unavailable', 'Not integrated in this build', `The ${scene.workspace} workspace is not available in this build.`);
  if (!business.principal || !business.snapshot) return report('unavailable', 'Sign-in required',
    'Use the normal account control. The presentation cannot select an Entra identity or grant permissions.', '[data-action="account"]');
  const dialog = DIALOGS[business.dialogKind];
  if (dialog) return report('attention', 'Next step', dialog[0], dialog[1], { click: dialog[2] });
  if (state.mode !== 'work' || state.workspace !== scene.workspace) return report('attention', 'Outside the guided view',
    'Your work context is preserved. Return to the guided view; nothing will be repeated.', '#presentation-guide [data-presentation="return"]', { click: 'Return to guided view' });
  if (business.busy) return report('pending', 'Working', 'A real action is in progress. Wait for its recorded result.');
  if (business.feedback?.kind === 'error') return report('attention', business.feedback.title ?? 'Action needs attention',
    `${business.feedback.message}${business.feedback.hint ? ` ${business.feedback.hint}` : ''}`, '#business-feedback [data-business="refresh"]', { click: 'Refresh recorded state' });
  const definition = SCENES[scene.id];
  if (!definition) throw new Error(`Unknown presentation scene ${scene.id}`);
  if (scene.workspace === 'Growth' && !business.growth?.snapshot) return report('attention', 'Loading', 'The growth read-back has not loaded yet.');
  const facts = context(business);
  let open = null;
  for (const step of definition.steps) {
    const result = STEPS[step](facts);
    if (result) { open = { step, result }; break; }
  }
  if (open && ROLE_STEPS.has(open.step)) return open.result;
  const handoff = personaCheck(scene.role, business);
  if (handoff) return handoff;
  if (open) return open.result;
  if (scene.shipment) {
    if (!facts.find(scene.shipment)) return STEPS.loaded({ rows: [] });
    if (business.item(state)?.shipment.id !== scene.shipment) return report('attention', 'Another import is selected',
      `Return to ${scene.shipment} to follow this step.`, '#presentation-guide [data-presentation="return"]', { click: 'Return to guided view' });
  }
  return definition.own(facts);
}

export function presentationValue(scene, business) {
  if (scene.kind !== 'live' || !business?.snapshot) return null;
  const figures = portfolioFigures(business.snapshot), growth = growthFigures(business.growth?.snapshot);
  const review = business.declarationReview?.();
  switch (scene.id) {
    case 'arrive': return figures && `${figures.extracted} of ${figures.imports} supplier files read and anchored automatically. Estimated manual entry saved: about ${hours(figures.extracted * 67 / 60)} (time model).`;
    case 'gap': return 'Caught before any calculation: no default value applied, no number invented.';
    case 'repair': return 'One upload: extraction, validation and recalculation run again; the original stays in the audit trail.';
    case 'customs': { if (!figures) return null; const reviewed = business.snapshot.shipments.filter(row => row.reconciliation?.status === 'Matched' && (row.shipment.customs?.revision ?? 1) > 1).length;
      return `${figures.matched - reviewed} matched automatically, ${reviewed} after a reviewed decision: ${figures.matched} of ${figures.imports} reconciled.`; }
    case 'verified': return figures?.savingEUR != null ? `CBAM exposure on ${plural(figures.calculated, 'calculated import')}: ${eur(figures.baselineEUR, 2)} on defaults, ${eur(figures.achievedEUR, 2)} with current evidence. ${exposureChange(figures.savingEUR)}.` : 'Verified actual emissions replace default values on the same imports and prices.';
    case 'draft': return figures && `${figures.imports} imports in one draft, every line bound to its source hash and calculation.`;
    case 'funding': return review?.artifact && !review.stale && figures?.savingEUR != null ? `Funding need ${eur(Number(review.artifact.financeProposal?.fundingEUR ?? NaN), 2)}. ${exposureChange(figures.savingEUR)} vs default values.` : 'Funding is approved for an exact draft, never for a moving target.';
    case 'sign': return 'Hash-bound approval: any later change requires a new signature.';
    case 'file': return 'Sources, calculations, approvals and receipt in one evidence pack.';
    case 'radar': return 'Supply options inherit verified or default status straight from the compliance evidence.';
    case 'scan': { const run = business.growth?.currentRun?.(); const rejected = (run?.trace ?? []).flatMap(turn => turn.tools ?? []).filter(tool => tool.status === 'rejected').length;
      return rejected ? `The evaluator rejected ${rejected} unsupported step${rejected === 1 ? '' : 's'}; the agent corrected course. Tools own every euro and tonne.` : 'The model chooses what to check next; tools own every euro and tonne.'; }
    case 'opportunities': return growth ? `Qualified pipeline: ${growth.opportunities} opportunities, ${eur(growth.revenueEUR)} revenue, ${eur(growth.marginEUR)} margin. Pipeline, not orders.` : null;
    case 'offer': case 'offer-approval': {
      const offer = business.growth?.snapshot?.offers?.[0];
      return offer ? `${offer.customer.replace(/^Demo /, '')}: ${Number(offer.tonnes).toLocaleString('en-GB')} t at EUR ${offer.pricePerTonneEUR}/t. The customer sees price and verified emissions; our margin stays internal.` : null;
    }
    default: return null;
  }
}

export function renderPresentationGuide(scene, result, business) {
  const walkthrough = Boolean(business?.walkthrough);
  const identity = walkthrough ? 'Guided walkthrough'
    : business?.config?.mode === 'local' ? 'Local demo people'
    : business?.config?.mode === 'azure' ? 'Entra-assigned permissions' : 'No connected backend';
  const person = scene.role ? PERSONAS[scene.role] : null, value = presentationValue(scene, business);
  if (walkthrough) {
    return `<div class="presentation-guide-copy">${person ? `<div class="presentation-persona">${avatar(person)}<span><strong>${escape(person.name)}</strong><small>${escape(person.title)} · ${escape(identity)}</small></span></div>` : ''}
      <div class="eyebrow">${escape(scene.section)}</div>
      <h1 tabindex="-1" id="presentation-heading">${escape(scene.title)}</h1>
      <p id="presentation-cue">${escape(scene.cue)}</p></div>
      ${value ? `<div class="presentation-value"><strong>Achieved</strong><p>${escape(value)}</p></div>` : ''}`;
  }
  const handoff = result.status === 'handoff' && business?.config?.mode === 'local';
  const action = result.action;
  return `<div class="presentation-guide-copy">${person ? `<div class="presentation-persona">${avatar(person)}<span><strong>${escape(person.name)}</strong><small>${escape(person.title)} · ${escape(identity)}</small></span></div>` : ''}
    <div class="eyebrow">${escape(scene.section)}</div>
    <h1 tabindex="-1" id="presentation-heading">${escape(scene.title)}</h1>
    <p id="presentation-cue">${escape(scene.cue)}</p></div>
    ${handoff ? `<div class="presentation-handoff">${avatar(person)}<div><strong>Hand over to ${escape(person.name)}</strong><span>${escape(person.title)}: ${escape(person.duty.toLowerCase())}</span></div>
      <button class="primary" data-business="role-${scene.role}"${business.busy ? ' disabled' : ''}>Switch to ${escape(person.name.split(' ')[0])}</button></div>` : ''}
    ${value && !handoff ? `<div class="presentation-value"><strong>Achieved</strong><p>${escape(value)}</p></div>` : ''}
    <div class="presentation-guide-status" data-status="${result.status}"${result.fallback ? ' data-fallback="true"' : ''}><strong>${escape(result.label)}</strong>
    <p role="status">${escape(result.text)}</p>
    ${result.click ? `<p class="presentation-click">Click <strong>${escape(result.click)}</strong></p>` : ''}
    ${action ? `<button class="primary${result.fallback ? ' fallback' : ''}" data-business="${escape(action.business)}" data-business-id="${escape(action.id ?? '')}" data-guide-action${business?.busy ? ' disabled' : ''}>${escape(action.label)}</button>` : ''}
    <div class="presentation-guide-actions">${control('Show next action', 'focus', !result.target)}
    ${result.label === 'Outside the guided view' || result.label === 'Another import is selected' ? control('Return to guided view', 'return') : ''}</div></div>`;
}

export function renderPresentationControls(session, result, busy = false, motion = {}, demo = {}) {
  const scene = session.scene, index = PRESENTATION_SCENES.indexOf(scene);
  const walkthrough = Boolean(demo.walkthrough);
  const skip = !walkthrough && scene.kind === 'live' && ['unavailable', 'attention', 'pending', 'handoff'].includes(result.status);
  return `<div class="presentation-controls" aria-label="Presentation navigation">
    ${control('Back', 'back', index === 0 || busy)}
    <label class="presentation-scene-picker"><span class="sr-only">Presentation scene</span><select data-presentation-picker${busy ? ' disabled' : ''}>${PRESENTATION_SCENES.map(item =>
      `<option value="${item.id}"${item === scene ? ' selected' : ''}>${escape(item.section)} / ${escape(item.title)}</option>`).join('')}</select></label>
    <span class="presentation-counter">${index + 1} / ${PRESENTATION_SCENES.length}${session.skipped.size ? ` / ${session.skipped.size} skipped` : ''}</span>
    ${scene.kind === 'live' && demo.hasBackend ? control(walkthrough ? 'Mode: Walkthrough' : 'Mode: Live clicks', 'walkthrough', busy, 'quiet') : ''}
    ${motion.available ? control(motion.reduced ? 'Motion reduced' : motion.paused ? 'Resume 3D' : 'Pause 3D', 'motion', motion.reduced, 'quiet') : ''}
    ${scene.id === 'cast' && demo.reset && !walkthrough ? control('Start fresh demo', 'reset', busy, 'quiet') : ''}
    ${index < PRESENTATION_SCENES.length - 1 ? control(skip ? 'Skip live step' : 'Next scene', skip ? 'skip' : 'next', busy, 'primary') : ''}
    ${control('Exit presentation', 'exit', busy, 'quiet')}</div>`;
}

export class PresentationSession {
  constructor({ capture, restore, navigate, isBusy }) {
    Object.assign(this, { capture, restore, navigate, isBusy, active: false, index: 0, context: null, skipped: new Set() });
  }
  get scene() { return PRESENTATION_SCENES[this.index]; }
  checkIdle() {
    if (this.isBusy()) throw new Error('Wait for the current action to finish. Presentation navigation does not cancel or repeat it.');
  }
  start() {
    this.checkIdle();
    if (!this.active) { this.context = this.capture(); this.active = true; }
    this.navigate(this.scene);
  }
  go(id) {
    this.checkIdle();
    if (!this.active) throw new Error('Enter the presentation before choosing a scene.');
    const index = PRESENTATION_SCENES.findIndex(scene => scene.id === id);
    if (index < 0) throw new Error(`Unknown presentation scene ${id}`);
    this.index = index; this.navigate(this.scene);
  }
  step(direction, skip = false) {
    this.checkIdle();
    if (![1, -1].includes(direction)) throw new Error('Presentation direction must be Back or Next.');
    const next = this.index + direction;
    if (next < 0 || next >= PRESENTATION_SCENES.length) return;
    if (skip && this.scene.kind === 'live') this.skipped.add(this.scene.id);
    this.go(PRESENTATION_SCENES[next].id);
  }
  exit() {
    this.checkIdle();
    if (!this.active) return;
    this.active = false;
    const context = this.context; this.context = null;
    this.restore(context);
  }
}
