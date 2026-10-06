import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-08-coastal-context-02'), source = path.join(root, 'apps', 'carbon-harbor', 'src');
const normalize = text => text.replace(/\r\n/g, '\n'), hash = bytes => createHash('sha256').update(bytes).digest('hex');
const normalizedLineEndings = [], files = [];
for (const file of await readdir(source)) {
  const target = path.join(source, file), actual = await readFile(target), expected = await readFile(path.join(artifact, file));
  assert.equal(normalize(actual.toString()), normalize(expected.toString()), `Refusing non-formatting difference: ${file}`);
  if (!actual.equals(expected)) {
    const endings = [...expected.toString().matchAll(/\r?\n/g)].map(match => match[0]);
    let index = 0;
    const formatted = actual.toString().replace(/\r?\n/g, () => endings[index++]);
    assert.equal(formatted, expected.toString());
    await writeFile(target, formatted);
    normalizedLineEndings.push(file);
  }
  assert.equal(hash(await readFile(target)), hash(expected));
  files.push({ file, sha256: hash(expected) });
}
const testSource = normalize(await readFile(path.join(root, 'apps', 'carbon-harbor', 'scripts', 'preview-check.mjs'), 'utf8'));
const relocated = testSource
  .replace("import { fileURLToPath } from 'node:url';", "import { pathToFileURL } from 'node:url';")
  .replace("import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';\n", '')
  .replace("const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');",
    "const root = 'D:\\\\AMA-Capstone';\nconst { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));");
assert.equal(relocated, normalize(await readFile(path.join(scratch, 'overnight-preview-check-08.mjs'), 'utf8')), 'Adopted browser-check body differs from executed adapter');
await writeFile(path.join(scratch, 'overnight-08-source-proof.json'), JSON.stringify({
  checkedAt: new Date().toISOString(), artifact, files, normalizedLineEndings,
  formatting: 'Only newline sequences restored to the retained deployment; all source text verified equal before formatting.',
  previewChecks: 'Repository adapter exactly matches the executed adapter after the three explicit scratch-root import relocations.',
}, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ matchingSourceFiles: files.length, normalizedLineEndings, browserCheckBodyMatches: true }));
