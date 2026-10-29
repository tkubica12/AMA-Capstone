import { escape } from './views.mjs';
import { renderArchitecture } from './presentation-architecture.mjs';

export const PRESENTATION_SCENES = Object.freeze([
  { id: 'opening', section: 'The opportunity', title: 'From compliance obligation to commercial advantage.',
    lead: 'Protect margin. Reduce manual work. Enable growth.', visual: 'opening',
    note: 'Your brief starts with CBAM: supplier evidence, reliable calculations and accountable approval. Solve that obligation first. Then use the same trusted foundation, with explicit commercial data, to investigate sourcing and additional customer orders.' },
  { id: 'economics', section: 'The opportunity', title: 'Missing evidence can become a margin problem.',
    lead: 'Eligible evidence changes the decision. AI does not guess the obligation.', visual: 'economics',
    note: 'These are the supplied annual business-case assumptions, not this demo portfolio or measured savings. Compare the same portfolio, period and rules. Gross potential is not ROI: include verification, platform and model costs, remaining human work and the time horizon. A 70% effort target does not mean 70% fewer employees.' },
  { id: 'foundation', section: 'The opportunity', title: 'One trusted foundation. More valuable decisions.',
    lead: 'Solve the declaration. Then investigate the next customer order.', visual: 'foundation',
    note: 'The strategic investment is not a chatbot. It is controlled access to company evidence, tools and authority. Commercial analysis also needs real demand, offers, capacity and costs; compliance data alone cannot create revenue.' },
  { id: 'outcome', section: 'See the outcome', kind: 'live', workspace: 'Declarations', review: 'outcome',
    title: 'An outcome you can inspect, not just a promise.', cue: 'Look at the current declaration and its next required decision.',
    note: 'This is a short preview before following the full journey. A retained draft or receipt is not a new live execution. Do not manufacture a successful outcome if the portfolio is empty.' },
  { id: 'exception', section: 'Evidence into control', kind: 'live', workspace: 'Trade', shipment: 'SHP-034', review: 'exception', role: 'Operations',
    title: 'A missing fact must not become an approved number.', cue: 'Inspect SHP-034 and identify the fact that needs review.',
    note: 'Mariana represents Operations in the local synthetic demo. Separate document interpretation from accredited verification. If this shipment is already repaired, say so and inspect the retained history rather than pretending that its original exception is still open.' },
  { id: 'source', section: 'Evidence into control', kind: 'live', workspace: 'Evidence', shipment: 'SHP-034', review: 'source', role: 'Operations',
    title: 'Follow the number back to its source.', cue: 'Open the retained original and compare its field anchors.',
    note: 'Use the actual retained file, digest, revision and page/cell anchors. A source preview from the old illustrative Story is not evidence for this shipment. Any correction uses the normal upload/review controls; entering this scene never replaces a source.' },
  { id: 'repair', section: 'Evidence into control', kind: 'live', workspace: 'Evidence', shipment: 'SHP-034', review: 'repair', role: 'Operations',
    title: 'Correct the evidence, not the answer.',
    cue: 'Choose the corrected synthetic XLSX, then use Upload selected file. Wait for extraction.',
    note: 'The supplied clean XLSX repairs the missing indirect field. It is still synthetic supplier evidence, not accredited verification. Upload is an explicit normal application action; a changed source creates a new input revision. Customs reconciliation is a separate next step.' },
  { id: 'reconciliation', section: 'Evidence into control', kind: 'live', workspace: 'Trade', shipment: 'SHP-034', review: 'customs', role: 'Operations',
    title: 'A discrepancy needs a decision, not a silent correction.', cue: 'Compare supplier and customs records before recording a reviewed correction.',
    note: 'Explain why identifiers, origin, product, period and units matter. The correction is explicit manual synthetic input, not an ERP synchronization. Recalculation is asynchronous; wait for persisted read-back. Do not reset an already matched shipment just to replay this scene.' },
  { id: 'impact', section: 'Evidence into control', kind: 'live', workspace: 'Finance', review: 'impact', role: 'Finance',
    title: 'Explain the financial consequence, including what is unknown.', cue: 'Compare the known costs, exposure and declared volume sensitivity.',
    note: 'Sofia represents Finance in the local demo. These are calculated synthetic portfolio results, not the EUR 40m annual assignment hypothesis. Unknown landed-cost components remain unknown. A fixed sensitivity is analytical insight, not a forecast from an autonomous agent.' },
  { id: 'funding', section: 'Accountable decisions', kind: 'live', workspace: 'Declarations', review: 'funding', role: 'Finance',
    title: 'A recommendation is not permission to spend.', cue: 'Review the exact draft and its funding proposal under the Finance role.',
    note: 'Prepare a draft only when the underlying annual imports are ready. Use the normal account control to change local demo people, or legitimate assigned Entra permissions in Azure. Finance approval is not a purchase or declarant sign-off. One test actor spanning roles is not independent human segregation.' },
  { id: 'declarant', section: 'Accountable decisions', kind: 'live', workspace: 'Declarations', review: 'declarant', role: 'Declarant',
    title: 'Approve this artifact, not an unspecified future version.', cue: 'Review the exact declaration under the Declarant role.',
    note: 'Miguel represents the local Declarant. Show the exact artifact and its separate Finance approval. Changed inputs invalidate previous authority. The presentation never selects a role, signs a draft or grants permission on the presenter behalf.' },
  { id: 'receipt', section: 'Accountable decisions', kind: 'live', workspace: 'Declarations', review: 'receipt', role: 'Declarant',
    title: 'Close the evidence chain with a recorded outcome.', cue: 'Inspect the simulated receipt and export the evidence pack.',
    note: 'Filing is a separate explicit action after both approvals. The connector is simulated. A pending or unknown acknowledgment is not safe to retry blindly. A retained receipt must be described as retained; exporting a pack is not another filing.' },
  { id: 'order', section: 'From control to growth', kind: 'live', workspace: 'Commercial', review: 'commercial',
    title: 'Can we profitably serve another customer order?', cue: 'Review quantity, compatibility, deadline, required margin and funding constraints.',
    note: 'Use the commercial extension only when it is integrated into this build. The additional-order scenario and its prices are synthetic. Do not turn an attractive synthetic margin into a claim of actual customer growth.' },
  { id: 'investigation', section: 'From control to growth', kind: 'live', workspace: 'Commercial', review: 'commercial',
    title: 'Let the agent investigate, not improvise the numbers.', cue: 'Follow a bounded investigation and one evidence-driven change of course.',
    note: 'Show actual selected tools, missing facts and rejected alternatives, not hidden model reasoning or a predetermined animation. Starting an investigation is an explicit paid-model action in the real workspace. Navigation does not start it.' },
  { id: 'recommendation', section: 'From control to growth', kind: 'live', workspace: 'Commercial', review: 'commercial',
    title: 'A defensible recommendation can also be no-go.', cue: 'Compare supported options, conditions and source revisions before a human decision.',
    note: 'Deterministic tools establish costs, margin and funding. The agent may investigate and recommend; it cannot send an offer, place an order or approve itself. Revised source data invalidates prior review. Availability of this screen alone does not prove an agent run or owner acceptance.' },
  { id: 'mechanisms', section: 'Architecture principles', title: 'Separate business decisions from AI execution.',
    lead: 'Two distinct histories.', visual: 'mechanisms', technical: true,
    note: 'Start with responsibility, not a product catalog. The outer business process can wait days or months for new evidence, an approval or a correction. It owns facts, current revisions and the next business stage. A bounded inner execution interprets one document, calculates a result or investigates one order; its history records individual steps and results. Workers return results to the central manager, never route the next business stage themselves. The business archive and retention-limited execution history serve different lifecycles. Preserve Supplier Data, Emissions Calculation, Customs Reconciliation, Certificate Strategy and Declaration Filing as logical responsibilities, not five autonomous LLMs or services.' },
  { id: 'history', section: 'Architecture principles', title: 'Record facts. Rebuild state.',
    lead: 'Replay facts, not side effects.', visual: 'history', technical: true,
    note: 'Mutable CRUD tells us the latest value; business events also explain which evidence, interpretation, rule revision and human approval made a decision valid at the time. One transaction appends the event, folds the projection and records outgoing intent. SQL is queryable for process counts, waits and chronology. A projection rebuild invokes no model or consequential action. Corrections append events; compensation records a new business action, not erasure or automatic reversal of an external effect. The queue is delivery, not the event store. Trade-offs are schema evolution, retained storage, projection design and the importer-scoped consistency lock.' },
  { id: 'ledger', section: 'Architecture principles', title: 'Make history append-only and tamper-evident.',
    lead: 'Corrections add facts; never rewrite them.', visual: 'ledger', technical: true,
    note: 'Database-enforced append-only history is stronger than an application promise not to UPDATE. Native SQL Ledger rejects event UPDATE, DELETE and TRUNCATE even for an administrator with ordinary DML rights. SHA256/Merkle transaction hashes and chained block hashes support native verification against externally retained digests. The audit identity verifies older exported checkpoints before publishing the next one. Observed current-Ledger-generation proof: native verification rejected a deliberately altered digest with error 37368; the valid external checkpoint through block 2 verified. This is retained cloud evidence in verification.md, not a new cloud test caused by the local presentation revision. These are integrity commitments, not personal signatures, factual truth or automatic CBAM/AI Act compliance; do not claim legal non-repudiation. Current private Blob storage is versioned and unlocked, not immutable WORM. Production anchoring needs a separately governed locked immutable destination or Confidential Ledger. This disposable demo deliberately permits whole-database/resource deletion.' },
  { id: 'extension', section: 'Architecture principles', title: 'Extend capabilities without decentralizing authority.',
    lead: 'Orchestrated core. Independent observers later.', visual: 'extension', technical: true,
    note: 'A new case capability can be added under the existing business manager while retained facts allow later reporting, notifications or other independent processes. That later event-driven fan-out is choreography around an orchestrated core, not worker-to-worker control of the core workflow. The dashed observer feed is proposed, not deployed. Publish semantic events with stable identities and versioned contracts into dedicated subscriptions; do not let observers compete with the manager on its business work queue. Each future consumer needs authorization, deduplication, checkpoints and retention. CDC is optional plumbing, not business semantics or worker activation; our Basic tier does not enable it.' },
  { id: 'agent-runtime', section: 'Durable execution', title: 'Resume execution without rerunning completed AI.',
    lead: 'Record results. Replay control flow.', visual: 'agent-runtime', technical: true,
    note: 'LLM output is nondeterministic: equal prompts need not yield equal answers. That is different from idempotency, which concerns the effect of repeated operations. Keep credentials, clock, network and model calls in activities; deterministic Python orchestration schedules them. Managed durable execution records each model/tool activity result, exception and timer. Replay reuses recorded completed results and resumes at unfinished work; a new activity can still execute. This removes a custom replay/timer engine, not our business event store. The bounded commercial agent selects typed tools, but deterministic tools own regulated arithmetic and financial evaluation; current-input guards and human review remain outside model authority.' },
  { id: 'paid-io', section: 'Durable execution', title: 'Unknown outcome? Reconcile before retrying.',
    lead: 'Nondeterminism is not idempotency.', visual: 'paid-io', technical: true,
    note: 'Durable activities are at-least-once, so a worker can fail after a paid provider effect but before activity completion is recorded. Commit the authorized stable request claim and reservation first; retain the raw response before interpreting it. A saved response is reused. A claimed request without a reliable saved response is explicitly unknown and must not blindly POST again. Only known HTTP 429 rejection permits our bounded retry, with retained Retry-After and Durable timers; unknown transport outcomes stop for reconciliation or an explicitly authorized new revision. Mutable paid-call records protect this crash gap; they are not the native append-only business Ledger table. Neither layer claims exactly-once provider billing.' },
  { id: 'scaling', section: 'Elastic workers', title: 'Zero idle workers. Demand-driven execution.',
    lead: 'The platform observes the backlog.', visual: 'scaling', technical: true,
    note: 'The scaler is platform infrastructure, not code inside the sleeping worker. It observes external pending work while worker replicas are zero, wakes the pool on demand and scales idle workers down after cooldown. The business worker follows Service Bus backlog; the AI pool follows scheduler orchestration/activity metrics. SQL tier does not decide whether workers can scale to zero, and CDC alone would not wake them. Worker compute disappears at zero; API, SQL, broker, storage and other managed-service charges remain. The current deployment caps business at one and execution at two replicas. Cold starts, polling/cooldown delay and quota are trade-offs; this is not an unlimited-throughput or zero-total-cost claim.' },
  { id: 'resilience', section: 'Reliable recovery', title: 'Disposable workers do not own durable progress.',
    lead: 'Durable state survives worker restarts.', visual: 'resilience', technical: true,
    note: 'An in-memory synchronous chain loses its place when its process fails. Here committed business intent, inbox identity, saved provider responses and managed activity results live outside the worker. The outbox closes the database/delivery gap, inbox and stable effect IDs contain duplicates, and Durable replay restores execution progress. Stale input or cancellation still blocks business acceptance after recovery. This is resilience and recoverability, not proof of uninterrupted service. The current single-region SQL Basic/LRS pilot is not zone-redundant or multi-region DR; API minimum/maximum one can have replacement downtime. Production high availability requires explicit SLO, RTO/RPO, redundancy and failover evidence. Prior restart/replay tests retain their actual image identities; no new crash is implied by viewing this slide.' },
  { id: 'azure-data', section: 'Azure implementation', title: 'Map business guarantees to Azure services.',
    lead: 'Storage is not a queue.', visual: 'azure-data', technical: true,
    note: 'Now name products. Azure SQL Basic is sufficient for this bounded pilot: native append-only Ledger events, mutable projections/inbox/outbox and queryable business history share an atomic boundary. There is no CDC dependency; a higher SQL tier would not change worker activation. The API outbox relay sends retained business notifications/filing work through Service Bus Standard. Evidence Blob retains digest-addressed originals; the separate ledger-digests container stores external checkpoints. An hourly audit job with a distinct managed identity can read/verify events and export digests, but cannot write business facts; API/execution cannot write its digest container. Both SQL and Blob use private endpoints. Digest storage is versioned/unlocked to preserve disposable cleanup, not WORM. A seven-day accepted handoff and future actual teardown remain separate lifecycle gates.' },
  { id: 'azure', section: 'Azure implementation', title: 'Map execution guarantees to managed Azure.',
    lead: 'Dispatch view; results return as facts.', visual: 'azure', technical: true,
    note: 'Azure Container Apps hosts the same pinned Python image as API, business consumer and execution worker under separate scoped managed identities. The business manager is logical code reached from commands/results; the API relay starts cases in Durable Task Scheduler and publishes business work through Service Bus. The simplified diagram shows dispatch, not every SQL/Blob connection; the previous data slide supplies those paths. Durable Task Python SDK plus managed Durable Task Scheduler owns inner history, timers and replay. We do not deploy a Durable Functions Function App or Microsoft Agent Framework. Foundry supplies model calls and Document Intelligence supplies OCR inside activities. Business scales 0-1; execution 0-2; API remains 1. Scheduler, Service Bus and AI are authenticated public TLS endpoints, not an all-private network. The mapping is code/configuration, not a live inventory or an automatic production HA guarantee.' },
  { id: 'proof', section: 'The next decision', title: 'Measure the outcome before scaling the promise.',
    lead: 'Customer value, technical quality and operating cost are different evidence.', visual: 'proof',
    note: 'Measure a comparable assisted/manual task including review and rework; same-portfolio counterfactuals; source completeness; failures and recoveries; model/tool accuracy and cost per investigation or imported tonne. Finite synthetic evaluations do not establish production compliance, customer ROI or guaranteed zero penalties. Historical Azure evidence and accepted local builds remain separate.' },
  { id: 'decision', section: 'The next decision', title: 'Solve the obligation. Validate the opportunity.',
    lead: 'A controlled customer pilot, not an unbounded rollout.', visual: 'decision',
    note: 'Agree process owners, the real customer baseline and acceptance measures. Validate data access, regulatory review and actual integrations before rollout. Package the trusted tools, evidence contracts and bounded-agent pattern as reusable IP without claiming that every future use case is already built.' },
].map(scene => Object.freeze({ kind: 'narrative', ...scene })));

