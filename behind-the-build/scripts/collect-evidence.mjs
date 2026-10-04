import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const projectRelative = ".design-workbench\\projects\\carbon-harbor";
const projectRoot = join(root, projectRelative);
const campaignRelative = "campaigns\\campaign-848e00e2-6a45-4fd0-85a5-7a0955c0656b";
const [command, snapshotId, baselineRef = "HEAD"] = process.argv.slice(2);
assert(["snapshot", "verify", "previews"].includes(command),
    "Use snapshot, verify or previews followed by a new or existing snapshot ID.");
assert(/^[a-z0-9][a-z0-9-]{0,79}$/.test(snapshotId ?? ""), "Invalid snapshot ID.");
const destination = join(root, "behind-the-build", "artifacts", "snapshots", snapshotId);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const repoPath = (file) => relative(root, file).split(sep).join("\\");
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const escaped = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function committedBytes(commit, file) {
    return execFileSync("git", ["show", `${commit}:${file.replaceAll("\\", "/")}`],
        { cwd: root, maxBuffer: 20 * 1024 * 1024 });
}

function sourcePath(file) {
    const target = resolve(root, file);
    assert(target.startsWith(`${root}${sep}`), `Source must be inside the repository: ${file}`);
    return target;
}

async function identity(file) {
    const bytes = await readFile(sourcePath(file));
    return { file, sha256: sha256(bytes), bytes: bytes.length };
}

