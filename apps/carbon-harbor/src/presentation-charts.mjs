// Decision charts for the results and business-case slides. Inline SVG authored in pixels of the 1920x1080 slide
// canvas (scaled with the slide); every number comes from presentation-figures.mjs.
import { escape } from './views.mjs';
import { BUSINESS_CASE, businessBridge, breakEvenCurve, eur, percent } from './presentation-figures.mjs';

const px = value => Math.round(value * 10) / 10;
const text = (x, y, content, className, anchor = 'start') =>
  `<text x="${px(x)}" y="${px(y)}" class="${className}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}>${content}</text>`;
const label = (x, y, content, className, anchor) => text(x, y, escape(content), className, anchor);
const rect = (x, y, width, height, className, attributes = '') =>
  `<rect x="${px(x)}" y="${px(y)}" width="${px(Math.max(0, width))}" height="${px(Math.max(0, height))}" class="${className}"${attributes}/>`;
const line = (x1, y1, x2, y2, className) => `<line x1="${px(x1)}" y1="${px(y1)}" x2="${px(x2)}" y2="${px(y2)}" class="${className}"/>`;
const svg = (id, width, height, title, body) => `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" data-width="${width}" data-height="${height}" role="img" aria-labelledby="chart-${id}-title"><title id="chart-${id}-title">${escape(title)}</title>${body}</svg>`;
const tag = (content, basis) => `<span class="chart-tag" data-basis="${basis}">${escape(content)}</span>`;
const figure = (id, heading, source, body, foot = '') =>
  `<figure class="presentation-chart" data-chart="${id}"><figcaption><strong>${escape(heading)}</strong>${source}</figcaption>${body}${foot}</figure>`;
const minus = value => value === 0 ? '' : value < 0 ? '+' : '\u2212';
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
export const sourceTag = figures => figures.reference
  ? tag(`Reference run, recorded ${figures.recorded}. Not this session`, 'reference') : tag('Measured in this session', 'measured');

// (a) Same portfolio, different evidence: identical imports on default values and with verified supplier data.
export function renderEvidenceChart(figures) {
  const width = 680, height = 350, base = 300, top = 52, bar = 150, xs = [50, 280], gauge = 462;
  const totals = [figures.baselineEUR, figures.achievedEUR];
  const verified = [figures.verifiedBaselineEUR, figures.verifiedAchievedEUR];
  const unchanged = totals.map((total, index) => Math.max(0, total - verified[index]));
  const scale = (base - top) / Math.max(...totals, 1), y = value => base - value * scale;
  const tops = totals.map(y), split = unchanged.map(y);
  const unverified = figures.calculated - figures.verified, saving = figures.savingEUR ?? 0;
  const bars = xs.map((x, index) => [
    rect(x, split[index], bar, base - split[index], 'chart-bar-unchanged'),
    rect(x, tops[index], bar, split[index] - tops[index], index ? 'chart-bar-verified' : 'chart-bar-default'),
    base - split[index] >= 24 ? label(x + bar / 2, base - (base - split[index]) / 2 + 6, eur(unchanged[index], 2), 'chart-inside', 'middle') : '',
    split[index] - tops[index] >= 30 ? label(x + bar / 2, tops[index] + (split[index] - tops[index]) / 2 + 7, eur(verified[index], 2), 'chart-inside strong', 'middle') : '',
    label(x + bar / 2, tops[index] - 14, eur(totals[index], 2), 'chart-value', 'middle'),
    label(x + bar / 2, base + 28, index ? 'With current evidence' : 'On default values', 'chart-axis-label', 'middle'),
  ].join('')).join('');
  const middle = (tops[0] + tops[1]) / 2;
  const delta = [
    line(xs[0] + bar, tops[0], gauge, tops[0], 'chart-guide'), line(xs[1] + bar, tops[1], gauge, tops[1], 'chart-guide'),
    line(gauge, tops[0], gauge, tops[1], 'chart-gauge'),
    label(gauge + 14, middle - 10, `${minus(saving)}${eur(Math.abs(saving), 2)}`, `chart-delta${saving < 0 ? ' warning' : ''}`),
    figures.savingShare == null ? '' : label(gauge + 14, middle + 18, `${minus(saving)}${percent(Math.abs(figures.savingShare))} in total`, 'chart-small'),
    figures.unitReduction == null ? '' : label(gauge + 14, middle + 42, `${minus(figures.unitReduction)}${percent(Math.abs(figures.unitReduction))} per verified euro`, 'chart-small muted'),
    unverified > 0 ? line(xs[0] + bar, split[0], xs[1], split[1], 'chart-guide') : '',
    line(30, base, width - 20, base, 'chart-axis'),
  ].join('');
  const title = `Exposure on the same calculated imports: ${eur(totals[0], 2)} on default values, ${eur(totals[1], 2)} with current evidence.`;
  const legend = `<ul class="chart-legend">${figures.verified ? `<li data-series="default">${plural(figures.verified, 'import')} with ${figures.verified === 1 ? 'a verifier report' : 'verifier reports'}, on default values</li>
    <li data-series="verified">Same ${figures.verified}, verified actual emissions</li>` : ''}${unverified ? `<li data-series="unchanged">${unverified} without reports: unchanged</li>` : ''}</ul>`;
  return figure('evidence', 'Same portfolio, different evidence', sourceTag(figures), svg('evidence', width, height, title, bars + delta), legend);
}