const BACKDROPS = {
  opening: ['overview', 'Mediterranean network'],
  economics: ['port-sines', 'Sines / funding and trade'],
  foundation: ['port-ain-sokhna', 'Ain Sokhna / evidence at origin'],
  outcome: ['port-barcelona', 'Barcelona / destination'],
  exception: ['port-odesa', 'Odesa / source context'],
  source: ['port-odesa', 'Odesa / retained evidence'],
  repair: ['port-odesa', 'Odesa / corrected source'],
  reconciliation: ['port-odesa', 'Odesa / import reconciliation'],
  impact: ['port-sines', 'Sines / financial perspective'],
  funding: ['port-sines', 'Sines / accountable funding'],
  declarant: ['port-barcelona', 'Barcelona / declaration'],
  receipt: ['port-barcelona', 'Barcelona / evidence chain'],
  order: ['port-tangier', 'Tangier / sourcing alternatives'],
  investigation: ['port-tangier', 'Tangier / commercial investigation'],
  recommendation: ['port-tangier', 'Tangier / recommendation'],
  mechanisms: ['overview', 'Connected Mediterranean operations'],
  history: ['port-ain-sokhna', 'Ain Sokhna / source history'],
  ledger: ['port-ain-sokhna', 'Ain Sokhna / verifiable history'],
  extension: ['overview', 'One foundation / future capabilities'],
  'agent-runtime': ['port-tangier', 'Tangier / bounded exploration'],
  'paid-io': ['port-tangier', 'Tangier / retained AI outcomes'],
  scaling: ['overview', 'Workload-driven execution'],
  resilience: ['port-barcelona', 'Barcelona / durable progress'],
  'azure-data': ['reverse-network', 'Azure / data and delivery'],
  azure: ['reverse-network', 'Same network / different perspective'],
  proof: ['port-barcelona', 'Barcelona / measurable outcomes'],
  decision: ['overview', 'One foundation / next decision'],
};
export function presentationBackdrop(step, source, anchor) {
  const [view, label] = BACKDROPS[step.id] ?? [];
  if (!view) throw new Error(`No 3D background for ${step.id}`);
  const index = PRESENTATION_SCENES.indexOf(step);
  let pose;
  if (view.startsWith('port-')) {
    const { target, radius } = anchor(view), angle = .35 + (index % 5) * .24, distance = radius * 4.2;
    pose = { target, position: [target[0] + Math.sin(angle) * distance, target[1] + distance * .68, target[2] + Math.cos(angle) * distance], zoom: 1 };
  } else pose = structuredClone(source.cameraConventions.presets[view]);
  return { id: step.id, label, pose };
}