async function collect() {
    await assert.rejects(access(destination), "Snapshot already exists; use a new ID.");
    const sourceCommit = execFileSync("git", ["rev-parse", "--verify", `${baselineRef}^{commit}`],
        { cwd: root, encoding: "utf8" }).trim();
    const projectFile = join(projectRoot, "project.json");
    const projectBytes = committedBytes(sourceCommit, repoPath(projectFile));
    const project = JSON.parse(projectBytes);
    assert.equal(project.projectId, "carbon-harbor");
    const eventsFile = join(projectRoot, "events.jsonl");
    const eventsBytes = committedBytes(sourceCommit, repoPath(eventsFile));
    const events = eventsBytes.toString("utf8").trim().split(/\r?\n/).map(JSON.parse);
    const assets = [];
    const sources = new Map();
    const outputs = new Map();
    const remember = async (file) => {
        if (!sources.has(file)) {
            if (/\.(json|md|mjs)$/.test(file)) {
                const bytes = committedBytes(sourceCommit, file);
                sources.set(file, { file, sha256: sha256(bytes), bytes: bytes.length, atCommit: sourceCommit });
            } else sources.set(file, await identity(file));
        }
        return sources.get(file);
    };

    async function image(alias, roundNumber, variantNumber, selection, title, purpose) {
        const round = project.rounds[roundNumber - 1];
        assert(round, `Missing round ${roundNumber}`);
        const variant = round.variants[variantNumber - 1];
        assert(variant, `Missing variant ${variantNumber}`);
        const attempt = selection === "displayed"
            ? variant.attempts.find((entry) => entry.id === variant.successfulAttemptId)
            : variant.attempts.find((entry) => entry.number === selection);
        assert(attempt?.status === "succeeded", `Missing saved attempt for ${alias}`);
        const file = `${projectRelative}\\${attempt.imagePath}`;
        const source = await remember(file);
        assert.equal(source.sha256, attempt.sha256, `Image hash mismatch for ${alias}`);
        const imageBytes = await readFile(sourcePath(file));
        assert(imageBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
            `Expected original PNG, not an LFS pointer: ${alias}`);
        const width = imageBytes.readUInt32BE(16), height = imageBytes.readUInt32BE(20);
        assert.equal(width, attempt.width);
        assert.equal(height, attempt.height);
        const attemptFile = `${projectRelative}\\rounds\\${round.id}\\attempts\\${attempt.id}.json`;
        await remember(attemptFile);
        const savedAttempt = JSON.parse(committedBytes(sourceCommit, attemptFile));
        assert.equal(savedAttempt.id, attempt.id);
        assert.equal(savedAttempt.sha256, attempt.sha256);
        const planFile = `${projectRelative}\\rounds\\${round.id}\\plan.json`;
        const plan = JSON.parse(committedBytes(sourceCommit, planFile));
        const planVariant = plan.variants.find((entry) => entry.id === variant.id);
        assert(planVariant, `Missing initial plan for ${alias}`);
        assert(savedAttempt.prompt || savedAttempt.kind !== "repair",
            `Repair attempt has no retained prompt: ${alias}`);
        const prompt = savedAttempt.prompt ?? planVariant.prompt;
        assert(typeof prompt === "string" && prompt.length > 0, `Missing saved prompt for ${alias}`);
        const promptProvenance = savedAttempt.prompt
            ? "exact-per-attempt-prompt"
            : "exact-initial-round-plan; early per-request prompt was not retained";
        const promptFile = `prompts\\${alias}.txt`;
        const promptBytes = Buffer.from(prompt, "utf8");
        outputs.set(promptFile, promptBytes);
        const reviews = (variant.agentReviews ?? []).filter((entry) =>
            entry.attemptId === attempt.id && entry.imageHash === attempt.sha256);
        const reviewEvidence = [];
        for (const review of reviews) {
            const reviewFile = `${projectRelative}\\rounds\\${round.id}\\agent-reviews\\${review.id}.json`;
            await remember(reviewFile);
            reviewEvidence.push({
                id: review.id, file: reviewFile, scopeId: review.scopeId ?? null,
                verdict: review.verdict,
                passed: review.results.filter((result) => result.status === "pass").length,
                total: review.results.length,
                results: review.results
            });
        }
        const feedback = project.feedback.filter((entry) => entry.roundId === round.id
            && (!entry.reviewedImages || entry.reviewedImages.some((item) =>
                item.imageId === variant.id && item.attemptId === attempt.id)))
            .flatMap((entry) => entry.ratings.filter((rating) => rating.imageId === variant.id)
                .map((rating) => ({
                    feedbackId: entry.id, actor: entry.actor, score: rating.score,
                    selected: rating.selected, decision: entry.decision, at: entry.createdAt,
                    attemptExplicitlyBound: entry.reviewedImages?.some((item) =>
                        item.imageId === variant.id && item.attemptId === attempt.id) ?? false
                })));
        assets.push({
            alias, title, purpose, kind: "generated-concept", source,
            roundNumber, roundId: round.id, roundKind: round.kind, imageId: variant.id,
            attemptId: attempt.id, attemptNumber: attempt.number,
            startedAt: attempt.startedAt, completedAt: attempt.completedAt,
            width, height, settings: round.settings,
            attemptFile, promptFile, promptProvenance, promptSha256: sha256(promptBytes),
            referenceLineage: savedAttempt.referenceLineage ?? [],
            currentReviewScope: variant.reviewScopeId ?? null,
            selectionAtSnapshot: variant.presentation ?? null,
            variantTerminalStatus: variant.reviewStatus ?? null,
            stoppingReason: variant.reviewReason ?? null,
            reviews: reviewEvidence, humanFeedback: feedback
        });
    }

    const selections = [
        ["origin-porcelain", 1, 1, "displayed", "Porcelain trade atlas", "An abandoned starting hypothesis."],
        ["origin-selected", 1, 3, "displayed", "Architectural trade model", "Human preference for raised objects and depth."],
        ["floating-geography-failure", 2, 1, "displayed", "Realistic atlas with floating panels", "Good texture, unacceptable geography."],
        ["port-detail-selected", 2, 3, "displayed", "Atlas with local port detail", "A liked contextual detail and useful fixed controls."],
        ["balanced-layout", 3, 1, "displayed", "Balanced atlas with local detail", "Successful layout, weaker spatial depth."],
        ["rejected-light-chrome", 3, 3, "displayed", "Light-chrome branch", "A documented rejected aesthetic branch."],
        ["oblique-atlas", 4, 1, "displayed", "Oblique atlas with balanced depth", "Tilted world with independent checks."],
        ["regression-best", 4, 4, 4, "Geography repair: earlier best", "5/6 checks, with remaining Bosporus defect."],
        ["regression-last", 4, 4, 5, "Geography repair: latest regression", "3/6 checks; latest is not best."],
        ["approved-direction", 5, 5, 2, "Human-approved visual direction", "Human 10/10, critic 7/8, approval of direction only."],
        ["sines-last", 5, 5, 5, "Later port-scale repair", "Compare attempted scale repair with the selected earlier image."],
        ["finance-before", 6, 3, 4, "Finance with shipment inspector", "Old pass, then expanded-business-scope failure."],
        ["finance-after", 6, 3, 5, "Finance with finance-review inspector", "Targeted task-semantic repair passed 8/8."],
        ["stakes-before", 9, 1, 2, "Stakes before presentation focus", "Previous-scope 10/10; operational chrome remained."],
        ["stakes-focused", 9, 1, 6, "Stakes after presentation focus", "Cleaner composition, 9/10; Next missing."],
        ["stakes-last", 9, 1, 10, "Stakes final attempted repair", "A later repair regressed geography and exit naming."],
        ["value-before", 9, 3, 2, "Value before presentation focus", "Previous-scope 10/10; a different acceptance scope."],
        ["value-focused", 9, 3, 7, "Value after presentation focus", "9/10; chart bracket and explicit shared rule-version defects."],
        ["value-last", 9, 3, 11, "Value final attempted repair", "Later fixture, focus and Next-control regression."]
    ];
    for (const selection of selections) await image(...selection);
    for (const scenario of project.materialCampaign.scenarios) {
        const round = project.rounds.find((entry) =>
            entry.variants.some((variant) => variant.scenarioId === scenario.scenarioId));
        assert(round, `Missing scenario ${scenario.scenarioId}`);
        const variantIndex = round.variants.findIndex((entry) => entry.scenarioId === scenario.scenarioId);
        await image(`material-${String(scenario.number).padStart(2, "0")}`,
            project.rounds.indexOf(round) + 1, variantIndex + 1, "displayed",
            scenario.title, scenario.purpose);
    }
    for (const [alias, file, title, purpose] of [
        ["overview-original", `${projectRelative}\\${campaignRelative}\\numbered-20-screen-overview.jpg`,
            "Original twenty-screen overview", "Historical selection and original presentation scope."],
        ["overview-focused", `${projectRelative}\\${campaignRelative}\\numbered-20-focused-design-3689a668-59f1-4e4f-98a3-ae59a1fb1a04.jpg`,
            "Focused twenty-screen overview", "Current-scope selections; not approved materials."],
        ["canvas-proof", ".design-workbench\\validation\\live-canvas-desktop.png",
            "Historical live-canvas capture", "Authentic feedback controls; crop long source brief for presentation."],
        ["geography-coastlines", `${projectRelative}\\evidence\\geography\\natural-earth-coastlines.png`,
            "Generalized coastline evidence", "External reference used in checking; not surveyed geometry."]
    ]) assets.push({ alias, title, purpose, kind: "evidence-image", source: await remember(file) });

    const sourceFiles = [
        `${projectRelative}\\approved\\style-guide.md`,
        `${projectRelative}\\specifications\\revision-177.json`,
        `${projectRelative}\\specifications\\revision-438.json`,
        `${projectRelative}\\specifications\\revision-527.json`,
        `${projectRelative}\\evidence\\geography\\sources.json`,
        `${projectRelative}\\${campaignRelative}\\authorization.json`,
        `${projectRelative}\\${campaignRelative}\\reassessment-provenance.json`,
        `${projectRelative}\\${campaignRelative}\\reassessment.json`,
        `${projectRelative}\\${campaignRelative}\\scope-amendments\\scope-3285e8dc-c7b4-458f-b44f-47888e9a5f52.json`,
        `${projectRelative}\\${campaignRelative}\\terminal-reference-inventory-focus-design-3689a668-59f1-4e4f-98a3-ae59a1fb1a04.json`,
        `${projectRelative}\\${campaignRelative}\\process\\execution-674035cb-f010-47b1-a4b0-573a25a14ed1.json`,
        `${projectRelative}\\${campaignRelative}\\process\\execution-amendment-citation-recovery-v1-23a33c68-1536-44e2-928e-d771c6d80c70.json`,
        `${projectRelative}\\rounds\\${project.rounds[5].id}\\budget-amendments\\budget-15ae6fca-d3a6-4594-b344-7409e275d310.json`,
        ".agents\\skills\\visual-design\\SKILL.md",
        ".agents\\skills\\ui-framework-loop\\SKILL.md",
        ".agents\\skills\\ui-framework-loop\\references\\contracts.md",
        ".github\\extensions\\design-workbench\\agent-review.mjs"
    ];
    for (const round of project.rounds) sourceFiles.push(`${projectRelative}\\rounds\\${round.id}\\plan.json`);
    for (const feedback of project.feedback) sourceFiles.push(`${projectRelative}\\feedback\\${feedback.id}.json`);
    for (const file of sourceFiles) await remember(file);
    const attempts = project.rounds.flatMap((round) => round.variants.flatMap((variant) => variant.attempts));
    const snapshot = {
        schemaVersion: 1, snapshotId, createdAt: new Date().toISOString(),
        sourceCommit,
        project: {
            id: project.projectId, revision: project.revision, updatedAt: project.updatedAt,
            phase: project.phase, aiTestMode: project.aiTestMode,
            approvedDirectionIds: project.approvedDirectionIds,
            approvedMaterialIds: project.approvedMaterialIds,
            sourceFile: repoPath(projectFile), sourceSha256: sha256(projectBytes),
            eventsFile: repoPath(eventsFile), eventsSha256: sha256(eventsBytes)
        },
        counts: {
            rounds: project.rounds.length,
            variantIdentities: project.rounds.reduce((total, round) => total + round.variants.length, 0),
            attempts: attempts.length,
            attemptStatuses: attempts.reduce((counts, attempt) => {
                counts[attempt.status] = (counts[attempt.status] ?? 0) + 1; return counts;
            }, {}),
            imageBoundReviewRecords: project.rounds.reduce((total, round) =>
                total + round.variants.reduce((sum, variant) => sum + (variant.agentReviews?.length ?? 0), 0), 0),
            humanSubmissions: project.feedback.filter((entry) => entry.actor === "human").length,
            humanRatings: project.feedback.filter((entry) => entry.actor === "human")
                .reduce((total, entry) => total + entry.ratings.length, 0),
            materialScenarios: project.materialCampaign.scenarios.length,
            eventCounts: events.reduce((counts, event) => {
                counts[event.type] = (counts[event.type] ?? 0) + 1; return counts;
            }, {})
        },
        rounds: project.rounds.map((round, index) => ({
            number: index + 1, id: round.id, kind: round.kind, createdAt: round.createdAt,
            savedImages: round.variants.flatMap((variant) => variant.attempts)
                .filter((attempt) => attempt.status === "succeeded").length,
            currentPolicy: round.agentReview ? {
                maxAttemptsPerVariant: round.agentReview.maxAttemptsPerVariant,
                noProgressLimit: round.agentReview.noProgressLimit,
                policyHash: round.agentReview.policyHash
            } : null
        })),
        assets, sources: [...sources.values()]
    };
    outputs.set("assets.json", Buffer.from(json(snapshot)));
    const index = [
        "# Curated source index", "", `Snapshot: **${snapshotId}**, project revision **${project.revision}**.`,
        "All images are reference concepts or labelled evidence, not recorded framework behavior.", "",
        "| Alias | Editorial use | Bound original and prompt | Critic records |",
        "|---|---|---|---|",
        ...assets.map((asset) => {
            const link = relative(destination, sourcePath(asset.source.file)).split(sep).join("/");
            const reviews = asset.reviews?.map((review) =>
                `${review.passed}/${review.total} (${review.scopeId ?? "original scope"})`).join("; ") || "Not applicable";
            return `| \`${asset.alias}\` | ${asset.title}: ${asset.purpose} | [Original](${link})${asset.promptFile ? `; [saved prompt](${asset.promptFile.replaceAll("\\", "/")})` : ""}${asset.attemptNumber ? `; attempt ${asset.attemptNumber}; ${asset.promptProvenance}` : ""} | ${reviews} |`;
        }), "", "Paths above are navigation links; use the SHA-256 bindings in assets.json for production.",
        "Text sources are bound to sourceCommit; a current working-copy link may show later revisions.",
        "Human 1-10 ratings and critic counts are separate measures. No pass transfers between scopes.", ""
    ].join("\n");
    outputs.set("index.md", Buffer.from(index));
    await mkdir(destination, { recursive: true });
    for (const [file, bytes] of outputs) {
        const target = join(destination, file);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, bytes, { flag: "wx" });
    }
    const hashes = [...outputs].map(([file, bytes]) => ({ file, sha256: sha256(bytes) }));
    await writeFile(join(destination, "snapshot-integrity.json"), json(hashes), { flag: "wx" });
    console.log(json({ snapshotId, revision: project.revision, counts: snapshot.counts, curatedAssets: assets.length }));
}

