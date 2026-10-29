import { escape } from './views.mjs';
import { renderArchitecture } from './presentation-architecture.mjs';
import { TECHNICAL_SCENES } from './presentation-technical.mjs';
import { PERSONAS, PERSONA_ORDER, avatar } from './personas.mjs';
import { portfolioFigures, effortEstimate, businessCase, growthFigures, BUSINESS_CASE, VERIFIER_REPORT_IMPORTS, eur, percent } from './presentation-figures.mjs';

const live = (scene, workspace, role, review, extra = {}) => ({ kind: 'live', workspace, role, review, ...extra, ...scene });

const OPENING = [
  { id: 'opening', section: 'The opportunity', title: 'From compliance obligation to commercial advantage.',
    lead: 'Protect margin. Reduce manual work. Enable growth.', visual: 'opening',
    note: 'Your brief starts with CBAM: supplier evidence, reliable calculations and accountable approval. We solve that obligation first, then use the same trusted foundation to win new business.' },
  { id: 'economics', section: 'The opportunity', title: 'Missing evidence becomes a margin problem.',
    lead: 'Default values can double the certificate bill. Verified supplier data changes it.', visual: 'economics',
    note: 'These are the figures from your brief. The mechanism: better eligible evidence means fewer default values, a lower and defensible obligation, and less manual work. AI prepares documents and exceptions; versioned tools calculate; accountable people approve.' },
  { id: 'foundation', section: 'The opportunity', title: 'One trusted foundation. More valuable decisions.',
    lead: 'Solve the declaration first. Then let the same evidence win business.', visual: 'foundation',
    note: 'The strategic investment is not a chatbot. It is controlled access to company evidence, tools and authority. The first use is the obligation you have today; the next use turns the same evidence into a commercial advantage.' },
  { id: 'cast', section: 'The demo', title: 'One annual declaration, start to finish.',
    lead: 'Six imports from four countries. Four people decide; AI does the legwork.', visual: 'cast',
    note: 'Goal of the demo: take the 2026 imports from raw supplier files to a filed declaration, using verified data wherever we can get it. Mariana starts, hands over to Sofia for the money, Miguel signs and files. Ines joins later for growth. Each person has only the authority their role needs.' },
];

const COMPLIANCE = [
  live({ id: 'arrive', section: 'Evidence', title: 'Six imports arrive. AI reads the supplier evidence.',
    cue: 'Load the six imports. Supplier files are read automatically, each value anchored to its source.',
    note: 'Mariana loads the 2026 imports with their supplier files and customs records. AI extraction runs in the background: each value keeps its page or cell anchor. Five imports go straight through; one needs a look.' }, 'Trade', 'operator', 'arrive'),
  live({ id: 'gap', section: 'Evidence', title: 'A missing value is caught, not guessed.',
    cue: 'SHP-034: the supplier file has no indirect emissions line. Ask the supplier for it; nothing is invented.',
    note: 'The Odesa supplier left out indirect emissions. The system does not guess or silently apply defaults: the import waits for evidence and the gap is explicit. This is where manual processes usually lose money or create audit risk.' }, 'Evidence', 'operator', 'gap', { shipment: 'SHP-034' }),
  live({ id: 'repair', section: 'Evidence', title: 'The corrected supplier file closes the gap.',
    cue: 'Upload the corrected file. AI extracts it, validates it and recalculates.',
    note: 'The corrected supplier file is a new source revision. Extraction, validation and recalculation run again automatically; the original stays in the history for audit.' }, 'Evidence', 'operator', 'repair', { shipment: 'SHP-034' }),
  live({ id: 'customs', section: 'Evidence', title: 'Customs matched automatically. One difference needs a decision.',
    cue: 'Supplier says 5,200 t, customs says 5,100 t. Record the reviewed correction.',
    note: 'Identifiers, origin, product, period and mass are matched to customs records automatically. A difference is never corrected silently: a person records the reviewed value and the calculation reruns.' }, 'Trade', 'operator', 'customs', { shipment: 'SHP-034' }),
  live({ id: 'verified', section: 'Evidence', title: 'Verified supplier data replaces default values.',
    cue: 'Attach the verification reports received from four suppliers and watch the exposure fall.',
    note: 'Four suppliers sent verification reports for their installations. With verified actual emissions the calculation no longer needs default values. Same imports, same rules, same quarter prices: the difference is the evidence. In the pilot the verifier reports are synthetic fixtures.' }, 'Insights', 'operator', 'verified'),
  live({ id: 'draft', section: 'Declaration', title: 'One click assembles the annual declaration.',
    cue: 'Prepare the annual draft, then hand over to Sofia in Finance.',
    note: 'The draft binds every line to its source hash, input revision and calculation. Mariana cannot approve money; she hands over to Finance.' }, 'Declarations', 'operator', 'draft'),
  live({ id: 'funding', section: 'Declaration', title: 'Finance sees the money before anyone commits it.',
    cue: 'Review the funding need and its timing, then approve funding.',
    note: 'Sofia approves the funding proposal for this exact draft. Certificates for 2026 imports are bought from February 2027 at the import-quarter price; no purchase happens here.' }, 'Declarations', 'finance', 'funding'),
  live({ id: 'sign', section: 'Declaration', title: 'The declarant signs exactly this version.',
    cue: 'Approve the hash-bound draft. Any later change voids the signature.',
    note: 'Miguel approves the exact artifact that Finance approved. If any input changes afterwards, both approvals become stale automatically.' }, 'Declarations', 'declarant', 'declarant'),
  live({ id: 'file', section: 'Declaration', title: 'Filed, with a receipt and an audit-ready evidence pack.',
    cue: 'File to the registry, wait for the receipt, then export the evidence pack.',
    note: 'The registry connector is simulated in the pilot. The receipt, approvals, sources and calculations export as one evidence pack for verifiers and auditors.' }, 'Declarations', 'declarant', 'receipt'),
];

