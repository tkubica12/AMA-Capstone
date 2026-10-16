import { createHash } from 'node:crypto';

export class DomainError extends Error {
  constructor(code, message, status = 422) { super(message); this.code = code; this.status = status; }
}
export const requireFact = (condition, code, message, status) => {
  if (!condition) throw new DomainError(code, message, status);
};
export const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
export const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : canonical(value)).digest('hex');

const SCALE = 1_000_000n;
export function decimal(value) {
  requireFact(typeof value === 'string' && /^\d{1,12}(?:\.\d{1,6})?$/.test(value), 'INVALID_DECIMAL', 'Supply a non-negative decimal string with at most six decimal places.');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, '0'));
}
export const roundedDivide = (value, divisor) => (value + divisor / 2n) / divisor;
export const multiply = (a, b) => roundedDivide(a * b, SCALE);
export function text(value, places = 6) {
  const step = 10n ** BigInt(6 - places);
  value = roundedDivide(value, step) * step;
  const whole = value / SCALE, fraction = (value % SCALE).toString().padStart(6, '0').slice(0, places);
  return `${whole}${places ? `.${fraction}` : ''}`;
}

export const PILOT_RULES = {
  id: 'synthetic-2026.1', effectiveFrom: '2026-01-01', knownAt: '2026-04-01T00:00:00.000Z',
  status: 'SYNTHETIC_PILOT_NOT_LEGAL_CERTIFICATION', thresholdTonnes: '50', cbamFactor: '0.975', cscf: '1',
  rounding: 'Decimal fixed-point, six places; money half-up to two places. Pilot policy, not prescribed surrender rounding.',
  products: {
    '2523100090': { cn: '25231000', name: 'Grey clinker', directBenchmark: '0.666', defaultBenchmark: '0.666', markup: '0.10', functionalUnit: 't clinker', gases: ['CO2'] },
    '2523100010': { cn: '25231000', name: 'White clinker', directBenchmark: '0.859', defaultBenchmark: '0.859', markup: '0.10', functionalUnit: 't clinker', gases: ['CO2'] },
    '3102101900': { cn: '31021019', name: 'Urea >45% nitrogen', directBenchmark: '0.053', defaultBenchmark: '0.902', markup: '0.01', functionalUnit: 'declared supplementary unit', gases: ['CO2'] },
  },
  defaultFactors: {
    'EG/2523100090': '0.95', 'MA/2523100090': '1.05', 'EG/2523100010': '1.4',
    'TR/3102101900': '2.4', 'UA/3102101900': '2.6', 'OTHER/2523100090': '1.1', 'OTHER/3102101900': '2.8',
  },
  prices: { '2026-Q1': '75', '2026-Q2': '80', '2026-Q3': '85', '2026-Q4': '90' },
  sources: {
    methodology: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32025R2547',
    benchmark: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32025R2620',
    prices: 'https://eur-lex.europa.eu/eli/reg_impl/2025/2548/oj/eng',
    synthetic: 'All emissions defaults, prices, CSCF, installation facts and verifier exhibits in this pilot are synthetic. Benchmark rows are from Annex 5.3; they do not certify the overall calculation.',
  },
};