// (b) Bridge from the pilot to the business case: brief exposure x assumed coverage x reduction per verified euro.
export function renderBridgeChart(plan, figures) {
  const width = 540, height = 360, left = 16, full = 380, steps = businessBridge(plan);
  const scale = full / steps[0].valueEUR, [low, high] = plan.briefSavingEUR;
  const basis = { brief: 'Brief', assumption: 'Assumption', measured: 'This session', reference: 'Reference run' };
  const caption = [
    'Annual exposure on default values',
    `\u00d7 ${percent(steps[1].factor)} of it verified in year 1`,
    `\u00d7 ${percent(steps[2].factor)} lower per verified euro`,
  ];
  const rows = steps.map((step, index) => {
    const labelY = 30 + index * 92, barY = labelY + 14, size = Math.max(2, step.valueEUR * scale);
    return [
      text(left, labelY, `${escape(caption[index])}<tspan class="chart-basis" data-basis="${step.basis}"> \u00b7 ${escape(basis[step.basis])}</tspan>`, 'chart-row-label'),
      index === 2 ? rect(left + low * scale, barY - 6, (high - low) * scale, 48, 'chart-band') : '',
      rect(left, barY, size, 36, 'chart-bridge', ` data-basis="${step.basis}"`),
      label(left + Math.max(size, index === 2 ? high * scale : 0) + 12, barY + 27, index === 2 ? `${eur(step.valueEUR)} a year` : eur(step.valueEUR), 'chart-value small'),
    ].join('');
  }).join('');
  const share = label(left, 30 + 2 * 92 + 70, `= ${percent(plan.shareOfExposure, 1)} of exposure (brief: ${percent(BUSINESS_CASE.briefRange[0])}-${percent(BUSINESS_CASE.briefRange[1])}, the band)`, 'chart-small muted');
  const notes = [
    text(left, 316, `<tspan class="chart-basis" data-basis="${steps[2].basis}">Synthetic result:</tspan> ${escape(`${minus(plan.reduction)}${percent(Math.abs(plan.reduction))} per verified euro, ${plural(figures.verified, 'import')}${figures.reference ? ', reference run' : ''}.`)}`, 'chart-small'),
    text(left, 342, `<tspan class="chart-basis" data-basis="validate">To validate:</tspan> ${escape('the same reduction on your suppliers\u2019 data.')}`, 'chart-small'),
  ].join('');
  const title = `${eur(steps[0].valueEUR)} exposure, ${percent(steps[1].factor)} verified, ${percent(steps[2].factor)} lower per verified euro: ${eur(steps[2].valueEUR)} a year.`;
  return figure('bridge', 'From the pilot to your business case', tag(plan.measured ? 'Reduction measured in this session' : 'Reference reduction', plan.measured ? 'measured' : 'reference'),
    svg('bridge', width, height, title, rows + share + notes));
}