const RESULTS = [
  { id: 'results', section: 'Results', title: 'What this run delivered.', lead: 'Measured on the imports we just processed.', visual: 'results',
    note: 'Cost figures are read from the persisted calculations of this run. Effort is an estimate from the stated time model. The pilot data is synthetic; the mechanism is real.' },
  { id: 'business-case', section: 'Results', title: 'Your business case: cash-positive in the first declaration cycle.',
    lead: 'Your EUR 40m exposure, the reduction we just measured, and honest costs.', visual: 'business-case',
    note: 'Three levels: the brief expects 10-15% lower certificate cost; this pilot sample shows about 55% (four of six imports verified, 61% lower per verified euro); the scenario assumes only 20% of default-value exposure gets verified data in year 1, which gives about 12% of total exposure, inside the brief. EUR 4-6m needs roughly 16-25% coverage at the measured reduction; product mix is not yet proven transferable. Costs are estimates: build, platform, operations and a supplier verification programme. Certificates for 2026 imports are bought February to September 2027, so savings settle in that window. Freed team capacity is not counted as cash. Default values are not always higher, and the pilot data is synthetic.' },
  { id: 'next-level', section: 'Growth', title: 'Now take it further: the same evidence can win business.',
    lead: 'Competitors on default values pay more CBAM and cannot prove their emissions. We can.', visual: 'next-level',
    note: 'You asked for lower compliance cost. Once you hold verified emissions per supplier, it becomes a sales asset: low-carbon tenders, Scope 3 programmes and price competition against importers stuck on default values.' },
];

const GROWTH = [
  live({ id: 'radar', section: 'Growth', title: 'Eight market signals. Which can we win, profitably?',
    cue: 'Load the market signals, then start the AI opportunity scan.',
    note: 'Ines sees tenders, customer requests and sustainability programmes across Iberia. The radar matches them against our supply, using the verified evidence Mariana just collected.' }, 'Growth', 'commercial', 'radar'),
  live({ id: 'scan', section: 'Growth', title: 'The agent investigates with our numbers, not its guesses.',
    cue: 'Follow it reading signals, checking supply and evaluating each match.',
    note: 'A real model chooses which tool to call next; deterministic tools calculate CBAM, landed cost and margin. Source text is data, so an instruction hidden in a tender cannot grant authority. If the evaluator rejects a conclusion, show it: the agent corrects course, it never overrides the numbers. Why an agent at all: real signals arrive as unstructured tenders and e-mails that need reading and routing. With these structured synthetic fields a plain enumeration would reach the same shortlist; the pilot measures whether the agent adds value in quality, latency and cost over that baseline.' }, 'Growth', 'commercial', 'scan'),
  live({ id: 'opportunities', section: 'Growth', title: 'Verified evidence unlocks new revenue.',
    cue: 'Compare our cost with a default-value competitor. See what we decline, and why.',
    note: 'Qualified pipeline, not orders and not revenue attributable to AI yet. Each opportunity shows our margin and the same supply and price modelled on default values, a counterpart rather than a market observation. The Scope 3 premium is a condition of this synthetic customer. Declines are explicit: a threshold we cannot meet, a supplier still unverified, a delivery date we cannot hit.' }, 'Growth', 'commercial', 'opportunities'),
  live({ id: 'offer', section: 'Growth', title: 'From opportunity to an evidence-backed offer.',
    cue: 'Prepare the offer for the top opportunity and submit it to Finance.',
    note: 'The customer view is assembled only from approved fields: price, volume, delivery and the verified emissions statement. The agent rationale, our supplier and our margin stay internal. Ines can prepare and submit, not approve.' }, 'Growth', 'commercial', 'offer'),
  live({ id: 'offer-approval', section: 'Growth', title: 'Finance approves the margin. The offer is ready.',
    cue: 'Approve the offer. The demo never sends it.',
    note: 'Sofia approves the exact offer version. Changed evidence or supply would make it stale. Sending stays a separate human action outside the demo.' }, 'Growth', 'finance', 'offer-approval'),
  { id: 'growth-result', section: 'Growth', title: 'Lower cost and new revenue, from one foundation.',
    lead: 'The evidence you need for compliance is also a sales argument.', visual: 'growth-result',
    note: 'One foundation now serves two decisions: the declaration that protects margin and the offer that grows the top line. Both use the same evidence, tools and accountable people.' },
];

