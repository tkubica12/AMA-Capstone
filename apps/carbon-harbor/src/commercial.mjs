import { escape } from './views.mjs';

const money = value => value == null ? 'Unknown' : `EUR ${Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const action = (label, name, id = '', disabled = false) => `<button data-business="commercial-${name}" data-business-id="${escape(id)}"${disabled ? ' disabled' : ''}>${escape(label)}</button>`;
const fields = [
  ['customer', 'Synthetic customer'], ['goal', 'Order goal'], ['tonnes', 'Additional tonnes'],
  ['salePriceEURPerTonne', 'Sales price / EUR per tonne'], ['minimumMarginEUR', 'Minimum contribution / EUR'],
  ['maximumFundingEUR', 'Maximum funding / EUR'], ['customerAdvancePercent', 'Customer advance / percent'],
  ['importDate', '2026 import date'], ['deadline', 'Delivery deadline'],
];

export class CommercialWorkspace {
  constructor(business) {
    this.business = business;
    this.snapshot = null;
    this.orderDraft = null;
    this.onInput = event => {
      const field = event.target.dataset.commercialField;
      if (field && this.snapshot?.catalog && fields.some(([key]) => key === field)) {
        this.orderDraft ??= structuredClone(this.snapshot.catalog.order);
        this.orderDraft[field] = event.target.value;
        document.querySelector('[data-business="commercial-start"]')?.setAttribute('disabled', '');
      }
    };
  }
  async read(token = this.business.token) {
    const snapshot = await this.business.request('/commercial', undefined, false, token);
    if (!snapshot || !Array.isArray(snapshot.runs) || !Array.isArray(snapshot.cases))
      throw new Error('The commercial read-back is malformed; no state was confirmed.');
    return snapshot;
  }
  async refresh() { this.snapshot = await this.read(); }
  capture(name) {
    if (name === 'seed') return document.getElementById('commercial-case').value;
    if (name === 'start') return Number(document.getElementById('commercial-turn-budget').value);
    if (name === 'save-source') return document.getElementById('commercial-source-value').value;
    return null;
  }
  panel() {
    const { business, snapshot } = this, catalog = snapshot?.catalog, busy = business.busy;
    if (!business.token) return `<section class="card"><h1>Commercial sign-in required</h1>${business.controls()}<p>Sign in to read actual offers and investigations. No result is inferred without an authenticated read-back.</p></section>`;
    const order = this.orderDraft ?? catalog?.order;
    const run = snapshot?.runs.find(item => item.id === this.selectedId) ?? snapshot?.runs[0];
    const options = (snapshot?.cases ?? []).map(name => `<option${name === (catalog?.caseName ?? 'competing-feasible-offers') ? ' selected' : ''}>${escape(name)}</option>`).join('');
    return `<div class="workspace-header"><div class="eyebrow">Additional demand / bounded advisory investigation</div><h1>Commercial opportunities</h1>
      <p>Can an additional synthetic order meet product, delivery, margin and funding constraints? Revenue is a scenario, not measured growth.</p></div>
      ${business.feedbackPanel()}<div class="workspace-grid"><section class="card"><h2>Synthetic commercial problem</h2>
      <label>Frozen case<select id="commercial-case">${options}</select></label>${action('Load selected synthetic case', 'seed', '', busy)}
      ${order ? `<div class="commercial-form">${fields.map(([key, label]) => `<label>${label}<input data-commercial-field="${key}" value="${escape(order[key])}"${busy ? ' disabled' : ''}></label>`).join('')}</div>
      <p>Product ${escape(order.product)}; existing annual volume ${escape(order.existingAnnualTonnes)} t.</p>
      ${action('Save order constraints', 'save', '', busy)}
      <label>Maximum model turns<select id="commercial-turn-budget">${[8, 4, 1, 0].map(limit => `<option value="${limit}"${limit === (catalog.caseName === 'exhausted-budget' ? 0 : 8) ? ' selected' : ''}>${limit}${limit === 0 ? ' / no paid call' : ''}</option>`).join('')}</select></label>
      ${action('Start Azure investigation', 'start', '', busy || Boolean(this.orderDraft))}
      <p>${this.orderDraft ? 'Save edited constraints before starting.' : 'A real Foundry model chooses tools; deterministic Python tools own financial results.'}
      Maximum 8 model turns / 24 tools. Only known rejected 429s can retry; unresolved paid requests never blindly repeat.</p>` : '<p>Load an explicit synthetic case. No commercial inputs are inferred from portfolio Insights.</p>'}</section>
      ${catalog ? `<section class="card"><h2>Versioned offers / source controls</h2>${catalog.offers.map(offer => `<article class="commercial-offer"><h3>${escape(offer.id)} / ${escape(offer.supplier)}</h3>
      <p>${escape(offer.source.id)} / v${offer.source.revision} / ${escape(offer.source.anchor)}</p>
      <p>Capacity ${escape(offer.capacityTonnes ?? 'Unknown')} t; arrival ${escape(offer.arrivalDate)}; goods ${money(offer.goodsEURPerTonne)}, freight ${money(offer.freightEURPerTonne)}, other ${money(offer.otherEURPerTonne)} per tonne.</p>
      ${action('Inspect exact offer and source', 'source', offer.id, busy)}${action('Review changed source', 'change', offer.id, busy)}
      ${offer.freightEURPerTonne === null ? action('Review missing freight fact', 'resolve', offer.id, busy) : ''}</article>`).join('')}</section>` : ''}</div>
      ${snapshot?.runs.length ? `<section class="card"><h2>Persisted investigations</h2>${snapshot.runs.map(item => action(`${item.startedAt} / ${item.status} / ${item.id.slice(0, 8)}`, 'select', item.id, busy)).join('')}</section>` : ''}
      ${run ? this.runPanel(run) : ''}`;
  }
  runPanel(run) {
    const busy = this.business.busy, artifact = run.artifact;
    return `<section class="card" aria-label="Current commercial investigation" aria-live="polite"><h2>Investigation / ${escape(run.status)}</h2>
      <p>${escape(run.id)} / ${run.turns} of ${run.turnLimit} model turns / ${run.toolCalls} of 24 tools.</p>
      ${run.status === 'Stale' ? '<p class="notice" role="alert">Inputs changed. This proposal cannot be approved; start a new investigation.</p>' : ''}
      ${run.message ? `<p role="status">${escape(run.code)}: ${escape(run.message)}</p>` : ''}
      ${['Queued', 'Investigating'].includes(run.status) ? action('Cancel investigation', 'cancel', run.id, busy) : ''}
      ${artifact ? `<h3>${escape(artifact.outcome)} / ${escape(artifact.selectedOfferId ?? 'No supported selection')}</h3><p>${escape(artifact.rationale)}</p>
      <p>${escape(artifact.qualification)}</p><div class="table-wrap"><table><caption>Whole-order alternatives / deterministic results</caption><thead><tr><th>Offer / source</th><th>Revenue</th><th>Landed cost</th><th>Contribution</th><th>Funding</th><th>Constraints</th></tr></thead><tbody>
      ${artifact.alternatives.map(item => `<tr><td>${escape(item.offerId)}<small>${escape(item.source.id)} / v${item.source.revision}</small></td><td>${money(item.revenueEUR)}</td><td>${money(item.landedCostEUR)}</td><td>${money(item.marginEUR)}</td><td>${money(item.requiredFundingEUR)}</td><td>${escape(item.feasible ? 'Feasible / human review required' : [...item.reasons, ...item.missing.map(field => `Unknown: ${field}`)].join('; '))}${action('Inspect calculation and sources', 'calculation', `${run.id}:${item.offerId}`, busy)}</td></tr>`).join('')}</tbody></table></div>
      <p>Unresolved facts: ${escape(artifact.factRequests.map(item => `${item.offerId}.${item.field}`).join(', ') || 'None recorded')}. No supplier message sent.</p>
      <p>Full landed-cost reserve less explicit customer advance; no assumed supplier credit. CBAM follows the import quarter, not purchase day.</p>
      <p>Human review: ${escape(run.reviewRequested?.actor ?? 'Not requested')}. Finance: ${escape(run.humanApproval?.actor ?? 'Not approved')}.</p>
      ${action('Request human review', 'review', run.id, busy || run.status !== 'Recommended' || Boolean(run.reviewRequested))}
      ${action('Record Finance review', 'approve', run.id, busy || run.status !== 'Recommended' || !run.reviewRequested || Boolean(run.humanApproval))}
      <details><summary>Exact proposal identity</summary><code>${escape(artifact.digest)}</code></details>` : '<p>No supported final proposal yet. Cancellation does not assert that an already in-flight request was stopped.</p>'}
      <details><summary>Recorded tool choices and results / no hidden reasoning</summary><pre class="trace-code">${escape(JSON.stringify(run.trace, null, 2))}</pre></details>
      <p class="qualifier">All offers and verifier exhibits are synthetic. No external order, supplier message, purchase, accredited verification or filing.</p></section>`;
  }
  async command(name, id, input) {
    const b = this.business, catalog = this.snapshot?.catalog;
    const key = `cbam-commercial-start:${b.config.clientId || 'local'}:${b.importer}`;
    let accepted = false;
    try {
      if (name === 'seed') {
        await b.request('/commercial/seed', { caseName: input }); accepted = true; this.orderDraft = null;
      } else if (name === 'save') {
        await b.request('/commercial/order', { order: this.orderDraft ?? catalog.order, revision: catalog.revision });
        accepted = true; this.orderDraft = null;
      } else if (name === 'start') {
        if (this.orderDraft) throw new Error('Save edited constraints before starting.');
        let attempt = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        if (!attempt || attempt.catalogRevision !== catalog.revision)
          attempt = { key: crypto.randomUUID(), turnLimit: input, catalogRevision: catalog.revision };
        if (attempt.turnLimit !== input) throw new Error('Retry the original saved turn budget until admission is confirmed.');
        sessionStorage.setItem(key, JSON.stringify(attempt));
        const result = await b.request('/commercial/start', attempt);
        accepted = true; this.selectedId = result.id;
        await this.refresh();
        if (!this.snapshot.runs.some(run => run.id === result.id)) throw new Error('Investigation admission is not confirmed.');
        sessionStorage.removeItem(key);
      } else if (name === 'select') { this.selectedId = id; return; }
      else if (name === 'source') {
        b.detail('Untrusted synthetic source / exact current version', `<pre class="trace-code">${escape(JSON.stringify(catalog.offers.find(offer => offer.id === id), null, 2))}</pre>`);
        return;
      } else if (name === 'change' || name === 'resolve') {
        const offer = catalog.offers.find(offer => offer.id === id);
        this.sourceReview = { offer: structuredClone(offer), revision: catalog.revision, resolve: name === 'resolve' };
        b.detail('Review a new synthetic source revision', `<p>This explicitly supplied revision invalidates prior recommendations.</p><label>${name === 'resolve' ? 'Reviewed freight / EUR per tonne' : 'Revised direct emissions / tCO2e per t clinker'}<input id="commercial-source-value" value="${name === 'resolve' ? '6' : '1.28'}"></label>${action('Record reviewed source revision', 'save-source', id)}`);
        return;
      } else if (name === 'save-source') {
        if (this.sourceReview?.offer.id !== id) throw new Error('Open an exact source review first.');
        const { offer, revision, resolve } = this.sourceReview;
        const field = resolve ? 'freightEURPerTonne' : 'direct';
        await b.request(`/commercial/offers/${id}`, { revision, offer: { ...offer, [field]: input, source: {
          ...offer.source, revision: offer.source.revision + 1, content: `Explicit synthetic reviewed revision: ${field}=${input}. Supersedes the prior source.`,
        } } });
        accepted = true; this.sourceReview = null; document.getElementById('detail').close();
      } else if (name === 'calculation') {
        const [runId, offerId] = id.split(':');
        b.detail('Deterministic breakdown / retained source version', `<pre class="trace-code">${escape(JSON.stringify(this.snapshot.runs.find(run => run.id === runId).artifact.alternatives.find(offer => offer.offerId === offerId), null, 2))}</pre>`);
        return;
      } else if (['cancel', 'review', 'approve'].includes(name)) {
        const run = this.snapshot.runs.find(run => run.id === id);
        await b.request(`/commercial/runs/${id}/${name}`, { digest: run.artifact?.digest });
        accepted = true;
      } else throw new Error(`Unknown commercial command: ${name}`);
      await this.refresh();
      const recorded = this.snapshot.runs.find(run => run.id === id);
      if (name === 'cancel' && recorded?.status !== 'Cancelled') throw new Error('Cancellation is not confirmed.');
      if (name === 'review' && !recorded?.reviewRequested) throw new Error('Human review is not confirmed.');
      if (name === 'approve' && !recorded?.humanApproval) throw new Error('Finance review is not confirmed.');
      b.feedback = { kind: 'success', title: 'Commercial state confirmed', message: 'Persisted state read back. No external order, message, purchase or filing occurred.' };
    } catch (error) {
      if (accepted || name === 'start') throw new Error(`Admission or read-back is unconfirmed. Refresh before repeating; an investigation retry must reuse its saved request key. ${error.message}`, { cause: error });
      throw error;
    }
  }
}
