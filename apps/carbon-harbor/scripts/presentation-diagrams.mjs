import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PRESENTATION_ARCHITECTURE, renderArchitectureSvg } from '../src/presentation-architecture.mjs';

const destination = new URL('../../../docs/cbam/diagrams/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const [id, graph] of Object.entries(PRESENTATION_ARCHITECTURE)) {
  const elements = [];
  const add = (type, properties) => {
    const index = elements.length;
    const element = { id: `${id}-${index}`, type, angle: 0, strokeColor: '#aec6d3', backgroundColor: 'transparent',
      fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [],
      frameId: null, roundness: null, seed: index + 1, version: 1, versionNonce: index + 1, isDeleted: false,
      boundElements: null, updated: 0, link: null, locked: false, ...properties };
    elements.push(element); return element;
  };
  const text = (x, y, width, value, size = 18) => add('text', { x, y, width,
    height: value.split('\n').length * size * 1.25, text: value, originalText: value,
    fontSize: size, fontFamily: 5, textAlign: 'left', verticalAlign: 'top',
    containerId: null, lineHeight: 1.25, autoResize: true, strokeColor: '#e5f1f5' });
  text(12, -58, graph.width, graph.title, 26);
  for (const group of graph.groups ?? []) {
    add('rectangle', { ...group, strokeStyle: 'dashed', backgroundColor: '#113247', roundness: { type: 3 } });
    text(group.x + 12, group.y + 10, group.width - 24, group.label, 14);
  }
  for (const item of graph.edges) {
    const [x, y] = item.points[0], xs = item.points.map(point => point[0]), ys = item.points.map(point => point[1]);
    add('arrow', { x, y, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys),
      points: item.points.map(([px, py]) => [px - x, py - y]), startBinding: null, endBinding: null,
      startArrowhead: null, endArrowhead: 'arrow', strokeColor: '#55b8f0', strokeWidth: 2,
      strokeStyle: item.dashed ? 'dashed' : 'solid' });
    if (item.label) text(item.x - item.label.length * 5.2, item.y - 20, item.label.length * 11, item.label, 20);
  }
  for (const item of graph.nodes) {
    add('rectangle', { x: item.x, y: item.y, width: item.width, height: item.height,
      backgroundColor: '#08283a', strokeColor: item.kind === 'model' ? '#d99858' : '#54849b', roundness: { type: 3 } });
    const wrap = (value, limit) => value.split(' ').reduce((lines, word) => {
      if (lines.at(-1) && lines.at(-1).length + word.length + 1 <= limit) lines[lines.length - 1] += ` ${word}`;
      else lines.push(word);
      return lines;
    }, []).join('\n');
    const title = wrap(item.title, Math.floor((item.width - 32) / 12.8));
    const label = text(item.x + 16, item.y + (item.height - title.split('\n').length * 30) / 2,
      item.width - 32, title, 24);
    label.textAlign = 'center';
  }
  text(12, graph.height + 10, graph.width, graph.boundary, 16);
  const document = { type: 'excalidraw', version: 2, source: 'https://excalidraw.com', elements,
    appState: { viewBackgroundColor: '#061b2a', gridSize: 20 }, files: {} };
  await writeFile(new URL(`${id}.excalidraw`, destination), JSON.stringify(document, null, 2) + '\n');
  await writeFile(new URL(`${id}.svg`, destination),
    renderArchitectureSvg(id).replace('class="architecture-svg"', 'class="architecture-svg" style="background:#061b2a"') + '\n');
}
console.log(`Exported ${Object.keys(PRESENTATION_ARCHITECTURE).length} SVG and editable Excalidraw diagrams to ${fileURLToPath(destination)}`);
