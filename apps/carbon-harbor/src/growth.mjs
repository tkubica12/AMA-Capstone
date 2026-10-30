import { escape } from './views.mjs';
import { eur } from './presentation-figures.mjs';
import { PREPARED_LABEL, PREPARED_EXPLANATION, fallbackSentence, preparedNote } from './demo-fallback.mjs';

const money = value => value == null ? 'Unknown' : `EUR ${Number(value).toLocaleString('en-GB', { maximumFractionDigits: 0 })}`;
const compact = value => value == null ? 'Unknown' : eur(Number(value), 2);
const tonnes = value => value == null ? 'Unknown' : `${Number(value).toLocaleString('en-GB')} t`;
const pct = value => value == null ? '-' : `${Number(value).toFixed(1)}%`;
const action = (label, name, id = '', disabled = false, className = '') =>
  `<button class="${className}" data-business="growth-${name}" data-business-id="${escape(id)}"${disabled ? ' disabled' : ''}>${escape(label)}</button>`;
const PRODUCT = { 'grey-clinker': 'Grey clinker', 'white-clinker': 'White clinker', urea: 'Urea' };
const TOOL_LABEL = { list_signals: 'List signals', read_signal: 'Read', list_supply: 'List supply', evaluate_match: 'Evaluate', record_missing_fact: 'Record missing fact', conclude: 'Conclude' };
const RUNNING = ['Queued', 'Scanning', 'Investigating'];
// Supplier origins for the illustrative 3D arcs; customer locations come from the signals.
export const SUPPLY_ORIGINS = Object.freeze({
  'SUP-SOKHNA': [32.35, 29.6], 'SUP-WHITE': [32.35, 29.6], 'SUP-TANGIER': [-5.5, 35.88],
  'SUP-ANATOLIA': [36.17, 36.58], 'SUP-ODESA': [30.7, 46.5], 'SUP-DNIPRO': [30.7, 46.5],
});

