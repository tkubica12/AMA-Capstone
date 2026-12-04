// Deterministic stage-by-stage walkthrough projection for Present mode.
// Uses the real recorded/seeded Carbon Harbor state to display each exact step cleanly without
// live clicks, role switching, or timeout risk; presenters can toggle to Live mode at any time.
import { REFERENCE_RUN, VERIFIER_REPORT_IMPORTS } from './presentation-figures.mjs';

const STAGE_ORDER = [
  'arrive', 'gap', 'repair', 'customs', 'verified', 'draft', 'funding', 'sign', 'file',
  'radar', 'scan', 'opportunities', 'offer', 'offer-approval',
];
const STAGE_INDEX = Object.freeze(Object.fromEntries(STAGE_ORDER.map((id, i) => [id, i])));

function stripPrepared(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(stripPrepared);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === 'preparedResult' || k === 'demoFallback') continue;
    out[k] = stripPrepared(v);
  }
  return out;
}

function projectShipments(rawShipments, stageIdx) {
  const refById = Object.fromEntries(REFERENCE_RUN.imports.map(r => [r.id, r]));
  const gapRepaired = stageIdx >= STAGE_INDEX.repair;
  const customsMatched = stageIdx > STAGE_INDEX.customs;
  const verifiedAttached = stageIdx >= STAGE_INDEX.verified;

  return rawShipments.map(orig => {
    const item = stripPrepared(structuredClone(orig));
    const id = item.shipment.id;
    const ref = refById[id];

    // Before verified step, show EU default-value baseline cleanly
    if (!verifiedAttached && ref) {
      if (item.evidence) item.evidence.verification = null;
      item.comparison = null;
      if (item.calculation) {
        item.calculation.exposureEUR = ref.defaultEUR.toFixed(2);
        item.calculation.route = 'Default values';
      }
    } else if (verifiedAttached && ref && VERIFIER_REPORT_IMPORTS.includes(id)) {
      if (item.evidence && !item.evidence.verification) {
        item.evidence.verification = { kind: 'SYNTHETIC_VERIFIER_FIXTURE', verifier: 'Demo Accredited Verifier' };
      }
      if (item.calculation) {
        item.calculation.exposureEUR = ref.achievedEUR.toFixed(2);
        item.calculation.route = 'Verified actual';
      }
      item.comparison = { default: { exposureEUR: ref.defaultEUR.toFixed(2) } };
    }

    // SHP-034 progression: gap -> repair -> customs
    if (id === 'SHP-034') {
      if (!gapRepaired) {
        item.status = 'NeedsReview';
        item.evidence = null;
        item.calculation = null;
        item.reconciliation = null;
        item.exception = {
          code: 'MISSING_FIELD',
          message: 'Missing critical field indirect emissions. Nothing calculated, nothing defaulted.',
        };
        if (stageIdx === STAGE_INDEX.gap) {
          item.clarification = { at: '2026-10-30T08:15:00Z' };
        } else {
          item.clarification = null;
        }
        if (item.shipment.customs) {
          item.shipment.customs.mass = '5100';
          item.shipment.customs.revision = 1;
        }
      } else {
        item.status = 'Ready';
        item.exception = null;
        if (item.document) item.document.name = 'SHP-034-clean.xlsx';
        if (!item.evidence?.facts) {
          item.evidence = {
            extractor: 'gpt-6-luna + verbatim anchor validator',
            facts: { direct: '1.12', indirect: '0.08', supplier: 'Demo Odesa Cement Works' },
            fields: [
              { name: 'direct', value: '1.12', anchor: 'Evidence!A8:B8' },
              { name: 'indirect', value: '0.08', anchor: 'Evidence!A9:B9' },
            ],
            verification: verifiedAttached ? { kind: 'SYNTHETIC_VERIFIER_FIXTURE', verifier: 'Demo Accredited Verifier' } : null,
          };
        }
        if (!item.calculation && ref) {
          item.calculation = {
            route: verifiedAttached ? 'Verified actual' : 'Default values',
            massTonnes: '5100',
            exposureEUR: (verifiedAttached ? ref.achievedEUR : ref.defaultEUR).toFixed(2),
            inputHash: 'walkthrough-shp034-calc-v1',
          };
          if (verifiedAttached) item.comparison = { default: { exposureEUR: ref.defaultEUR.toFixed(2) } };
        }
        if (!customsMatched) {
          if (item.shipment.customs) {
            item.shipment.customs.mass = '5100';
            item.shipment.customs.revision = 1;
          }
          item.reconciliation = { status: 'Exception', message: 'Supplier 5,200 t vs customs 5,100 t.' };
        } else {
          if (item.shipment.customs) {
            item.shipment.customs.mass = item.shipment.mass;
            item.shipment.customs.revision = 2;
          }
          item.reconciliation = { status: 'Matched' };
        }
      }
    }
    return item;
  });
}