const CLOSE = [
  { id: 'options', section: 'The next decision', title: 'Three ways to meet CBAM. One also grows the business.',
    lead: 'Compared on cost per tonne, effort, control and what the evidence can do next.', visual: 'options',
    note: 'Manual process with advisers works for the first declaration, but the effort and the default-value cost stay. Off-the-shelf CBAM reporting is faster to start; assess its fit and whether your evidence can leave it. The trusted foundation costs more to build, keeps evidence and tools under your control and is reusable for growth; prove it in a gated pilot. These are qualitative comparisons, not a vendor evaluation.' },
  { id: 'decision', section: 'The next decision', title: 'Solve the obligation. Grow the business.',
    lead: 'Recommendation: a 12-week pilot on your data, with a hard go/no-go gate.', visual: 'decision',
    note: 'Weeks 1-4: connect real imports and baseline today\'s effort. Weeks 5-8: onboard the top suppliers into verification. Weeks 9-12: run the opportunity radar on real demand, only after the evidence milestone. Measure effort against today, same-portfolio cost against default values, verified coverage, extraction accuracy and cost per declaration. The pilot cap is an estimate to be confirmed with you.' },
];

export const PRESENTATION_SCENES = Object.freeze([...OPENING, ...COMPLIANCE, ...RESULTS, ...GROWTH, ...TECHNICAL_SCENES, ...CLOSE]
  .map(scene => Object.freeze({ kind: 'narrative', ...scene })));