export class GrowthWorkspace {
  constructor(business) {
    this.business = business;
    this.snapshot = null;
    this.selectedRun = null;
  }
  async read(token = this.business.token) {
    const snapshot = await this.business.request('/growth', undefined, false, token);
    if (!snapshot || !Array.isArray(snapshot.runs) || !Array.isArray(snapshot.supply) || !Array.isArray(snapshot.offers))
      throw new Error('The growth read-back is malformed; no state was confirmed.');
    return snapshot;
  }
  async refresh() { this.snapshot = await this.read(); }
  currentRun() { return this.snapshot?.runs.find(run => run.id === this.selectedRun) ?? this.snapshot?.runs[0] ?? null; }
  signalStatus(run) {
    const status = {};
    for (const item of run?.artifact?.opportunities ?? []) status[item.signalId] = 'opportunity';
    for (const item of run?.artifact?.declined ?? []) status[item.signalId] = 'declined';
    for (const item of run?.artifact?.needsFacts ?? []) status[item.signalId] = 'needs';
    return status;
  }
  overlay() {
    const catalog = this.snapshot?.catalog;
    if (!catalog) return null;
    const run = this.currentRun(), status = this.signalStatus(run), active = new Set((run?.progress?.lastTools ?? []).map(tool => tool.signalId).filter(Boolean));
    const opportunities = run?.artifact?.opportunities ?? [];
    return {
      markers: catalog.signals.map(signal => ({ id: signal.id, lon: signal.lon, lat: signal.lat, tonnes: Number(signal.tonnes),
        status: status[signal.id] ?? (RUNNING.includes(run?.status) && active.has(signal.id) ? 'active' : 'signal') })),
      arcs: opportunities.filter(item => SUPPLY_ORIGINS[item.supplyId]).map(item => ({ id: item.id, from: SUPPLY_ORIGINS[item.supplyId], to: [item.signal.lon, item.signal.lat] })),
    };
  }
  supplyPanel() {
    const supply = this.snapshot?.supply ?? [];
    if (!this.snapshot?.catalog) return `<h2>Supply from the compliance portfolio</h2><p>Load the market signals to see which suppliers carry verified evidence.</p>`;
    return `<div class="eyebrow">Linked to compliance evidence</div><h2>Our supply options</h2>
      <div class="growth-supply">${supply.map(option => `<article class="growth-supply-row ${option.evidence.status.toLowerCase()}">
        <div><strong>${escape(option.supplier.replace(/^Demo /, ''))}</strong><small>${escape(option.origin)} / ${escape(PRODUCT[option.product] ?? option.product)} / ${tonnes(option.availableTonnes)}</small></div>
        <span class="growth-evidence">${escape(option.evidence.status)}</span>
        <dl><div><dt>Intensity</dt><dd>${escape(option.evidence.intensity)} <small>default ${escape(option.evidence.defaultIntensity)}</small></dd></div>
        <div><dt>CBAM / t</dt><dd>${money(option.cbamPerTonneEUR)} <small>default ${money(option.defaultCbamPerTonneEUR)}</small></dd></div></dl></article>`).join('')}</div>
      <p class="qualifier">Verified status and intensity are read live from the compliance portfolio (${escape(supply.map(option => option.evidence.shipmentId).join(', '))}).</p>`;
  }
  panel() {
    const { business, snapshot } = this, busy = business.busy, catalog = snapshot?.catalog;
    if (!business.token) return `<section class="card"><h1>Sign-in required</h1>${business.controls()}</section>`;
    if (!snapshot) return '<section class="card"><h1>Opportunity radar</h1><p>Loading the growth read-back...</p></section>';
    const commercial = business.role === 'commercial' || business.principal?.roles?.includes(`${business.importer}.commercial`);
    const run = this.currentRun(), status = this.signalStatus(run), running = RUNNING.includes(run?.status);
    const header = `<div class="workspace-header"><div class="eyebrow">Growth / bounded AI agent, deterministic numbers</div><h1>Opportunity radar</h1>
      <p>Which market signals can we win profitably, because our supplier evidence is verified?</p></div>${business.feedbackPanel()}`;
    if (!catalog) return `${header}<section class="card growth-empty"><h2>No market signals loaded</h2><p>Load eight Iberian tenders, customer requests and sustainability programmes.</p>
      ${action('Load market signals', 'seed', '', busy || !commercial, 'primary')}${commercial ? '' : '<p class="qualifier">Requires the Commercial role.</p>'}</section>`;
    const signals = `<section class="card growth-signals"><h2>Market signals <span class="count">${catalog.signals.length}</span></h2>
      <div class="growth-signal-list">${catalog.signals.map(signal => `<article class="growth-signal ${status[signal.id] ?? ''}">
        <div><strong>${escape(signal.customer.replace(/^Demo /, ''))}</strong><small>${escape(signal.kind)} / ${escape(signal.city)}</small></div>
        <span>${escape(PRODUCT[signal.product] ?? signal.product)}, ${tonnes(signal.tonnes)}</span>
        <span>${signal.priceEURPerTonne == null ? 'Price not stated' : `EUR ${escape(signal.priceEURPerTonne)}/t${Number(signal.lowCarbonPremiumEURPerTonne) ? ` +${escape(signal.lowCarbonPremiumEURPerTonne)} premium` : ''}`}</span>
        <span>${signal.maxIntensity ? `Max ${escape(signal.maxIntensity)} tCO2e/t` : signal.requiresVerifiedEvidence ? 'Verified data required' : 'Price-driven'}</span>
        <em class="growth-chip ${status[signal.id] ?? 'open'}">${escape({ opportunity: 'Opportunity', declined: 'Declined', needs: 'Needs facts' }[status[signal.id]] ?? (running ? 'Checking' : 'Open'))}</em></article>`).join('')}</div></section>`;
    const scan = `<section class="card growth-progress"><div class="growth-scan-head"><h2>AI opportunity scan</h2>
      ${action(run && !running ? 'Run a new scan' : 'Start AI opportunity scan', 'scan', '', busy || running || !commercial, 'primary')}
      ${running ? action('Cancel', 'cancel', run.id, busy) : ''}</div>
      ${run?.demoFallback ? `<div class="notice demo-fallback"><strong>${escape(fallbackSentence(run.demoFallback))}</strong><p>${escape(PREPARED_EXPLANATION)}</p>${action(PREPARED_LABEL, 'prepared', run.id, busy || !commercial, 'fallback')}</div>` : ''}
      ${run?.preparedResult ? `<p class="qualifier prepared-note">${escape(preparedNote(run.preparedResult))} Every signal was evaluated by the deterministic tools; no model output was used for this conclusion.</p>` : ''}
      ${run ? this.progress(run) : '<p>The agent lists signals and supply, reads each source, evaluates every compatible match with deterministic tools and concludes. It cannot approve, send or order anything.</p>'}</section>`;
    return header + this.offers() + `<div class="growth-grid">${signals}${scan}</div>` + (run?.artifact ? this.results(run, commercial) : '');
  }
  progress(run) {
    const progress = run.progress, tools = progress?.lastTools ?? [];
    const recorded = (run.trace ?? []).flatMap(turn => (turn.tools ?? []).map(tool => ({ turn: turn.turn, name: tool.name, signalId: tool.arguments?.signalId, supplyId: tool.arguments?.supplyId, status: tool.result?.status ?? tool.status ?? (tool.result?.rejected ? 'Rejected' : 'Done') })));
    const recent = (RUNNING.includes(run.status) ? tools : recorded).slice(-10);
    return `<p class="growth-run-status" data-status="${escape(run.status)}"><strong>${escape(run.status)}</strong> / ${run.turns ?? progress?.turn ?? 0} of ${run.turnLimit ?? '-'} model turns / ${run.toolCalls ?? progress?.toolCalls ?? 0} tool calls${run.message ? ` / ${escape(run.message)}` : ''}</p>
      <ol class="growth-tools">${recent.map(tool => `<li><span>${escape(TOOL_LABEL[tool.name] ?? tool.name)}</span><small>${escape([tool.signalId, tool.supplyId, tool.field].filter(Boolean).join(' x '))}</small><em>${escape(tool.status ?? '')}</em></li>`).join('')}</ol>
      ${this.corrections(run)}
      ${run.artifact?.summary ? `<p class="growth-summary">${escape(run.artifact.summary)}</p>` : ''}
      <details class="growth-trace"><summary>Recorded tool calls and results (no hidden reasoning)</summary><pre class="trace-code">${escape(JSON.stringify(run.trace ?? [], null, 2))}</pre></details>`;
  }
  corrections(run) {
    const rejected = (run.trace ?? []).flatMap(turn => (turn.tools ?? []).filter(tool => tool.status === 'rejected' || tool.result?.rejected)
      .map(tool => ({ turn: turn.turn, name: tool.name, message: tool.result?.problems?.[0]?.message ?? tool.result?.message ?? tool.result?.code ?? '' })));
    if (!rejected.length) return '';
    return `<div class="growth-corrections"><strong>Evaluator rejected ${rejected.length} step${rejected.length === 1 ? '' : 's'}; the agent corrected course</strong>
      <ul>${rejected.slice(0, 3).map(item => `<li>Turn ${item.turn}, ${escape(TOOL_LABEL[item.name] ?? item.name)}: ${escape(item.message).slice(0, 220)}</li>`).join('')}</ul></div>`;
  }
  results(run, commercial) {
    const artifact = run.artifact, offers = this.snapshot.offers, busy = this.business.busy;
    const stale = run.status === 'Stale';
    const rows = artifact.opportunities.map((item, index) => {
      const prepared = offers.find(offer => offer.opportunityId === item.id && offer.runId === run.id);
      return `<tr class="${index === 0 ? 'top' : ''}"><td><strong>${escape(item.signal.customer.replace(/^Demo /, ''))}</strong><small>${escape(item.signal.title)} / ${escape(item.signal.city)}</small><p class="growth-pitch">Agent rationale: ${escape(item.pitch)}</p></td>
        <td>${escape(item.supplier.replace(/^Demo /, ''))}<small>${escape(item.evidenceStatus)} ${escape(item.intensity ?? '')}${item.threshold ? ` (max ${escape(item.threshold)})` : ''}</small></td>
        <td class="num">${tonnes(item.tonnes)}<small>EUR ${escape(item.pricePerTonneEUR)}/t${item.premiumApplied ? ' incl. premium' : ''}</small></td>
        <td class="num">${compact(item.revenueEUR)}</td><td class="num good">${compact(item.marginEUR)}<small>${pct(item.marginPercent)}</small></td>
        <td class="num ${Number(item.benchmark?.marginEUR) < 0 ? 'bad' : ''}">${compact(item.benchmark?.marginEUR)}<small>${pct(item.benchmark?.marginPercent)}</small></td>
        <td>${prepared ? `<span class="growth-chip opportunity">${escape(prepared.status)}</span>` : action('Prepare offer', 'offer', `${run.id}:${item.id}`, busy || stale || !commercial)}</td></tr>`;
    }).join('');
    return `<section class="card growth-opportunities"><h2>Opportunities <span class="count">${artifact.opportunities.length}</span></h2>
      <div class="growth-totals"><div><span>Revenue</span><strong>${compact(artifact.totals.revenueEUR)}</strong></div><div><span>Margin</span><strong>${compact(artifact.totals.marginEUR)}</strong></div>
      <div><span>Volume</span><strong>${tonnes(artifact.totals.tonnes)}</strong></div><div><span>CBAM saved vs default values</span><strong>${compact(artifact.totals.cbamAdvantageEUR)}</strong></div></div>
      ${stale ? '<p class="notice" role="alert">Supplier evidence or signals changed after this scan. Run a new scan before preparing offers.</p>' : ''}
      <div class="table-wrap"><table><caption>Ranked by margin. Last column: same deal for an importer on default values.</caption><thead><tr><th>Customer</th><th>Supply / evidence</th><th>Volume / price</th><th>Revenue</th><th>Our margin</th><th>Margin on default values</th><th>Offer</th></tr></thead><tbody>${rows}</tbody></table></div></section>
      <section class="card growth-declined"><h2>Declined and open</h2><ul>${artifact.declined.map(item => `<li><strong>${escape(item.signal.customer.replace(/^Demo /, ''))}</strong> ${escape(item.reason)}</li>`).join('')}
      ${artifact.needsFacts.map(item => `<li class="needs"><strong>${escape(item.signal.customer.replace(/^Demo /, ''))}</strong> Needs facts: ${escape(item.fields.join(', '))}. Recorded, no message sent.</li>`).join('')}</ul></section>`;
  }
  offers() {
    const offer = this.snapshot.offers[0], busy = this.business.busy;
    if (!offer) return '';
    const roles = this.business.principal?.roles ?? [], scope = this.business.importer;
    const canSubmit = roles.includes(`${scope}.commercial`), canApprove = roles.includes(`${scope}.finance`);
    const emissions = offer.embeddedEmissions ?? {};
    return `<section class="card growth-offer" data-status="${escape(offer.status)}"><div class="growth-scan-head"><h2>Offer ${escape(offer.id)} <span class="growth-chip ${offer.status === 'Approved' ? 'opportunity' : 'open'}">${escape(offer.status)}</span></h2>
      ${offer.status === 'Draft' ? action('Submit to Finance', 'submit', offer.id, busy || !canSubmit, 'primary') : ''}
      ${offer.status === 'Submitted' ? action('Approve offer', 'approve', offer.id, busy || !canApprove, 'primary') : ''}</div>
      <div class="growth-offer-grid"><div class="growth-customer-view"><div class="eyebrow">Customer view / what Finance approves</div><h3>${escape(offer.customer.replace(/^Demo /, ''))}</h3><p>${escape(offer.title)}, ${escape(offer.city)}</p>
      <p>${escape(offer.customerStatement ?? '')}</p><p><strong>Total ${compact(offer.totalEUR)}</strong>, valid until ${escape(offer.validUntil)}.</p><small>Emissions source: ${escape(emissions.shipmentId ?? '')} / ${escape((emissions.sourceDigest ?? '').slice(0, 12))}</small></div>
      <div class="growth-internal-view"><div class="eyebrow">Internal / never in the offer</div><h3>${escape(offer.internal?.supplier ?? '')}</h3>
      <p>Landed ${compact(offer.internal?.landedCostEUR)}, margin ${compact(offer.internal?.marginEUR)} (${pct(offer.internal?.marginPercent)}), CBAM saved vs default values ${compact(offer.internal?.cbamAdvantageEUR)}.</p>
      <p class="growth-pitch">Agent rationale: ${escape(offer.internal?.agentRationale ?? offer.pitch ?? '')}</p></div></div>
      <p class="qualifier">${offer.status === 'Approved' ? escape(offer.delivery ?? 'Ready to send.') : 'Commercial prepares and submits; Finance approves.'}</p></section>`;
  }
  async command(name, id) {
    const b = this.business, snapshot = this.snapshot;
    const key = `cbam-growth-scan:${b.config.clientId || 'local'}:${b.importer}`;
    let accepted = false;
    try {
      if (name === 'seed') { await b.request('/growth/seed', {}); accepted = true; }
      else if (name === 'scan') {
        let attempt = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        if (!attempt || attempt.catalogRevision !== snapshot.catalog.revision || attempt.dependencies !== snapshot.dependencies)
          attempt = { key: crypto.randomUUID(), turnLimit: snapshot.limits?.modelTurns ?? 10, catalogRevision: snapshot.catalog.revision, dependencies: snapshot.dependencies };
        sessionStorage.setItem(key, JSON.stringify(attempt));
        const result = await b.request('/growth/scan', { key: attempt.key, turnLimit: attempt.turnLimit, catalogRevision: attempt.catalogRevision });
        accepted = true; this.selectedRun = result.id; sessionStorage.removeItem(key);
      } else if (name === 'cancel') { await b.request(`/growth/runs/${id}/cancel`, {}); accepted = true; }
      else if (name === 'prepared') {
        const run = snapshot.runs.find(item => item.id === id);
        if (!run?.demoFallback) throw new Error('FALLBACK_NOT_OFFERED: Nothing to complete. The scan finished or is still running normally.');
        await b.request(`/growth/runs/${id}/prepared-result`, { revision: run.revision }); accepted = true; this.selectedRun = id;
      }
      else if (name === 'offer') {
        const [runId, opportunityId] = id.split(':'), run = snapshot.runs.find(item => item.id === runId);
        await b.request('/growth/offers', { runId, opportunityId, digest: run.artifact.digest }); accepted = true;
      } else if (name === 'submit' || name === 'approve') {
        const offer = snapshot.offers.find(item => item.id === id);
        await b.request(`/growth/offers/${id}/${name}`, { digest: offer.digest }); accepted = true;
      } else throw new Error(`Unknown growth command: ${name}`);
      await this.refresh();
      b.feedback = { kind: 'success', title: 'Recorded', message: {
        seed: 'Eight market signals loaded. Supply evidence is read from the compliance portfolio.',
        scan: 'Scan admitted. The agent is investigating; results appear as tools complete.',
        cancel: 'Cancellation recorded.', offer: 'Offer draft prepared from the evaluated opportunity.',
        prepared: 'Prepared result recorded: every signal was evaluated by the deterministic tools and the conclusion is marked in the trace.',
        submit: 'Offer submitted to Finance for approval of the customer view and margin.', approve: 'Offer approved by Finance. Ready to send.',
      }[name] };
    } catch (error) {
      if (accepted) throw new Error(`The server accepted the action, but the read-back is unconfirmed. Refresh before retrying. ${error.message}`, { cause: error });
      throw error;
    }
  }
}
