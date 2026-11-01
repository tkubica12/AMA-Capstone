// Pure mappings for the data-driven 3D storytelling layer: business read-backs in, visual state out.
// No Three.js here, so every mapping is unit-tested. Values come only from persisted read-backs.

const number = value => value == null || value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const clamp01 = value => Math.min(1, Math.max(0, value));

// One block is a fixed amount of CBAM certificate cost. Stacks keep a constant footprint, so exposure is
// encoded by height (a length judgement, read almost linearly) and can also be counted in blocks.
export const STACK = Object.freeze({ blockEUR: 100_000, blockHeight: .1, gap: .018 });
export const EVIDENCE_COLOURS = Object.freeze({ default: '#e3962f', verified: '#2fc4a0', missing: '#ff6f5e', pending: '#7f9aab' });
export const EVIDENCE_LABELS = Object.freeze({ default: 'default values', verified: 'verified', missing: 'evidence missing', pending: 'in progress' });
// Imports land at the importer's destination port (customs destination country).
export const DESTINATION_PORTS = Object.freeze({ PT: 'port-sines', ES: 'port-barcelona' });
// Compliance and results scenes carry the evidence stacks; growth and architecture scenes do not.
export const EVIDENCE_SCENES = Object.freeze(['arrive', 'gap', 'repair', 'customs', 'verified', 'draft', 'funding', 'sign', 'file', 'results', 'business-case']);
export const STORY_TIMING = Object.freeze({ shrink: 2.6, stagger: .55, appear: 1.1, touch: .62, probeTravel: .48, queueLimit: 14 });

export function evidenceStatus(item) {
  const calculated = number(item?.calculation?.exposureEUR) != null;
  if (calculated) return item.comparison?.actual || item.calculation?.route === 'actual' ? 'verified' : 'default';
  if (item?.exception?.code === 'MISSING_FIELD' || item?.status === 'NeedsReview' && item?.exception) return 'missing';
  return 'pending';
}

// Height in stack units; zero or unknown exposure has no height (a missing value is never sized).
export function stackHeight(eur) {
  const value = number(eur);
  return value != null && value > 0 ? value / STACK.blockEUR * STACK.blockHeight : 0;
}
export function stackBlocks(eur) {
  const value = number(eur), units = value != null && value > 0 ? value / STACK.blockEUR : 0;
  const whole = Math.floor(units + 1e-9), fraction = units - whole;
  return { units, whole, fraction: fraction < 1e-6 ? 0 : fraction };
}
// Box heights (bottom to top) for a stack of the given exposure; the last block may be partial.
export function blockSegments(eur) {
  const { whole, fraction } = stackBlocks(eur), size = STACK.blockHeight, segments = [];
  for (let index = 0; index < whole; index++) segments.push({ bottom: index * size, height: size - STACK.gap });
  if (fraction > 0) segments.push({ bottom: whole * size, height: Math.max(.004, fraction * size - STACK.gap * fraction) });
  return segments;
}

/**
 * Import stacks per destination port from the persisted portfolio. While an import recalculates (calculation
 * cleared after new evidence), the last persisted value is held and marked, so a change animates instead of
 * blinking out. Returns [] without a snapshot: nothing is invented.
 */
export function evidenceStacks(snapshot, previous = []) {
  const held = new Map(previous.map(stack => [stack.id, stack]));
  return (snapshot?.shipments ?? []).flatMap(item => {
    const id = item.shipment?.id, port = DESTINATION_PORTS[item.shipment?.destination];
    if (!id || !port) return [];
    const status = evidenceStatus(item), exposureEUR = number(item.calculation?.exposureEUR);
    const defaultEUR = number(item.comparison?.default?.exposureEUR) ?? (status === 'default' ? exposureEUR : null);
    const last = held.get(id);
    if (status === 'pending' && last?.exposureEUR != null && item.document)
      return [{ ...last, recalculating: true }];
    return [{ id, port, status, exposureEUR, defaultEUR, recalculating: false }];
  }).sort((a, b) => a.port.localeCompare(b.port) || a.id.localeCompare(b.id));
}

