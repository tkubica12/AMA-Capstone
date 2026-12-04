import { escape } from './views.mjs';

const node = (id, x, y, width, title, kind = 'component') =>
  ({ id, x, y, width, height: 86, title, detail: '', kind });
const edge = (from, to, points, label, x, y, dashed = false) =>
  ({ from, to, points, label, x, y, dashed });

export const PRESENTATION_ARCHITECTURE = {
  mechanisms: {
    title: 'Two lifecycles, two histories',
    description: 'The business process owns decisions and business facts over days or months. It requests a bounded case and accepts its result. The case executor records individual step results in a separate execution history.',
    width: 1240, height: 360,
    groups: [
      { x: 12, y: 8, width: 1216, height: 142, label: 'BUSINESS' },
      { x: 12, y: 202, width: 1216, height: 142, label: 'EXECUTION' },
    ],
    nodes: [
      node('manager', 130, 48, 330, 'Business process'),
      node('facts', 820, 48, 280, 'Business facts', 'store'),
      node('runner', 130, 242, 330, 'Case execution'),
      node('results', 820, 242, 280, 'Step results', 'store'),
    ],
    edges: [
      edge('manager', 'facts', [[460, 91], [820, 91]], 'record', 640, 78),
      edge('manager', 'runner', [[225, 134], [225, 242]], 'request', 182, 192),
      edge('runner', 'manager', [[365, 242], [365, 134]], 'accept result', 436, 192),
      edge('runner', 'results', [[460, 285], [820, 285]], 'record', 640, 272),
    ],
    benefits: [
      ['Business', 'Days to months.'],
      ['AI execution', 'Resumable steps.'],
      ['Human authority', 'Enforced approvals.'],
    ],
    boundary: 'Execution history is not the business archive.',
    sources: ['apps/cbam-backend/carbon_harbor/process.py', 'apps/cbam-backend/carbon_harbor/workflows.py'],
  },
  history: {
    title: 'Facts drive views and recorded work',
    description: 'A validated command appends a business event, folds a read projection and records the next work intent in one transaction. Rebuilding the projection reads events; it neither schedules a new case nor repeats an external effect.',
    width: 1240, height: 340,
    nodes: [
      node('command', 12, 132, 240, 'Command'),
      node('events', 342, 132, 240, 'Event history', 'store'),
      node('state', 982, 60, 240, 'Read model', 'store'),
      node('outbox', 982, 238, 240, 'Next work', 'queue'),
    ],
    edges: [
      edge('command', 'events', [[252, 175], [342, 175]], 'append', 297, 162),
      edge('events', 'state', [[582, 160], [770, 160], [770, 103], [982, 103]], 'write', 876, 90),
      edge('events', 'outbox', [[582, 190], [770, 190], [770, 281], [982, 281]], 'outbox', 876, 268),
      edge('events', 'state', [[462, 132], [462, 48], [1102, 48], [1102, 60]], 'rebuild only', 750, 35, true),
    ],
    benefits: [
      ['Audit decisions', 'Sources and approvals.'],
      ['Recover views', 'No model calls.'],
      ['Correct explicitly', 'Append compensating events.'],
    ],
    boundary: 'One transaction: event, projection and next intent.',
    sources: ['apps/cbam-backend/carbon_harbor/store.py: write / rebuild', 'apps/cbam-backend/carbon_harbor/process.py: accept / request'],
    reference: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing',
  },
  ledger: {
    title: 'Append-only facts and externally verifiable hashes',
    description: 'The database rejects business-event rewrites. Chained hashes commit to that history; independently retained digest checkpoints detect later alteration. The auditor verifies older checkpoints before exporting and checking the next one. Demo Blob storage is versioned but unlocked.',
    width: 1240, height: 300,
    nodes: [
      node('events', 12, 106, 245, 'Business events', 'store'),
      node('chain', 342, 106, 245, 'Hash chain', 'store'),
      node('digest', 982, 22, 245, 'External digest', 'store'),
      node('verification', 982, 194, 245, 'Verification'),
    ],
    edges: [
      edge('events', 'chain', [[257, 149], [342, 149]], 'commit', 298, 136),
      edge('chain', 'digest', [[587, 132], [775, 132], [775, 65], [982, 65]], 'export', 876, 52),
      edge('digest', 'verification', [[1104, 108], [1104, 194]], 'check', 1147, 157),
      edge('chain', 'verification', [[587, 166], [775, 166], [775, 237], [982, 237]], '', 0, 0),
    ],
    benefits: [
      ['Reject rewrites', 'Database enforced.'],
      ['Tamper test', 'Altered digest rejected.'],
      ['Preserve corrections', 'Append new facts.'],
    ],
    boundary: 'Hashes, not signatures. Demo anchor is unlocked.',
    sources: ['apps/cbam-backend/carbon_harbor/store.py: initialize', 'apps/cbam-backend/carbon_harbor/ledger.py', 'docs/cbam/adr/0006-append-only-ledger-and-external-digests.md'],
  },
  extension: {
    title: 'An orchestrated core with independent future observers',
    description: 'The central business manager selects case work and accepts results. Recorded facts can later feed independent observers through a semantic event feed. That observer fan-out is proposed, not deployed, and must not compete for commands on the current business work queue.',
    width: 1240, height: 300,
    nodes: [
      node('manager', 12, 106, 280, 'Business manager'),
      node('case', 502, 22, 250, 'Case'),
      node('facts', 502, 194, 250, 'Business facts', 'store'),
      node('observer', 982, 194, 245, 'Future observer'),
    ],
    edges: [
      edge('manager', 'case', [[292, 124], [380, 124], [380, 65], [502, 65]], 'request', 440, 52),
      edge('case', 'manager', [[627, 108], [627, 155], [292, 155]], 'accept result', 440, 143),
      edge('manager', 'facts', [[152, 192], [152, 237], [502, 237]], 'append', 334, 224),
      edge('facts', 'observer', [[752, 237], [982, 237]], 'proposed feed', 864, 224, true),
    ],
    benefits: [
      ['Orchestration', 'Explicit next steps.'],
      ['Choreography later', 'Independent observers.'],
      ['Reusable contracts', 'Versioned facts.'],
    ],
    boundary: 'Observer fan-out is proposed, not deployed.',
    sources: ['apps/cbam-backend/carbon_harbor/process.py', 'docs/cbam/adr/0002-sql-outbox-and-service-bus.md'],
  },
  'agent-runtime': {
    title: 'Recorded activities make deterministic replay possible',
    description: 'Deterministic Python orchestration schedules model and tool activities. On replay the managed history supplies completed activity results instead of repeating model inference. Only new or unfinished activities execute; activity execution is at-least-once, not exactly-once.',
    width: 1240, height: 300,
    nodes: [
      node('runner', 12, 106, 280, 'Orchestration'),
      node('model', 502, 22, 250, 'Model activity', 'model'),
      node('tools', 502, 194, 250, 'Tool activity'),
      node('results', 982, 106, 245, 'Recorded results', 'store'),
    ],
    edges: [
      edge('runner', 'model', [[292, 128], [380, 128], [380, 65], [502, 65]], 'schedule', 436, 52),
      edge('runner', 'tools', [[292, 172], [380, 172], [380, 237], [502, 237]], '', 0, 0),
      edge('model', 'results', [[752, 65], [880, 65], [880, 128], [982, 128]], 'retain', 816, 52),
      edge('tools', 'results', [[752, 237], [880, 237], [880, 172], [982, 172]], '', 0, 0),
      edge('results', 'runner', [[1104, 192], [1104, 290], [152, 290], [152, 192]], 'replay', 350, 278, true),
    ],
    benefits: [
      ['Resume progress', 'Completed steps reused.'],
      ['Store outcomes', 'Model results retained.'],
      ['Wait durably', 'Recorded timers.'],
    ],
    boundary: 'Replay is not exactly-once execution.',
    sources: ['apps/cbam-backend/carbon_harbor/workflows.py', 'apps/cbam-backend/carbon_harbor/activities.py', 'docs/cbam/adr/0003-python-durable-execution.md'],
  },
  'paid-io': {
    title: 'The crash gap needs an explicit unknown outcome',
    description: 'Commit a stable paid request claim before the provider call, retain its raw response before interpretation, and reuse completed responses. A crash between the external effect and local response retention is unknown; never blindly issue the POST again. Only a known HTTP 429 rejection permits bounded automatic retry.',
    width: 1240, height: 300,
    nodes: [
      node('claim', 12, 22, 280, 'Claim request', 'store'),
      node('provider', 502, 22, 250, 'Provider call', 'model'),
      node('response', 982, 22, 245, 'Saved response', 'store'),
      node('unknown', 502, 194, 250, 'Unknown outcome'),
    ],
    edges: [
      edge('claim', 'provider', [[292, 65], [502, 65]], 'POST', 395, 52),
      edge('provider', 'response', [[752, 65], [982, 65]], 'retain', 864, 52),
      edge('provider', 'unknown', [[627, 108], [627, 194]], 'crash gap', 691, 156),
    ],
    benefits: [
      ['Known response', 'Reuse it.'],
      ['Unknown outcome', 'Stop and reconcile.'],
      ['Known 429 rejection', 'Bounded retry.'],
    ],
    boundary: 'No exactly-once provider guarantee.',
    sources: ['apps/cbam-backend/carbon_harbor/store.py: claim', 'apps/cbam-backend/carbon_harbor/activities.py', 'docs/cbam/adr/0004-paid-io-and-human-authority.md'],
  },
  scaling: {
    title: 'The platform observes work even without workers',
    description: 'A managed scaler observes the external backlog while the worker pool has zero replicas. It starts replicas for pending work and removes idle replicas after cooldown. This reduces worker compute, not all environment charges, and introduces cold-start latency.',
    width: 1240, height: 300,
    nodes: [
      node('backlog', 12, 22, 280, 'Backlog', 'queue'),
      node('scaler', 502, 22, 250, 'Platform scaler'),
      node('workers', 982, 22, 245, 'Workers'),
      node('zero', 982, 194, 245, 'Zero replicas'),
    ],
    edges: [
      edge('backlog', 'scaler', [[292, 65], [502, 65]], 'observe', 395, 52),
      edge('scaler', 'workers', [[752, 65], [982, 65]], 'wake', 864, 52),
      edge('workers', 'zero', [[1104, 108], [1104, 194]], 'idle', 1147, 156),
    ],
    benefits: [
      ['Save compute', 'Workers stop.'],
      ['Absorb demand', 'Bounded capacity.'],
      ['Resume automatically', 'Cold-start latency.'],
    ],
    boundary: 'API, storage and managed services still cost money.',
    sources: ['infra/cbam/apps.tf: scale', 'infra/cbam/durable.tf', 'docs/cbam/verification.md: worker lifecycle'],
    reference: 'https://learn.microsoft.com/en-us/azure/durable-task/sdks/durable-task-scheduler-auto-scaling',
  },
  resilience: {
    title: 'Disposable workers do not own durable progress',
    description: 'Committed intent, inbox identities and saved execution results live outside the worker. Platform restart and durable replay can resume that progress while current-revision and human-approval checks remain enforced. This single-region pilot is not a multi-region or production availability guarantee.',
    width: 1240, height: 300,
    nodes: [
      node('intent', 12, 22, 280, 'Committed intent', 'store'),
      node('restart', 502, 22, 250, 'Worker restart'),
      node('resume', 982, 22, 245, 'Resume'),
      node('results', 502, 194, 250, 'Saved results', 'store'),
    ],
    edges: [
      edge('intent', 'restart', [[292, 65], [502, 65]], 'recover', 395, 52),
      edge('restart', 'resume', [[752, 65], [982, 65]], 'continue', 864, 52),
      edge('results', 'resume', [[752, 237], [1104, 237], [1104, 108]], 'reuse', 864, 224),
    ],
    benefits: [
      ['Retain intent', 'Outbox and inbox.'],
      ['Contain duplicates', 'Stable identities.'],
      ['Protect authority', 'Recheck current revisions.'],
    ],
    boundary: 'Single-region pilot; not multi-region disaster recovery.',
    sources: ['apps/cbam-backend/carbon_harbor/runtime.py', 'apps/cbam-backend/carbon_harbor/process.py', 'docs/cbam/verification.md'],
  },
  'azure-data': {
    title: 'Azure data services implement the business guarantees',
    description: 'Azure SQL Basic stores native append-only ledger events with mutable projections and outbox. The API relay publishes business work to Service Bus. Private versioned Blob containers separate original evidence and external digest checkpoints; a separate audit identity verifies and exports them hourly.',
    width: 1240, height: 340,
    nodes: [
      node('sql', 12, 22, 280, 'Azure SQL', 'store'),
      node('bus', 502, 22, 250, 'Service Bus', 'queue'),
      node('evidence', 982, 22, 245, 'Evidence Blob', 'store'),
      node('audit', 12, 194, 280, 'Audit job'),
      node('digests', 502, 194, 250, 'Digest Blob', 'store'),
    ],
    edges: [
      edge('sql', 'bus', [[292, 65], [502, 65]], 'outbox relay', 395, 52),
      edge('sql', 'evidence', [[292, 90], [395, 90], [395, 150], [1104, 150], [1104, 108]], 'source reference', 650, 137),
      edge('audit', 'sql', [[152, 194], [152, 108]], 'verify', 203, 156),
      edge('audit', 'digests', [[292, 237], [502, 237]], 'export', 395, 224),
      edge('digests', 'audit', [[627, 280], [627, 324], [152, 324], [152, 280]], 'read prior', 395, 311),
    ],
    benefits: [
      ['SQL Ledger', 'Append-only events.'],
      ['Service Bus', 'Durable delivery.'],
      ['Blob', 'Versioned evidence.'],
    ],
    boundary: 'Private, unlocked storage.',
    sources: ['infra/cbam/main.tf', 'infra/cbam/ledger.tf', 'apps/cbam-backend/carbon_harbor/ledger.py'],
  },
  azure: {
    title: 'Managed Azure services own dispatch and replay',
    description: 'The same Python image runs as an always-available API, a business worker and an AI execution worker. The API relay starts Durable cases and publishes retained business notifications through Service Bus. Container Apps platform scalers wake business and execution workers independently. Model/OCR activities call Foundry and Document Intelligence.',
    width: 1240, height: 300,
    nodes: [
      node('api', 12, 22, 280, 'API'),
      node('business', 12, 194, 280, 'Business worker'),
      node('scheduler', 982, 22, 245, 'Durable Scheduler', 'queue'),
      node('execution', 982, 194, 245, 'AI worker'),
    ],
    edges: [
      edge('api', 'scheduler', [[292, 65], [982, 65]], 'start', 635, 52),
      edge('scheduler', 'execution', [[1104, 108], [1104, 194]], 'dispatch', 1167, 156),
      edge('api', 'business', [[152, 108], [152, 194]], 'Service Bus', 232, 156),
    ],
    benefits: [
      ['Container Apps', 'Disposable compute.'],
      ['Durable Task', 'Managed replay.'],
      ['Foundry / OCR', 'Bounded activities.'],
    ],
    boundary: 'API: 0-1. Business: 0-1. Execution: 0-2.',
    sources: ['infra/cbam/apps.tf', 'infra/cbam/durable.tf', 'apps/cbam-backend/carbon_harbor/runtime.py'],
  },
  'two-patterns': {
    title: 'Two agent patterns separated by a read-only trust boundary',
    description: 'Carbon Harbor owns regulated state, deterministic arithmetic and hash-bound approvals in SQL Ledger. Autonomous Teams digital workers (Barnacle for compliance coordination, Albatross for exploratory growth) read scoped snapshots through read-only MCP profiles and never mutate ledger state.',
    width: 1240, height: 360,
    groups: [
      { x: 12, y: 8, width: 610, height: 336, label: 'CARBON HARBOR' },
      { x: 678, y: 8, width: 550, height: 336, label: 'TEAMS WORKERS' },
    ],
    nodes: [
      node('ledger', 46, 134, 240, 'SQL Ledger', 'store'),
      node('api', 350, 134, 240, 'Read-only API'),
      node('barnacle', 910, 56, 280, 'Barnacle', 'model'),
      node('albatross', 910, 220, 280, 'Albatross', 'model'),
    ],
    edges: [
      edge('ledger', 'api', [[286, 177], [350, 177]], '', 0, 0),
      edge('barnacle', 'api', [[910, 99], [730, 99], [730, 158], [590, 158]], 'compliance', 750, 86),
      edge('albatross', 'api', [[910, 263], [730, 263], [730, 196], [590, 196]], 'growth', 750, 250),
      edge('api', 'ledger', [[350, 206], [286, 206]], 'no writes', 318, 240, true),
    ],
    benefits: [
      ['Compliance', 'Barnacle chases gaps.'],
      ['Growth', 'Albatross explores.'],
      ['Boundary', 'GET only.'],
    ],
    boundary: 'Workers never write ledger state.',
    sources: ['apps/cbam-backend/carbon_harbor/auth.py', 'apps/cbam-backend/carbon_harbor/api.py'],
  },
};

