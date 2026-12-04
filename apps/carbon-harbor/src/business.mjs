import { escape } from './views.mjs';
import { CommercialWorkspace } from './commercial.mjs';
import { GrowthWorkspace } from './growth.mjs';
import { PERSONAS, PERSONA_ORDER, avatar } from './personas.mjs';
import { VERIFIER_REPORT_IMPORTS, portfolioFigures, eur, percent, exposureChange } from './presentation-figures.mjs';
import { PREPARED_LABEL, PREPARED_EXPLANATION, fallbackSentence, preparedMarker, preparedNote } from './demo-fallback.mjs';

const button = (title, action, id = '', disabled = false, className = '') => `<button${className ? ` class="${className}"` : ''} data-business="${action}" data-business-id="${escape(id)}"${disabled ? ' disabled' : ''}>${title}</button>`;
const amount = value => value == null ? 'Unknown' : `EUR ${Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const facts = pairs => `<dl>${pairs.map(([key, value]) => `<div class="fact"><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>`;
const table = (caption, headings, rows) => `<div class="table-wrap"><table><caption>${escape(caption)}</caption><thead><tr>${headings.map(label => `<th>${escape(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const card = (title, body) => `<section class="card"><h2>${escape(title)}</h2>${body}</section>`;
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const base64 = bytes => { let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary); };
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const demoPeople = PERSONA_ORDER.map(role => PERSONAS[role]);
const PROCESSING = ['AwaitingEvidence', 'EvidenceQueued', 'CalculationQueued'];
const actionFeedback = {
  seed: ['Registering demo imports...', 'Six imports registered. AI is reading the supplier files; SHP-034 will need a look.'],
  upload: ['Uploading supplier evidence...', 'Evidence retained and queued for extraction. Wait for the import status to update.'],
  'upload-prepared': ['Uploading the prepared supplier file...', 'Prepared file retained. AI extraction, validation and recalculation are running.'],
  'prepared-result': ['Recording the prepared result...', 'Prepared result recorded through the normal process and marked in the trace. Processing continues.'],
  'filing-prepared': ['Reading the registry receipt...', 'Mock registry receipt recorded and marked as a prepared result in the trace.'],
  'demo-reset-confirm': ['Starting a fresh demo...', 'Fresh demo started: no imports, declaration, signals or offers. Earlier data stays in the audit history.'],
  verify: ['Attaching verifier evidence...', 'Verifier evidence attached. Recalculation is queued with actual emissions.'],
  'verify-received': ['Attaching received verification reports...', 'Verification reports attached. Recalculating with verified actual emissions instead of default values.'],
  clarify: ['Recording the supplier request...', 'Request for the missing value recorded.'],
  'save-customs': ['Recording customs correction...', 'Customs correction recorded. Recalculation is queued.'],
  prepare: ['Preparing annual draft...', 'Annual draft prepared. Next: Finance must review and approve its funding proposal.'],
  'prepare-replace': ['Preparing replacement draft...', 'Replacement draft prepared. Both approvals must be obtained again.'],
  finance: ['Approving funding...', 'Funding approved for this exact draft. Next: the declarant reviews and signs it.'],
  approve: ['Approving the exact draft...', 'Declarant approval recorded for this exact draft. Next: file it to the registry.'],
  file: ['Requesting filing...', 'Filing request accepted. Wait for the recorded receipt; do not submit again.'],
  refresh: ['Refreshing recorded state...', 'Recorded state refreshed. Review the current workflow before continuing.'],
};
// Calm wording for expected rejections; the server's code and message stay visible.
const CALM = {
  STALE_REVISION: ['The data changed a moment ago', 'Click Refresh recorded state, then repeat the step.'],
  STALE_EPOCH: ['The demo was already started fresh', 'Click Refresh recorded state to see the current data.'],
  ARTIFACT_REVISION: ['The draft changed a moment ago', 'Click Refresh recorded state, then review the current draft.'],
  FORBIDDEN: ['Another role is needed', 'Switch to the person who holds this role, then repeat the step.'],
  NOT_READY: ['Not ready yet', 'Finish the open imports first; the guide shows which one.'],
  FALLBACK_NOT_OFFERED: ['Nothing to complete', 'The step is still running normally or already finished. Wait for its result.'],
};
const calm = message => {
  const [title, hint] = CALM[/^([A-Z_]+):/.exec(message ?? '')?.[1]] ?? ['Action needs attention', 'Click Refresh recorded state, then continue with the step shown in the guide.'];
  return { title, hint };
};
const filingFeedback = receipt => ({ kind: 'success', action: 'file', title: 'Filing confirmed',
  message: `Registry receipt recorded: ${receipt.id}. Export the evidence pack.` });

export class Business {
  constructor({ render, notify, detail, state, select }) {
    Object.assign(this, { render, notify, detail, state, select, importer: 'importer-a', selected: null, snapshot: null, token: null, principal: null, busy: false, refreshGeneration: 0 });
    this.commercial = new CommercialWorkspace(this);
    this.growth = new GrowthWorkspace(this);
    this.onClick = event => {
      const control = event.target.closest('[data-business]');
      if (!control || control.disabled) return;
      this.command(control.dataset.business, control.dataset.businessId).catch(error => this.fail(error, true));
    };
    this.onSubmit = event => {
      const form = event.target.closest('[data-reviewer-form]');
      if (!form) return;
      event.preventDefault();
      const input = form.querySelector('#reviewer-passcode');
      this.reviewerLogin(input?.value ?? '').catch(error => this.fail(error, false));
    };
  }
  isReviewer() { return this.principal?.id === 'evaluator-readonly'; }
  async request(route, value = undefined, raw = false, token = this.token) {
    const response = await fetch(`/api${route}${route.includes('?') ? '&' : '?'}importer=${this.importer}`, {
      method: value === undefined ? 'GET' : 'POST',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(value === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: value === undefined ? undefined : JSON.stringify(value),
    });
    if (!response.ok) {
      const error = await response.json();
      if (response.status === 401 && token === this.token) { this.token = null; this.principal = null; this.role = null; this.snapshot = null; this.identity = null; this.commercial.snapshot = null; this.commercial.orderDraft = null; this.commercial.sourceReview = null; sessionStorage.removeItem('cbam-session'); }
      throw new Error(`${error.code}: ${error.message}`);
    }
    return raw ? response.blob() : response.json();
  }
  fail(error, focus = false) {
    this.error = error.message;
    this.feedback = { kind: 'error', ...calm(error.message), message: error.message };
    this.notify(error.message); this.render();
    if (focus) document.getElementById('business-feedback')?.focus();
  }
  // Prepared demo files: the same files the guided path uploads through the normal API.
  async loadManifest() {
    if (this.manifest) return this.manifest;
    this.manifestRequest ??= fetch('./demo/manifest.json').then(response => response.ok ? response.json() : null).catch(() => null)
      .then(manifest => { this.manifest = manifest; if (manifest) this.render(); else this.manifestRequest = null; return manifest; });
    return this.manifestRequest;
  }
  async demoBytes(name) {
    if (!/^SHP-\d{3,6}(?:-clean|-customs)?\.(?:pdf|xlsx)$/.test(name)) throw new Error('Unknown prepared demo file.');
    const response = await fetch(`./demo/${name}`);
    if (!response.ok) throw new Error(`Prepared demo file ${name} is not built.`);
    return new Uint8Array(await response.arrayBuffer());
  }
  preparedFile(item) {
    const row = item && this.manifest?.demo?.find(row => row.shipment.id === item.shipment.id);
    if (!row || PROCESSING.includes(item.status) && item.document) return null;
    if (!item.document) return row.source;
    if (!item.evidence?.facts && item.exception && item.document.name !== row.clean) return row.clean;
    return null;
  }
  clearLocal() {
    this.selected = null; this.previews = new Map(); this.customsReview = null; this.replacementReview = null; this.exportedDigest = null;
    this.growth.selectedRun = null; this.commercial.orderDraft = null; this.commercial.sourceReview = null;
    for (const key of Object.keys(sessionStorage)) if (key.startsWith('cbam-growth-scan:') || key.startsWith('cbam-commercial')) sessionStorage.removeItem(key);
  }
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
        if (stored?.clientId === this.config.clientId) {
          this.token = stored.token;
          if (stored.role) this.role = stored.role;
        }
      }
      if (this.token) {
        try {
          this.principal = await this.request('/me');
          if (this.isReviewer() && !this.role) this.role = 'operator';
          await this.refresh();
        } catch {
          this.token = null; this.principal = null; this.role = null;
          sessionStorage.removeItem('cbam-session');
        }
      }
    }
    document.getElementById('app').addEventListener('click', this.onClick);
    document.getElementById('app').addEventListener('submit', this.onSubmit);
    document.getElementById('app').addEventListener('input', this.commercial.onInput);
    this.loadManifest();
    this.timer = setInterval(() => { if (this.token && !this.busy) this.refresh().catch(error => this.fail(error)); }, 2000);
    this.render();
    if (this.config.mode === 'azure' && !this.token && this.config.reviewerEnabled) this.showAccount();
  }
  dispose() {
    clearInterval(this.timer);
    document.getElementById('app').removeEventListener('click', this.onClick);
    document.getElementById('app').removeEventListener('submit', this.onSubmit);
    document.getElementById('app').removeEventListener('input', this.commercial.onInput);
  }
  async reviewerLogin(passcode) {
    if (!passcode?.trim()) { this.error = 'Enter the evaluator passcode.'; this.render(); return; }
    this.busy = true; this.error = null; this.render();
    try {
      const result = await this.request('/reviewer-session', { passcode: passcode.trim(), importer: this.importer }, false, null);
      const principal = await this.request('/me', undefined, false, result.token);
      const [snapshot, commercial, growth] = await Promise.all([
        this.request('/portfolio', undefined, false, result.token),
        this.commercial.read(result.token),
        this.growthRead(result.token),
      ]);
      this.refreshGeneration++;
      this.token = result.token; this.principal = principal; this.role = 'operator';
      this.commercial.snapshot = commercial; this.growth.snapshot = growth;
      sessionStorage.setItem('cbam-session', JSON.stringify({ token: this.token, clientId: this.config.clientId, role: this.role }));
      this.dialogKind = null;
      document.getElementById('detail')?.close();
      this.applySnapshot(snapshot);
    } catch (error) {
      this.error = error.message;
      this.render();
      throw error;
    } finally {
      this.busy = false;
      this.render();
    }
  }
  logout() {
    this.token = null; this.principal = null; this.role = null; this.snapshot = null; this.identity = null;
    this.commercial.snapshot = null; this.growth.snapshot = null; this.error = null;
    sessionStorage.removeItem('cbam-session');
    this.render();
  }
  async localRole(role) {
    if (this.config?.mode !== 'local') throw new Error('Demo people are available only in local mode. Entra permissions cannot be selected.');
    if (!demoPeople.some(person => person.role === role)) throw new Error('Unknown demo person. Choose Operations, Finance, Declarant or Commercial.');
    const result = await this.request('/local-session', { role, importer: this.importer });
    const principal = await this.request('/me', undefined, false, result.token);
    const [snapshot, commercial, growth] = await Promise.all([
      this.request('/portfolio', undefined, false, result.token), this.commercial.read(result.token), this.growthRead(result.token),
    ]);
    this.refreshGeneration++;
    this.token = result.token; this.principal = principal; this.role = role; this.commercial.snapshot = commercial; this.growth.snapshot = growth; this.applySnapshot(snapshot);
  }
  async growthRead(token = this.token) {
    try { this.growthError = null; return await this.growth.read(token); }
    catch (error) { this.growthError = error.message; return null; }
  }
  async refresh() {
    const generation = ++this.refreshGeneration;
    const [snapshot, commercial, growth] = await Promise.all([this.request('/portfolio'), this.commercial.read(), this.growthRead()]);
    if (generation !== this.refreshGeneration) return;
    this.commercial.snapshot = commercial; this.growth.snapshot = growth;
    this.applySnapshot(snapshot);
  }
  applySnapshot(snapshot) {
    const growth = this.growth.snapshot && { ...this.growth.snapshot, observedAt: null };
    const identity = JSON.stringify([snapshot.shipments, snapshot.declaration, snapshot.ruleset, snapshot.demo, this.commercial.snapshot, growth]);
    if (identity !== this.identity) {
      this.snapshot = snapshot; this.identity = identity;
      if (this.feedback?.action === 'file' && this.feedback.kind === 'success' && this.declarationReview().filed) {
        this.feedback = filingFeedback(snapshot.declaration.receipt);
      }
      this.render();
    }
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
    this.detail('Imports', items.map(item => `<p>${button(escape(`${item.shipment.id} / ${item.shipment.supplier}`), 'select', item.shipment.id)}</p>`).join('') || '<p>No matching import.</p>');
  }
  accountButton() {
    const canSwitch = this.config?.mode === 'local' || this.isReviewer();
    const person = canSwitch && this.principal && demoPeople.find(person => person.role === (this.role ?? 'operator'));
    if (person) {
      const suffix = this.isReviewer() ? 'Read-only' : 'Demo';
      return `${avatar(person)}<span class="account-person"><strong>${person.name}</strong><small>${person.title} / ${suffix}</small></span><span class="account-chevron" aria-hidden="true"></span>`;
    }
    return 'Pilot account';
  }
  accountPanel() {
    if (this.config?.mode !== 'local' && !this.token) {
      return `<div class="reviewer-access">
        <div class="reviewer-brand"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 44 15 24 26 4 15Z M4 24 24 35 44 24 M4 33 24 44 44 33"/></svg><div><strong>CARBON HARBOR</strong><span>Evidence into control</span></div></div>
        ${this.config?.reviewerEnabled ? `<form class="reviewer-form" data-reviewer-form>
          <label for="reviewer-passcode">Evaluator Read-Only Passcode</label>
          <p class="qualifier">Inspect the live Azure 3D atlas, workspaces, persona views, and Present mode. All writes stay server-blocked.</p>
          <div class="reviewer-row">
            <input id="reviewer-passcode" type="password" placeholder="Enter evaluator passcode" autocomplete="current-password" required${this.busy ? ' disabled' : ''}>
            <button type="submit" class="primary"${this.busy ? ' disabled' : ''}>${this.busy ? 'Checking...' : 'Enter Review'}</button>
          </div>
          ${this.error ? `<p role="alert" class="notice">${escape(this.error)}</p>` : ''}
        </form><div class="reviewer-divider"><span>or</span></div>` : ''}
        <div class="reviewer-entra">
          <p class="qualifier">Full operator &amp; approval access requires Microsoft Entra ID in the pilot tenant.</p>
          <div class="inspector-actions">${button('Sign in with Entra ID', 'login', '', this.busy)}</div>
        </div>
      </div>`;
    }
    if (this.isReviewer()) {
      const person = demoPeople.find(candidate => candidate.role === (this.role ?? 'operator'));
      return `<p class="reviewer-badge"><strong>Evaluator Read-Only Mode</strong> — Server enforces HTTP 403 on all write requests. Switch perspective below to inspect each role.</p>
        <div class="demo-people" role="group" aria-label="Choose a persona perspective">${demoPeople.map(candidate => {
          const active = candidate === person;
          return `<button class="demo-person" data-business="role-${candidate.role}" aria-pressed="${active}"${this.busy ? ' disabled' : ''}>${avatar(candidate)}<span class="demo-person-copy"><strong>${candidate.name}</strong><span class="demo-person-title">${candidate.title}</span><span class="demo-person-permissions">${candidate.permissions}</span></span><span class="demo-person-state">${active ? 'Viewing' : 'Preview role'}</span></button>`;
        }).join('')}</div>
        <div class="inspector-actions">${button('Sign in with Entra ID', 'login', '', this.busy)}${button('Sign out', 'logout', '', this.busy)}</div>`;
    }
    if (this.config?.mode !== 'local') return `<p class="qualifier">Entra ID determines your identity and assigned permissions. Demo people are unavailable in Azure.</p>${this.controls()}`;
    const person = this.principal && demoPeople.find(person => person.role === this.role);
    const changing = demoPeople.find(person => person.role === this.switchingRole);
    return `<p class="qualifier">Switching changes who acts, not the imports or the declaration.</p>
      <div class="demo-people" role="group" aria-label="Choose a demo person" aria-busy="${Boolean(changing)}">${demoPeople.map(candidate => {
        const active = candidate === person;
        return `<button class="demo-person" data-business="role-${candidate.role}" aria-pressed="${active}"${this.busy ? ' disabled' : ''}>${avatar(candidate)}<span class="demo-person-copy"><strong>${candidate.name}</strong><span class="demo-person-title">${candidate.title}</span><span class="demo-person-permissions">${candidate.permissions}</span></span><span class="demo-person-state">${candidate === changing ? 'Switching...' : active ? 'Active' : 'Switch user'}</span></button>`;
      }).join('')}</div>
      <p class="demo-identity-status" role="status">${changing ? `Switching to ${changing.name}...` : person ? `Acting as ${person.name} / ${person.title}.` : 'No active demo person.'}</p>
      ${this.resetPanel()}
      ${this.error ? `<p role="alert" class="notice">${escape(this.error)}</p>` : ''}`;
  }
  resetPanel() {
    const loaded = this.snapshot?.shipments?.length ?? 0;
    return `<section class="demo-reset" aria-label="Demo data"><div><strong>Demo data</strong><span>${loaded ? `${loaded} imports${this.snapshot?.declaration ? `, declaration ${escape(this.snapshot.declaration.status)}` : ''}` : 'Empty, ready to start'}</span></div>
      ${button('Start fresh demo', 'demo-reset', '', this.busy || !this.principal)}<small>Starts empty. Nothing is deleted: earlier runs stay in the audit history.</small></section>`;
  }
  showAccount() {
    this.dialogKind = 'account';
    const heading = this.config?.mode === 'local' ? 'Demo people and permissions'
      : this.isReviewer() ? 'Evaluator read-only review'
      : this.token ? 'Pilot authentication and roles' : 'Carbon Harbor — Access';
    this.detail(heading, `<div id="business-account">${this.accountPanel()}</div>`);
  }
  renderAccount() {
    const panel = document.getElementById('business-account');
    if (!panel) return;
    const content = this.accountPanel();
    if (panel.innerHTML !== content) panel.innerHTML = content;
  }
  controls() {
    const person = this.config?.mode === 'local' && this.principal && demoPeople.find(person => person.role === this.role);
    return `<div class="inspector-actions">${button('Refresh', 'refresh')}${this.config?.mode === 'local' ? button('Switch demo user', 'account') : button(this.principal ? 'Entra signed in' : 'Sign in with Entra', 'login')}${button('Load demo imports', 'seed')}${button('Start fresh demo', 'demo-reset', '', this.busy || !this.principal)}</div><p class="qualifier">${person ? `${person.name} / ${person.title}` : escape(this.principal?.kind ?? 'Sign-in required')}</p>${this.error ? `<p role="alert" class="notice">${escape(this.error)}</p>` : ''}`;
  }
  feedbackPanel() {
    const feedback = this.feedback;
    return feedback ? `<div id="business-feedback" class="business-feedback business-feedback-${feedback.kind}" role="${feedback.kind === 'error' ? 'alert' : 'status'}" tabindex="-1"><strong>${escape(feedback.title)}</strong><p>${escape(feedback.message)}</p>${feedback.hint ? `<p class="business-feedback-hint">${escape(feedback.hint)}</p>` : ''}${feedback.kind === 'error' ? button('Refresh recorded state', 'refresh', '', this.busy) : ''}</div>` : '';
  }
  declarationReview() {
    const snapshot = this.snapshot, declaration = snapshot?.declaration, artifact = declaration?.artifact;
    const stale = Boolean(artifact && (artifact.ruleset !== snapshot.ruleset || artifact.lines.length !== snapshot.shipments.length ||
      artifact.lines.some(line => {
        const item = snapshot.shipments.find(item => item.shipment.id === line.id);
        return !item || item.status !== 'Ready' || item.reconciliation?.status !== 'Matched' || item.inputRevision !== line.inputRevision ||
          item.document?.digest !== line.sourceHash || item.calculation?.inputHash !== line.result.inputHash;
      })));
    const finance = Boolean(artifact && !stale && declaration.finance?.digest === artifact.digest);
    const approval = Boolean(finance && declaration.approval?.digest === artifact.digest);
    const filed = Boolean(artifact && declaration.status === 'FiledSimulated' && declaration.receipt?.digest === artifact.digest);
    const locked = ['Dispatching', 'OutcomeUnknown'].includes(declaration?.status);
    const title = !artifact ? 'Prepare the annual draft' : stale ? 'Inputs changed / new review required' : filed ? 'Filed to registry' :
      declaration.status === 'OutcomeUnknown' ? 'Filing outcome needs reconciliation' : locked ? 'Waiting for registry receipt' :
        approval ? 'Exact draft approved / ready to file' : finance ? 'Funding approved / awaiting declarant' : 'Draft ready / awaiting Finance';
    const next = !artifact ? 'Prepare a draft after every annual import is ready and reconciled.' :
      stale ? 'Prepare a replacement draft, then obtain new Finance and Declarant approvals. Previous decisions do not approve changed inputs.' :
        filed ? 'Export the evidence pack and review the receipt.' :
          locked ? 'Do not file again or replace the draft. Wait for receipt reconciliation under the original request key.' :
            approval ? 'The declarant can now file this exact draft.' :
              finance ? 'Finance is complete. Continue as Miguel / Declarant in the local demo to review and approve the exact draft.' :
                'Continue as Sofia / Finance in the local demo to review the funding proposal and approve it.';
    return { declaration, artifact, stale, finance, approval, filed, locked, title,
      next: this.config?.mode === 'local' ? next : next.replace('as Miguel / Declarant in the local demo', 'with the assigned Declarant role').replace('as Sofia / Finance in the local demo', 'with the assigned Finance role') };
  }
  approvalBy(record) {
    const person = this.config?.mode === 'local' && demoPeople.find(person => record.actor === `synthetic-${this.importer}-${person.role}`);
    return `${person ? `${person.name} / ${person.title}` : record.actor} / ${record.at}`;
  }
  declarationPanel() {
    const { declaration, artifact, stale, finance, approval, filed, locked, title, next } = this.declarationReview();
    const step = (number, label, status, complete, description, action) => `<section class="declaration-step${complete ? ' declaration-step-complete' : ''}" aria-label="${label}"><div class="eyebrow">Step ${number}</div><h3>${label}</h3><span class="status ${complete ? 'good' : 'pending'}">${escape(status)}</span><p>${escape(description)}</p>${action}</section>`;
    return card('Annual 2026 / approval workflow', `<div class="declaration-summary"><div><h3>${escape(title)}</h3><p>${escape(next)}</p></div>${this.config?.mode === 'local' && artifact && !filed && !locked ? button('Switch demo user', 'account', '', this.busy) : ''}</div>
      <dl class="declaration-metrics"><div><dt>Funding proposal</dt><dd>${escape(amount(artifact?.financeProposal?.fundingEUR))}</dd></div><div><dt>Certificates before holdings</dt><dd>${escape(artifact?.certificateQuantity ?? 'Unknown')}</dd></div></dl>
      <div class="declaration-steps" aria-label="Annual declaration progress" aria-busy="${this.busy}">
      ${step(1, 'Annual draft', stale ? 'Needs replacement' : artifact ? 'Prepared' : 'Not prepared', Boolean(artifact && !stale), artifact ? 'Replacing a draft clears both approvals. Use this only after reviewing changed inputs.' : 'All annual imports must be ready and reconciled.',
        button(artifact ? 'Prepare replacement draft' : 'Prepare annual draft', 'prepare', '', this.busy || locked))}
      ${step(2, 'Finance approval', finance ? 'Approved' : 'Awaiting Finance', finance, finance ? `Approved by ${this.approvalBy(declaration.finance)}.` : 'Finance must approve the funding proposal for this exact draft.',
        button(finance ? 'Funding approved' : 'Approve funding / finance', 'finance', '', this.busy || !artifact || stale || finance || locked || filed))}
      ${step(3, 'Declarant approval', approval ? 'Approved' : 'Awaiting declarant', approval, approval ? `Approved by ${this.approvalBy(declaration.approval)}.` : 'After Finance approval, the declarant reviews and signs this exact draft.',
        button(approval ? 'Exact draft approved' : 'Approve exact draft / declarant', 'approve', '', this.busy || !finance || approval || locked || filed))}
      ${step(4, 'Registry filing (mock)', filed ? 'Receipt received' : locked ? 'Awaiting receipt' : 'Not filed', filed, filed ? `Receipt: ${declaration.receipt.id}${declaration.receipt.completion ? `. ${preparedNote(declaration.receipt.completion)}` : ''}` : declaration?.demoFallback ? `${fallbackSentence(declaration.demoFallback)} ${PREPARED_EXPLANATION}` : 'A separate filing action is required after both approvals.',
        (declaration?.demoFallback && !filed ? button(PREPARED_LABEL, 'filing-prepared', '', this.busy, 'fallback') : '') +
        button(filed ? 'Filed' : locked ? 'Filing in progress...' : 'File to mock registry', 'file', '', this.busy || !approval || locked || filed))}
      </div><div class="inspector-actions">${button('Export evidence pack', 'export', '', this.busy)}</div>
      <details class="declaration-record"><summary>Technical record / exact artifact and stream revision</summary>${facts([['Backend state', declaration?.status ?? 'No draft'], ['Stream revision', declaration?.revision ?? 'None'],
        ['Artifact SHA-256', artifact?.digest ?? 'None'], ['Finance audit actor', declaration?.finance?.actor ?? 'Not recorded'], ['Declarant audit actor', declaration?.approval?.actor ?? 'Not recorded'], ['Snapshot cutoff', this.snapshot?.snapshotCutoff ?? 'Not loaded']])}</details>
      <p class="qualifier">Changed inputs or rules invalidate the draft and both approvals.</p>`) +
      card('Finance recommendation and timing', `<p>${escape(artifact?.financeProposal?.recommendation ?? 'Prepare a reconciled annual artifact to obtain a funding proposal.')}</p><p>Sales start 1 February 2027. First annual declaration deadline: 30 September 2027. Q2 is an internal close, not a definitive quarterly filing.</p>`);
  }
  savingsPanel() {
    const shipments = this.snapshot?.shipments ?? [], figures = portfolioFigures(this.snapshot);
    const received = VERIFIER_REPORT_IMPORTS.map(id => shipments.find(item => item.shipment.id === id)).filter(Boolean);
    const pending = received.filter(item => !item.evidence?.verification && item.evidence?.facts);
    const tile = (label, value, detail, className = '') => `<div class="savings-tile ${className}"><span>${escape(label)}</span><strong>${escape(value)}</strong><small>${escape(detail)}</small></div>`;
    return `<section class="card savings-card"><h2>CBAM exposure: default values versus verified evidence</h2>
      <div class="savings-tiles">${tile('On default values', figures?.baselineEUR != null ? eur(figures.baselineEUR, 2) : 'Unknown', `${figures?.calculated ?? 0} calculated imports`)}
      ${tile('With current evidence', figures?.achievedEUR != null ? eur(figures.achievedEUR, 2) : 'Unknown', `${figures?.verified ?? 0} of ${figures?.imports ?? 0} imports verified`)}
      ${tile('Difference', exposureChange(figures?.savingEUR), figures?.savingEUR == null ? 'No calculation yet' : figures.savingEUR === 0 ? 'Same calculated exposure' : figures.savingShare == null ? 'Zero default-value baseline' : `${percent(Math.abs(figures.savingShare))} ${figures.savingEUR > 0 ? 'lower' : 'higher'}`, figures?.savingEUR > 0 ? 'savings-delta' : '')}</div>
      <div class="verification-inbox"><div><strong>Verification reports received</strong><span>${received.map(item => `${item.shipment.id} ${item.evidence?.verification ? '(attached)' : item.evidence?.facts ? '(waiting)' : '(evidence pending)'}`).join(' / ') || 'Load the demo imports first'}</span></div>
      ${button(pending.length ? `Attach ${pending.length} received report${pending.length === 1 ? '' : 's'}` : 'All received reports attached', 'verify-received', '', this.busy || !pending.length)}</div>
      <p class="qualifier">Same imports, rules and import-quarter prices; only the evidence differs.</p></section>`;
  }
  evidencePanel(item) {
    if (!item) return card('No import selected', '<p>Select an import to inspect its supplier evidence.</p>');
    const fields = item.evidence?.fields ?? [], anchors = new Set(fields.map(field => field.anchor).filter(Boolean));
    const document = item.document, preview = document && this.sourcePreview(item);
    const lines = preview?.lines ?? [];
    const source = card(`Supplier file / ${escape(document?.name ?? 'not retained')}`, !document ? '<p>No supplier file retained yet.</p>'
      : `<p class="qualifier">Retained original, SHA-256 ${escape((document.digest ?? '').slice(0, 16))}... Every extracted value points back to a line or cell below.</p>
        ${preview?.error ? `<p class="notice">${escape(preview.error)}</p>` : !lines.length ? '<p>Loading the retained file...</p>'
          : `<ol class="source-lines">${lines.map(line => `<li class="${anchors.has(line.anchor) ? 'used' : ''}"><code>${escape(line.anchor)}</code><span>${escape(line.text)}</span></li>`).join('')}</ol>`}`);
    const prepared = this.preparedFile(item), marker = preparedMarker(item);
    const fallback = item.demoFallback ? `<section class="card demo-fallback"><h2>${escape(fallbackSentence(item.demoFallback, item.shipment.id))}</h2><p>${escape(PREPARED_EXPLANATION)}</p>${button(PREPARED_LABEL, 'prepared-result', item.shipment.id, this.busy, 'fallback')}</section>` : '';
    const gap = item.exception && !item.demoFallback ? `<section class="card evidence-gap"><h2>Evidence gap: nothing calculated, nothing defaulted</h2><p>${escape(item.exception.message)}</p>
      ${item.exception.source ? `<p class="qualifier">${escape(preparedNote(item.exception.preparedResult))}</p>` : ''}
      <p>${item.clarification ? `Request recorded for the supplier at ${escape(item.clarification.at)} (simulated; no message sent).` : 'Next: request the missing value from the supplier, then upload the corrected file.'}</p>
      <div class="inspector-actions">${item.clarification ? '' : button('Request missing value from supplier', 'clarify', item.shipment.id, this.busy)}
      ${prepared ? button(`Upload corrected file (prepared: ${escape(prepared)})`, 'upload-prepared', item.shipment.id, this.busy, item.clarification ? 'primary' : '') : ''}</div></section>` : '';
    const extracted = fields.length ? card('Extracted values with source anchors', (marker && item.evidence?.preparedResult ? `<p class="qualifier prepared-note">${escape(preparedNote(marker))}</p>` : '') + table(item.evidence.extractor ?? 'Extraction', ['Field', 'Value', 'Source anchor'],
      fields.map(field => [escape(field.name), escape(field.value ?? 'Absent'), escape(field.anchor ?? 'None')]))) : '';
    const trace = item.calculation ? card('Deterministic calculation trace', `<pre class="trace-code">${escape(JSON.stringify(item.calculation.trace ?? [], null, 2))}</pre>`) : '';
    return fallback + gap + `<div class="evidence-grid">${source}${extracted}</div>` + trace;
  }
  sourcePreview(item) {
    this.previews ??= new Map();
    const key = `${item.shipment.id}:${item.document.digest}`;
    if (!this.previews.has(key)) {
      this.previews.set(key, { lines: null });
      this.request(`/shipments/${item.shipment.id}/source-lines`).then(result => {
        this.previews.set(key, { lines: result.lines ?? [] }); this.render();
      }).catch(error => { this.previews.set(key, { error: `Preview unavailable: ${error.message}` }); this.render(); });
    }
    return this.previews.get(key);
  }
  importsPanel() {
    const rows = this.snapshot?.shipments ?? [];
    if (!rows.length) return `<section class="card imports-empty"><h2>No 2026 imports loaded</h2><p>Load six imports with their supplier files and customs records. AI extraction starts automatically.</p>${button('Load the six demo imports', 'seed', '', this.busy)}</section>`;
    const evidence = row => row.demoFallback ? `<span class="status pending">${row.demoFallback.reason === 'timeout' ? 'Taking too long' : 'Did not finish'}</span>`
      : ['AwaitingEvidence', 'EvidenceQueued'].includes(row.status) ? '<span class="status pending">AI reading...</span>'
      : row.evidence?.facts ? `<span class="status good">${row.evidence.fields?.filter(field => field.anchor).length ?? 0} fields anchored${row.evidence.preparedResult ? ' (prepared)' : ''}</span>`
        : row.exception ? '<span class="status pending">Gap found</span>' : '<span class="status">Pending</span>';
    const cbam = row => row.calculation ? `${escape(amount(row.calculation.exposureEUR))}<small>${row.comparison ? 'verified data' : 'default values'}</small>`
      : row.status === 'CalculationQueued' ? '<small>Calculating...</small>' : '<small>Waiting for evidence</small>';
    const fallbacks = rows.filter(row => row.demoFallback);
    return (fallbacks.length ? `<section class="card demo-fallback"><h2>${escape(fallbackSentence(fallbacks[0].demoFallback, fallbacks.map(row => row.shipment.id).join(', ')))}</h2><p>${escape(PREPARED_EXPLANATION)}</p>${button(PREPARED_LABEL, 'prepared-result', fallbacks.map(row => row.shipment.id).join(','), this.busy, 'fallback')}</section>` : '') +
      card('2026 imports', table('Every value traceable to its source', ['Import', 'Supplier', 'Product', 'Evidence', 'CBAM exposure', 'Customs', 'Status'],
      rows.map(row => [button(escape(row.shipment.id), 'select', row.shipment.id), `${escape(row.shipment.supplier.replace(/^Demo /, ''))}<small>${escape(row.shipment.origin)}</small>`,
        `${escape(row.shipment.product ?? row.shipment.cn)}<small>${escape(Number(row.shipment.mass).toLocaleString('en-GB'))} ${escape(row.shipment.massUnit)}</small>`,
        evidence(row), cbam(row), escape(row.reconciliation?.status ?? 'Pending'), `<span class="status ${row.status === 'Ready' ? 'good' : 'pending'}">${escape(row.status)}</span>`])));
  }
  register(state) {
    if (state.mode === 'story') return null;
    const rows = this.snapshot?.shipments ?? [];
    return `<div class="panel-heading"><h3>Persisted imports</h3><span class="count">${rows.length}</span></div>${this.controls()}${rows.map(item => `<button class="entity-card ${this.item(state)?.shipment.id === item.shipment.id ? 'active' : ''}" data-business="select" data-business-id="${escape(item.shipment.id)}"><strong>${escape(item.shipment.id)}</strong><small>${escape(item.shipment.supplier)}</small><small>${escape(item.shipment.mass)} ${escape(item.shipment.massUnit)} / ${escape(item.shipment.origin)}</small><span class="status">${escape(item.status)}</span></button>`).join('')}`;
  }
  inspector(state) {
    if (state.mode === 'story') return null;
    if (state.workspace === 'Growth') return this.growth.supplyPanel();
    if (state.selectedId?.startsWith('port-') && !this.selected) return null;
    const item = this.item(state);
    if (!item) return `<h2>Start the pilot</h2>${this.controls()}<p>Load the demo imports to begin.</p>`;
    const { shipment, calculation, evidence, document, reconciliation } = item;
    const prepared = this.preparedFile(item), marker = preparedMarker(item);
    const upload = `${prepared ? button(`Upload ${item.document ? 'corrected' : 'supplier'} file (prepared: ${escape(prepared)})`, 'upload-prepared', shipment.id, this.busy, 'primary') : ''}
      ${this.guided ? '' : `<details class="other-file"${prepared ? '' : ' open'}><summary>Choose another file...</summary><label>Supplier file<input id="business-upload" type="file" accept=".pdf,.xlsx"></label>${button('Upload selected file', 'upload', shipment.id)}</details>`}`;
    return `<div class="eyebrow">Persisted shipment / revision ${item.revision}</div><h2>${escape(shipment.id)}</h2><p>${escape(shipment.supplier)}</p>${facts([
      ['Workflow', item.status], ['Transport', shipment.transport?.status ?? 'Unknown'],
      ['Planned ETA', shipment.transport?.plannedETA ?? 'Unknown'], ['Source', document?.name ?? 'Not retained'],
      ['Extractor', evidence?.extractor ?? 'Pending or rejected'], ['Verification', evidence?.verification ? 'Verifier report attached' : 'Not yet verified / default values'],
      ['Method', calculation ? `${calculation.route}${calculation.preparedResult ? ' / prepared result' : ''}` : 'Pending'], ['Exposure', amount(calculation?.exposureEUR)], ['Customs', reconciliation?.status ?? 'Pending'],
    ])}${item.demoFallback ? `<div class="notice demo-fallback"><strong>${escape(fallbackSentence(item.demoFallback))}</strong><p>${escape(PREPARED_EXPLANATION)}</p>${button(PREPARED_LABEL, 'prepared-result', shipment.id, this.busy, 'fallback')}</div>`
      : item.exception ? `<div class="notice"><strong>${item.exception.code === 'MISSING_FIELD' ? 'Evidence gap' : escape(item.exception.code)}</strong><p>${escape(item.exception.message)}</p><p>${escape(item.exception.code === 'MISSING_FIELD' ? 'Request the missing value from the supplier, then upload the corrected file.' : item.exception.next)}</p></div>` : ''}
      ${marker ? `<p class="qualifier prepared-note">${escape(preparedNote(marker))}</p>` : ''}
      ${upload}
      <div class="inspector-actions">${button('Attach verifier report', 'verify', shipment.id)}
      ${button('Request missing value', 'clarify', shipment.id)}${button('Review customs correction', 'customs', shipment.id)}${button('Retained original', 'source', shipment.id)}${button('Event trace', 'trace', shipment.id)}</div>`;
  }
  context(state) {
    if (state.mode === 'story') return null;
    const item = this.item(state);
    return `<span class="context-label">Pilot</span><span class="context-note">${escape(this.snapshot?.importer ?? 'Sign-in required')} / ${escape(this.snapshot?.ruleset ?? 'No rules')} / ${escape(this.snapshot?.snapshotCutoff ?? 'Not loaded')}<br>${escape(item?.shipment.id ?? 'No import selected')}: ${escape(item?.status ?? 'Empty')} / ${escape(this.snapshot?.declaration?.status ?? 'No annual draft')}</span><div class="timeline-buttons"><button data-action="story">Present</button><button data-action="motion">Reduce motion</button></div>`;
  }
  workspace(state) {
    if (state.mode === 'story') return null;
    if (this.config?.mode === 'azure' && !this.token) {
      return `<section class="card reviewer-gate"><h2>Sign in to explore Carbon Harbor</h2><p class="qualifier">Use the evaluator read-only passcode or Microsoft Entra ID to inspect the live Azure 3D atlas, compliance ledger, Opportunity Radar, and Present mode.</p><div class="inspector-actions">${button('Open sign-in', 'account', '', this.busy, 'primary')}<button data-action="story">Open Present mode</button></div></section>`;
    }
    if (state.workspace === 'Commercial') return this.commercial.panel();
    if (state.workspace === 'Growth') return this.growth.panel();
    const snapshot = this.snapshot, item = this.item(state), insights = snapshot?.insights;
    if (['World', 'Shipments', 'Installations'].includes(state.workspace)) return `<div class="floating-summary">${this.feedbackPanel()}<div class="eyebrow">Portfolio</div><h2>Movement and money</h2><p>${snapshot?.shipments.length ?? 0} persisted imports / ${escape(snapshot?.shipments.filter(item => item.status === 'Ready').length ?? 0)} ready.</p><p>CBAM scenario: ${escape(amount(insights?.exposure.totalEUR))}</p></div>`;
    let body = '';
    if (state.workspace === 'Finance') body = card('Landed cost', facts([['Known subtotal', amount(insights?.ledger.knownSubtotalEUR)], ['Complete total', amount(insights?.ledger.completeTotalEUR)], ['CBAM exposure scenario', amount(insights?.exposure.totalEUR)]]) +
      table('Persisted component ledger', ['Import', 'Goods', 'Freight', 'Other', 'CBAM', 'Complete'], (insights?.ledger.lines ?? []).map(row => [escape(row.shipmentId), ...['goodsEUR', 'freightEUR', 'otherEUR', 'cbamExposureEUR'].map(key => escape(amount(row.components[key]))), escape(amount(row.completeTotalEUR))]))) +
      card('Volume sensitivity', facts([['Low / -10% volume', amount(insights?.forecast.lowEUR)], ['Base', amount(insights?.forecast.baseEUR)], ['High / +10% volume', amount(insights?.forecast.highEUR)]]) + '<p>Same import-quarter prices; a sensitivity, not a forecast.</p>');
    else if (state.workspace === 'Insights') body = this.savingsPanel() + card('Evidence changes the same-portfolio counterfactual', table('Same imports, rules and quarter prices', ['Import', 'Default values', 'Verified actual', 'Difference'], (insights?.changes ?? []).map(row => [escape(row.shipmentId), escape(amount(row.defaultEUR)), escape(amount(row.actualEUR)), escape(amount(row.conditionalDeltaEUR))]))) +
      card('Next evidence priorities', table('Highest known exposure first', ['Import', 'Reason', 'Exposure'], (insights?.priorities ?? []).map(row => [escape(row.shipmentId), escape(row.reason), escape(amount(row.exposureEUR))]))) +
      card('Supplier concentration and source coverage', table('Current exposure', ['Supplier', 'Exposure', 'Share'], (insights?.exposure.concentrations ?? []).map(row => [escape(row.supplier), escape(amount(row.exposureEUR)), escape(row.share ?? 'Unknown')])));
    else if (state.workspace === 'Declarations') body = this.declarationPanel();
    else if (['Documents', 'Evidence'].includes(state.workspace)) body = this.evidencePanel(item);
    else if (state.workspace === 'Alerts') body = card('Exceptions and evidence priorities', table('Open items', ['Import', 'Status', 'Reason', 'Action'], (snapshot?.shipments ?? []).filter(row => row.status !== 'Ready').map(row => [escape(row.shipment.id), escape(row.status), escape(row.exception?.message ?? row.reconciliation?.mismatches?.join(', ') ?? 'Awaiting evidence'), button('Inspect', 'select', row.shipment.id)])));
    else body = this.importsPanel();
    return `<div class="workspace-header"><div class="eyebrow">${escape(snapshot?.ruleset ?? 'No rules yet')}</div><h1>${escape(state.workspace)}</h1><p>${state.workspace === 'Declarations' ? 'Review the annual draft, approve its funding, sign it, then file it.' : `Snapshot ${escape(snapshot?.snapshotCutoff ?? 'not loaded')}.`}</p></div>${this.feedbackPanel()}${body}`;
  }
  async command(action, id) {
    if (this.state().mode === 'story' && !action.startsWith('demo-reset')) throw new Error('Story is view-only. Return to Work for business commands.');
    if (this.busy) throw new Error('A command is already in progress.');
    const commercialInput = action.startsWith('commercial-') ? this.commercial.capture(action.slice(11)) : null;
    // Capture the chosen file before the busy render replaces the inspector markup.
    const chosenFile = action === 'upload' ? document.getElementById('business-upload')?.files?.[0] ?? null : null;
    this.busy = true; this.error = null; this.refreshGeneration++;
    this.notify('');
    const messages = actionFeedback[action];
    this.feedback = messages ? { kind: 'pending', title: messages[0], message: 'Please wait for the recorded result. Do not repeat this action.' } : null;
    let accepted = false;
    this.render();
    try {
      if (action.startsWith('commercial-')) return await this.commercial.command(action.slice(11), id, commercialInput);
      if (action.startsWith('growth-')) return await this.growth.command(action.slice(7), id);
      if (action === 'select') { this.selected = id; document.getElementById('detail').close(); this.select(id); return; }
      if (action === 'login') return await this.login();
      if (action === 'logout') { this.logout(); document.getElementById('detail')?.close(); return; }
      if (action === 'account') return this.showAccount();
      if (action.startsWith('role-')) {
        const role = action.slice(5), person = demoPeople.find(person => person.role === role);
        if (this.isReviewer() && person) {
          this.role = role;
          sessionStorage.setItem('cbam-session', JSON.stringify({ token: this.token, clientId: this.config.clientId, role }));
          document.getElementById('detail')?.close();
          this.render();
          return;
        }
        if (this.config?.mode !== 'local' || !person) throw new Error('Choose a known local demo person. Entra permissions cannot be selected.');
        this.switchingRole = role; this.render();
        await this.localRole(role);
        document.getElementById('detail').close();
        return;
      }
      if (action === 'seed') {
        const manifest = await this.loadManifest(); if (!manifest) throw new Error('Synthetic demo assets are not built.');
        // Resumable: an interrupted load continues where it stopped instead of skipping half-loaded imports.
        const current = new Map((await this.request('/portfolio')).shipments.map(item => [item.shipment.id, item]));
        for (const row of manifest.demo) {
          let item = current.get(row.shipment.id), revision = item?.revision ?? 0;
          if (!item) { await this.request('/shipments', row.shipment); revision = 1; }
          if (!item?.shipment.customs?.document) {
            await this.request(`/shipments/${row.shipment.id}/customs-document`, { name: row.customs, base64: base64(await this.demoBytes(row.customs)), revision });
            revision++;
          }
          if (!item?.document) await this.request(`/shipments/${row.shipment.id}/document`, { name: row.source, base64: base64(await this.demoBytes(row.source)), revision });
        }
      } else if (action === 'demo-reset') {
        this.feedback = null; this.dialogKind = 'reset';
        this.detail('Start a fresh demo?', `<p>The demo starts empty: no imports, annual declaration, market signals, scans or offers. You continue as ${this.config?.mode === 'local' ? 'Mariana / Operations' : 'yourself'}.</p>
          <p>Nothing is deleted. Everything recorded so far stays in the append-only audit history; it is simply no longer shown.</p>${button('Start fresh demo', 'demo-reset-confirm', '', false, 'primary')}`);
        return;
      } else if (action === 'demo-reset-confirm') {
        await this.request('/demo/reset', { epoch: this.snapshot?.demo?.epoch ?? 0 });
        accepted = true; this.dialogKind = null;
        document.getElementById('detail').close();
        this.clearLocal();
        if (this.config?.mode === 'local' && this.role !== 'operator') await this.localRole('operator');
        else await this.refresh();
        this.onReset?.();
      } else {
        const item = this.snapshot?.shipments.find(row => row.shipment.id === id), declaration = this.snapshot?.declaration;
        if (action === 'upload') {
          const file = chosenFile; if (!file) throw new Error('Select a PDF or XLSX first.');
          if (file.size > 2000000) throw new Error('File exceeds 2 MB.');
          const bytes = new Uint8Array(await file.arrayBuffer());
          await this.request(`/shipments/${id}/document`, { name: file.name, base64: base64(bytes), revision: item.revision });
        } else if (action === 'upload-prepared') {
          await this.loadManifest();
          const name = this.preparedFile(item);
          if (!name) throw new Error('No prepared file is waiting for this import, so nothing was uploaded. Refresh to see its current state.');
          await this.request(`/shipments/${id}/document`, { name, base64: base64(await this.demoBytes(name)), revision: item.revision });
        } else if (action === 'prepared-result') {
          const rows = String(id ?? '').split(',').map(value => this.snapshot?.shipments.find(row => row.shipment.id === value)).filter(row => row?.demoFallback);
          if (!rows.length) throw new Error('FALLBACK_NOT_OFFERED: Nothing to complete. The step finished or is still running normally.');
          for (const row of rows) await this.request(`/shipments/${row.shipment.id}/prepared-result`, { revision: row.revision });
        } else if (action === 'filing-prepared') {
          if (!declaration?.demoFallback) throw new Error('FALLBACK_NOT_OFFERED: Nothing to complete. Wait for the registry receipt.');
          await this.request('/declaration/prepared-result', { digest: declaration.artifact.digest, revision: declaration.revision });
        } else if (action === 'verify') await this.request(`/shipments/${id}/verification`, { revision: item.revision });
        else if (action === 'verify-received') {
          const pending = VERIFIER_REPORT_IMPORTS.map(identifier => this.snapshot?.shipments.find(row => row.shipment.id === identifier))
            .filter(row => row && row.evidence?.facts && !row.evidence?.verification);
          if (!pending.length) throw new Error('No received verification report is waiting for extracted evidence.');
          for (const row of pending) await this.request(`/shipments/${row.shipment.id}/verification`, { revision: row.revision });
        }
        else if (action === 'clarify') await this.request(`/shipments/${id}/clarification`, { revision: item.revision });
        else if (action === 'customs') {
          this.customsReview = { id, revision: item.revision, customs: structuredClone(item.shipment.customs) };
          this.dialogKind = 'customs';
          const supplier = `${item.shipment.mass} ${item.shipment.massUnit}`, original = `${item.shipment.customs.mass} ${item.shipment.customs.massUnit}`;
          this.detail('Customs correction', `<p>Compare the original customs mass ${escape(original)} with supplier mass ${escape(supplier)}. The correction is recorded with your name.</p><label>Reviewed customs mass<input id="business-customs-mass" value="${escape(item.shipment.mass)}"></label><p class="qualifier">Prefilled with the supplier-declared mass ${escape(supplier)}. Change it only if your review found a different value.</p>${button('Record reviewed correction', 'save-customs', id, false, 'primary')}`);
          return;
        } else if (action === 'save-customs') {
          if (this.customsReview?.id !== id) throw new Error('Open a revision-bound customs review first.');
          await this.request(`/shipments/${id}/customs`, { revision: this.customsReview.revision, customs: { ...this.customsReview.customs, mass: document.getElementById('business-customs-mass').value,
            revision: this.customsReview.customs.revision + 1, sourceKind: 'Manual synthetic correction' } }); this.dialogKind = null; document.getElementById('detail').close();
        } else if (action === 'trace') {
          this.detail(`${escape(id)} / append-only event history`, `<pre class="trace-code">${escape(JSON.stringify(await this.request(`/shipments/${id}/trace`), null, 2))}</pre>`);
          return;
        }
        else if (action === 'source' || action === 'export') {
          const value = await this.request(action === 'source' ? `/shipments/${id}/source` : '/evidence-pack', undefined, action === 'source');
          const blob = action === 'source' ? value : new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          if (action === 'export') { this.exportedDigest = this.snapshot?.declaration?.artifact?.digest ?? null; this.dialogKind = 'export'; }
          this.detail('Authorized retained artifact', `<p><a href="${url}" download="${escape(action === 'source' ? item.document.name : 'synthetic-evidence-pack.json')}">Download retained ${action === 'source' ? 'original' : 'evidence pack'}</a></p>`);
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          return;
        } else if (action === 'prepare' && declaration?.artifact) {
          this.replacementReview = { digest: declaration.artifact.digest, revision: declaration.revision };
          this.feedback = null; this.dialogKind = 'replace';
          this.detail('Replace the annual draft?', `<p>This prepares a replacement from the current inputs and clears both Finance and Declarant approvals. It does not file anything.</p>${button('Prepare replacement and clear approvals', 'prepare-replace', '', false, 'primary')}`);
          return;
        } else if (action === 'prepare' || action === 'prepare-replace') {
          if (action === 'prepare-replace' && (this.replacementReview?.digest !== declaration?.artifact?.digest || this.replacementReview?.revision !== declaration?.revision))
            throw new Error('The reviewed draft changed. Close this dialog and review the current draft before replacing it.');
          const result = await this.request('/declaration/prepare', {});
          accepted = true;
          if (action === 'prepare-replace') { this.dialogKind = null; document.getElementById('detail').close(); }
          await this.refresh();
          if (this.snapshot?.declaration?.artifact?.digest !== result.digest) throw new Error('The prepared draft is not confirmed in the current read-back.');
        }
        else if (['finance', 'approve', 'file'].includes(action)) {
          if (!declaration?.artifact) throw new Error('Prepare and review an annual draft first.');
          const review = this.declarationReview();
          if (review.locked || review.filed) throw new Error('A mock filing already exists or is being reconciled. Review its receipt instead of submitting again.');
          if (action === 'finance' && review.finance) throw new Error('Funding is already approved for this exact draft. Continue with the declarant; do not approve again.');
          if (action === 'approve' && review.approval) throw new Error('The exact draft is already approved. Continue with mock filing; do not approve again.');
          await this.request(`/declaration/${action}`, { digest: declaration.artifact.digest, revision: declaration.revision });
          accepted = true;
          await this.refresh();
          const confirmed = this.snapshot?.declaration;
          if (action !== 'file' && confirmed?.[action === 'finance' ? 'finance' : 'approval']?.digest !== declaration.artifact.digest)
            throw new Error('The approval is not confirmed in the current read-back.');
        } else if (action === 'refresh') {
          await this.refresh();
        } else throw new Error(`Unknown business command: ${action}`);
      }
      if (!['prepare', 'prepare-replace', 'finance', 'approve', 'file', 'refresh', 'demo-reset-confirm'].includes(action)) await this.refresh();
      if (messages) {
        this.feedback = action === 'file' && this.declarationReview().filed ? filingFeedback(this.snapshot.declaration.receipt) :
          { kind: 'success', action, title: action === 'refresh' ? 'State refreshed' : 'Action confirmed', message: messages[1] };
      }
    } catch (error) {
      if (accepted) throw new Error(`The server accepted the action, but its recorded state could not be confirmed. Refresh before retrying. ${error.message}`, { cause: error });
      throw error;
    } finally {
      const focusRole = this.switchingRole;
      this.busy = false; this.switchingRole = null; this.render();
      if (focusRole) {
        if (document.getElementById('detail').open) document.getElementById('business-account')?.querySelector(`[data-business="role-${focusRole}"]`)?.focus({ preventScroll: true });
        else document.querySelector('[data-action="account"]')?.focus({ preventScroll: true });
      } else if (this.feedback?.kind === 'success') document.getElementById('business-feedback')?.focus({ preventScroll: Boolean(this.guided) });
    }
  }
}
