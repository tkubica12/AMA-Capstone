// Generates the static review copy of the in-product presentation (html-docs article) from the real scene sources.
// Usage: node presentation-review.mjs <outDir> <screenshotsDir> [html-docs skill dir]
import { readFile, writeFile, readdir, mkdir, cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
const [outDir, shotsDir, skillDir] = process.argv.slice(2);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src') + path.sep;
const { PRESENTATION_SCENES } = await import(pathToFileURL(src + 'presentation.mjs'));
const { PRESENTATION_ARCHITECTURE, renderArchitectureSvg } = await import(pathToFileURL(src + 'presentation-architecture.mjs'));
const { PERSONAS } = await import(pathToFileURL(src + 'personas.mjs'));
const skill = skillDir ?? path.join(os.homedir(), '.copilot', 'skills', 'html-docs');
await mkdir(path.join(outDir, 'shots'), { recursive: true });
await cp(path.join(skill, 'assets'), path.join(outDir, 'assets'), { recursive: true });
await cp(path.join(skill, 'LICENSE'), path.join(outDir, 'LICENSE'));
const shots = new Set(await readdir(shotsDir).catch(() => []));
for (const name of shots) if (/\.(jpe?g|png)$/.test(name)) await cp(path.join(shotsDir, name), path.join(outDir, 'shots', name));
const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
// On-screen copy that the product renders for narrative scenes (kept in sync by reading the rendered HTML).
const { renderPresentationScene } = await import(pathToFileURL(src + 'presentation.mjs'));
const visibleTiles = scene => {
  if (scene.kind === 'live' || scene.technical) return [];
  const html = renderPresentationScene(scene);
  return [...html.matchAll(/<div><strong>(.*?)<\/strong><span>(.*?)<\/span>/g)].map(match => [match[1], match[2]]);
};
const chapters = [
  ['ch-opening', 'Opening', item => ['The opportunity'].includes(item.section)],
  ['ch-demo', 'Compliance demo', item => ['The demo', 'Evidence', 'Declaration'].includes(item.section)],
  ['ch-results', 'Results and business case', item => item.section === 'Results'],
  ['ch-growth', 'Growth', item => item.section === 'Growth'],
  ['ch-architecture', 'Architecture', item => item.technical],
  ['ch-close', 'Close', item => item.section === 'The next decision'],
];
const card = (scene, index) => {
  const person = scene.role ? PERSONAS[scene.role] : null;
  const shot = [...shots].find(name => name.startsWith(`${String(index + 1).padStart(2, '0')}-${scene.id}.`));
  const kind = scene.kind === 'live' ? 'Live product step' : scene.technical ? 'Architecture slide' : 'Narrative slide';
  const graph = scene.technical ? PRESENTATION_ARCHITECTURE[scene.id] : null;
  const onScreen = scene.kind === 'live'
    ? `<dl class="kv"><dt>Persona</dt><dd>${esc(person?.name)} (${esc(person?.title)})</dd><dt>Workspace</dt><dd>${esc(scene.workspace)}</dd><dt>Cue</dt><dd>${esc(scene.cue)}</dd></dl>`
    : `<p><strong>Lead:</strong> ${esc(scene.lead)}</p>${visibleTiles(scene).length ? `<ul>${visibleTiles(scene).map(([title, text]) => `<li><strong>${title}</strong>: ${text}</li>`).join('')}</ul>` : ''}`
      + (graph ? `<p><strong>Diagram:</strong> ${graph.nodes.map(node => esc(node.title)).join(' / ')}</p><ul>${graph.benefits.map(([title, text]) => `<li><strong>${esc(title)}</strong>: ${esc(text)}</li>`).join('')}</ul><p><strong>Limitation:</strong> ${esc(graph.boundary)}</p>` : '');
  return `
      <article class="card" id="card-${scene.id}" data-open>
        <div class="slide-content">
          <h2 class="slide-title">${esc(scene.title)}</h2>
          <p class="slide-lead">${esc(scene.lead ?? scene.cue)}</p>
        </div>
        <h3 class="card-head">
          <button type="button" class="card-toggle" aria-expanded="true">
            <span class="card-num" aria-hidden="true"></span>
            <span class="card-titles">
              <span class="card-title">${esc(scene.title)}</span>
              <span class="card-sub">Scene ${index + 1} of ${PRESENTATION_SCENES.length} / ${esc(scene.section)} / ${kind}${person ? ` / ${esc(person.name)}` : ''}</span>
            </span>
            <span class="card-mark" aria-hidden="true"></span>
          </button>
        </h3>
        <div class="card-body">
          ${shot ? `<figure class="figure"><img src="shots/${esc(shot)}" alt="Scene ${index + 1} as rendered in Carbon Harbor" loading="lazy"><figcaption>As rendered in the product at 1920 x 1080 (final camera position).</figcaption></figure>` : '<p><em>No screenshot captured for this scene yet.</em></p>'}
          <h4>On screen</h4>
          ${onScreen}
          <h4>Talk track</h4>
          <p>${esc(scene.note)}</p>
        </div>
      </article>`;
};
const template = await readFile(path.join(skill, 'article.template.html'), 'utf8');
const head = template.slice(0, template.indexOf('</head>'))
  .replace('<title>ARTICLE TITLE</title>', '<title>Carbon Harbor presentation - review copy</title>')
  .replace(/<title>[^<]*<\/title>/, '<title>Carbon Harbor presentation - review copy</title>')
  .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="Static review copy of the in-product Carbon Harbor presentation: on-screen copy, talk track and screenshots per scene.">')
  .replace(/<meta name="doc-id" content="[^"]*">/, '<meta name="doc-id" content="carbon-harbor-presentation-review">');
const body = `</head>
<body>
<div class="controls" role="group" aria-label="Article controls">
  <button type="button" class="ctrl" data-action="expand-all">Expand all</button>
  <button type="button" class="ctrl" data-action="collapse-all">Collapse all</button>
  <button type="button" class="ctrl" data-action="print" aria-label="Save the current view as PDF or print it">PDF</button>
  <button type="button" class="ctrl" data-action="toggle-print-theme">PDF theme: Light</button>
  <button type="button" class="ctrl" data-action="toggle-theme">Dark</button>
  <button type="button" class="ctrl" data-action="toggle-accent">Accent: Blue</button>
</div>
<div class="doc">
  <header class="doc-header" id="opening">
    <div class="slide-content slide-content--title">
      <p class="slide-eyebrow">REVIEW COPY</p>
      <h2 class="slide-title">Carbon Harbor<br><em>presentation scenes</em></h2>
    </div>
    <p class="eyebrow">Review copy, generated from the product source</p>
    <h1>Carbon Harbor: presentation scenes for review</h1>
    <p class="subtitle">Every scene of the in-product Present mode, in order: what appears on screen, what the presenter says, and how it renders. Comment here; changes are applied to the product and this copy is regenerated.</p>
  </header>
  <nav class="toc" aria-label="Contents"><p class="toc-label">Contents</p><ol>
    ${chapters.map(([id, label]) => `<li><a href="#${id}">${label}</a></li>`).join('\n    ')}
  </ol></nav>
  <main>${chapters.map(([id, label, filter]) => `
    <section class="chapter" id="${id}">
      <h2 class="chapter-label">${label}</h2>${PRESENTATION_SCENES.map((scene, index) => filter(scene) ? card(scene, index) : '').join('')}
    </section>`).join('')}
  </main>
  <section class="takeaway" id="closing">
    <p>Synthetic pilot data throughout. Live product steps are rehearsed hands-on rather than reviewed here.</p>
    <div class="slide-content slide-content--end"><p class="slide-eyebrow">Review</p><h2 class="slide-title">Comment,<br><em>then regenerate.</em></h2></div>
  </section>
</div>
</body>
</html>
`;
await writeFile(path.join(outDir, 'carbon-harbor-presentation-review.html'), head + body);
console.log(JSON.stringify({ scenes: PRESENTATION_SCENES.length, shots: [...shots].length }));
