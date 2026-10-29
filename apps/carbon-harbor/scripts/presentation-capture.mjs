// Captures every presentation scene (final camera position) as JPEG for the static review copy.
// Usage: node presentation-capture.mjs <url> <outDir>  (backend running, demo completed)
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { PRESENTATION_SCENES } = await import(pathToFileURL(path.join(root, 'apps', 'carbon-harbor', 'src', 'presentation.mjs')));
const [url, outDir] = process.argv.slice(2);
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(url);
await page.waitForFunction(() => window.cityFramework?.ready && window.carbonHarborBusiness?.role(), null, { timeout: 120000 });
await page.click('#header [data-action="story"]');
for (const [index, scene] of PRESENTATION_SCENES.entries()) {
  await page.selectOption('[data-presentation-picker]', scene.id);
  await page.waitForTimeout(600);
  const handoff = page.locator(`#presentation-guide [data-business="role-${scene.role}"]`);
  if (scene.role && await handoff.count()) { await handoff.click(); await page.waitForFunction(() => !window.carbonHarborBusiness.busy()); }
  await page.waitForTimeout(5800);
  await page.screenshot({ path: path.join(outDir, `${String(index + 1).padStart(2, '0')}-${scene.id}.jpg`), type: 'jpeg', quality: 78 });
  process.stdout.write(`${scene.id} `);
}
await browser.close();