export function validateShipment(shipment) {
  requireFact(shipment && typeof shipment === 'object', 'MISSING_SHIPMENT', 'A shipment is required.');
  for (const key of ['id', 'importer', 'eori', 'supplier', 'installation', 'cn', 'taric', 'origin', 'importDate', 'mass', 'massUnit']) {
    requireFact(typeof shipment[key] === 'string' && shipment[key].trim().length > 0 && shipment[key].length <= 160, 'MISSING_FIELD', `Missing or invalid ${key}.`);
  }
  requireFact(/^\d{4}-\d{2}-\d{2}$/.test(shipment.importDate) && !Number.isNaN(Date.parse(shipment.importDate)) &&
    new Date(shipment.importDate).toISOString().slice(0, 10) === shipment.importDate, 'INVALID_DATE', 'Invalid import date.');
  requireFact(shipment.importDate.startsWith('2026-'), 'UNSUPPORTED_PERIOD', 'Only the synthetic 2026 definitive portfolio is supported.');
  requireFact(['PT', 'ES'].includes(shipment.destination), 'UNSUPPORTED_COUNTRY', 'Destination must be PT or ES.');
  const mass = decimal(shipment.mass);
  requireFact(/^SHP-\d{3,6}$/.test(shipment.id), 'INVALID_ID', 'Use a bounded SHP identifier.');
  requireFact(['importer-a', 'importer-b'].includes(shipment.importer) && shipment.eori === (shipment.importer === 'importer-a' ? 'PTDEMO000001' : 'PTDEMO000002'), 'EORI_SCOPE', 'Synthetic legal importer identity is fixed across both operating countries.');
  requireFact(mass > 0n, 'INVALID_MASS', 'Mass must be positive.');
  requireFact(['t', 'kg'].includes(shipment.massUnit), 'INVALID_UNIT', 'Product mass must be t or kg, not tCO2e.');
  requireFact(typeof shipment.cn === 'string' && /^\d{8}$/.test(shipment.cn) && /^\d{10}$/.test(shipment.taric), 'CLASSIFICATION', 'Use explicit CN and TARIC codes.');
  return shipment;
}
export function massTonnes(shipment) {
  return shipment.massUnit === 'kg' ? roundedDivide(decimal(shipment.mass), 1000n) : decimal(shipment.mass);
}
export function calculate(shipment, evidence, rules = PILOT_RULES, route = 'default') {
  validateShipment(shipment);
  const product = rules.products[shipment.taric];
  requireFact(product?.cn === shipment.cn, 'UNSUPPORTED_PRODUCT', 'No approved pilot product/method for this classification.');
  requireFact(['actual', 'default'].includes(route), 'UNSUPPORTED_METHOD', 'Choose actual or default explicitly.');
  const mass = massTonnes(shipment), trace = [];
  let specific, benchmark;
  if (route === 'actual') {
    requireFact(evidence?.verification?.kind === 'SYNTHETIC_VERIFIER_FIXTURE' && evidence.verification.installation === shipment.installation &&
      evidence.verification.period === '2026' && evidence.verification.artifactHash === hash(evidence.facts), 'VERIFICATION_REQUIRED', 'Actual route needs exact-period, exact-installation synthetic verifier evidence; extraction confidence is not verification.');
    const facts = evidence.facts;
    requireFact(facts?.installation === shipment.installation && facts.cn === shipment.cn && facts.period === '2026', 'EVIDENCE_SCOPE', 'Evidence installation, CN and period must match.');
    requireFact(facts.functionalUnit === product.functionalUnit, 'FUNCTIONAL_UNIT', 'Functional units must be declared, not silently converted.');
    const direct = decimal(facts.direct), indirect = decimal(facts.indirect);
    specific = direct + indirect;
    benchmark = decimal(product.directBenchmark);
    requireFact(Array.isArray(facts.precursors), 'PRECURSOR_SCOPE', 'An explicit precursor inventory is required, even when empty.');
    if (shipment.cn === '31021019') requireFact(facts.precursors.length === 1 && facts.precursors[0].cn === '28141000', 'PRECURSOR_SCOPE', 'This pilot supports exactly one separately attributed ammonia precursor for urea.');
    for (const precursor of facts.precursors) {
      requireFact(precursor.sameProcess === false, 'DOUBLE_COUNT', 'A precursor within the same process must not be counted twice.');
      const contribution = multiply(decimal(precursor.ratio), decimal(precursor.direct) + decimal(precursor.indirect));
      specific += contribution;
      benchmark += multiply(decimal(precursor.ratio), decimal(precursor.benchmark));
      trace.push({ step: 'precursor', cn: precursor.cn, ratio: precursor.ratio, contribution: text(contribution) });
    }
    trace.push({ step: 'actual-components', direct: facts.direct, indirect: facts.indirect, functionalUnit: facts.functionalUnit });
  } else {
    const selected = rules.defaultFactors[`${shipment.origin}/${shipment.taric}`] ? `${shipment.origin}/${shipment.taric}` : `OTHER/${shipment.taric}`;
    requireFact(rules.defaultFactors[selected] !== undefined, 'MISSING_FACTOR', 'No prescribed pilot fallback row exists.');
    specific = multiply(decimal(rules.defaultFactors[selected]), SCALE + decimal(product.markup));
    benchmark = decimal(product.defaultBenchmark);
    trace.push({ step: 'synthetic-default', row: selected, totalFactor: rules.defaultFactors[selected], markup: product.markup, prescribedPilotFallback: selected.startsWith('OTHER/') });
  }
  const quarter = `${shipment.importDate.slice(0, 4)}-Q${Math.ceil(Number(shipment.importDate.slice(5, 7)) / 3)}`;
  requireFact(rules.prices[quarter] !== undefined, 'MISSING_PRICE', 'Import-quarter price is missing. Purchase-day spot is not a replacement.');
  const gross = multiply(mass, specific);
  const free = multiply(mass, multiply(benchmark, multiply(decimal(rules.cbamFactor), decimal(rules.cscf))));
  requireFact(shipment.carbonPriceDeduction === undefined || shipment.carbonPriceDeduction === '0', 'UNSUPPORTED_DEDUCTION', 'Third-country deductions are not implemented without a reviewed payment/rebate contract.');
  const certificates = gross > free ? gross - free : 0n;
  const exposure = multiply(certificates, decimal(rules.prices[quarter]));
  trace.push({ step: 'synthetic-free-allocation', benchmark: text(benchmark), cbamFactor: rules.cbamFactor, cscf: rules.cscf, quantity: text(free) });
  trace.push({ step: 'import-quarter-price', quarter, price: rules.prices[quarter] });
  return {
    route, ruleset: rules.id, qualification: rules.status, massTonnes: text(mass), specificEmissions: text(specific),
    grossEmissions: text(gross), freeAllocation: text(free), certificates: text(certificates), exposureEUR: text(exposure, 2),
    pricePeriod: quarter, priceEUR: rules.prices[quarter], trace, sourceVersions: rules.sources,
    inputHash: hash({ shipment, evidence: route === 'actual' ? evidence : null, rules }),
  };
}