// Resting shots. Ports: azimuth (rad), distance (x model radius), elevation (height / distance).
// Geo shots aim at a longitude/latitude; presets reuse authored atlas views.
const port = (view, label, az, distance = 4.2, elevation = .68) => ({ view, label, az, distance, elevation });
const preset = (view, label, orbit = 0, zoom = 1) => ({ view, label, orbit, zoom });
const geo = (label, lon, lat, distance, az = 0, elevation = .9) => ({ view: 'geo', label, lon, lat, distance, az, elevation });
const SHOTS = {
  opening: preset('overview', 'Mediterranean network'),
  economics: port('port-sines', 'Sines / funding and trade', .25, 4.6, .62),
  foundation: port('port-ain-sokhna', 'Ain Sokhna / evidence at origin', .95, 4, .7),
  cast: preset('overview', 'Six imports / four origins', -.32, 1.12),
  arrive: port('port-sines', 'Sines / imports arriving', -.45, 4.4, .66),
  gap: port('port-odesa', 'Odesa / supplier evidence', .5, 3.8, .72),
  repair: port('port-odesa', 'Odesa / corrected source', 1.35, 4.6, .58),
  customs: port('port-sines', 'Sines / customs reconciliation', .95, 3.6, .74),
  verified: port('port-tangier', 'Tangier / verified installation data', .35, 4.4, .64),
  draft: port('port-barcelona', 'Barcelona / annual declaration', .3, 4.2, .66),
  funding: port('port-sines', 'Sines / accountable funding', 1.65, 4.4, .6),
  sign: port('port-barcelona', 'Barcelona / exact approval', 1.2, 3.6, .74),
  file: port('port-barcelona', 'Barcelona / evidence chain', 2.05, 4.8, .6),
  results: preset('overview', 'Results / same network', .28, 1.05),
  'business-case': port('port-sines', 'Sines / business case', -.85, 5, .55),
  'next-level': geo('Iberia / new demand', -4.2, 40.2, 34, .2, .95),
  radar: geo('Iberia / market signals', -4.6, 40.4, 26, -.15, 1.05),
  scan: geo('Iberia / agent investigation', -5.2, 39.8, 22, .35, .9),
  opportunities: geo('Iberia / opportunities', -6, 39.6, 20, -.4, .85),
  offer: port('port-sines', 'Sines / Lisbon supply', .55, 4.2, .66),
  'offer-approval': port('port-sines', 'Sines / approved offer', 1.45, 3.8, .7),
  'growth-result': preset('overview', 'One foundation / two decisions', -.2, 1.08),
  mechanisms: preset('overview', 'Connected Mediterranean operations', .15),
  history: port('port-ain-sokhna', 'Ain Sokhna / source history', .35),
  ledger: port('port-ain-sokhna', 'Ain Sokhna / verifiable history', 1.1, 3.8, .74),
  extension: preset('overview', 'One foundation / future capabilities', -.25, 1.06),
  'agent-runtime': port('port-tangier', 'Tangier / bounded exploration', .6),
  'paid-io': port('port-tangier', 'Tangier / retained AI outcomes', 1.4, 3.8, .72),
  scaling: preset('overview', 'Workload-driven execution', .3, 1.04),
  resilience: port('port-barcelona', 'Barcelona / durable progress', .7),
  'azure-data': preset('reverse-network', 'Azure / data and delivery'),
  azure: preset('reverse-network', 'Same network / different perspective', .3, 1.06),
  options: port('port-barcelona', 'Barcelona / three options', 1.5, 4.6, .6),
  decision: preset('overview', 'One foundation / next decision', 0, 1.02),
};
const geoWorld = (lon, lat) => [2 * (lon - 15), 0, -2 * (lat - 36)];
export function presentationBackdrop(step, source, anchor) {
  const shot = SHOTS[step.id];
  if (!shot) throw new Error(`No 3D background for ${step.id}`);
  let pose;
  if (shot.view.startsWith('port-')) {
    const { target, radius } = anchor(shot.view), distance = radius * shot.distance;
    pose = { target, position: [target[0] + Math.sin(shot.az) * distance, target[1] + distance * shot.elevation, target[2] + Math.cos(shot.az) * distance], zoom: 1 };
  } else if (shot.view === 'geo') {
    const target = geoWorld(shot.lon, shot.lat);
    pose = { target, position: [target[0] + Math.sin(shot.az) * shot.distance, shot.distance * shot.elevation, target[2] + Math.cos(shot.az) * shot.distance], zoom: 1 };
  } else {
    const base = source.cameraConventions.presets[shot.view];
    if (!base) throw new Error(`Unknown atlas preset ${shot.view}`);
    const [x, y, z] = base.position.map((value, index) => value - base.target[index]), c = Math.cos(shot.orbit), s = Math.sin(shot.orbit);
    pose = { target: [...base.target], position: [base.target[0] + x * c + z * s, base.target[1] + y, base.target[2] + z * c - x * s], zoom: base.zoom * shot.zoom };
  }
  // Horizontal view offset (share of the 3D viewport): slides fill about two thirds of the width, so the
  // focus moves into the remaining right third; live scenes keep the product panels' framing.
  return { id: step.id, label: shot.label, pose, offset: step.kind === 'live' ? .23 : .32 };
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
const hours = value => `${value < 10 ? value.toFixed(1) : Math.round(value)} h`;

function castVisual() {
  return `<div class="presentation-goal"><strong>Goal</strong><span>2026 annual CBAM declaration: raw supplier files to a filed declaration, on verified data wherever possible.</span></div>
    <div class="presentation-cast">${PERSONA_ORDER.map(role => {
      const person = PERSONAS[role];
      return `<div class="presentation-person${role === 'commercial' ? ' later' : ''}">${avatar(person)}<div><strong>${escape(person.name)}</strong><em>${escape(person.title)}</em><span>${escape(person.duty)}</span><small>${escape(person.ai)}</small></div></div>`;
    }).join('')}</div>`;
}
function resultsVisual(business) {
  const figures = portfolioFigures(business?.snapshot);
  if (!figures?.calculated) return tiles([['Not measured yet', 'Run the demo journey to measure cost, coverage and effort on real persisted results.']]);
  const effort = effortEstimate(figures.imports, Math.max(figures.resolved, figures.exceptions));
  return tiles([
    [`CBAM cost -${percent(figures.savingShare)}`, `${eur(figures.baselineEUR, 2)} on default values to ${eur(figures.achievedEUR, 2)} with verified data`],
    ['Verified coverage', `${figures.verified} of ${figures.imports} imports, ${percent(figures.verifiedTonnes / figures.tonnes)} of tonnes`],
    [`Effort (modelled) about -${percent(effort.reduction)}`, `~${hours(effort.manualHours)} manual to ~${hours(effort.assistedHours)} assisted`, 'Time-model estimate, not a measurement'],
    ['People stay in control', `${figures.resolved} exceptions decided, 2 approvals, ${figures.filed ? 'receipt recorded' : 'filing pending'}`],
  ], 'four') + note('Synthetic pilot data. Cost figures are this run\'s persisted calculations.');
}
function businessCaseVisual(business) {
  const figures = portfolioFigures(business?.snapshot), plan = businessCase(figures?.unitReduction);
  const [low, high] = BUSINESS_CASE.briefRange;
  return tiles([
    [`${eur(plan.year1SavingsEUR)} lower certificate cost a year`, `${percent(plan.shareOfExposure, 1)} of your EUR 40m exposure (brief: ${percent(low)}-${percent(high)})`,
      `20% of exposure verified x ${percent(plan.reduction)} lower per verified euro, ${plan.measured ? 'measured in this run' : 'reference pilot run'}`],
    [`${eur(plan.year1Cost)} in year 1`, `Build ${eur(BUSINESS_CASE.oneOffEUR)}, run ${eur(plan.run)} incl. supplier verification`, 'Estimates'],
    [plan.cashPositiveInFirstCycle ? 'Cash-positive in the first cycle' : 'Not cash-positive in the first cycle',
      `Net ${eur(plan.firstCycleNetEUR)} when 2026 certificates are bought (Feb-Sep 2027); ${eur(plan.year2NetEUR)} next cycle`,
      `Not counted: ${eur(BUSINESS_CASE.capacityFreedEUR)} of freed team capacity`],
  ]) + note(`Even with 5% of exposure verified: ${eur(plan.stressSavingsEUR)} a year. Estimate: brief exposure, measured reduction, stated cost assumptions.`);
}
function growthResultVisual(business) {
  const figures = portfolioFigures(business?.snapshot), growth = growthFigures(business?.growth?.snapshot);
  return tiles([
    ['Lower cost', figures?.savingEUR != null ? `${eur(figures.savingEUR, 2)} less CBAM on this run's imports` : 'Verified evidence lowers the certificate bill'],
    ['Qualified pipeline', growth ? `${growth.opportunities} opportunities, ${eur(growth.revenueEUR)} revenue, ${eur(growth.marginEUR)} margin` : 'The radar turns verified evidence into qualified opportunities'],
    ['Controlled', growth ? `${growth.approvedOffers} offer approved by Finance; nothing sent automatically` : 'People approve every commitment'],
  ]) + (growth ? note('Synthetic market signals and prices; pipeline, not booked revenue.') : '');
}

export function renderPresentationScene(scene, business = null) {
  const visuals = {
    opening: () => tiles([['Protect margin', 'Defensible CBAM numbers'], ['Reduce effort', 'AI prepares, people decide'], ['Enable growth', 'Evidence that wins business']]),
    economics: () => tiles([['EUR 40m / year', 'CBAM exposure on default values'], ['EUR 4-6m', 'Achievable with verified supplier data'], ['70% less effort', 'Target for declaration work']]) + note('Figures from your brief.'),
    foundation: () => `<div class="presentation-two-uses"><div>Prepare the declaration</div><div>Win new business</div></div><div class="presentation-shared">Traceable evidence / controlled calculations / accountable people</div>`,
    cast: castVisual,
    results: () => resultsVisual(business),
    'business-case': () => businessCaseVisual(business),
    'next-level': () => tiles([['Win low-carbon tenders', 'Documented emissions below the threshold'], ['Beat default-value pricing', 'Lower CBAM cost per tonne than the same supply on default values'], ['Earn Scope 3 premiums', 'Where customers reward documented emissions']]),
    'growth-result': () => growthResultVisual(business),
    options: () => tiles([['Manual and advisers', 'Works for year one; effort and default-value cost stay', 'Lowest change, highest running cost'],
      ['Off-the-shelf CBAM reporting', 'Faster reporting; evidence stays in a compliance tool', 'Assess fit and data export'],
      ['Trusted foundation', 'Verified evidence, controlled AI, reusable for growth', 'Recommended; prove it in a gated pilot']]),
    decision: () => tiles([['The ask', `Approve a 12-week pilot. Owner: CFO office. Cap about ${eur(BUSINESS_CASE.pilotCapEUR)} (estimate)`],
      ['What we need', '2026 imports, customs records and the top five suppliers\' evidence'],
      ['Go / no-go', 'Measured effort and cost per tonne against today; radar after the evidence milestone']]),
  };
  const render = scene.technical ? () => renderArchitecture(scene.id) : visuals[scene.visual];
  if (!render) throw new Error(`No presentation visual for ${scene.id}`);
  return `<div class="story-brand">CARBON HARBOR <span class="demo-label">Synthetic pilot data</span></div>
    <div class="story-content presentation-content${scene.visual === 'cast' ? ' presentation-cast-scene' : ''}"><div class="eyebrow">${escape(scene.section)}</div>
    <h1 tabindex="-1" id="presentation-heading">${escape(scene.title)}</h1><p class="story-lead">${escape(scene.lead)}</p>
    <div class="presentation-visual">${render()}</div></div>`;
}

const report = (status, label, text, target = null, cue = null) => ({ status, label, text, target, cue });
const processing = item => ['AwaitingEvidence', 'EvidenceQueued', 'CalculationQueued'].includes(item.status);

function personaCheck(scene, business) {
  if (!scene.role) return null;
  const person = PERSONAS[scene.role];
  if (business.config.mode === 'local') return business.role === scene.role ? null : report('handoff', `Hand over to ${person.name}`,
    `This step belongs to ${person.title}. Switch to ${person.name} to continue.`, `#presentation-guide [data-business="role-${scene.role}"]`);
  return business.principal.roles?.includes(`${business.importer}.${scene.role}`) ? null : report('attention', `${person.title} role required`,
    `Sign in with an account that holds the ${person.title} role. The presentation cannot grant it.`, '[data-action="account"]');
}

function complianceReport(scene, business, snapshot, item) {
  const review = business.declarationReview(), figures = portfolioFigures(snapshot);
  const recorded = (text, target, cue) => report('recorded', 'Done', text, target, cue);
  const next = (text, target, cue) => report('attention', 'Next step', text, target, cue);
  switch (scene.review) {
    case 'arrive': {
      if (!snapshot.shipments.length) return next('Load the six synthetic imports with their supplier files and customs records.', '#workspace [data-business="seed"]');
      const busy = snapshot.shipments.filter(processing).length;
      if (busy) return report('pending', 'AI is reading supplier files', `${busy} of ${snapshot.shipments.length} imports are still being extracted and calculated.`);
      return report('observed', 'Evidence read', `${figures.extracted} of ${figures.imports} supplier files read automatically. ${figures.imports - figures.ready} import needs attention.`,
        '#workspace [data-business-id="SHP-034"]');
    }
    case 'gap':
      if (item.evidence?.fields?.some(field => field.name === 'indirect' && field.value != null && field.anchor))
        return recorded(`${scene.shipment} already has its corrected source. Its history keeps the original gap.`, '#inspector [data-business="trace"]');
      if (item.clarification) return recorded('Request for the missing value recorded for the supplier (simulated; no message sent).', '#workspace .source-lines');
      return report('observed', 'Gap found', item.exception?.message ?? `${scene.shipment} has no complete evidence yet.`, '#workspace [data-business="clarify"]');
    case 'repair':
      if (processing(item)) return report('pending', 'Processing the corrected file', 'Extraction and recalculation are running. Do not upload again.');
      if (item.evidence?.facts?.indirect != null && item.evidence.fields.some(field => field.name === 'indirect' && field.value != null && field.anchor))
        return recorded('Indirect emissions are now extracted with their source anchor.', '#inspector [data-business="source"]');
      return next('Choose the corrected supplier file and upload it.', '#business-upload');
    case 'customs': return item.reconciliation?.status === 'Matched'
      ? recorded(`Customs and supplier records match. ${figures.matched} of ${figures.imports} imports reconciled.`, '#inspector [data-business="trace"]')
      : processing(item) ? report('pending', 'Recalculating', 'The reviewed correction is being applied.')
        : next(`Customs: ${item.reconciliation?.status ?? 'not reconciled'}. Record the reviewed mass.`, '#inspector [data-business="customs"]');
    case 'verified': {
      const rows = VERIFIER_REPORT_IMPORTS.map(id => snapshot.shipments.find(row => row.shipment.id === id)).filter(Boolean);
      if (rows.some(processing)) return report('pending', 'Recalculating with verified data', 'Verified installation data is replacing default values.');
      const missing = rows.filter(row => !row.evidence?.verification);
      if (!missing.length && rows.length) return recorded(`Exposure on these imports: ${eur(figures.baselineEUR, 2)} on default values, ${eur(figures.achievedEUR, 2)} verified.`, '#workspace .savings-card');
      if (missing.some(row => !row.evidence?.facts)) return next('Finish the open evidence first; verification needs extracted installation data.', '#workspace');
      return next(`${missing.length} verification reports are waiting to be attached.`, '#workspace [data-business="verify-received"]');
    }
    case 'draft':
      if (review.artifact && !review.stale) return recorded(`Annual draft prepared for ${review.artifact.lines.length} imports.`, '#workspace .declaration-summary');
      if (snapshot.shipments.some(row => row.status !== 'Ready' || row.reconciliation?.status !== 'Matched'))
        return next('Every import must be ready and reconciled before the annual draft.', '#workspace');
      return next(review.stale ? 'Inputs changed. Prepare a replacement draft.' : 'Prepare the annual draft.', '#workspace [data-business="prepare"]');
    case 'funding':
    case 'declarant': {
      const finance = scene.review === 'funding';
      if (review.stale) return next('Inputs changed. Prepare a replacement draft; both approvals are needed again.', '#workspace [data-business="prepare"]');
      if (!review.artifact) return next('Prepare the annual draft first.', '#workspace [data-business="prepare"]');
      if (finance ? review.finance : review.approval) return recorded(`${finance ? 'Funding' : 'Declarant'} approval recorded for this exact draft.`,
        `.declaration-step[aria-label="${finance ? 'Finance approval' : 'Declarant approval'}"]`);
      if (!finance && !review.finance) return next('Finance approval comes first.', '#workspace .declaration-summary');
      return report('observed', 'Decision', finance ? `Funding need ${eur(Number(review.artifact.financeProposal?.fundingEUR), 2)}, purchase window February to September 2027.`
        : 'Exact draft, separate Finance approval, hash-bound signature.', `#workspace [data-business="${finance ? 'finance' : 'approve'}"]`);
    }
    case 'receipt':
      if (review.stale) return next('Inputs changed after this artifact. Prepare and approve a replacement.', '#workspace .declaration-summary');
      if (review.filed) return recorded(`Receipt ${review.declaration.receipt.id} recorded. Export the evidence pack.`, '#workspace [data-business="export"]');
      if (review.locked) return report('pending', 'Waiting for the receipt', 'The filing is being acknowledged. Do not submit again.', '#workspace .declaration-summary');
      if (!review.approval) return next('Both approvals are needed before filing.', '#workspace .declaration-summary');
      return report('observed', 'Ready to file', 'File to the registry (simulated), then inspect the receipt.', '#workspace [data-business="file"]');
    default: throw new Error(`Unknown presentation review ${scene.review}`);
  }
}

function growthReport(scene, business) {
  const growth = business.growth?.snapshot;
  if (!growth) return report('attention', 'Loading', 'The growth read-back has not loaded yet.');
  const next = (text, target) => report('attention', 'Next step', text, target);
  const run = business.growth.currentRun?.() ?? growth.runs?.[0];
  const opportunities = run?.artifact?.opportunities ?? [];
  switch (scene.review) {
    case 'radar':
      if (!growth.catalog) return next('Load the eight synthetic market signals.', '#workspace [data-business="growth-seed"]');
      if (!run) return next('Start the AI opportunity scan.', '#workspace [data-business="growth-scan"]');
      return report('observed', 'Scan started', `${growth.catalog.signals.length} signals, ${growth.supply.length} supply options from the compliance portfolio.`, '#workspace .growth-progress');
    case 'scan':
      if (!run) return next('Start the AI opportunity scan.', '#workspace [data-business="growth-scan"]');
      if (['Queued', 'Scanning', 'Investigating'].includes(run.status)) return report('pending', 'Agent investigating',
        `${run.progress?.toolCalls ?? run.toolCalls ?? 0} tool calls so far. Every number comes from a deterministic tool.`, '#workspace .growth-progress');
      return report('recorded', 'Scan complete', `${run.turns} model turns, ${run.toolCalls} tool calls. Status: ${run.status}.`, '#workspace .growth-trace');
    case 'opportunities':
      if (!opportunities.length) return run && !['Queued', 'Scanning', 'Investigating'].includes(run.status)
        ? report('observed', 'No opportunity qualified', run.message ?? 'Nothing met the margin and evidence rules.', '#workspace .growth-declined')
        : report('pending', 'Waiting for the scan', 'Opportunities appear when the agent concludes.');
      return report('observed', 'Opportunities', `${opportunities.length} qualified, ${run.artifact.declined?.length ?? 0} declined, ${run.artifact.needsFacts?.length ?? 0} need facts.`, '#workspace .growth-opportunities');
    case 'offer': {
      const offer = growth.offers?.[0];
      if (!opportunities.length) return next('Complete the opportunity scan first.', '#workspace [data-business="growth-scan"]');
      if (!offer) return next('Prepare the offer for the top opportunity.', `#workspace [data-business="growth-offer"]`);
      if (offer.status === 'Draft') return next('Submit the offer to Finance.', '#workspace [data-business="growth-submit"]');
      return report('recorded', 'Submitted', `${offer.id} submitted for Finance approval.`, '#workspace .growth-offer');
    }
    case 'offer-approval': {
      const offer = growth.offers?.[0];
      if (!offer) return next('Prepare and submit an offer first.', '#workspace [data-business="growth-offer"]');
      if (offer.status === 'Approved') return report('recorded', 'Approved', `${offer.id} approved. Ready to send; nothing was sent.`, '#workspace .growth-offer');
      if (offer.status !== 'Submitted') return next('Commercial must submit the offer first.', '#workspace .growth-offer');
      return report('observed', 'Decision', `Margin ${eur(Number(offer.internal?.marginEUR))} on ${eur(Number(offer.totalEUR))}.`, '#workspace [data-business="growth-approve"]');
    }
    default: throw new Error(`Unknown presentation review ${scene.review}`);
  }
}

export function presentationReport(scene, business, state, workspaces) {
  if (scene.kind !== 'live') return report('narrative', 'Story', 'Navigation changes views only.');
  if (!business?.config) return report('unavailable', 'Not demonstrated', 'This build has no connected pilot. No business result is invented.');
  if (!workspaces.includes(scene.workspace)) return report('unavailable', 'Not integrated in this build', `The ${scene.workspace} workspace is not available in this build.`);
  if (!business.principal || !business.snapshot) return report('unavailable', 'Sign-in required',
    'Use the normal account control. The presentation cannot select an Entra identity or grant permissions.', '[data-action="account"]');
  if (state.mode !== 'work' || state.workspace !== scene.workspace) return report('attention', 'Outside the guided view',
    'Your work context is preserved. Return to the guided view; nothing will be repeated.');
  if (business.busy) return report('pending', 'Working', 'A real action is in progress. Wait for its recorded result.');
  if (business.feedback?.kind === 'error') return report('attention', 'Action needs attention', business.feedback.message, '#business-feedback');
  const handoff = personaCheck(scene, business);
  if (handoff) return handoff;
  if (scene.workspace === 'Growth') return growthReport(scene, business);
  const snapshot = business.snapshot;
  const item = scene.shipment ? snapshot.shipments.find(row => row.shipment.id === scene.shipment) : null;
  if (scene.shipment && !item) return report('attention', 'Next step', `${scene.shipment} is not loaded yet. Load the six synthetic imports first.`, '#workspace [data-business="seed"]');
  if (item && business.item(state)?.shipment.id !== scene.shipment) return report('attention', 'Another import is selected',
    `Return to ${scene.shipment} to follow this step.`);
  return complianceReport(scene, business, snapshot, item);
}

export function presentationValue(scene, business) {
  if (scene.kind !== 'live' || !business?.snapshot) return null;
  const figures = portfolioFigures(business.snapshot), growth = growthFigures(business.growth?.snapshot);
  const review = business.declarationReview?.();
  switch (scene.id) {
    case 'arrive': return figures && `${figures.extracted} of ${figures.imports} supplier files read and anchored automatically. Estimated manual entry saved: about ${hours(figures.extracted * 67 / 60)} (time model).`;
    case 'gap': return 'Caught before any calculation: no default value applied, no number invented.';
    case 'repair': return 'One upload: extraction, validation and recalculation run again; the original stays in the audit trail.';
    case 'customs': { if (!figures) return null; const reviewed = business.snapshot.shipments.filter(row => (row.shipment.customs?.revision ?? 1) > 1).length;
      return `${figures.matched - reviewed} matched automatically, ${reviewed} after a reviewed decision: ${figures.matched} of ${figures.imports} reconciled.`; }
    case 'verified': return figures?.savingEUR ? `CBAM exposure ${eur(figures.baselineEUR, 2)} on defaults, ${eur(figures.achievedEUR, 2)} verified: ${eur(figures.savingEUR, 2)} less (-${percent(figures.savingShare)}).` : 'Verified actual emissions replace default values on the same imports and prices.';
    case 'draft': return figures && `${figures.imports} imports in one draft, every line bound to its source hash and calculation.`;
    case 'funding': return review?.artifact && figures?.savingEUR != null ? `Funding need ${eur(Number(review.artifact.financeProposal?.fundingEUR), 2)}: ${eur(figures.savingEUR, 2)} less than on default values.` : 'Funding is approved for an exact draft, never for a moving target.';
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
  const identity = business?.config?.mode === 'local'
    ? 'Local demo people' : business?.config?.mode === 'azure' ? 'Entra-assigned permissions' : 'No connected backend';
  const person = scene.role ? PERSONAS[scene.role] : null, value = presentationValue(scene, business);
  const handoff = result.status === 'handoff' && business?.config?.mode === 'local';
  return `<div class="presentation-guide-copy">${person ? `<div class="presentation-persona">${avatar(person)}<span><strong>${escape(person.name)}</strong><small>${escape(person.title)}</small></span></div>` : ''}
    <div class="eyebrow">${escape(scene.section)}</div>
    <h1 tabindex="-1" id="presentation-heading">${escape(scene.title)}</h1>
    <p id="presentation-cue">${escape(result.cue ?? scene.cue)}</p>
    ${scene.id === 'repair' && business?.config?.mode === 'local' && result.status !== 'recorded'
      ? '<a class="presentation-fixture" href="./demo/SHP-034-clean.xlsx" download>Get the corrected supplier file</a>' : ''}</div>
    ${handoff ? `<div class="presentation-handoff">${avatar(person)}<div><strong>Hand over to ${escape(person.name)}</strong><span>${escape(person.title)}: ${escape(person.duty.toLowerCase())}</span></div>
      <button class="primary" data-business="role-${scene.role}"${business.busy ? ' disabled' : ''}>Switch to ${escape(person.name.split(' ')[0])}</button></div>` : ''}
    ${value && !handoff ? `<div class="presentation-value"><strong>Why it matters</strong><p>${escape(value)}</p></div>` : ''}
    <div class="presentation-guide-status" data-status="${result.status}"><strong>${escape(result.label)}</strong>
    <p role="status">${escape(result.text)}</p><small>${escape(identity)} / synthetic pilot data</small>
    <div class="presentation-guide-actions">${control('Show next action', 'focus', !result.target)}
    ${result.label === 'Outside the guided view' || result.label === 'Another import is selected' ? control('Return to guided view', 'return') : ''}</div></div>`;
}

export function renderPresentationControls(session, result, busy = false, motion = {}) {
  const scene = session.scene, index = PRESENTATION_SCENES.indexOf(scene);
  const skip = scene.kind === 'live' && ['unavailable', 'attention', 'pending', 'handoff'].includes(result.status);
  return `<div class="presentation-controls" aria-label="Presentation navigation">
    ${control('Back', 'back', index === 0 || busy)}
    <label class="presentation-scene-picker"><span class="sr-only">Presentation scene</span><select data-presentation-picker${busy ? ' disabled' : ''}>${PRESENTATION_SCENES.map(item =>
      `<option value="${item.id}"${item === scene ? ' selected' : ''}>${escape(item.section)} / ${escape(item.title)}</option>`).join('')}</select></label>
    <span class="presentation-counter">${index + 1} / ${PRESENTATION_SCENES.length}${session.skipped.size ? ` / ${session.skipped.size} skipped` : ''}</span>
    ${motion.available ? control(motion.reduced ? 'Motion reduced' : motion.paused ? 'Resume 3D' : 'Pause 3D', 'motion', motion.reduced, 'quiet') : ''}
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