// Per-port totals for the short map tag; partial when an import has no persisted value.
export function portTotals(stacks) {
  const ports = new Map();
  for (const stack of stacks) {
    const total = ports.get(stack.port) ?? { port: stack.port, exposureEUR: 0, defaultEUR: 0, verified: 0, missing: 0, pending: 0, imports: 0 };
    total.imports++;
    if (stack.exposureEUR == null) total[stack.status === 'missing' ? 'missing' : 'pending']++;
    else { total.exposureEUR += stack.exposureEUR; total.defaultEUR += stack.defaultEUR ?? stack.exposureEUR; }
    if (stack.status === 'verified') total.verified++;
    ports.set(stack.port, total);
  }
  return [...ports.values()];
}
const millions = value => `EUR ${(value / 1e6).toFixed(2)}m`;
export function portTag(total, name) {
  const known = total.imports - total.missing - total.pending, scope = `${name}, ${total.imports} import${total.imports === 1 ? '' : 's'}`;
  if (!known) return total.missing ? `${scope}: evidence missing` : `${scope}: reading evidence`;
  const open = total.missing ? ` + ${total.missing} missing` : total.pending ? ` + ${total.pending} pending` : '';
  const change = total.verified && total.defaultEUR - total.exposureEUR > 500 ? `${millions(total.defaultEUR)} \u2192 ${millions(total.exposureEUR)}` : millions(total.exposureEUR);
  return `${scope}: CBAM ${change}${open}`;
}

// Share of a projected screen rectangle hidden by opaque UI (or outside the viewport), sampled on a grid.
export function coveredShare(rect, covers, viewport, samples = 7) {
  if (!rect) return 1;
  let hidden = 0;
  for (let i = 0; i < samples; i++) for (let j = 0; j < samples; j++) {
    const x = rect.left + (rect.right - rect.left) * (i + .5) / samples, y = rect.top + (rect.bottom - rect.top) * (j + .5) / samples;
    const outside = viewport && (x < viewport.left || x > viewport.right || y < viewport.top || y > viewport.bottom);
    if (outside || covers.some(cover => x >= cover.left && x <= cover.right && y >= cover.top && y <= cover.bottom)) hidden++;
  }
  return hidden / samples ** 2;
}

export const easeInOutCubic = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
// Eased progress of one stack's change, staggered by its order so the audience can follow each shrink.
export function transitionProgress(elapsed, order = 0, duration = STORY_TIMING.shrink) {
  if (!Number.isFinite(elapsed)) return 1;
  return easeInOutCubic(clamp01((elapsed - order * STORY_TIMING.stagger) / duration));
}
export const lerp = (from, to, t) => from + (to - from) * t;

// ---------------------------------------------------------------- Opportunity radar

export const RADAR_COLOURS = Object.freeze({ signal: '#55b8f0', read: '#8fd3ff', checking: '#f2a04a', opportunity: '#3fd0a8', declined: '#6f7f88', needs: '#f2c14a', hostile: '#ff4f6d' });
const RUNNING = ['Queued', 'Scanning', 'Investigating'];
const FIELD_LABELS = { priceEURPerTonne: 'price', goodsEURPerTonne: 'supplier price', freightEURPerTonne: 'freight', otherEURPerTonne: 'other costs' };

// The backend's tool status, for trace entries recorded before statuses were stored.
export function toolStatus(tool) {
  if (tool.status) return tool.status;
  const result = tool.result ?? {};
  if (result.rejected) return 'rejected';
  if (tool.name === 'evaluate_match') return { Feasible: 'feasible', NeedsFacts: 'missing' }[result.status] ?? 'infeasible';
  if (tool.name === 'read_signal') return result.hostileInstructionDetected ? 'hostile-text-flagged' : 'read';
  return { conclude: 'concluded', record_missing_fact: 'recorded' }[tool.name] ?? 'listed';
}

/** Every recorded and live tool call of a run, in order, once each (trace turns plus the live progress tail). */
export function scanEvents(run) {
  const events = [], seen = new Set();
  const add = (turn, tool) => {
    const key = `${turn}|${tool.id}|${tool.name}`;
    if (seen.has(key)) return;
    seen.add(key);
    const args = tool.arguments ?? {};
    events.push({ key, turn, name: tool.name, signalId: tool.signalId ?? args.signalId ?? null,
      supplyId: tool.supplyId ?? args.supplyId ?? null, field: tool.field ?? args.field ?? null, status: toolStatus(tool) });
  };
  for (const turn of run?.trace ?? []) for (const tool of turn.tools ?? []) add(turn.turn, tool);
  for (const tool of run?.progress?.lastTools ?? []) add(tool.turn, tool);
  return events;
}

