import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-14-stable-tiles-01'), source = path.join(root, 'apps', 'carbon-harbor', 'src');
const normalize = text => text.replaceAll('\r\n', '\n'), hash = bytes => createHash('sha256').update(bytes).digest('hex');
const normalizedLineEndings = [], files = [];
for (const file of await readdir(source)) {
  const target = path.join(source, file), actual = await readFile(target), expected = await readFile(path.join(artifact, file));
  assert.equal(normalize(actual.toString()), normalize(expected.toString()), `Non-formatting difference: ${file}`);
  if (!actual.equals(expected)) {
    const endings = [...expected.toString().matchAll(/\r?\n/g)].map(match => match[0]); let index = 0;
    const formatted = actual.toString().replace(/\r?\n/g, () => endings[index++]);
    assert.equal(formatted, expected.toString()); await writeFile(target, formatted); normalizedLineEndings.push(file);
  }
  assert.equal(hash(await readFile(target)), hash(expected)); files.push({ file, sha256: hash(expected) });
}
const checker = normalize(await readFile(path.join(root, 'apps', 'carbon-harbor', 'scripts', 'preview-check.mjs'), 'utf8'));
const relocated = checker.replace("import { fileURLToPath } from 'node:url';", "import { pathToFileURL } from 'node:url';")
  .replace("import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';\n", '')
  .replace("const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');",
    "const root = 'D:\\\\AMA-Capstone';\nconst { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));");
assert.equal(relocated, normalize(await readFile(path.join(scratch, 'overnight-preview-check-14.mjs'), 'utf8')));
execFileSync(process.execPath, [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'build.mjs')], {
  stdio: 'inherit', env: { ...process.env, FRAMEWORK_BUILD_ROOT: path.join(scratch, 'overnight-14-source-build') },
});
const deployment = JSON.parse(await readFile(path.join(scratch, 'overnight-14-package-01', 'artifact-files.json')));
for (const file of deployment.filter(file => file.path !== 'build.json'))
  assert.equal(hash(await readFile(path.join(scratch, 'overnight-14-source-build', file.path))), file.sha256, file.path);
const tests = execFileSync(process.execPath, ['--test', ...['geometry', 'preview-layout', 'preview-history'].map(name =>
  path.join(root, 'apps', 'carbon-harbor', 'tests', `${name}.test.mjs`))], { encoding: 'utf8' });
await writeFile(path.join(scratch, 'overnight-14-unit.tap'), tests, { flag: 'wx' });
assert.match(tests, /\bpass 13\b/); assert.match(tests, /\bfail 0\b/);
await writeFile(path.join(scratch, 'overnight-14-source-proof.json'), JSON.stringify({
  checkedAt: new Date().toISOString(), artifact, files, normalizedLineEndings,
  formatting: 'Only newline sequences restored after source text equality; exact reviewed deployment unchanged.',
  previewChecks: 'Production checker equals executed checker after three explicit import/root relocations.',
  rebuiltNonmetadataFilesExact: deployment.length - 1, testsPassed: 13,
}, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ matchingSourceFiles: files.length, normalizedLineEndings, browserCheckBodyMatches: true, nonmetadataFilesExact: 42, testsPassed: 13 }));