function projectDeclaration(rawDecl, shipments, ruleset, stageIdx) {
  if (stageIdx < STAGE_INDEX.draft) return null;
  const decl = rawDecl ? stripPrepared(structuredClone(rawDecl)) : { revision: 1 };
  const digest = decl.artifact?.digest ?? 'walkthrough-2026-draft-sha256-v1';
  const totalEUR = shipments.reduce((sum, item) => sum + Number(item.calculation?.exposureEUR ?? 0), 0);
  const lines = shipments.map(item => ({
    id: item.shipment.id,
    inputRevision: item.inputRevision ?? 1,
    sourceHash: item.document?.digest ?? `src-${item.shipment.id}`,
    result: { inputHash: item.calculation?.inputHash ?? `calc-${item.shipment.id}` },
  }));
  decl.artifact = {
    ...(decl.artifact ?? {}),
    digest,
    ruleset: ruleset ?? decl.artifact?.ruleset ?? 'synthetic-v1',
    lines,
    certificateQuantity: decl.artifact?.certificateQuantity ?? '16,830',
    financeProposal: decl.artifact?.financeProposal ?? {
      fundingEUR: (totalEUR || 1262214.01).toFixed(2),
      recommendation: 'Acquire 2026 CBAM certificates from Feb 2027 at import-quarter prices.',
    },
  };
  const financeRec = { ...(decl.finance ?? { actor: 'Sofia Costa (Finance)', at: '2026-10-30T09:10:00Z' }), digest };
  const approvalRec = { ...(decl.approval ?? { actor: 'Miguel Santos (Declarant)', at: '2026-10-30T09:18:00Z' }), digest };
  const receiptRec = { ...(decl.receipt ?? { id: 'SIM-CBAM-2026-00419', at: '2026-10-30T09:20:00Z' }), digest };
  if (stageIdx < STAGE_INDEX.funding) {
    decl.status = 'Draft';
    decl.finance = null;
    decl.approval = null;
    decl.receipt = null;
  } else if (stageIdx < STAGE_INDEX.sign) {
    decl.status = 'FinanceApproved';
    decl.finance = financeRec;
    decl.approval = null;
    decl.receipt = null;
  } else if (stageIdx < STAGE_INDEX.file) {
    decl.status = 'DeclarantApproved';
    decl.finance = financeRec;
    decl.approval = approvalRec;
    decl.receipt = null;
  } else {
    decl.status = 'FiledSimulated';
    decl.finance = financeRec;
    decl.approval = approvalRec;
    decl.receipt = receiptRec;
  }
  return decl;
}

function projectGrowth(rawGrowth, stageIdx) {
  if (!rawGrowth) return null;
  const growth = stripPrepared(structuredClone(rawGrowth));
  if (stageIdx === STAGE_INDEX.radar) {
    growth.runs = [];
    growth.offers = [];
  } else if (stageIdx === STAGE_INDEX.scan) {
    growth.offers = [];
    if (growth.runs?.[0]) {
      growth.runs[0].message = 'Agent evaluated 8 Iberian signals via deterministic CBAM & margin tools.';
    }
  } else if (stageIdx === STAGE_INDEX.opportunities) {
    growth.offers = [];
  } else if (stageIdx === STAGE_INDEX.offer) {
    if (growth.offers?.[0]) growth.offers[0].status = 'Submitted';
  } else if (stageIdx >= STAGE_INDEX['offer-approval']) {
    if (growth.offers?.[0]) growth.offers[0].status = 'Approved';
  }
  return growth;
}

export function walkthroughBusiness(scene, liveBusiness) {
  if (!liveBusiness?.snapshot || !scene || !(scene.id in STAGE_INDEX)) return liveBusiness;
  const stageIdx = STAGE_INDEX[scene.id];
  const shipments = projectShipments(liveBusiness.snapshot.shipments ?? [], stageIdx);
  const snapshot = {
    ...liveBusiness.snapshot,
    shipments,
    declaration: projectDeclaration(liveBusiness.snapshot.declaration, shipments, liveBusiness.snapshot.ruleset, stageIdx),
  };
  const growthSnap = projectGrowth(liveBusiness.growth?.snapshot, stageIdx);

  // Create a lightweight read-only prototype proxy so Business/GrowthWorkspace methods render natively
  // against the projected stage snapshot without mutating liveBusiness.
  const proxy = Object.create(liveBusiness);
  proxy.snapshot = snapshot;
  proxy.role = scene.role ?? liveBusiness.role;
  proxy.selected = scene.shipment ?? liveBusiness.selected;
  proxy.feedback = null;
  proxy.busy = true;
  proxy.walkthrough = true;
  if (liveBusiness.growth) {
    const gProxy = Object.create(liveBusiness.growth);
    gProxy.business = proxy;
    gProxy.snapshot = growthSnap;
    gProxy.selectedRun = growthSnap?.runs?.[0]?.id ?? null;
    proxy.growth = gProxy;
  }
  return proxy;
}
