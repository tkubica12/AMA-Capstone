import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = process.cwd(), run = path.resolve(process.argv[2]);
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [folder, label] of [['html-slides-02', 'laptop'], ['html-1920', 'projector']]) {
    const images = [];
    for (const theme of ['light', 'dark']) for (const accent of ['blue', 'red', 'green', 'yellow']) {
      const prefix = `${theme}-${accent}`;
      for (const surface of ['00-opening', '08-card-event-architecture', '22-closing']) {
        const bytes = await readFile(path.join(run, folder, `${prefix}-${surface}.png`));
        images.push(`<figure><figcaption>${prefix} / ${surface}</figcaption><img src="data:image/png;base64,${bytes.toString('base64')}"></figure>`);
      }
    }
    const page = await browser.newPage({ viewport: { width: 1440, height: 2290 } });
    await page.setContent(`<html><style>body{margin:0;background:#ccc;font:14px sans-serif}main{display:grid;grid-template-columns:repeat(3,480px)}figure{margin:0}figcaption{height:20px;padding:3px 8px}img{display:block;width:480px;height:270px;object-fit:contain;background:#888}</style><main>${images.join('')}</main></html>`);
    await page.evaluate(async () => { await Promise.all([...document.images].map(image => image.decode())); });
    await page.screenshot({ path: path.join(run, `html-${label}-contact.png`), fullPage: true });
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, offline: true });
  await page.goto(pathToFileURL(path.join(root, 'docs', 'solution-design', 'carbon-harbor-design.standalone.html')).href);
  await page.locator('[data-action="expand-all"]').click();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Mobile reading cannot require horizontal scrolling.');
  await page.screenshot({ path: path.join(run, 'html-mobile.png') });
  await mkdir(path.join(run, 'html-proof'), { recursive: true });
  console.log(JSON.stringify({ status: 'PASS', sourceScreenshots: 48, mobileHorizontalOverflow: false, networking: 'disabled' }));
} finally { await browser.close(); }
