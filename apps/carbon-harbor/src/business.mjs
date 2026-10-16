import { escape } from './views.mjs';

const button = (title, action, id = '') => `<button data-business="${action}" data-business-id="${escape(id)}">${title}</button>`;
const amount = value => value == null ? 'Unknown' : `EUR ${Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const facts = pairs => `<dl>${pairs.map(([key, value]) => `<div class="fact"><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>`;
const table = (caption, headings, rows) => `<div class="table-wrap"><table><caption>${escape(caption)}</caption><thead><tr>${headings.map(label => `<th>${escape(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const card = (title, body) => `<section class="card"><h2>${escape(title)}</h2>${body}</section>`;
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export class Business {
  constructor({ render, notify, detail, state, select }) {
    Object.assign(this, { render, notify, detail, state, select, importer: 'importer-a', selected: null, snapshot: null, token: null, principal: null, busy: false });
    this.onClick = event => {
      const control = event.target.closest('[data-business]');
      if (!control || control.disabled) return;
      this.command(control.dataset.business, control.dataset.businessId).catch(error => this.fail(error));
    };
  }
  async request(route, value = undefined, raw = false) {
    const response = await fetch(`/api${route}${route.includes('?') ? '&' : '?'}importer=${this.importer}`, {
      method: value === undefined ? 'GET' : 'POST',
      headers: { ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}), ...(value === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: value === undefined ? undefined : JSON.stringify(value),
    });
    if (!response.ok) {
      const error = await response.json();
      if (response.status === 401) { this.token = null; this.principal = null; this.snapshot = null; this.identity = null; sessionStorage.removeItem('cbam-session'); }
      throw new Error(`${error.code}: ${error.message}`);
    }
    return raw ? response.blob() : response.json();
  }
  fail(error) { this.error = error.message; this.notify(error.message); this.render(); }
  async init() {
    this.config = await this.request('/config');
    if (this.config.mode === 'local') await this.localRole('operator');
    else {
      const params = new URLSearchParams(location.search);
      if (params.has('error')) throw new Error(`Entra sign-in failed: ${params.get('error')}. No session was created.`);
      if (params.has('code')) {
        const pending = JSON.parse(sessionStorage.getItem('cbam-pkce') ?? 'null');
        if (!pending || params.get('state') !== pending.state || Date.now() - pending.created > 600000) throw new Error('OAuth state is missing, expired or mismatched.');
        const response = await fetch(`https://login.microsoftonline.com/${this.config.tenantId}/oauth2/v2.0/token`, {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: this.config.clientId, grant_type: 'authorization_code', code: params.get('code'),
            redirect_uri: `${location.origin}/`, code_verifier: pending.verifier, scope: `api://${this.config.clientId}/access_as_user` }),
        });
        const result = await response.json();
        if (!response.ok || !result.access_token) throw new Error(`Entra token exchange failed: ${result.error ?? response.status}`);
        this.token = result.access_token;
        sessionStorage.setItem('cbam-session', JSON.stringify({ token: this.token, clientId: this.config.clientId }));
        sessionStorage.removeItem('cbam-pkce'); history.replaceState(null, '', '/');
      } else {
        const stored = JSON.parse(sessionStorage.getItem('cbam-session') ?? 'null');
        if (stored?.clientId === this.config.clientId) this.token = stored.token;
      }
      if (this.token) { this.principal = await this.request('/me'); await this.refresh(); }
    }
    document.getElementById('app').addEventListener('click', this.onClick);
    this.timer = setInterval(() => { if (this.token && !this.busy) this.refresh().catch(error => this.fail(error)); }, 2000);
    this.render();
  }
  dispose() { clearInterval(this.timer); document.getElementById('app').removeEventListener('click', this.onClick); }
  async localRole(role) {
    const result = await this.request('/local-session', { role, importer: this.importer });
    this.token = result.token; this.principal = await this.request('/me'); this.role = role; await this.refresh();
  }
  async refresh() {
    const snapshot = await this.request('/portfolio');
    const identity = JSON.stringify([snapshot.shipments, snapshot.declaration, snapshot.ruleset]);
    if (identity !== this.identity) { this.snapshot = snapshot; this.identity = identity; this.render(); }
  }
  async login() {
    const verifier = random(), state = random();
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    sessionStorage.setItem('cbam-pkce', JSON.stringify({ verifier, state, created: Date.now() }));
    const params = new URLSearchParams({ client_id: this.config.clientId, response_type: 'code', response_mode: 'query', redirect_uri: `${location.origin}/`,
      scope: `api://${this.config.clientId}/access_as_user`, state, code_challenge: challenge, code_challenge_method: 'S256' });
    location.assign(`https://login.microsoftonline.com/${this.config.tenantId}/oauth2/v2.0/authorize?${params}`);
  }
  item(state = this.state()) {
    const spatial = state.selectedId?.match(/^shipment-(\d+)$/)?.[1];
    return this.snapshot?.shipments.find(item => item.shipment.id === (this.selected ?? (spatial ? `SHP-${spatial}` : null))) ?? this.snapshot?.shipments[0];
  }
  search(query) {
    const items = (this.snapshot?.shipments ?? []).filter(item => JSON.stringify(item.shipment).toLowerCase().includes(query));
    this.detail('Authoritative synthetic register', items.map(item => `<p>${button(escape(`${item.shipment.id} / ${item.shipment.supplier}`), 'select', item.shipment.id)}</p>`).join('') || '<p>No matching persisted import. No external tracking was queried.</p>');
  }
  controls() {
    return `<div class="inspector-actions">${button('Refresh', 'refresh')}${this.config?.mode === 'local' ? ['operator', 'finance', 'declarant'].map(role => button(`Local ${role}`, `role-${role}`)).join('') : button(this.principal ? 'Entra signed in' : 'Sign in with Entra', 'login')}${button('Load synthetic demo', 'seed')}</div><p class="qualifier">${escape(this.principal?.kind ?? 'Sign-in required')} / ${escape(this.role ?? 'assigned Entra roles')}<br>All business artifacts are synthetic. No real verifier, purchase, filing or AIS.</p>${this.error ? `<p role="alert" class="notice">${escape(this.error)}</p>` : ''}`;
  }
  register(state) {
    if (state.mode === 'story') return null;
    const rows = this.snapshot?.shipments ?? [];
    return `<div class="panel-heading"><h3>Persisted imports</h3><span class="count">${rows.length}</span></div>${this.controls()}${rows.map(item => `<button class="entity-card ${this.item(state)?.shipment.id === item.shipment.id ? 'active' : ''}" data-business="select" data-business-id="${escape(item.shipment.id)}"><strong>${escape(item.shipment.id)}</strong><small>${escape(item.shipment.supplier)}</small><small>${escape(item.shipment.mass)} ${escape(item.shipment.massUnit)} / ${escape(item.shipment.origin)}</small><span class="status">${escape(item.status)}</span></button>`).join('')}<p class="qualifier">The database is authoritative. Geometry remains illustrative; extra imports have no spatial anchor.</p>`;
  }
  inspector(state) {
    if (state.mode === 'story') return null;
    if (state.selectedId?.startsWith('port-') && !this.selected) return null;
    const item = this.item(state);
    if (!item) return `<h2>Start a synthetic pilot</h2>${this.controls()}<p>No supplier data has been invented to fill this empty portfolio.</p>`;
    const { shipment, calculation, evidence, document, reconciliation } = item;
    return `<div class="eyebrow">Persisted shipment / revision ${item.revision}</div><h2>${escape(shipment.id)}</h2><p>${escape(shipment.supplier)}</p>${facts([
      ['Workflow', item.status], ['Transport', shipment.transport?.status ?? 'Unknown'], ['Current position', 'Unknown / no AIS connected'],
      ['Planned ETA', shipment.transport?.plannedETA ?? 'Unknown'], ['Source', document?.name ?? 'Not retained'],
      ['Extractor', evidence?.extractor ?? 'Pending or rejected'], ['Verification', evidence?.verification ? 'Fake verifier fixture' : 'Absent / actual route blocked'],
      ['Method', calculation?.route ?? 'Pending'], ['Exposure', amount(calculation?.exposureEUR)], ['Customs', reconciliation?.status ?? 'Pending'],
    ])}${item.exception ? `<div class="notice"><strong>${escape(item.exception.code)}</strong><p>${escape(item.exception.message)}</p><p>${escape(item.exception.next)}</p></div>` : ''}
      <label>New untrusted supplier evidence<input id="business-upload" type="file" accept=".pdf,.xlsx"></label>
      <div class="inspector-actions">${button('Upload selected file', 'upload', shipment.id)}${button('Attach fake verifier fixture', 'verify', shipment.id)}
      ${button('Mock supplier clarification', 'clarify', shipment.id)}${button('Review customs correction', 'customs', shipment.id)}${button('Retained original', 'source', shipment.id)}${button('Event trace', 'trace', shipment.id)}</div>
      <p class="qualifier">Every command uses the displayed stream revision. A stale decision is rejected by the server.</p>`;
  }
  context(state) {
    if (state.mode === 'story') return null;
    const item = this.item(state);
    return `<span class="context-label">Pilot</span><span class="context-note">${escape(this.snapshot?.importer ?? 'Sign-in required')} / ${escape(this.snapshot?.ruleset ?? 'No rules')} / ${escape(this.snapshot?.snapshotCutoff ?? 'Not loaded')}<br>${escape(item?.shipment.id ?? 'No import selected')}: ${escape(item?.status ?? 'Empty')} / ${escape(this.snapshot?.declaration?.status ?? 'No annual draft')} / no real purchase or filing.</span><div class="timeline-buttons"><button data-action="story">View-only Story</button><button data-action="motion">Reduce motion</button></div>`;
  }
  workspace(state) {
    if (state.mode === 'story') return null;
    const snapshot = this.snapshot, item = this.item(state), insights = snapshot?.insights;
    if (['World', 'Shipments', 'Installations'].includes(state.workspace)) return `<div class="floating-summary"><div class="eyebrow">Connected synthetic pilot</div><h2>Movement and money</h2><p>${snapshot?.shipments.length ?? 0} persisted imports / ${escape(snapshot?.shipments.filter(item => item.status === 'Ready').length ?? 0)} ready.</p><p>CBAM scenario: ${escape(amount(insights?.exposure.totalEUR))}</p><p class="qualifier">No AIS. Planned movement is separate from compliance. Additional imports have no fabricated geometry.</p></div>`;
    let body = '';
    if (state.workspace === 'Finance') body = card('Known costs are not a complete landed total', facts([['Known subtotal', amount(insights?.ledger.knownSubtotalEUR)], ['Complete total', amount(insights?.ledger.completeTotalEUR)], ['CBAM exposure scenario', amount(insights?.exposure.totalEUR)]]) +
      table('Persisted component ledger', ['Import', 'Goods', 'Freight', 'Other', 'CBAM', 'Complete'], (insights?.ledger.lines ?? []).map(row => [escape(row.shipmentId), ...['goodsEUR', 'freightEUR', 'otherEUR', 'cbamExposureEUR'].map(key => escape(amount(row.components[key]))), escape(amount(row.completeTotalEUR))]))) +
      card('Future volume sensitivity, not a prediction', facts([['Low / -10% volume', amount(insights?.forecast.lowEUR)], ['Base', amount(insights?.forecast.baseEUR)], ['High / +10% volume', amount(insights?.forecast.highEUR)]]) + '<p>Same import-quarter prices. No statistical confidence interval, market-timing saving or executable purchase.</p>');
    else if (state.workspace === 'Insights') body = card('Evidence changes the same-portfolio counterfactual', table('Conditional differences; not realised savings', ['Import', 'Default', 'Actual', 'Signed difference'], (insights?.changes ?? []).map(row => [escape(row.shipmentId), escape(amount(row.defaultEUR)), escape(amount(row.actualEUR)), escape(amount(row.conditionalDeltaEUR))]))) +
      card('Highest known exposure first', table('Transparent policy; no invented probability', ['Import', 'Reason', 'Exposure', 'Score'], (insights?.priorities ?? []).map(row => [escape(row.shipmentId), escape(row.reason), escape(amount(row.exposureEUR)), escape(row.score)]))) +
      card('Supplier concentration and source coverage', table('Current synthetic exposure', ['Supplier', 'Exposure', 'Share'], (insights?.exposure.concentrations ?? []).map(row => [escape(row.supplier), escape(amount(row.exposureEUR)), escape(row.share ?? 'Unknown')])));
    else if (state.workspace === 'Declarations') {
      const declaration = snapshot?.declaration, artifact = declaration?.artifact;
      body = card('Annual 2026 / exact-artifact gates', facts([['State', declaration?.status ?? 'No draft'], ['Revision', declaration?.revision ?? 'None'],
        ['Artifact SHA-256', artifact?.digest ?? 'None'], ['Finance approval', declaration?.finance?.actor ?? 'Absent'], ['Declarant approval', declaration?.approval?.actor ?? 'Absent'],
        ['Certificates before holdings', artifact?.certificateQuantity ?? 'Unknown'], ['Funding proposal', amount(artifact?.financeProposal.fundingEUR)], ['Receipt', declaration?.receipt?.id ?? 'Absent']]) +
        `<div class="inspector-actions">${button('Prepare annual draft', 'prepare')}${button('Approve funding / finance', 'finance')}${button('Approve exact draft / declarant', 'approve')}${button('File to mock registry', 'file')}${button('Export evidence pack', 'export')}</div><p>Finance and declarant are separate backend roles. Changed inputs or rules invalidate the artifact. Registry filing is simulated; certificate purchases are disabled.</p>`) +
        card('Finance recommendation and timing', `<p>${escape(artifact?.financeProposal.recommendation ?? 'Prepare a reconciled annual artifact to obtain a funding proposal.')}</p><p>Sales start 1 February 2027. First annual declaration deadline: 30 September 2027. Q2 is an internal close, not a definitive quarterly filing.</p>`);
    } else if (['Documents', 'Evidence'].includes(state.workspace)) body = card('Retained field provenance', table('Extraction is not accredited verification', ['Field', 'Value', 'Source anchor'], (item?.evidence?.fields ?? []).map(field => [escape(field.name), escape(field.value ?? 'Absent'), escape(field.anchor ?? 'None')]))) + card('Deterministic calculation trace', `<pre class="trace-code">${escape(JSON.stringify(item?.calculation?.trace ?? [], null, 2))}</pre>`);
    else if (state.workspace === 'Alerts') body = card('Exceptions and evidence priorities', table('Read-back, not invented alerts', ['Import', 'Status', 'Reason', 'Action'], (snapshot?.shipments ?? []).filter(row => row.status !== 'Ready').map(row => [escape(row.shipment.id), escape(row.status), escape(row.exception?.message ?? row.reconciliation?.mismatches?.join(', ') ?? 'Awaiting evidence'), button('Inspect', 'select', row.shipment.id)])));
    else body = card('Movement is distinct from compliance', table('Synthetic import milestones; all vessel positions unknown', ['Import', 'Supplier', 'Movement', 'Planned ETA', 'Compliance', 'Customs'], (snapshot?.shipments ?? []).map(row => [button(escape(row.shipment.id), 'select', row.shipment.id), escape(row.shipment.supplier), escape(row.shipment.transport?.status ?? 'Unknown'), escape(row.shipment.transport?.plannedETA ?? 'Unknown'), escape(row.status), escape(row.reconciliation?.status ?? 'Pending')])));
    return `<div class="workspace-header"><div class="eyebrow">Authoritative projection / ${escape(snapshot?.ruleset ?? 'No rules yet')}</div><h1>${escape(state.workspace)}</h1><p>Synthetic pilot. Snapshot ${escape(snapshot?.snapshotCutoff ?? 'not loaded')}. Original framework Story remains view-only.</p></div>${body}`;
  }
  async command(action, id) {
    if (this.state().mode === 'story') throw new Error('Story is view-only. Return to Work for business commands.');
    if (this.busy) throw new Error('A command is already in progress.');
    this.busy = true; this.error = null;
    try {
      if (action === 'select') { this.selected = id; document.getElementById('detail').close(); this.select(id); return; }
      if (action === 'login') return await this.login();
      if (action.startsWith('role-')) return await this.localRole(action.slice(5));
      if (action === 'refresh') return await this.refresh();
      if (action === 'seed') {
        const response = await fetch('./demo/manifest.json'); if (!response.ok) throw new Error('Synthetic demo assets are not built.');
        const manifest = await response.json();
        for (const row of manifest.demo) {
          const registered = await this.request('/shipments', row.shipment);
          if (!registered.duplicate) {
            const customs = new Uint8Array(await (await fetch(`./demo/${row.customs}`)).arrayBuffer());
            await this.request(`/shipments/${row.shipment.id}/customs-document`, { name: row.customs, base64: btoa(String.fromCharCode(...customs)), revision: 1 });
            const bytes = new Uint8Array(await (await fetch(`./demo/${row.source}`)).arrayBuffer());
            await this.request(`/shipments/${row.shipment.id}/document`, { name: row.source, base64: btoa(String.fromCharCode(...bytes)), revision: 2 });
          }
        }
        this.notify('Six synthetic imports registered. Evidence workers are asynchronous; SHP-034 needs source and customs repair.');
      } else {
        const item = this.snapshot?.shipments.find(row => row.shipment.id === id), declaration = this.snapshot?.declaration;
        if (action === 'upload') {
          const file = document.getElementById('business-upload').files[0]; if (!file) throw new Error('Select a PDF or XLSX first.');
          if (file.size > 2000000) throw new Error('File exceeds 2 MB.');
          const bytes = new Uint8Array(await file.arrayBuffer());
          let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
          await this.request(`/shipments/${id}/document`, { name: file.name, base64: btoa(binary), revision: item.revision });
        } else if (action === 'verify') await this.request(`/shipments/${id}/verification`, { revision: item.revision });
        else if (action === 'clarify') await this.request(`/shipments/${id}/clarification`, { revision: item.revision });
        else if (action === 'customs') {
          this.customsReview = { id, revision: item.revision, customs: structuredClone(item.shipment.customs) };
          this.detail('Customs correction / explicit manual synthetic input', `<p>Compare the original customs mass ${escape(item.shipment.customs.mass)} ${escape(item.shipment.customs.massUnit)} with supplier mass ${escape(item.shipment.mass)} ${escape(item.shipment.massUnit)}. This action records a manual correction, not an ERP synchronization.</p><label>Reviewed customs mass<input id="business-customs-mass" value="${escape(item.shipment.customs.mass)}"></label>${button('Record reviewed correction', 'save-customs', id)}`);
        } else if (action === 'save-customs') {
          if (this.customsReview?.id !== id) throw new Error('Open a revision-bound customs review first.');
          await this.request(`/shipments/${id}/customs`, { revision: this.customsReview.revision, customs: { ...this.customsReview.customs, mass: document.getElementById('business-customs-mass').value,
            revision: this.customsReview.customs.revision + 1, sourceKind: 'Manual synthetic correction' } }); document.getElementById('detail').close();
        } else if (action === 'trace') this.detail(`${escape(id)} / append-only event history`, `<pre class="trace-code">${escape(JSON.stringify(await this.request(`/shipments/${id}/trace`), null, 2))}</pre>`);
        else if (action === 'source' || action === 'export') {
          const value = await this.request(action === 'source' ? `/shipments/${id}/source` : '/evidence-pack', undefined, action === 'source');
          const blob = action === 'source' ? value : new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          this.detail('Authorized retained artifact', `<p><a href="${url}" download="${escape(action === 'source' ? item.document.name : 'synthetic-evidence-pack.json')}">Download retained ${action === 'source' ? 'original' : 'evidence pack'}</a></p><p>No source values were replaced by a generated preview.</p>`);
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        } else if (action === 'prepare') await this.request('/declaration/prepare', {});
        else if (['finance', 'approve', 'file'].includes(action)) {
          if (!declaration?.artifact) throw new Error('Prepare and review an annual draft first.');
          await this.request(`/declaration/${action}`, { digest: declaration.artifact.digest, revision: declaration.revision });
        } else throw new Error(`Unknown business command: ${action}`);
      }
      await this.refresh();
    } finally { this.busy = false; this.render(); }
  }
}
