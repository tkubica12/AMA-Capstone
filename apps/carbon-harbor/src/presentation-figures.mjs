// Live figures for the presentation, derived only from persisted read-back plus explicitly labelled assumptions.
const number = value => value == null || value === '' ? null : Number(value);
const sum = values => values.reduce((total, value) => total + value, 0);

export const VERIFIER_REPORT_IMPORTS = Object.freeze(['SHP-026', 'SHP-031', 'SHP-034', 'SHP-040']);

// Stated effort model for one run (minutes). Assumptions, not observed timings.
export const EFFORT_MODEL = Object.freeze({
  manual: { perImport: 80, perException: 30, declaration: 480, approvals: 30 },
  assisted: { perImport: 13, perException: 20, declaration: 60, approvals: 30 },
  basis: 'Manual: retype and check supplier data, calculate, reconcile customs, assemble the declaration. Assisted: review AI extraction and decide exceptions.',
});

// Reference run: the six demo imports at the end of the guided journey, four of them with (synthetic) verifier reports.
// Exposures are the deterministic calculator's results; they equal the independent Decimal oracle in
// apps/cbam-backend/carbon_harbor/fixtures.py and the local run recorded on 2026-10-29 (docs/cbam/verification.md).
// A recorded reference, never presented as live: same imports, rules and import-quarter prices on both routes.
export const REFERENCE_RUN = Object.freeze({
  recorded: '29 Oct 2026',
  decisions: 2, approvals: 2, filed: true,
  imports: Object.freeze([
    ['SHP-026', 18_000, 569_736.00, 245_736.00, true],
    ['SHP-031', 7_600, 939_086.40, 375_263.07, true],
    ['SHP-034', 5_200, 726_564.80, 256_758.94, true],
    ['SHP-040', 6_000, 242_712.00, 81_912.00, true],
    ['SHP-041', 2_400, 134_875.20, 134_875.20, false],
    ['SHP-042', 1_200, 167_668.80, 167_668.80, false],
  ].map(([id, tonnes, defaultEUR, achievedEUR, verified]) => Object.freeze({ id, tonnes, defaultEUR, achievedEUR, verified }))),
});

// Totals over calculated rows: default-value baseline, achieved exposure, and the reduction per verified euro.
function exposureTotals(rows) {
  const calculated = rows.filter(row => row.achieved != null), verified = calculated.filter(row => row.verified);
  const tonnes = subset => subset.every(row => Number.isFinite(row.tonnes)) ? sum(subset.map(row => row.tonnes)) : null;
  const baseline = calculated.length ? sum(calculated.map(row => row.baseline)) : null;
  const achieved = calculated.length ? sum(calculated.map(row => row.achieved)) : null;
  const verifiedBaseline = sum(verified.map(row => row.baseline)), verifiedAchieved = sum(verified.map(row => row.achieved));
  return {
    calculated: calculated.length, verified: verified.length,
    tonnes: tonnes(calculated), verifiedTonnes: tonnes(verified),
    baselineEUR: baseline, achievedEUR: achieved, savingEUR: baseline == null ? null : baseline - achieved,
    savingShare: baseline ? (baseline - achieved) / baseline : null,
    verifiedBaselineEUR: verifiedBaseline, verifiedAchievedEUR: verifiedAchieved,
    unitReduction: verifiedBaseline ? (verifiedBaseline - verifiedAchieved) / verifiedBaseline : null,
  };
}

export function referenceFigures() {
  const rows = REFERENCE_RUN.imports.map(row => ({ id: row.id, tonnes: row.tonnes, baseline: row.defaultEUR, achieved: row.achievedEUR, verified: row.verified }));
  return { reference: true, recorded: REFERENCE_RUN.recorded, imports: rows.length, exceptions: 0, resolved: REFERENCE_RUN.decisions,
    approvals: REFERENCE_RUN.approvals, filed: REFERENCE_RUN.filed, ...exposureTotals(rows) };
}

