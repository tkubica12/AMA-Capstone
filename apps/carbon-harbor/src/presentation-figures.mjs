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

// Business-case assumptions. The EUR 40m exposure comes from the brief; the rest are stated estimates.
export const BUSINESS_CASE = Object.freeze({
  annualDefaultExposureEUR: 40_000_000,
  coverage: { year1: .2, year2: .4, stress: .05 },
  referenceReduction: .613,
  effortSavingEUR: 210_000,
  oneOffEUR: 650_000,
  runEUR: { platform: 60_000, operations: 120_000, verification: 250_000 },
});

export function portfolioFigures(snapshot) {
  const shipments = snapshot?.shipments ?? [];
  if (!shipments.length) return null;
  const rows = shipments.map(item => {
    const achieved = number(item.calculation?.exposureEUR);
    const baseline = number(item.comparison?.default?.exposureEUR) ?? achieved;
    return { id: item.shipment.id, tonnes: number(item.shipment.mass) ?? 0, achieved, baseline,
      extracted: Boolean(item.evidence?.facts), verified: Boolean(item.evidence?.verification && item.comparison),
      ready: item.status === 'Ready', matched: item.reconciliation?.status === 'Matched' };
  });
  const calculated = rows.filter(row => row.achieved != null), verified = rows.filter(row => row.verified);
  const baseline = calculated.length ? sum(calculated.map(row => row.baseline)) : null;
  const achieved = calculated.length ? sum(calculated.map(row => row.achieved)) : null;
  const verifiedBaseline = sum(verified.map(row => row.baseline)), verifiedAchieved = sum(verified.map(row => row.achieved));
  const exceptions = shipments.filter(item => item.exception || ['NeedsReview', 'Rejected'].includes(item.status)).length;
  // Human decisions taken in this run: reviewed customs corrections and replaced supplier sources.
  const resolved = sum(shipments.map(item => Number((item.shipment.customs?.revision ?? 1) > 1)
    + Number(Boolean(item.document?.name) && item.document.name !== `${item.shipment.id}.pdf`)));
  return {
    imports: rows.length, extracted: rows.filter(row => row.extracted).length, ready: rows.filter(row => row.ready).length,
    matched: rows.filter(row => row.matched).length, calculated: calculated.length, verified: verified.length,
    tonnes: sum(rows.map(row => row.tonnes)), verifiedTonnes: sum(verified.map(row => row.tonnes)),
    baselineEUR: baseline, achievedEUR: achieved, savingEUR: baseline == null ? null : baseline - achieved,
    savingShare: baseline ? (baseline - achieved) / baseline : null,
    unitReduction: verifiedBaseline ? (verifiedBaseline - verifiedAchieved) / verifiedBaseline : null,
    exceptions, resolved, filed: snapshot?.declaration?.status === 'FiledSimulated',
  };
}

export function effortEstimate(imports, exceptions) {
  const minutes = side => imports * side.perImport + exceptions * side.perException + side.declaration + side.approvals;
  const manual = minutes(EFFORT_MODEL.manual), assisted = minutes(EFFORT_MODEL.assisted);
  return { manualHours: manual / 60, assistedHours: assisted / 60, reduction: 1 - assisted / manual };
}

export function businessCase(unitReduction = null) {
  const measured = Number.isFinite(unitReduction) && unitReduction > 0;
  const reduction = measured ? unitReduction : BUSINESS_CASE.referenceReduction;
  const savings = coverage => BUSINESS_CASE.annualDefaultExposureEUR * coverage * reduction;
  const run = sum(Object.values(BUSINESS_CASE.runEUR));
  const year1Benefit = savings(BUSINESS_CASE.coverage.year1) + BUSINESS_CASE.effortSavingEUR;
  const year1Cost = BUSINESS_CASE.oneOffEUR + run;
  return {
    reduction, measured, run, year1Benefit, year1Cost,
    year1SavingsEUR: savings(BUSINESS_CASE.coverage.year1),
    year1NetEUR: year1Benefit - year1Cost,
    roi: (year1Benefit - year1Cost) / year1Cost,
    paybackMonths: year1Cost / (year1Benefit / 12),
    year2NetEUR: savings(BUSINESS_CASE.coverage.year2) + BUSINESS_CASE.effortSavingEUR - run,
    stressSavingsEUR: savings(BUSINESS_CASE.coverage.stress),
  };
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
