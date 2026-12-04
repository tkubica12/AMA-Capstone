import { escape } from './views.mjs';

const node = (id, x, y, width, title, kind = 'component') =>
  ({ id, x, y, width, height: 86, title, detail: '', kind });
const edge = (from, to, points, label, x, y, dashed = false) =>
  ({ from, to, points, label, x, y, dashed });

export const PRESENTATION_ARCHITECTURE = {
  'two-patterns': {
    title: 'Two agent patterns separated by a read-only trust boundary',
    description: 'Carbon Harbor combines accountable users, bounded AI, deterministic tools and append-only SQL Ledger inside one formal boundary. Autonomous Teams digital workers (@Barnacle and @Albatross) read scoped snapshots through a read-only API.',
    width: 1240, height: 370,
    hideCaption: true,
    hideBenefits: true,
    groups: [
      { x: 12, y: 8, width: 690, height: 350, label: 'CARBON HARBOR · FORMAL AI PLATFORM' },
      { x: 760, y: 8, width: 468, height: 350, label: 'TEAMS · DIGITAL WORKERS' },
    ],
    nodes: [
      node('users', 42, 56, 260, 'Users & approvals'),
      node('ai', 42, 224, 260, 'Bounded AI & tools', 'model'),
      node('ledger', 392, 56, 280, 'SQL Ledger', 'store'),
      node('api', 392, 224, 280, 'Read-only API'),
      node('barnacle', 918, 56, 280, '@Barnacle', 'model'),
      node('albatross', 918, 224, 280, '@Albatross', 'model'),
    ],
    edges: [
      edge('users', 'ledger', [[302, 99], [392, 99]], 'sign', 347, 84),
      edge('ai', 'ledger', [[172, 224], [172, 178], [480, 178], [480, 142]], 'extract & calc', 310, 166),
      edge('ledger', 'api', [[532, 142], [532, 224]], 'read', 572, 190),
      edge('barnacle', 'api', [[918, 99], [730, 99], [730, 248], [672, 248]], 'compliance', 824, 84),
      edge('albatross', 'api', [[918, 282], [672, 282]], 'growth', 824, 310),
    ],
    benefits: [
      ['Formal core', 'Users, AI & SQL Ledger.'],
      ['Teams coworkers', '@Barnacle & @Albatross.'],
      ['Trust boundary', 'Read-only API.'],
    ],
    boundary: 'Workers never write ledger state.',
    sources: ['apps/cbam-backend/carbon_harbor/auth.py', 'apps/cbam-backend/carbon_harbor/api.py'],
  },
  mechanisms: {
    title: 'Two lifecycles: business event sourcing vs. AI step orchestration',
    description: 'The outer business process owns facts, revisions, and human approvals over days or months. It requests a bounded AI execution whose inner history records resumable model and tool steps independently.',
    width: 1240, height: 360,
    hideCaption: true,
    groups: [
      { x: 12, y: 8, width: 1216, height: 142, label: 'OUTER · BUSINESS EVENT SOURCING (DAYS TO MONTHS)' },
      { x: 12, y: 202, width: 1216, height: 142, label: 'INNER · AI STEP ORCHESTRATION (SECONDS TO MINUTES)' },
    ],
    nodes: [
      node('manager', 130, 48, 330, 'Business process'),
      node('facts', 820, 48, 280, 'Business facts', 'store'),
      node('runner', 130, 242, 330, 'AI orchestration', 'model'),
      node('results', 820, 242, 280, 'Step history', 'store'),
    ],
    edges: [
      edge('manager', 'facts', [[460, 91], [820, 91]], 'record', 640, 76),
      edge('manager', 'runner', [[225, 134], [225, 242]], 'request', 176, 192),
      edge('runner', 'manager', [[365, 242], [365, 134]], 'return result', 445, 192),
      edge('runner', 'results', [[460, 285], [820, 285]], 'checkpoint', 640, 270),
    ],
    benefits: [
      ['Business facts', 'Long-lived audit & approvals.'],
      ['AI orchestration', 'Resumable model/tool steps.'],
      ['Decoupled lifecycles', 'Workers never own routing.'],
    ],
    boundary: 'Execution history is not the business archive.',
    sources: ['apps/cbam-backend/carbon_harbor/process.py', 'apps/cbam-backend/carbon_harbor/workflows.py'],
  },
  ledger: {
    title: 'Event-sourced append-only ledger with verifiable digests',
    description: 'One transaction appends a database-enforced append-only business event, folds the read model, and writes outgoing work intent. Rebuilding reads events without calling AI. Independent digest checkpoints detect tampering.',
    width: 1240, height: 350,
    hideCaption: true,
    nodes: [
      node('command', 12, 126, 220, 'Command'),
      node('events', 320, 126, 250, 'Append-only ledger', 'store'),
      node('state', 960, 28, 260, 'Read model', 'store'),
      node('outbox', 960, 136, 260, 'Outbox / Queue', 'queue'),
      node('audit', 960, 244, 260, 'Digest audit', 'store'),
    ],
    edges: [
      edge('command', 'events', [[232, 169], [320, 169]], 'append', 276, 152),
      edge('events', 'state', [[570, 146], [760, 146], [760, 71], [960, 71]], 'fold', 845, 56),
      edge('events', 'outbox', [[570, 179], [960, 179]], 'intent', 845, 165),
      edge('events', 'audit', [[570, 200], [760, 200], [760, 287], [960, 287]], 'hash check', 845, 272),
      edge('events', 'state', [[445, 126], [445, 18], [1090, 18], [1090, 28]], 'rebuild only', 740, 14, true),
    ],
    benefits: [
      ['One transaction', 'Event, view and outbox.'],
      ['Tamper-evident', 'Rejects rewrites; digest verified.'],
      ['Extensible later', 'Observers subscribe cleanly.'],
    ],
    boundary: 'Hashes, not signatures. Demo anchor is unlocked.',
    sources: ['apps/cbam-backend/carbon_harbor/store.py', 'apps/cbam-backend/carbon_harbor/ledger.py', 'docs/cbam/adr/0006-append-only-ledger-and-external-digests.md'],
    reference: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing',
  },
  'agent-runtime': {
    title: 'Durable AI execution with paid-I/O guard and elastic scale',
    description: 'Deterministic orchestration schedules model and tool activities on disposable workers that scale to zero. Replay reuses saved results. A claim record precedes every paid call so crashes stop as unknown instead of blindly retrying.',
    width: 1240, height: 340,
    hideCaption: true,
    nodes: [
      node('runner', 12, 120, 250, 'Orchestration'),
      node('claim', 350, 32, 240, 'Paid-call claim', 'store'),
      node('model', 680, 32, 240, 'Model / Tools', 'model'),
      node('results', 980, 120, 248, 'Saved results', 'store'),
      node('unknown', 680, 214, 240, 'Unknown stop'),
    ],
    edges: [
      edge('runner', 'claim', [[262, 144], [308, 144], [308, 75], [350, 75]], 'schedule', 300, 56),
      edge('claim', 'model', [[590, 75], [680, 75]], 'POST', 635, 60),
      edge('model', 'results', [[920, 75], [1104, 75], [1104, 120]], 'retain', 1010, 60),
      edge('model', 'unknown', [[800, 118], [800, 214]], 'crash gap', 862, 168),
      edge('results', 'runner', [[1104, 206], [1104, 320], [137, 320], [137, 206]], 'replay / scale 0', 480, 304, true),
    ],
    benefits: [
      ['Durable replay', 'Reuse completed AI.'],
      ['Crash-safe I/O', 'Unknown stops; known 429 retries.'],
      ['Elastic workers', 'Scale to zero idle.'],
    ],
    boundary: 'Not exactly-once; single-region pilot.',
    sources: ['apps/cbam-backend/carbon_harbor/workflows.py', 'apps/cbam-backend/carbon_harbor/activities.py', 'apps/cbam-backend/carbon_harbor/store.py'],
  },
  azure: {
    title: 'End-to-end Azure services in Sweden Central',
    description: 'Container Apps runs the API, business consumer and AI workers at scale-to-zero, backed by private Azure SQL Ledger, private Blob storage, Service Bus, Durable Task Scheduler, Foundry gpt-6-luna, Document Intelligence, OpenTelemetry to App Insights, and Hermes Sandboxes in Teams.',
    width: 1240, height: 350,
    nodes: [
      node('api', 12, 34, 260, 'Container Apps'),
      node('sql', 470, 34, 270, 'Azure SQL Ledger', 'store'),
      node('storage', 960, 34, 268, 'Service Bus / Blob', 'queue'),
      node('scheduler', 12, 214, 260, 'Durable Scheduler', 'queue'),
      node('ai', 470, 214, 270, 'Foundry & OCR', 'model'),
      node('teams', 960, 214, 268, 'Hermes / Teams', 'model'),
    ],
    edges: [
      edge('api', 'sql', [[272, 77], [470, 77]], 'ACID ledger', 371, 62),
      edge('sql', 'storage', [[740, 77], [960, 77]], 'outbox / digests', 850, 62),
      edge('api', 'scheduler', [[142, 120], [142, 214]], 'start', 180, 170),
      edge('scheduler', 'ai', [[272, 257], [470, 257]], 'activities', 371, 242),
      edge('teams', 'api', [[960, 238], [840, 238], [840, 158], [220, 158], [220, 120]], 'read-only MCP', 560, 144, true),
    ],
    benefits: [
      ['Scale to zero', 'Idle compute stops.'],
      ['Private data', 'Private SQL & Blob.'],
      ['Sweden Central', 'Live pilot + Teams.'],
    ],
    boundary: 'API: 0-1. Business: 0-1. Execution: 0-2.',
    sources: ['infra/cbam/apps.tf', 'infra/cbam/durable.tf', 'infra/cbam/ledger.tf', 'apps/cbam-backend/carbon_harbor/telemetry.py'],
  },
  'hermes-arch': {
    title: 'Hermes Digital Worker architecture on Azure',
    description: 'Each digital worker runs as an Entra Agent User in Microsoft Teams via Agent 365, backed by an isolated ACA Sandbox MicroVM with memory hibernate, Foundry models, persistent skills, governed learning diffs, and a private read-only MCP Sandbox to Carbon Harbor.',
    width: 1240, height: 350,
    hideCaption: true,
    nodes: [
      node('teams', 12, 34, 260, 'Teams & Agent 365'),
      node('sandbox', 450, 34, 300, 'ACA Sandbox MicroVM', 'model'),
      node('foundry', 940, 34, 288, 'Foundry & Skills', 'model'),
      node('mcp', 12, 214, 260, 'Private MCP Sandbox'),
      node('harbor', 450, 214, 300, 'Carbon Harbor API', 'store'),
      node('learn', 940, 214, 288, 'Governed Learning PR', 'store'),
    ],
    edges: [
      edge('teams', 'sandbox', [[272, 77], [450, 77]], 'Agent User', 361, 62),
      edge('sandbox', 'foundry', [[750, 77], [940, 77]], 'reason & tools', 845, 62),
      edge('sandbox', 'mcp', [[530, 120], [530, 166], [142, 166], [142, 214]], 'loopback MCP', 330, 152),
      edge('mcp', 'harbor', [[272, 257], [450, 257]], 'GET only', 361, 242),
      edge('foundry', 'learn', [[1084, 120], [1084, 214]], 'signed diff', 1148, 170, true),
    ],
    benefits: [
      ['Memory hibernate', 'Idle suspends; ~1-2s wake.'],
      ['Entra identity', 'Isolated Agent User RBAC.'],
      ['Governed learning', 'Visible diffs & signed PRs.'],
    ],
    boundary: 'Read-only MCP; POST returns 403.',
    sources: ['apps/digital-workers/carbon-harbor-mcp/README.md', 'docs/cbam/adr/0007-digital-workers-read-only-boundary.md'],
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
    ${graph.hideCaption ? '' : `<figcaption>${escape(graph.boundary)}</figcaption>`}</figure>
    ${graph.hideBenefits ? '' : `<div class="architecture-benefits">${graph.benefits.map(([title, detail]) => `<div><strong>${escape(title)}</strong><span>${escape(detail)}</span></div>`).join('')}</div>`}`;
}