// Business-case assumptions. The EUR 40m exposure comes from the brief; the rest are stated estimates.
// Coverage is the share of default-value EXPOSURE (not volume) covered by verified data.
export const BUSINESS_CASE = Object.freeze({
  annualDefaultExposureEUR: 40_000_000,
  briefRange: [.1, .15],
  briefEffortReduction: .7,
  coverage: { year1: .2, year2: .4, stress: .05 },
  // Reduction per verified euro on the reference run (synthetic pilot), used when this session has no measurement.
  referenceReduction: referenceFigures().unitReduction,
  capacityFreedEUR: 210_000,
  oneOffEUR: 650_000,
  buildMonths: 6,
  runEUR: { platform: 60_000, operations: 120_000, verification: 250_000 },
  // Proposed (owner to confirm): the pilot is the first tranche of the one-off build, not an additional cost.
  pilotCapEUR: 200_000,
  pilotInOneOff: true,
});

export function portfolioFigures(snapshot) {
  const shipments = snapshot?.shipments ?? [];
  if (!shipments.length) return null;
  const rows = shipments.map(item => {
    const achieved = number(item.calculation?.exposureEUR);
    const baseline = number(item.comparison?.default?.exposureEUR) ?? achieved;
    return { id: item.shipment.id, tonnes: number(item.calculation?.massTonnes), achieved, baseline,
      extracted: Boolean(item.evidence?.facts), verified: Boolean(item.evidence?.verification && item.comparison),
      ready: item.status === 'Ready', matched: item.reconciliation?.status === 'Matched' };
  });
  const exceptions = shipments.filter(item => item.exception || ['NeedsReview', 'Rejected'].includes(item.status)).length;
  // Count an answered supplier request only after a different retained source supplied validated facts.
  const resolved = sum(shipments.map(item => Number((item.shipment.customs?.revision ?? 1) > 1)
    + Number(Boolean(item.clarification?.sourceHash && item.document?.digest && item.evidence?.facts)
      && item.clarification.sourceHash !== item.document.digest)));
  const review = snapshot?.declaration ?? {}, digest = review.artifact?.digest;
  return {
    reference: false,
    imports: rows.length, extracted: rows.filter(row => row.extracted).length, ready: rows.filter(row => row.ready).length,
    matched: rows.filter(row => row.matched).length, ...exposureTotals(rows),
    exceptions, resolved, approvals: digest ? Number(review.finance?.digest === digest) + Number(review.approval?.digest === digest) : 0,
    filed: review.status === 'FiledSimulated',
  };
}

export function effortEstimate(imports, exceptions) {
  const minutes = side => imports * side.perImport + exceptions * side.perException + side.declaration + side.approvals;
  const manual = minutes(EFFORT_MODEL.manual), assisted = minutes(EFFORT_MODEL.assisted);
  return { manualHours: manual / 60, assistedHours: assisted / 60, reduction: 1 - assisted / manual };
}

export function businessCase(unitReduction = null) {
  // A measured zero or negative reduction is reported as measured, never replaced by the reference.
  const measured = Number.isFinite(unitReduction);
  const reduction = measured ? unitReduction : BUSINESS_CASE.referenceReduction;
  const exposure = BUSINESS_CASE.annualDefaultExposureEUR, { coverage } = BUSINESS_CASE;
  const savings = share => exposure * share * reduction;
  const run = Object.values(BUSINESS_CASE.runEUR).reduce((total, value) => total + value, 0);
  const year1SavingsEUR = savings(coverage.year1), year1Cost = BUSINESS_CASE.oneOffEUR + run;
  return {
    reduction, measured, run, year1Cost, year1SavingsEUR,
    coverage: coverage.year1, verifiedExposureEUR: exposure * coverage.year1,
    briefSavingEUR: BUSINESS_CASE.briefRange.map(share => share * exposure),
    shareOfExposure: coverage.year1 * reduction,
    // Certificates for 2026 imports are bought February-September 2027: the first cycle settles there.
    firstCycleNetEUR: year1SavingsEUR - year1Cost,
    cashPositiveInFirstCycle: year1SavingsEUR > year1Cost,
    year2NetEUR: savings(coverage.year2) - run,
    stressSavingsEUR: savings(coverage.stress),
    stressNetEUR: savings(coverage.stress) - year1Cost,
    // Share of default-value exposure that must be verified for first-cycle savings to cover first-cycle cost.
    breakEvenCoverage: reduction > 0 ? year1Cost / (exposure * reduction) : null,
    // Share of exposure that must be verified to reach the brief's 10-15% (EUR 4-6m) lower certificate cost.
    coverageForBrief: reduction > 0 ? BUSINESS_CASE.briefRange.map(share => share / reduction) : null,
    // Who earns it: verified supplier data earns the saving in any option (net of its programme); the platform adds its own
    // build and run cost, justified by effort (freed capacity, not cash), control and reuse rather than by the saving itself.
    verificationNetEUR: year1SavingsEUR - BUSINESS_CASE.runEUR.verification,
    platformFirstCycleEUR: year1Cost - BUSINESS_CASE.runEUR.verification,
    platformRunEUR: run - BUSINESS_CASE.runEUR.verification,
  };
}