// (c) Downside: first-cycle saving against first-cycle cost as the verified share of exposure grows.
export function renderBreakEvenChart(plan) {
  const width = 540, height = 360, x0 = 80, x1 = 518, y0 = 276, y1 = 36, curve = breakEvenCurve(plan);
  const step = 1e6, ceiling = Math.max(curve.end.savingsEUR, curve.costEUR, step) * 1.08;
  const yMax = Math.ceil(ceiling / step) * step, tick = yMax > 4 * step ? 2 * step : step;
  const x = coverage => x0 + (x1 - x0) * coverage / curve.maxCoverage, y = value => y0 - (y0 - y1) * Math.max(0, value) / yMax;
  const ticksY = Array.from({ length: Math.floor(yMax / tick) + 1 }, (_, index) => index * tick).map(value =>
    line(x0, y(value), x1, y(value), 'chart-grid') + label(x0 - 10, y(value) + 5, `EUR ${value / step}m`, 'chart-tick', 'end')).join('');
  const ticksX = [0, .1, .2].map(value => label(x(value), y0 + 24, percent(value), 'chart-tick', 'middle')).join('');
  const point = (item, className) => `<circle cx="${px(x(item.coverage))}" cy="${px(y(item.savingsEUR))}" r="7" class="${className}"/>`;
  const be = curve.breakEven, cost = y(curve.costEUR);
  const breakEven = be != null && be <= curve.maxCoverage ? [
    `<polygon points="${px(x0)},${px(cost)} ${px(x(be))},${px(cost)} ${px(x0)},${px(y0)}" class="chart-loss"/>`,
    line(x(be), cost, x(be), y0, 'chart-marker'),
    label(x(be), y0 + 24, percent(be, 1), 'chart-tick strong warning', 'middle'),
    label(x(be), y0 + 42, 'break-even', 'chart-tick warning', 'middle'),
  ].join('') : label(x0 + 12, y0 - 12, plan.reduction > 0 ? `Break-even above ${percent(curve.maxCoverage)}` : 'No break-even: no reduction', 'chart-small warning');
  const body = [
    ticksY, ticksX, breakEven,
    line(x0, cost, x1, cost, 'chart-cost'), label(x1, cost - 10, `Cost ${eur(curve.costEUR, 2)}`, 'chart-small copper', 'end'),
    line(x0, y(0), x(curve.maxCoverage), y(curve.end.savingsEUR), 'chart-saving'),
    label(x1 - 4, y(curve.end.savingsEUR) - 14, 'Saving', 'chart-small success', 'end'),
    point(curve.stress, 'chart-point warning'), line(x(curve.stress.coverage) + 6, y(curve.stress.savingsEUR) + 6, x(curve.stress.coverage) + 16, cost + 14, 'chart-leader'),
    label(x(curve.stress.coverage) + 20, cost + 26, `${percent(curve.stress.coverage)} verified: net ${curve.stress.netEUR >= 0 && curve.stress.netEUR < curve.costEUR / 2 ? 'only ' : ''}${eur(curve.stress.netEUR)}`, 'chart-small'),
    point(curve.plan, 'chart-point'),
    label(x(curve.plan.coverage) - 14, y(curve.plan.savingsEUR) - 14, `${percent(curve.plan.coverage)} (plan): net ${eur(curve.plan.netEUR)}`, 'chart-small strong', 'end'),
    line(x0, y0, x1, y0, 'chart-axis'), line(x0, y0, x0, y1, 'chart-axis'),
    label((x0 + x1) / 2, height - 4, 'Share of default-value exposure verified', 'chart-axis-label', 'middle'),
  ].join('');
  const title = `First-cycle saving against a first-cycle cost of ${eur(curve.costEUR, 2)}: break-even at ${percent(be, 1)} of exposure verified; ${percent(curve.stress.coverage)} gives a net ${eur(curve.stress.netEUR)}.`;
  const foot = `<p class="chart-foot">${escape(`Cost: build ${eur(BUSINESS_CASE.oneOffEUR)} + one year's run ${eur(plan.run)}, incl. supplier verification (estimates).`)}</p>`;
  return figure('break-even', 'Downside: what if fewer suppliers verify?', tag(plan.measured ? 'Measured reduction' : 'Reference reduction', plan.measured ? 'measured' : 'reference'),
    svg('break-even', width, height, title, body), foot);
}
