import { decimal, text, multiply, roundedDivide, hash } from './domain.mjs';

export function buildInsights(shipments, rules, cutoff = new Date().toISOString()) {
  let mass = 0n, exposure = 0n, knownCosts = 0n;
  const suppliers = new Map(), missing = [], priorities = [], ledger = [];
  for (const item of shipments) {
    const shipment = item.shipment, calculation = item.calculation;
    if (!shipment) continue;
    if (calculation) { mass += decimal(calculation.massTonnes); exposure += decimal(calculation.exposureEUR); }
    let subtotal = 0n, complete = true;
    const components = {};
    for (const component of ['goodsEUR', 'freightEUR', 'otherEUR']) {
      const value = shipment.costs?.[component];
      components[component] = value ?? null;
      if (value === undefined || value === null) { complete = false; missing.push(`${shipment.id}.${component}`); }
      else subtotal += decimal(value);
    }
    if (calculation) { components.cbamExposureEUR = calculation.exposureEUR; subtotal += decimal(calculation.exposureEUR); }
    else { complete = false; components.cbamExposureEUR = null; missing.push(`${shipment.id}.calculation`); }
    knownCosts += subtotal;
    ledger.push({ shipmentId: shipment.id, components, knownSubtotalEUR: text(subtotal, 2), completeTotalEUR: complete ? text(subtotal, 2) : null, qualified: 'Synthetic planning costs and CBAM scenario, not a payable invoice.' });
    const previous = suppliers.get(shipment.supplier) ?? 0n;
    suppliers.set(shipment.supplier, previous + (calculation ? decimal(calculation.exposureEUR) : 0n));
    if (item.status !== 'Ready' || !item.evidence?.verification) {
      const delta = item.comparison ? decimal(item.comparison.default.exposureEUR) - decimal(item.comparison.actual.exposureEUR) : null;
      priorities.push({ shipmentId: shipment.id, reason: item.exception?.message ?? (item.status !== 'Ready' ? item.status : 'Synthetic verifier evidence not retained'),
        exposureEUR: calculation?.exposureEUR ?? null, conditionalDeltaEUR: delta === null ? null : delta < 0n ? `-${text(-delta, 2)}` : text(delta, 2),
        score: calculation ? Number(decimal(calculation.exposureEUR) / 100_000_000n) : 0, policy: 'Descending known synthetic exposure; no invented success probability or effort.' });
    }
  }
  priorities.sort((a, b) => b.score - a.score || a.shipmentId.localeCompare(b.shipmentId));
  const base = exposure, scenario = factor => text(multiply(base, decimal(factor)), 2);
  return {
    kind: 'observed', qualification: 'SYNTHETIC_PILOT', snapshotCutoff: cutoff, ruleset: rules.id,
    inputRevisions: shipments.map(item => ({ id: item.shipment.id, revision: item.revision, inputRevision: item.inputRevision })),
    coverage: { shipments: shipments.length, calculated: shipments.filter(item => item.calculation).length, massTonnes: text(mass) },
    missingFacts: missing, assumptions: ['Synthetic defaults and import-quarter prices.', 'No real accredited verification.', 'No carbon-price deduction.', 'Scenario prices do not reprice an existing 2026 obligation.'],
    exposure: { totalEUR: text(exposure, 2), concentrations: [...suppliers].map(([supplier, value]) => ({ supplier, exposureEUR: text(value, 2), share: exposure ? text(roundedDivide(value * 1_000_000n, exposure)) : null })) },
    ledger: { knownSubtotalEUR: text(knownCosts, 2), completeTotalEUR: missing.length ? null : text(knownCosts, 2), lines: ledger },
    changes: shipments.filter(item => item.comparison).map(item => {
      const delta = decimal(item.comparison.default.exposureEUR) - decimal(item.comparison.actual.exposureEUR);
      return { shipmentId: item.shipment.id, reason: 'Evidence route, same mass / rules / import-quarter price', defaultEUR: item.comparison.default.exposureEUR,
        actualEUR: item.comparison.actual.exposureEUR, conditionalDeltaEUR: delta < 0n ? `-${text(-delta, 2)}` : text(delta, 2), guaranteedSavings: false };
    }),
    priorities,
    forecast: { kind: 'scenario', baseEUR: text(base, 2), lowEUR: scenario('0.9'), highEUR: scenario('1.1'),
      assumptions: 'Illustrative -10%/+10% future portfolio-volume sensitivity, not a statistical confidence interval or purchase-day price optimisation.',
      salesStart: '2027-02-01', firstAnnualDeadline: '2027-09-30', executablePurchase: false },
    traceHash: hash({ shipments: shipments.map(item => ({ id: item.id, revision: item.revision })), rules: rules.id, cutoff }),
  };
}