export function reconcile(shipment, customs) {
  requireFact(customs && typeof customs === 'object', 'CUSTOMS_MISSING', 'No customs record supplied.');
  const fields = ['id', 'importer', 'eori', 'cn', 'origin', 'importDate'];
  const mismatches = fields.filter(key => shipment[key] !== customs[key]);
  if (!['t', 'kg'].includes(customs.massUnit) || massTonnes(shipment) !== massTonnes(customs)) mismatches.push('mass');
  return { status: mismatches.length ? 'Exception' : 'Matched', mismatches, sourceRevision: customs.revision };
}

export function fold(state = {}, event) {
  const data = event.data;
  switch (event.type) {
    case 'ShipmentRegistered': return { shipment: data, registrationHash: hash(data), inputRevision: 1, status: 'AwaitingEvidence' };
    case 'SourceRetained': return { ...state, document: data, inputRevision: state.inputRevision + 1, evidence: null, calculation: null, reconciliation: null, status: 'EvidenceQueued' };
    case 'EvidenceExtracted': return { ...state, evidence: data, exception: null, calculation: null, comparison: null, status: 'CalculationQueued' };
    case 'VerificationAttached': return { ...state, evidence: data, inputRevision: state.inputRevision + 1, calculation: null, comparison: null, exception: null, status: 'CalculationQueued' };
    case 'RecalculationRequested': return { ...state, calculation: null, comparison: null, reconciliation: null, status: 'CalculationQueued' };
    case 'SupplierClarificationRequested': return { ...state, clarification: data };
    case 'EvidenceRejected': return { ...state, exception: data, status: 'NeedsReview' };
    case 'CalculationCompleted': return { ...state, exception: null, calculation: data.calculation, comparison: data.comparison, reconciliation: data.reconciliation, status: data.reconciliation.status === 'Matched' ? 'Ready' : 'NeedsReview' };
    case 'CustomsCorrected': return { ...state, shipment: { ...state.shipment, customs: data }, inputRevision: state.inputRevision + 1, calculation: null, reconciliation: null, status: 'CalculationQueued' };
    case 'RulesInstalled': return { rules: data };
    case 'DeclarationPrepared': return { artifact: data, status: 'Draft', finance: null, approval: null, receipt: null };
    case 'FinanceApproved': return { ...state, finance: data };
    case 'DeclarationApproved': return { ...state, approval: data, status: 'Approved' };
    case 'DispatchClaimed': return { ...state, status: 'Dispatching', dispatch: data };
    case 'FaultArmed': return { ...state, fault: data.fault };
    case 'FaultConsumed': return { ...state, fault: null };
    case 'OutcomeUnknown': return { ...state, status: 'OutcomeUnknown', dispatch: data };
    case 'FilingAcknowledged': return { ...state, status: 'FiledSimulated', receipt: data };
    case 'InsightExplained': return { ...state, explanation: data };
    case 'InsightsProjected': return { insights: data };
    case 'LoadStarted': return { load: data };
    default: throw new DomainError('UNKNOWN_EVENT', `Cannot replay unknown event ${event.type}.`);
  }
}