const control = (label, action, disabled = false, className = '') =>
  `<button data-presentation="${action}"${disabled ? ' disabled' : ''} class="${className}">${label}</button>`;
const tiles = entries => `<div class="presentation-tiles">${entries.map(([title, text]) =>
  `<div><strong>${title}</strong><span>${text}</span></div>`).join('')}</div>`;

export function renderPresentationScene(scene) {
  const visuals = {
    opening: () => tiles([['Protect margin', 'Defensible CBAM decisions'], ['Reduce effort', 'Prepare work, surface exceptions'], ['Enable growth', 'Investigate the next order']]),
    economics: () => tiles([['EUR 40m / year', 'Supplied default-exposure scenario'], ['EUR 4-6m potential', 'Conditional eligible-evidence benefit'], ['70% less effort', 'Declaration-effort target']]) +
      '<p class="presentation-qualification">Assignment hypotheses and targets, not achieved savings or ROI.</p>',
    foundation: () => `<div class="presentation-two-uses"><div>Prepare the declaration</div><div>Evaluate a new order</div></div><div class="presentation-shared">Traceable data / controlled calculations / explicit authority</div>`,
    mechanisms: () => renderArchitecture('mechanisms'),
    history: () => renderArchitecture('history'),
    ledger: () => renderArchitecture('ledger'),
    extension: () => renderArchitecture('extension'),
    'agent-runtime': () => renderArchitecture('agent-runtime'),
    'paid-io': () => renderArchitecture('paid-io'),
    scaling: () => renderArchitecture('scaling'),
    resilience: () => renderArchitecture('resilience'),
    'azure-data': () => renderArchitecture('azure-data'),
    azure: () => renderArchitecture('azure'),
    proof: () => tiles([['Customer outcome', 'Effort / exposure / viable orders'], ['Technical evidence', 'Sources / controls / finite evaluations'], ['Operating economics', 'Unit cost / limits / residual risk']]) +
      '<p class="presentation-qualification">Synthetic proof is not customer ROI. Final billing is not established here.</p>',
    decision: () => tiles([['Agree the baseline', 'Process owner and success measures'], ['Validate real use', 'Data / domain review / integrations'], ['Scale what works', 'Reusable evidence and tool contracts']]),
  };
  if (!visuals[scene.visual]) throw new Error(`No presentation visual for ${scene.id}`);
  return `<div class="story-brand">CARBON HARBOR <span class="demo-label">Presentation / synthetic business data</span></div>
    <div class="story-content presentation-content"><div class="eyebrow">${escape(scene.section)}</div>
    <h1 tabindex="-1" id="presentation-heading">${escape(scene.title)}</h1><p class="story-lead">${escape(scene.lead)}</p>
    <div class="presentation-visual">${visuals[scene.visual]()}</div></div>`;
}

