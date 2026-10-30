import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { after, test } from "node:test";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ||
  path.resolve(here, "..", "ui-framework-tools", "node_modules", "playwright"));
const browser = await chromium.launch({ channel: "msedge", headless: true });
after(() => browser.close());
const url = pathToFileURL(path.resolve("artifacts", "copilot-usage", "report.standalone.html")).href;

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  await context.setOffline(true);
  const page = await context.newPage();
  await page.goto(url);
  return { context, page };
}

async function pointPosition(svg, last = false) {
  await svg.scrollIntoViewIfNeeded();
  return svg.evaluate((element, useLast) => {
    const points = [...element.querySelectorAll(".chart-point")];
    const point = useLast ? points.at(-1) : points.reduce((best, item) =>
      Number(item.dataset.value) > Number(best.dataset.value) ? item : best);
    const bounds = point.getBoundingClientRect();
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2,
      label: point.dataset.label };
  }, last);
}

test("offline chart hover, legend pinning, keyboard, themes and print", async () => {
  const { context, page } = await open();
  try {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const chart = page.locator("#card-mix .chart").first();
    const svg = chart.locator("svg");
    const point = await pointPosition(svg);
    await page.mouse.move(point.x - 4, point.y + 2);
    const tooltip = chart.locator(".chart-tooltip");
    assert.equal(await tooltip.isVisible(), true);
    assert.equal(await tooltip.locator("strong").textContent(), point.label);
    assert.equal(await tooltip.locator(".chart-tooltip-row").count(), 4);
    assert.equal(await svg.locator(".chart-crosshair").getAttribute("hidden"), null);
    assert.equal(await chart.locator(".chart-series.is-muted").count(), 3);
    const button = chart.locator(".chart-legend button").nth(1);
    await button.hover();
    assert.equal(await chart.locator(".chart-series.is-highlighted").getAttribute("data-series"), "1");
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    await page.mouse.move(point.x, point.y + 3);
    assert.equal(await chart.locator(".chart-series.is-highlighted").getAttribute("data-series"), "1");
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), "false");
    await svg.focus();
    await svg.press("End");
    await svg.press("ArrowLeft");
    const expected = await svg.locator(".chart-series").first().locator(".chart-point").evaluateAll(points =>
      points.at(-2).dataset.label);
    assert.equal(await tooltip.locator("strong").textContent(), expected);
    await svg.press("Escape");
    assert.equal(await tooltip.isVisible(), false);
    assert.equal(await chart.locator(".is-muted").count(), 0);

    const tokens = page.locator("#card-mix .chart").nth(1);
    await tokens.locator("svg").focus();
    await tokens.locator("svg").press("End");
    const values = await tokens.locator(".chart-series").evaluateAll(groups => groups.map(group =>
      new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(
        Number(group.querySelector(".chart-point:last-of-type").dataset.value))));
    assert.deepEqual(await tokens.locator(".chart-tooltip-row b").allTextContents(), values);
    assert.equal(await tokens.locator(".chart-tooltip small").textContent(), "tokens");
    for (const theme of ["light", "dark"]) {
      for (const accent of ["blue", "red", "green", "yellow"]) {
        await page.evaluate(({ theme, accent }) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.dataset.accent = accent;
        }, { theme, accent });
        const colors = await chart.locator(".line").evaluateAll(lines =>
          lines.map(line => getComputedStyle(line).stroke));
        assert.equal(new Set(colors).size, 4);
      }
    }
    await button.click();
    await page.emulateMedia({ media: "print" });
    assert.equal(await chart.locator(".chart-series.is-muted").first().evaluate(el => getComputedStyle(el).opacity), "1");
    assert.equal(await tokens.locator(".chart-tooltip").evaluate(el => getComputedStyle(el).display), "none");
    assert.equal(await svg.locator(".chart-crosshair").evaluate(el => getComputedStyle(el).display), "none");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("mobile touch tooltip stays visible and inside the viewport", async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    const chart = page.locator("#card-mix .chart").first();
    const svg = chart.locator("svg");
    await svg.scrollIntoViewIfNeeded();
    const point = await svg.locator(".chart-point").first().boundingBox();
    await page.touchscreen.tap(point.x + point.width / 2, point.y + point.height / 2);
    const tooltip = chart.locator(".chart-tooltip");
    assert.equal(await tooltip.isVisible(), true);
    const bounds = await tooltip.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 844);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator("h1").tap();
    assert.equal(await tooltip.isVisible(), false);
  } finally {
    await context.close();
  }
});

test("no-JavaScript charts retain all series and native values", async () => {
  const { context, page } = await open({ javaScriptEnabled: false });
  try {
    assert.equal(await page.locator("#card-mix .chart-series").count(), 8);
    assert.equal(await page.locator("#card-mix .chart-tooltip").count(), 0);
    assert.equal(await page.locator("#card-mix .chart-legend button:disabled").count(), 8);
    assert.ok(await page.locator("#card-mix .chart-point title").count() > 0);
  } finally {
    await context.close();
  }
});