// Bridge from the pilot to the business case: brief exposure x assumed verified share x reduction per verified euro.
export function businessBridge(plan) {
  return [
    { id: 'exposure', valueEUR: BUSINESS_CASE.annualDefaultExposureEUR, basis: 'brief' },
    { id: 'verified', factor: plan.coverage, valueEUR: plan.verifiedExposureEUR, basis: 'assumption' },
    { id: 'saving', factor: plan.reduction, valueEUR: plan.year1SavingsEUR, basis: plan.measured ? 'measured' : 'reference' },
  ];
}

// First-cycle saving against first-cycle cost as verified coverage grows; the downside view of the business case.
export function breakEvenCurve(plan, maxCoverage = .25) {
  const perCoverage = BUSINESS_CASE.annualDefaultExposureEUR * plan.reduction;
  const point = coverage => ({ coverage, savingsEUR: perCoverage * coverage, netEUR: perCoverage * coverage - plan.year1Cost });
  return { maxCoverage, costEUR: plan.year1Cost, breakEven: plan.breakEvenCoverage, end: point(maxCoverage),
    stress: point(BUSINESS_CASE.coverage.stress), plan: point(plan.coverage) };
}

export function growthFigures(growth) {
  const run = growth?.runs?.find(item => item.artifact?.opportunities);
  if (!run) return null;
  const opportunities = run.artifact.opportunities;
  return {
    runId: run.id, opportunities: opportunities.length, declined: run.artifact.declined?.length ?? 0,
    needsFacts: run.artifact.needsFacts?.length ?? 0,
    revenueEUR: number(run.artifact.totals?.revenueEUR) ?? sum(opportunities.map(item => number(item.revenueEUR) ?? 0)),
    marginEUR: number(run.artifact.totals?.marginEUR) ?? sum(opportunities.map(item => number(item.marginEUR) ?? 0)),
    approvedOffers: (growth.offers ?? []).filter(offer => offer.status === 'Approved').length,
  };
}

export const eur = (value, digits = 1) => {
  if (value == null || !Number.isFinite(value)) return 'Unknown';
  const absolute = Math.abs(value), sign = value < 0 ? '-' : '';
  if (absolute >= 1e6) return `${sign}EUR ${(absolute / 1e6).toFixed(digits)}m`;
  if (absolute >= 1e3) return `${sign}EUR ${Math.round(absolute / 1e3).toLocaleString('en-GB')}k`;
  return `${sign}EUR ${Math.round(absolute).toLocaleString('en-GB')}`;
};
export const percent = (value, digits = 0) => value == null || !Number.isFinite(value) ? 'Unknown' : `${(value * 100).toFixed(digits)}%`;

export function exposureChange(saving) {
  if (saving == null || !Number.isFinite(saving)) return 'Unknown';
  if (saving === 0) return 'No change';
  return `${eur(Math.abs(saving), 2)} ${saving > 0 ? 'less' : 'more'}`;
}
