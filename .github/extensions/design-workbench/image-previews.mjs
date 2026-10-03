import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createWorkbench } from "./core.mjs";
import { FoundryProvider } from "./foundry.mjs";

const { values } = parseArgs({ options: { project: { type: "string" }, round: { type: "string" } } });
if (!values.project || !values.round) throw new Error("--project and --round are required.");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const require = createRequire(new URL("../../../tools/ui-framework-tools/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const workbench = await createWorkbench({ root, provider: new FoundryProvider({ root }) });
const project = await workbench.getState(values.project);
const round = project.rounds.find((entry) => entry.id === values.round);
if (!round) throw new Error("Unknown round.");
const directory = join(root, ".design-workbench", "projects", project.projectId, "previews", round.id);
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const previews = [];
    for (const variant of round.variants.filter((entry) => entry.imagePath)) {
        const path = await workbench.resolveImage(project.projectId, variant.id);
        const bytes = await readFile(path);
        await page.setContent(`<html><body style="margin:0"><img style="display:block;width:1600px;height:900px;object-fit:contain" src="data:image/png;base64,${bytes.toString("base64")}"></body></html>`);
        await page.locator("img").evaluate((image) => image.decode());
        const target = join(directory, `${variant.id}.png`);
        await page.screenshot({ path: target });
        previews.push({ id: variant.id, title: variant.title, path: target });
    }
    await page.setViewportSize({ width: 1920, height: 1800 });
    const figures = await Promise.all(previews.map(async (preview, index) => `<figure><figcaption>${index + 1}. ${escape(preview.title)}</figcaption><img src="data:image/png;base64,${(await readFile(preview.path)).toString("base64")}"></figure>`));
    await page.setContent(`<html><head><style>body{margin:0;padding:24px;background:#101b28;color:white;font:20px system-ui}main{display:grid;grid-template-columns:1fr 1fr;gap:22px}figure{margin:0}figcaption{margin:0 0 12px}img{display:block;width:925px;height:auto}h1{font-size:24px;margin:0 0 20px}</style></head><body><h1>${escape(project.title)} - derived previews, original files remain native 4K</h1><main>${figures.join("")}</main></body></html>`);
    await page.locator("img").evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
    const sheet = join(directory, "contact-sheet.png");
    await page.screenshot({ path: sheet, fullPage: true });
    process.stdout.write(`${JSON.stringify({ roundId: round.id, previews, sheet }, null, 2)}\n`);
} finally {
    await browser.close();
}