async function verify() {
    const snapshot = await readJson(join(destination, "assets.json"));
    assert.equal(snapshot.snapshotId, snapshotId);
    const integrity = await readJson(join(destination, "snapshot-integrity.json"));
    for (const item of integrity) assert.equal(sha256(await readFile(join(destination, item.file))),
        item.sha256, `Snapshot derivative changed: ${item.file}`);
    const evolvedWorkingCopies = [];
    for (const item of snapshot.sources) {
        const bytes = item.atCommit ? committedBytes(item.atCommit, item.file) : await readFile(sourcePath(item.file));
        assert.equal(sha256(bytes), item.sha256, `Source changed: ${item.file}`);
        if (item.atCommit && (await identity(item.file)).sha256 !== item.sha256) evolvedWorkingCopies.push(item.file);
    }
    assert.equal(new Set(snapshot.assets.map((asset) => asset.alias)).size, snapshot.assets.length);
    for (const asset of snapshot.assets) {
        if (asset.promptFile) assert.equal(sha256(await readFile(join(destination, asset.promptFile))),
            asset.promptSha256, `Prompt changed: ${asset.alias}`);
    }
    console.log(json({
        snapshotId, verifiedSourceFiles: snapshot.sources.length,
        verifiedAssets: snapshot.assets.length,
        evolvedWorkingCopies,
        currentProjectMatchesBaseline: (await identity(snapshot.project.sourceFile)).sha256 === snapshot.project.sourceSha256,
        currentEventsMatchBaseline: (await identity(snapshot.project.eventsFile)).sha256 === snapshot.project.eventsSha256
    }));
    return snapshot;
}

