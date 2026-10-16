import { PILOT_RULES, calculate, validateShipment, reconcile, hash, requireFact, DomainError, massTonnes, decimal, text } from './domain.mjs';
import { buildInsights } from './insights.mjs';
import { randomUUID } from 'node:crypto';

const shipmentStream = id => `shipment/${id}`;
export function authorize(actor, scope, role) {
  requireFact(actor?.roles?.includes(`${scope}.${role}`), 'FORBIDDEN', `The ${role} role for this importer is required.`, 403);
}
const dependencies = (shipments, rules) => hash({ rules, inputs: shipments.map(item => ({
  id: item.shipment.id, inputRevision: item.inputRevision, evidence: item.evidence, document: item.document?.digest,
  calculation: item.calculation?.inputHash, customs: item.shipment.customs,
})) });
export class Service {
  constructor(store, documents, options = {}) { Object.assign(this, { store, documents, options }); }
  async unlocked(tx) {
    const declaration = await tx.get('declaration/2026');
    requireFact(!['Dispatching', 'OutcomeUnknown'].includes(declaration.status), 'DISPATCH_LOCK', 'Resolve the outstanding filing outcome before changing dependencies.', 409);
  }
  async register(scope, shipment, actor) {
    authorize(actor, scope, 'operator'); validateShipment(shipment);
    requireFact(scope === shipment.importer, 'IMPORTER_MISMATCH', 'The shipment belongs to another importer.', 403);
    return this.store.write(scope, async tx => {
      await this.unlocked(tx);
      if (!(await tx.get('rules')).revision) await tx.append('rules', 'RulesInstalled', PILOT_RULES);
      const prior = await tx.get(shipmentStream(shipment.id));
      if (prior.revision) { requireFact(prior.registrationHash === hash(shipment), 'SHIPMENT_CONFLICT', 'This shipment identifier already has different facts.', 409); return { duplicate: true }; }
      const registered = await tx.list('shipment/');
      requireFact(!registered.some(item => item.shipment.customs?.lineId === shipment.customs?.lineId), 'DUPLICATE_CUSTOMS', 'A customs import line must not be registered twice.', 409);
      await tx.append(shipmentStream(shipment.id), 'ShipmentRegistered', shipment);
      return { id: shipment.id, status: 'AwaitingEvidence' };
    });
  }
  async attach(scope, id, document, actor, expected) {
    authorize(actor, scope, 'operator');
    requireFact(Number.isInteger(expected) && expected > 0, 'REVISION_REQUIRED', 'A positive expected stream revision is required.');
    return this.store.write(scope, async tx => {
      await this.unlocked(tx);
      const item = await tx.get(shipmentStream(id));
      requireFact(item.shipment, 'NOT_FOUND', 'Shipment not found.', 404);
      requireFact(document.key.startsWith(`${scope}/${id}/`), 'DOCUMENT_SCOPE', 'Document belongs to another scope.', 403);
      const event = await tx.append(shipmentStream(id), 'SourceRetained', document, expected);
      tx.enqueue('evidence', { kind: 'extract', id, inputRevision: item.inputRevision + 1, sourceRevision: event.seq });
      return { queued: true };
    });
  }
  async correctCustoms(scope, id, customs, actor, expected) {
    authorize(actor, scope, 'operator');
    requireFact(Number.isInteger(expected) && expected > 0, 'REVISION_REQUIRED', 'A positive expected stream revision is required.');
    return this.store.write(scope, async tx => {
      await this.unlocked(tx);
      const item = await tx.get(shipmentStream(id)); requireFact(item.shipment, 'NOT_FOUND', 'Shipment not found.', 404);
      reconcile(item.shipment, customs);
      const all = await tx.list('shipment/');
      requireFact(!all.some(other => other.shipment.id !== id && other.shipment.customs?.lineId === customs.lineId), 'DUPLICATE_CUSTOMS', 'Customs line belongs to another shipment.', 409);
      await tx.append(shipmentStream(id), 'CustomsCorrected', customs, expected);
      tx.enqueue(item.document && !item.evidence ? 'evidence' : 'calculation', { kind: item.document && !item.evidence ? 'extract' : 'calculate', id, inputRevision: item.inputRevision + 1 });
      return { queued: true };
    });
  }
  async syntheticVerification(scope, id, actor, expected) {
    authorize(actor, scope, 'operator');
    requireFact(Number.isInteger(expected) && expected > 0, 'REVISION_REQUIRED', 'A positive expected stream revision is required.');
    return this.store.write(scope, async tx => {
      await this.unlocked(tx);
      const item = await tx.get(shipmentStream(id));
      requireFact(item.evidence?.facts, 'EVIDENCE_MISSING', 'Extract and validate evidence first.');
      const evidence = { ...item.evidence, verification: { kind: 'SYNTHETIC_VERIFIER_FIXTURE', installation: item.shipment.installation,
        period: '2026', artifactHash: hash(item.evidence.facts), qualification: 'Fake fixture, not real accredited verification.' } };
      await tx.append(shipmentStream(id), 'VerificationAttached', evidence, expected);
      tx.enqueue('calculation', { kind: 'calculate', id, inputRevision: item.inputRevision + 1 });
      return { queued: true, simulated: true };
    });
  }
  async installRules(scope, rules, actor) {
    authorize(actor, scope, 'operator');
    requireFact(rules?.status === PILOT_RULES.status && typeof rules.id === 'string' && rules.id !== PILOT_RULES.id, 'RULES_CONTRACT', 'Install an explicitly versioned synthetic ruleset, not a production legal assertion.');
    return this.store.write(scope, async tx => {
      await this.unlocked(tx); await tx.append('rules', 'RulesInstalled', rules);
      for (const item of await tx.list('shipment/')) if (item.evidence) {
        await tx.append(shipmentStream(item.shipment.id), 'RecalculationRequested', { ruleset: rules.id });
        tx.enqueue('calculation', { kind: 'calculate', id: item.shipment.id, inputRevision: item.inputRevision });
      }
      return { queued: true };
    });
  }
  async clarify(scope, id, actor, expected) {
    authorize(actor, scope, 'operator');
    requireFact(Number.isInteger(expected) && expected > 0, 'REVISION_REQUIRED', 'A positive stream revision is required.');
    return this.store.write(scope, async tx => {
      const item = await tx.get(shipmentStream(id));
      requireFact(item.shipment, 'NOT_FOUND', 'Shipment not found.', 404);
      const request = { adapter: 'MOCK_SUPPLIER_REQUEST_NO_MESSAGE_SENT', sourceHash: item.document?.digest ?? null,
        actor: actor.id, reason: item.exception?.message ?? 'Request eligible installation/period verifier evidence.', at: new Date().toISOString() };
      await tx.append(shipmentStream(id), 'SupplierClarificationRequested', request, expected);
      return request;
    });
  }
  async process(message, consumer) {
    const { scope, body } = message, delivery = { consumer, id: message.id };
    if (consumer === 'evidence') {
      const current = await this.store.read(scope, shipmentStream(body.id));
      requireFact(current, 'NOT_FOUND', 'Queued shipment does not exist.');
      const seen = await this.store.driver.query('SELECT id FROM inbox WHERE scope=@scope AND consumer=@consumer AND id=@id', { scope, ...delivery });
      if (seen.length) return { duplicate: true };
      if (current.inputRevision !== body.inputRevision) return this.store.write(scope, () => ({ superseded: true }), delivery);
      let evidence, rejection;
      let claimed = false;
      try {
        const claim = await this.store.claimExtraction(scope, message.id); claimed = Boolean(claim.claimed);
        if (claim.cached) ({ evidence, rejection } = claim.cached);
        else evidence = await this.documents.extract(current.document, current.shipment);
      }
      catch (error) {
        if (!(error instanceof DomainError)) throw error;
        rejection = { code: error.code, message: error.message, sourceHash: current.document.digest, next: 'Inspect source and upload a corrected revision; no fallback value was invented.' };
      }
      if (claimed) await this.store.completeExtraction(scope, message.id, { evidence: evidence ?? null, rejection: rejection ?? null });
      return this.store.write(scope, async tx => {
        const item = await tx.get(shipmentStream(body.id));
        if (item.inputRevision !== body.inputRevision) return { superseded: true };
        await tx.append(shipmentStream(body.id), rejection ? 'EvidenceRejected' : 'EvidenceExtracted', rejection ?? evidence);
        if (evidence) tx.enqueue('calculation', { kind: 'calculate', id: body.id, inputRevision: item.inputRevision });
        return { status: rejection ? 'NeedsReview' : 'CalculationQueued' };
      }, delivery);
    }
    if (consumer === 'calculation') return this.store.write(scope, async tx => {
      const item = await tx.get(shipmentStream(body.id)), { rules } = await tx.get('rules');
      if (item.inputRevision !== body.inputRevision || !item.evidence) return { superseded: true };
      try {
        const baseline = calculate(item.shipment, item.evidence, rules, 'default');
        const actual = item.evidence.verification ? calculate(item.shipment, item.evidence, rules, 'actual') : null;
        const reconciliation = reconcile(item.shipment, item.shipment.customs);
        await tx.append(shipmentStream(body.id), 'CalculationCompleted', {
          calculation: actual ?? baseline, comparison: actual ? { default: baseline, actual } : null, reconciliation,
          delivery: { id: message.id, loadId: body.loadId ?? null, queuedAt: body.queuedAt ?? null, brokerEnqueuedAt: body.brokerEnqueuedAt ?? null },
        });
        tx.enqueue('reporting', { kind: 'projection', id: body.id, loadId: body.loadId ?? null, sourceMessageId: message.id });
        return { calculated: true };
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        await tx.append(shipmentStream(body.id), 'EvidenceRejected', { code: error.code, message: error.message, next: 'Review input or synthetic rule contract.' });
        return { status: 'NeedsReview' };
      }
    }, delivery);
    requireFact(consumer === 'reporting', 'UNKNOWN_CONSUMER', 'Unknown worker pool.');
    if (body.kind === 'filing' || body.kind === 'filing-reconcile') {
      const declaration = await this.store.read(scope, 'declaration/2026');
      requireFact(declaration && ['Dispatching', 'OutcomeUnknown', 'FiledSimulated'].includes(declaration.status) && declaration.artifact.digest === body.digest, 'STALE_DISPATCH', 'Dispatch is not authorised for this artifact.', 409);
      if (declaration.status === 'FiledSimulated') return this.store.write(scope, () => ({ duplicate: true }), delivery);
      const fault = await this.store.write(scope, async tx => {
        const current = await tx.get('declaration/2026');
        if (current.fault) await tx.append('declaration/2026', 'FaultConsumed', { fault: current.fault });
        return current.fault;
      });
      if (this.options.timeoutBeforeEffect || fault === 'before-effect') {
        this.options.timeoutBeforeEffect = false;
        throw new DomainError('MOCK_TIMEOUT_BEFORE_EFFECT', 'Injected timeout before the mock registry effect. The original dispatch key remains durable.', 504);
      }
      const receipt = await this.store.effect(scope, `${scope}-${body.digest}`, body.digest);
      if ((this.options.timeoutAfterEffect || fault === 'after-effect') && body.kind === 'filing') {
        this.options.timeoutAfterEffect = false;
        return this.store.write(scope, async tx => {
          if ((await tx.get('declaration/2026')).status === 'FiledSimulated') return { duplicate: true };
          await tx.append('declaration/2026', 'OutcomeUnknown', { digest: body.digest, recovery: 'Read the durable mock registry by idempotency key before retrying.' });
          tx.enqueue('reporting', { kind: 'filing-reconcile', digest: body.digest });
          return { status: 'OutcomeUnknown' };
        }, delivery);
      }
      return this.store.write(scope, async tx => {
        const item = await tx.get('declaration/2026');
        if (item.status !== 'FiledSimulated') await tx.append('declaration/2026', 'FilingAcknowledged', receipt);
        return { receipt };
      }, delivery);
    }
    return this.store.write(scope, async tx => {
      const shipments = await tx.list('shipment/'), { rules } = await tx.get('rules');
      await tx.append('insights', 'InsightsProjected', buildInsights(shipments, rules));
      return { projected: true };
    }, delivery);
  }
  async load(scope, actor, count) {
    authorize(actor, scope, 'operator');
    requireFact(Number.isInteger(count) && count > 0 && count <= 200, 'LOAD_CAP', 'A synthetic cloud load run is bounded to 200 original calculation deliveries.');
    return this.store.write(scope, async tx => {
      const shipments = await tx.list('shipment/');
      requireFact(shipments.length && shipments.every(item => item.status === 'Ready'), 'NOT_READY', 'Complete the portfolio before measuring queue load.');
      const id = randomUUID(), queuedAt = new Date().toISOString(), originalIds = [];
      for (let index = 0; index < count; index++) {
        const item = shipments[index % shipments.length], body = { kind: 'calculate', id: item.shipment.id, inputRevision: item.inputRevision, loadId: id, queuedAt };
        const original = tx.enqueue('calculation', body); originalIds.push(original);
        if (index % 10 === 0) tx.enqueue('calculation', { ...body, deliveryId: original });
      }
      const load = { id, originalIds, duplicateDeliveries: Math.ceil(count / 10), queuedAt, qualifier: 'Real broker/calculation/projection load; extraction, AIS and registry effects are excluded.' };
      await tx.append(`load/${id}`, 'LoadStarted', load);
      return load;
    });
  }
  async loadStatus(scope, actor, id) {
    authorize(actor, scope, 'operator');
    const { load } = await this.store.read(scope, `load/${id}`) ?? {};
    requireFact(load, 'NOT_FOUND', 'Load run not found.', 404);
    const inbox = await this.store.driver.query('SELECT consumer,id FROM inbox WHERE scope=@scope', { scope });
    const outbox = await this.store.driver.query('SELECT id,body FROM outbox WHERE scope=@scope AND queue=@queue', { scope, queue: 'reporting' });
    const delivered = new Set(inbox.map(item => `${item.consumer}/${item.id}`));
    const projections = outbox.filter(item => JSON.parse(item.body).loadId === id);
    const rows = await this.store.driver.query('SELECT body,knownAt FROM events WHERE scope=@scope AND type=@type ORDER BY knownAt', { scope, type: 'CalculationCompleted' });
    const samples = rows.filter(row => JSON.parse(row.body).delivery?.loadId === id).map(row => {
      const { delivery } = JSON.parse(row.body);
      return { endToEndMilliseconds: Date.parse(row.knownAt) - Date.parse(load.queuedAt),
        brokerAgeMilliseconds: delivery.brokerEnqueuedAt ? Date.parse(row.knownAt) - Date.parse(delivery.brokerEnqueuedAt) : null };
    });
    return { ...load, calculated: load.originalIds.filter(key => delivered.has(`calculation/${key}`)).length,
      projected: projections.filter(item => delivered.has(`reporting/${item.id}`)).length, samples };
  }
  async prepare(scope, actor) {
    authorize(actor, scope, 'operator');
    return this.store.write(scope, async tx => {
      await this.unlocked(tx);
      const shipments = await tx.list('shipment/'), { rules } = await tx.get('rules');
      requireFact(shipments.length > 0 && shipments.every(item => item.status === 'Ready' && item.reconciliation?.status === 'Matched'), 'NOT_READY', 'Every relevant annual import must be calculated and reconciled; unresolved lines cannot be omitted.');
      const totalMass = shipments.reduce((sum, item) => sum + massTonnes(item.shipment), 0n);
      const exempt = totalMass <= decimal(rules.thresholdTonnes);
      const contract = { importer: scope, year: 2026, qualification: rules.status, dependencies: dependencies(shipments, rules), ruleset: rules.id,
        totalMassTonnes: text(totalMass), exempt, certificateQuantity: exempt ? '0.000000' : text(shipments.reduce((sum, item) => sum + decimal(item.calculation.certificates), 0n)),
        lines: shipments.map(item => ({ id: item.shipment.id, sourceHash: item.document.digest, inputRevision: item.inputRevision, result: item.calculation })),
        financeProposal: {
          kind: 'SYNTHETIC_FUNDING_PROPOSAL_NOT_PURCHASE',
          fundingEUR: exempt ? '0.00' : text(shipments.reduce((sum, item) => sum + decimal(item.calculation.exposureEUR), 0n), 2),
          priceBasis: 'Existing obligation uses its import-quarter price; no purchase-day repricing.',
          purchaseWindow: '2027-02-01 through 2027-09-30', holdings: 'Not connected; quantities are before any existing holdings.',
          recommendation: 'Improve eligible evidence coverage, review funding and holdings. Do not buy certificates in 2026.',
          executablePurchase: false,
        }, adapter: 'MOCK_REGISTRY_NOT_REAL_FILING' };
      const artifact = { ...contract, digest: hash(contract), preparedAt: new Date().toISOString() };
      await tx.append('declaration/2026', 'DeclarationPrepared', artifact);
      return artifact;
    });
  }
  async approval(scope, role, actor, digest, expected) {
    authorize(actor, scope, role);
    requireFact(Number.isInteger(expected) && expected > 0, 'REVISION_REQUIRED', 'A positive expected draft revision is required.');
    return this.store.write(scope, async tx => {
      const declaration = await tx.get('declaration/2026');
      requireFact(['Draft', 'Approved'].includes(declaration.status) && declaration.artifact?.digest === digest, 'ARTIFACT_REVISION', 'Approve the exact current draft, not a general portfolio.', 409);
      const shipments = await tx.list('shipment/'), { rules } = await tx.get('rules');
      requireFact(shipments.every(item => item.status === 'Ready'), 'NOT_READY', 'Pending recalculation cannot be approved.');
      requireFact(declaration.artifact.dependencies === dependencies(shipments, rules), 'STALE_APPROVAL', 'Inputs or rules changed; prepare and review a new artifact.', 409);
      if (role === 'declarant') requireFact(declaration.finance?.digest === digest, 'FINANCE_REQUIRED', 'Finance review and declarant sign-off are separate.');
      await tx.append('declaration/2026', role === 'finance' ? 'FinanceApproved' : 'DeclarationApproved', {
        digest, actor: actor.id, role, at: new Date().toISOString(), auth: actor.kind, simulatedBusinessArtifact: true,
      }, expected);
      return { approved: true, digest, role, simulatedBusinessArtifact: true };
    });
  }
  async file(scope, actor, digest, expected) {
    authorize(actor, scope, 'declarant');
    requireFact(Number.isInteger(expected) && expected > 0, 'REVISION_REQUIRED', 'A positive expected draft revision is required.');
    return this.store.write(scope, async tx => {
      const declaration = await tx.get('declaration/2026'), shipments = await tx.list('shipment/'), { rules } = await tx.get('rules');
      requireFact(shipments.every(item => item.status === 'Ready'), 'NOT_READY', 'Pending recalculation cannot be dispatched.');
      requireFact(declaration.status === 'Approved' && declaration.approval?.digest === digest && declaration.finance?.digest === digest &&
        declaration.artifact.digest === digest, 'SIGNOFF_REQUIRED', 'Exact-revision finance and declarant approvals are mandatory.');
      requireFact(declaration.artifact.dependencies === dependencies(shipments, rules), 'STALE_APPROVAL', 'An authoritative dependency changed before dispatch.', 409);
      await tx.append('declaration/2026', 'DispatchClaimed', { digest, idempotencyKey: `${scope}-${digest}` }, expected);
      tx.enqueue('reporting', { kind: 'filing', digest });
      return { queued: true, adapter: 'MOCK_REGISTRY_NOT_REAL_FILING' };
    });
  }
  async snapshot(scope, actor, cutoff = null) {
    authorize(actor, scope, 'operator');
    let shipments, rules, declaration;
    if (cutoff) {
      requireFact(!Number.isNaN(Date.parse(cutoff)), 'INVALID_CUTOFF', 'Supply an ISO snapshot cutoff.');
      cutoff = new Date(cutoff).toISOString();
      const { fold } = await import('./domain.mjs');
      const rows = await this.store.driver.query('SELECT stream,seq,type,body,knownAt FROM events WHERE scope=@scope AND knownAt<=@cutoff ORDER BY stream,seq', { scope, cutoff });
      const states = new Map();
      for (const row of rows) states.set(row.stream, { ...fold(states.get(row.stream), { ...row, data: JSON.parse(row.body) }), revision: row.seq });
      shipments = [...states].filter(([id]) => id.startsWith('shipment/')).map(([id, item]) => ({ ...item, id }));
      rules = states.get('rules')?.rules; declaration = states.get('declaration/2026') ?? null;
    } else {
      await this.store.write(scope, async tx => {
        shipments = await tx.list('shipment/'); rules = (await tx.get('rules')).rules;
        const item = await tx.get('declaration/2026'); declaration = item.revision ? item : null;
      });
    }
    return { importer: scope, snapshotCutoff: cutoff ?? new Date().toISOString(), qualification: 'SYNTHETIC_PILOT_NOT_LEGAL_CERTIFICATION',
      shipments, declaration, ruleset: rules?.id ?? null, insights: rules ? buildInsights(shipments, rules, cutoff ?? new Date().toISOString()) : null };
  }
}

export async function drain(service, maximum = 1000) {
  let processed = 0;
  for (;;) {
    const pending = await service.store.pending();
    if (!pending.length) return { processed };
    for (const message of pending) {
      requireFact(processed < maximum, 'DRAIN_CAP', 'Local queue-drain cap reached.');
      try { await service.process({ ...message, id: message.body.deliveryId ?? message.id }, message.queue); await service.store.markPublished(message.id); }
      catch (error) { await service.store.markFailed(message.id, error); throw error; }
      processed++;
    }
  }
}
