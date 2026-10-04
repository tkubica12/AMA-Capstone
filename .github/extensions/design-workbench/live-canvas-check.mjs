import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { bestReviewedAttempt, latestAgentReview } from "./agent-review.mjs";

const { values } = parseArgs({ options: { url: { type: "string" }, round: { type: "string" } } });
const url = new URL(values.url);
if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") throw new Error("Only the local canvas URL is accepted.");
const response = await fetch(new URL("api/state", url));
assert.equal(response.status, 200, "The live workbench must be responsive.");
const state = await response.json();
const round = values.round ? state.project.rounds.find((entry) => entry.id === values.round) : state.project.rounds.at(-1);
assert(round, "The requested live round must exist.");
const [expectedWidth, expectedHeight] = round.settings.size.split("x").map(Number);
assert(Number.isInteger(expectedWidth) && Number.isInteger(expectedHeight) && expectedWidth > 0 && expectedHeight > 0);
const require = createRequire(new URL("../../../tools/ui-framework-tools/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const directory = fileURLToPath(new URL("../../../.design-workbench/validation/", import.meta.url));
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url.href);
    await page.locator(".card").last().waitFor();
    await page.locator("#round").selectOption(round.id);
    assert.equal(await page.locator(".card").count(), 5);
    assert.equal(await page.locator("#gallery .image-button img").count(), 5, "This check requires a complete live round.");
    for (const image of await page.locator("#gallery .image-button img").all()) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate((element) => element.decode());
    }
    const images = await page.locator("#gallery .image-button img").evaluateAll((elements) => {
        return elements.map((image) => ({ title: image.alt, width: image.naturalWidth, height: image.naturalHeight }));
    });
    assert(images.every((image) => image.width === expectedWidth && image.height === expectedHeight));
    for (const [index, variant] of round.variants.entries()) {
        const image = await page.request.get(new URL(`api/image/${encodeURIComponent(variant.id)}`, url).href);
        assert.equal(image.status(), 200);
        assert.equal(createHash("sha256").update(await image.body()).digest("hex"), variant.sha256);
        Object.assign(images[index], { imageId: variant.id, attemptId: variant.successfulAttemptId, imageHash: variant.sha256 });
        if (variant.presentation?.selection === "best-reviewed") {
            const best = bestReviewedAttempt(variant);
            assert.equal(variant.successfulAttemptId, best.attempt.id);
            assert.equal(variant.presentation.attemptId, best.attempt.id);
            assert.equal(variant.presentation.imageHash, variant.sha256);
            assert.equal(variant.presentation.reviewId, latestAgentReview(variant).id);
            const card = page.locator(".card").nth(index);
            assert.match(await card.locator(".presentation-result").innerText(),
                new RegExp(`Showing best reviewed attempt ${best.attempt.number}: ${variant.presentation.passedChecks}/${variant.presentation.totalChecks} checks passed`));
            assert.equal(await card.getByText("Current agent findings & evidence (not your ratings)", { exact: true }).count(), 1);
            Object.assign(images[index], { presentation: variant.presentation });
        }
    }
    assert.match(await page.locator("#mode").innerText(), state.project.aiTestMode ? /AI PILOT/ : /HUMAN-DIRECTED/);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: join(directory, "live-canvas-desktop.png"), fullPage: true });
    await page.getByRole("button", { name: /^Enlarge / }).first().click();
    assert.equal(await page.locator("#viewer").evaluate((dialog) => dialog.open), true);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    const calibration = [];
    if (state.frameworkProposal) {
        const examples = state.frameworkProposal.contract.visual.calibration.examples;
        assert.equal(await page.locator("#contract-images img").count(), examples.length);
        for (const image of await page.locator("#contract-images img").all()) {
            await image.scrollIntoViewIfNeeded();
            await image.evaluate((element) => element.decode());
        }
        for (const example of examples) {
            const image = await page.request.get(new URL(`api/image/${encodeURIComponent(example.id)}`, url).href);
            assert.equal(image.status(), 200);
            assert.equal(createHash("sha256").update(await image.body()).digest("hex"), example.imageHash);
            calibration.push({ id: example.id, score: example.score, imageHash: example.imageHash });
        }
        if (state.project.aiTestMode) assert.equal(await page.locator("#contract-approval-controls").isVisible(), false);
    }
    await page.setViewportSize({ width: 420, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    const report = { status: "PASS", at: new Date().toISOString(), provider: "live-foundry", projectId: state.project.projectId, roundId: round.id, requestedSize: round.settings.size, aiTestMode: state.project.aiTestMode, projectTitle: await page.locator("#title").innerText(), images, calibration, checks: ["five native images match the frozen requested dimensions and canonical content hashes", "best-reviewed selections and displayed findings match saved attempt identities", "feedback provenance badge", "enlarge interaction", "present calibration images match reviewed content hashes", "420px layout", "no browser errors"], mutation: "none" };
    await writeFile(join(directory, "live-canvas-check.json"), JSON.stringify(report, null, 2));
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally {
    await browser.close();
}