const report = (status, label, text, target = null, cue = null) => ({ status, label, text, target, cue });
export function presentationReport(scene, business, state, workspaces) {
  if (scene.kind !== 'live') return report('narrative', 'Story', 'Navigation changes views only.');
  if (!business?.config) return report('unavailable', 'Not demonstrated', 'This build has no connected pilot. No business result is invented.');
  if (!workspaces.includes(scene.workspace)) return report('unavailable', 'Not integrated in this build',
    'The Commercial workspace is being delivered separately. This scene does not claim a working investigation.');
  if (!business.principal || !business.snapshot) return report('unavailable', 'Sign-in required',
    'Use the normal account control. The presentation cannot select an Entra identity or grant permissions.', '[data-action="account"]');
  if (state.mode !== 'work' || state.workspace !== scene.workspace) return report('attention', 'Outside the guided view',
    'Your work context is preserved. Return to this scene to follow its evidence; no action will be repeated.');
  if (business.busy || business.commercial?.busy) return report('pending', 'Waiting for confirmed state',
    'A real action is in progress. Navigation will not repeat it or fabricate completion.');
  if (business.feedback?.kind === 'error') return report('attention', 'Action needs attention', business.feedback.message, '#business-feedback');
  const snapshot = business.snapshot;
  const item = scene.shipment ? snapshot.shipments.find(row => row.shipment.id === scene.shipment) : null;
  if (scene.shipment && !item) return report('unavailable', 'Required import is absent',
    `${scene.shipment} is not in this portfolio. Load an isolated synthetic dataset explicitly; no other shipment is substituted.`);
  if (item && business.item(state)?.shipment.id !== scene.shipment) return report('attention', 'Another import is selected',
    `Return to ${scene.shipment} before inspecting this scene. No evidence is borrowed from another import.`);
  const review = business.declarationReview();
  const recorded = (text, target, cue) => report('recorded', 'Current persisted state', text, target, cue);
  const attention = (text, target, cue) => report('attention', 'Review required', text, target, cue);
  switch (scene.review) {
    case 'outcome': return review.artifact
      ? recorded(`${review.title}. This is retained state, not a new filing.`, '#workspace .declaration-summary')
      : attention('No declaration artifact is retained yet. Follow the evidence journey; do not invent a receipt.', '#workspace [data-business="prepare"]');
    case 'exception': return item.status === 'Ready'
      ? recorded(`${scene.shipment} is already Ready. Inspect its history instead of pretending a new exception is open.`,
        '#inspector [data-business="trace"]', 'Open the retained event history; no new repair is being claimed.')
      : report('observed', 'Exception / pending work', item.exception?.message ?? `${scene.shipment}: ${item.status}. Inspect the source and reconciliation.`,
        '#inspector [data-business="source"]');
    case 'source': return item.document
      ? recorded(`${item.document.name} / input revision ${item.inputRevision ?? 'unknown'}. Extraction is not accredited verification.`,
        '#inspector [data-business="source"]')
      : attention('No retained original exists for this import. Supply authorized synthetic evidence explicitly.', '#business-upload');
    case 'repair':
      if (['EvidenceQueued', 'CalculationQueued'].includes(item.status)) return report('pending', 'Processing the recorded source',
        'Wait for extraction and recalculation read-back. Do not upload again while the previous source is processing.');
      if (item.evidence?.facts?.indirect != null && item.evidence.fields.some(field => field.name === 'indirect' && field.value != null && field.anchor))
        return recorded('The required indirect field is retained with a source anchor. Customs matching and approvals remain separate.',
          '#inspector [data-business="source"]', 'Inspect the corrected source and continue to the separate customs review.');
      return attention('The required indirect field is not confirmed in the extracted evidence. Supply the explicit corrected source, not a guessed value.',
        '#business-upload');
    case 'customs': return item.reconciliation?.status === 'Matched'
      ? recorded('Supplier and customs records are currently matched. Existing corrections remain in the event history.',
        '#inspector [data-business="trace"]', 'Inspect the retained correction; do not introduce another one just for the presentation.')
      : attention(`Customs reconciliation: ${item.reconciliation?.status ?? 'not recorded'}. Resolve the supported discrepancy explicitly.`,
        '#inspector [data-business="customs"]');
    case 'impact': return snapshot.insights
      ? report('observed', 'Current portfolio projection', 'Known costs, missing components and declared sensitivities are read from this portfolio, not the annual business-case hypothesis.', '#workspace .card')
      : attention('No portfolio analysis is retained. An empty chart is not a calculated result.');
    case 'funding':
    case 'declarant': {
      const finance = scene.review === 'funding', role = finance ? 'finance' : 'declarant';
      if (review.stale) return attention('The draft is stale. Review changed inputs and prepare a replacement; both approvals must be obtained again.', '#workspace [data-business="prepare"]');
      if (!review.artifact) return attention('Prepare a reconciled annual draft before reviewing its exact artifact.', '#workspace [data-business="prepare"]');
      if (finance ? review.finance : review.approval) return recorded(
        `${finance ? 'Finance approval' : 'Declarant approval'} is recorded for this exact artifact. It is not a new action in this scene.`,
        `.declaration-step[aria-label="${finance ? 'Finance approval' : 'Declarant approval'}"]`);
      if (!finance && !review.finance) return attention('Separate Finance approval is still required before declarant approval.', '#workspace .declaration-summary');
      if (!business.principal.roles?.includes(`${business.importer}.${role}`)) return attention(
        `The signed-in principal lacks this importer's ${scene.role} role. Use normal authentication; no role is selected by the guide.`,
        '[data-action="account"]', `Continue with legitimate ${scene.role} authority, then review the exact draft.`);
      return report('observed', 'Human decision required', 'The real control enforces current authority and artifact freshness. Navigation does not approve.',
        `#workspace [data-business="${finance ? 'finance' : 'approve'}"]`);
    }
    case 'receipt':
      if (review.stale) return attention('Inputs changed after this artifact. A historical receipt is not approval of the current inputs.', '#workspace .declaration-summary');
      if (review.filed) return recorded(`Simulated receipt ${review.declaration.receipt.id} is retained for this artifact. No real regulator filing occurred.`,
        '#workspace [data-business="export"]');
      if (review.locked) return report('pending', 'Receipt pending / reconcile outcome',
        'Wait for the original request to reconcile. Do not submit again or replace the draft.', '#workspace .declaration-summary');
      if (!review.approval) return attention('Both current approvals are required before requesting mock filing.', '#workspace .declaration-summary');
      if (!business.principal.roles?.includes(`${business.importer}.declarant`)) return attention(
        'Mock filing requires the assigned Declarant role. The presentation cannot grant it.', '[data-action="account"]');
      return report('observed', 'Explicit mock filing required', 'Use the real filing control, then wait for the recorded receipt. Navigation does not file.',
        '#workspace [data-business="file"]', 'File explicitly to the mock registry, then inspect the confirmed receipt.');
    case 'commercial': {
      const commercial = business.commercial?.snapshot;
      if (!commercial) return attention('The commercial read-back has not loaded. Screen availability is not proof of an investigation.');
      if (!commercial.catalog?.order) return report('attention', 'Commercial inputs not loaded',
        'Load an explicit synthetic commercial case in the workspace. No order, offers or investigation are invented by this guide.',
        '#workspace [data-business="commercial-seed"]');
      if (scene.id === 'order') return report('observed', 'Synthetic commercial objective',
        'Review the actual order inputs. Navigation does not seed offers, save an order or start a paid investigation.', '#workspace [data-commercial-field="goal"]');
      if (!commercial.runs.length) return report('observed', 'No investigation retained',
        'Starting a bounded investigation is a separate explicit action. No model call has been made by this guide.',
        '#workspace [data-business="commercial-start"]');
      return report('observed', 'Retained runs / inspect actual proof',
        'Select a retained run and inspect its tool trace, calculations and exact proposal. This guide does not infer run success, current approval or owner acceptance.',
        '#workspace [data-business="commercial-select"]');
    }
    default: throw new Error(`Unknown presentation review ${scene.review}`);
  }
}