// A short, honest tag for a declined signal: from the concluded reason, else from the deterministic evaluations.
export function declineTag(item) {
  const texts = [item?.reason ?? '', ...(item?.evaluations ?? []).flatMap(evaluation => evaluation.reasons ?? [])];
  const rules = [
    [/unverified|not verified|requires verified|needs verified|verified (?:embedded )?emissions? (?:are )?(?:mandatory|required)/i, 'Supplier unverified'],
    [/threshold|exceeds|carbon cap|intensity/i, 'Above carbon cap'],
    [/window|arrival|deliver|late|deadline/i, 'Misses delivery date'],
    [/margin/i, 'Margin too low'],
    [/available|volume|split/i, 'Not enough volume'],
    [/product/i, 'No matching product'],
  ];
  for (const text of texts) for (const [pattern, tag] of rules) if (pattern.test(text)) return tag;
  return 'Declined';
}
export const needsTag = fields => {
  const labels = (fields ?? []).map(field => FIELD_LABELS[field] ?? 'facts');
  return labels.length ? `Needs ${[...new Set(labels)].join(', ')}` : 'Needs facts';
};

/**
 * Beacon state per market signal from the current run: untouched, read, being checked, and once concluded
 * opportunity / declined (with a reason tag) / needs facts. A flagged source is marked separately.
 */
export function radarBeacons(catalog, run) {
  if (!catalog?.signals?.length) return [];
  const events = scanEvents(run), artifact = run?.artifact ?? null, running = RUNNING.includes(run?.status);
  const final = new Map();
  for (const item of artifact?.opportunities ?? []) final.set(item.signalId, { status: 'opportunity', supplyId: item.supplyId, tag: null });
  for (const item of artifact?.declined ?? []) final.set(item.signalId, { status: 'declined', tag: declineTag(item) });
  for (const item of artifact?.needsFacts ?? []) final.set(item.signalId, { status: 'needs', tag: needsTag(item.fields) });
  return catalog.signals.map(signal => {
    const own = events.filter(event => event.signalId === signal.id);
    const hostile = own.some(event => event.status === 'hostile-text-flagged');
    const checks = own.filter(event => event.name === 'evaluate_match')
      .reduce((list, event) => [...list.filter(check => check.supplyId !== event.supplyId), { supplyId: event.supplyId, result: event.status }], []);
    const outcome = final.get(signal.id);
    const status = outcome?.status ?? (checks.length || own.some(event => event.name === 'record_missing_fact') ? 'checking'
      : own.some(event => event.name === 'read_signal') ? 'read' : 'signal');
    return { id: signal.id, lon: Number(signal.lon), lat: Number(signal.lat), tonnes: Number(signal.tonnes), city: signal.city,
      status, hostile, checks, supplyId: outcome?.supplyId ?? null, tag: outcome?.tag ?? null, live: running && !outcome };
  });
}

// Signals that share a city would draw one beacon inside another; spread them apart symmetrically (display only).
export function separateMarkers(markers, minimum = .55) {
  const placed = markers.map(marker => ({ ...marker, offset: [0, 0] }));
  for (let a = 0; a < placed.length; a++) for (let b = a + 1; b < placed.length; b++) {
    const dx = (placed[b].lon - placed[a].lon) * 2, dz = -(placed[b].lat - placed[a].lat) * 2, distance = Math.hypot(dx, dz);
    if (distance >= minimum) continue;
    const [ux, uz] = distance > 1e-6 ? [dx / distance, dz / distance] : [1, 0], push = (minimum - distance) / 2;
    placed[a].offset = [placed[a].offset[0] - ux * push, placed[a].offset[1] - uz * push];
    placed[b].offset = [placed[b].offset[0] + ux * push, placed[b].offset[1] + uz * push];
  }
  return placed;
}

// Which events are new since the layer last looked; the first look only records them (no replay on entry).
export function newEvents(events, played, first) {
  const fresh = events.filter(event => !played.has(event.key));
  for (const event of fresh) played.add(event.key);
  return first ? [] : fresh;
}
// Bounded choreography queue: when tool calls arrive faster than they can be shown, keep the newest, but never
// drop a flagged (hostile) source read: that beat shows the guardrail.
export function enqueueTouches(queue, events, limit = STORY_TIMING.queueLimit) {
  const next = [...queue, ...events.filter(event => event.signalId)];
  if (next.length <= limit) return next;
  const flagged = next.filter(event => event.status === 'hostile-text-flagged').slice(-limit);
  const keep = new Set([...flagged, ...next.filter(event => event.status !== 'hostile-text-flagged').slice(-(limit - flagged.length) || next.length)]);
  return next.filter(event => keep.has(event));
}