async function previews() {
    const snapshot = await verify();
    const require = createRequire(join(root, "tools", "ui-framework-tools", "package.json"));
    const { chromium } = require("@playwright/test");
    const previewRoot = join(destination, "previews");
    await assert.rejects(access(previewRoot), "Previews already exist; retain their identity.");
    const browser = await chromium.launch({ channel: "msedge", headless: true });
    try {
        await mkdir(previewRoot);
        const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
        const previews = [];
        for (const asset of snapshot.assets) {
            const bytes = await readFile(sourcePath(asset.source.file));
            const mime = asset.source.file.endsWith(".jpg") ? "image/jpeg" : "image/png";
            await page.setContent(`<html><body style="margin:0;background:#061b2a"><img style="display:block;width:1280px;height:720px;object-fit:contain" src="data:${mime};base64,${bytes.toString("base64")}"></body></html>`);
            await page.locator("img").evaluate((image) => image.decode());
            const file = `${asset.alias}.jpg`;
            await page.screenshot({ path: join(previewRoot, file), type: "jpeg", quality: 85 });
            previews.push({ alias: asset.alias, sourceSha256: asset.source.sha256,
                file, sha256: sha256(await readFile(join(previewRoot, file))) });
        }
        for (const [name, subset] of [
            ["story-contact-sheet", snapshot.assets.filter((asset) => asset.kind === "generated-concept" && !asset.alias.startsWith("material-"))],
            ["materials-contact-sheet", snapshot.assets.filter((asset) => asset.alias.startsWith("material-"))]
        ]) {
            const figures = [];
            for (const asset of subset) {
                const bytes = await readFile(join(previewRoot, `${asset.alias}.jpg`));
                figures.push(`<figure><figcaption>${escaped(asset.alias)} - ${escaped(asset.title)}</figcaption><img src="data:image/jpeg;base64,${bytes.toString("base64")}"></figure>`);
            }
            await page.setViewportSize({ width: 1600, height: 900 });
            await page.setContent(`<html><style>body{margin:0;padding:24px;background:#061b2a;color:#e5f1f5;font:16px system-ui}h1{font-size:24px}main{display:grid;grid-template-columns:1fr 1fr;gap:20px}figure{margin:0}figcaption{margin-bottom:8px}img{width:100%;display:block}</style><body><h1>Editorial derivatives - ${escaped(snapshotId)} - concepts, not software captures</h1><main>${figures.join("")}</main></body></html>`);
            await page.locator("img").evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
            await page.screenshot({ path: join(previewRoot, `${name}.jpg`), fullPage: true, type: "jpeg", quality: 85 });
        }
        await writeFile(join(previewRoot, "provenance.json"), json({
            snapshotId, generatedAt: new Date().toISOString(),
            derivative: "1280x720 letterboxed browser-rendered editorial JPEG, not native model output",
            previews
        }), { flag: "wx" });
        console.log(`Saved ${previews.length} editorial previews and two contact sheets.`);
    } finally {
        await browser.close();
    }
}

if (command === "snapshot") await collect();
else if (command === "verify") await verify();
else await previews();