export function renderPresentationGuide(scene, result, business) {
  const identity = business?.config?.mode === 'local'
    ? 'Local synthetic demo / fictional personas'
    : business?.config?.mode === 'azure' ? 'Azure connection / Entra-assigned permissions' : 'No connected backend';
  return `<div class="presentation-guide-copy"><div class="eyebrow">${escape(scene.section)}${scene.role ? ` / ${escape(scene.role)} perspective` : ''}</div>
    <h1 tabindex="-1" id="presentation-heading">${escape(scene.title)}</h1>
    <p id="presentation-cue">${escape(result.cue ?? scene.cue)}</p>
    ${scene.id === 'repair' && business?.config?.mode === 'local' && result.status !== 'recorded'
      ? '<a class="presentation-fixture" href="./demo/SHP-034-clean.xlsx" download>Get corrected synthetic XLSX</a>' : ''}</div>
    <div class="presentation-guide-status" data-status="${result.status}"><strong>${escape(result.label)}</strong>
    <p role="status">${escape(result.text)}</p><small>${escape(identity)} / synthetic business data</small>
    <div class="presentation-guide-actions">${control('Show next action', 'focus', !result.target)}
    ${result.label === 'Outside the guided view' || result.label === 'Another import is selected' ? control('Return to guided view', 'return') : ''}</div></div>`;
}

export function renderPresentationControls(session, result, busy = false, motion = {}) {
  const scene = session.scene, index = PRESENTATION_SCENES.indexOf(scene);
  const skip = scene.kind === 'live' && ['unavailable', 'attention', 'pending'].includes(result.status);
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