export function renderArchitectureSvg(id) {
  const graph = PRESENTATION_ARCHITECTURE[id];
  if (!graph) throw new Error(`Unknown architecture diagram ${id}`);
  const marker = `architecture-arrow-${id}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${graph.width} ${graph.height}" role="img" aria-labelledby="architecture-title-${id} architecture-desc-${id}" class="architecture-svg">
    <title id="architecture-title-${id}">${escape(graph.title)}</title><desc id="architecture-desc-${id}">${escape(graph.description)}</desc>
    <defs><marker id="${marker}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#55b8f0"/></marker></defs>
    <g font-family="Segoe UI, Arial, sans-serif">
    ${(graph.groups ?? []).map(group => `<rect x="${group.x}" y="${group.y}" width="${group.width}" height="${group.height}" rx="10" fill="#113247" fill-opacity=".72" stroke="#aec6d3" stroke-dasharray="6 5"/><text x="${group.x + 15}" y="${group.y + 23}" fill="#aec6d3" font-size="15">${escape(group.label)}</text>`).join('')}
    ${graph.edges.map(item => `<g data-architecture-edge="${item.from}:${item.to}"><polyline points="${item.points.map(point => point.join(',')).join(' ')}" fill="none" stroke="#55b8f0" stroke-width="2" ${item.dashed ? 'stroke-dasharray="6 5"' : ''} marker-end="url(#${marker})"/>${item.label ? `<text x="${item.x}" y="${item.y}" text-anchor="middle" font-size="20" fill="#d1e6f0" stroke="#061b2a" stroke-width="5" paint-order="stroke">${escape(item.label)}</text>` : ''}</g>`).join('')}
    ${graph.nodes.map(item => {
      const title = item.title.split(' ').reduce((lines, word) => {
        if (lines.at(-1) && lines.at(-1).length + word.length + 1 <= Math.floor((item.width - 32) / 12.8))
          lines[lines.length - 1] += ` ${word}`;
        else lines.push(word);
        return lines;
      }, []);
      const top = item.y + (item.height - title.length * 28) / 2 + 22;
      return `<g data-architecture-node="${item.id}"><rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="${item.kind === 'store' ? 16 : 6}" fill="#08283a" fill-opacity=".97" stroke="${item.kind === 'model' ? '#d99858' : '#54849b'}" stroke-width="1.5"/><path d="M${item.x + 12},${item.y + 1} H${item.x + item.width - 12}" stroke="${item.kind === 'model' ? '#d99858' : '#55b8f0'}" stroke-width="3"/>${title.map((text, index) =>
        `<text x="${item.x + item.width / 2}" y="${top + index * 28}" text-anchor="middle" fill="#e5f1f5" font-size="24" font-weight="600">${escape(text)}</text>`).join('')}</g>`;
    }).join('')}
    </g></svg>`;
}

export function renderArchitecture(id) {
  const graph = PRESENTATION_ARCHITECTURE[id];
  return `<figure class="presentation-architecture" data-architecture="${id}"><span class="architecture-pan-hint" aria-hidden="true">&harr;</span><div class="architecture-scroll" tabindex="0" aria-label="${escape(graph.title)} / scroll horizontally to inspect">${renderArchitectureSvg(id)}</div>
    <figcaption>${escape(graph.boundary)}</figcaption></figure>
    <div class="architecture-benefits">${graph.benefits.map(([title, detail]) => `<div><strong>${escape(title)}</strong><span>${escape(detail)}</span></div>`).join('')}</div>`;
}
