import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-vessel-normals-generated-01.mjs'),'utf8')).replaceAll('\r\n','\n');
function replace(before,after){assert.equal(source.split(before).length,2,`Expected one anchor: ${before}`);source=source.replace(before,after);}
replace("'overnight-08-coastal-context-02'","'overnight-09-hull-normals'");
replace("'overnight-08-captures'","'overnight-09-captures'");
replace("'overnight-vessel-normals-01'","'overnight-hull-paint-01'");
const start=source.indexOf('const utility='),end=source.indexOf('const cases=');
assert.ok(start>0&&end>start);
source=source.slice(0,start)+`const anchor='surface(color, { roughness: .42, metalness: .35 })';
assert.equal(original.split(anchor).length,2);
const variants=[
  ['control',original],
  ['dielectric',original.replace(anchor,'surface(color, { roughness: .42, metalness: 0 })')],
  ['dielectric-matte',original.replace(anchor,'surface(color, { roughness: .65, metalness: 0 })')],
];
`+source.slice(end);
replace("await writeFile(path.join(output,'BufferGeometryUtils.js'),utility,{flag:'wx'});\n",'');
replace("const effective=[...files.map(file=>file.path==='world.mjs'?{...file,sha256:hash(source)}:file),{path:utilityPath,sha256:hash(utility)}];",
  "const effective=files.map(file=>file.path==='world.mjs'?{...file,sha256:hash(source)}:file);");
replace("      await context.route('**/vendor/BufferGeometryUtils.js',route=>route.fulfill({contentType:'text/javascript',body:utility}));\n",'');
replace('Normal-only component probe. Unchanged actual positions, indices, UVs, all other attributes, transforms, lighting, materials and camera. Hull/bootstripe versus hull/bootstripe/foredeck normal smoothing; not a candidate promotion or software acceptance.',
  'Source09 material-only hull-paint comparison: current roughness.42 metalness.35 versus dielectric.42/0 and matte dielectric.65/0. Geometry including normals, colors, all other materials, transforms, shadows, lighting and cameras unchanged. Not a candidate promotion or acceptance.');
const checkStart=source.indexOf('      let changedNormals=0;'),checkEnd=source.indexOf('      actual.changedNormalMeshes=changedNormals;');
assert.ok(checkStart>0&&checkEnd>checkStart);
source=source.slice(0,checkStart)+`      let changedMaterials=0;
      for(let i=0;i<actual.modelGeometry.length;i++){
        const {materials:am,...a}=actual.modelGeometry[i],{materials:bm,...b}=baseline.modelGeometry[i];
        assert.deepEqual(a,b,'Geometry, normals, matrix, instances or shadow flags changed');
        assert.equal(am.length,bm.length);
        for(let j=0;j<am.length;j++){
          const {roughness:ar,metalness:an,...ap}=am[j],{roughness:br,metalness:bn,...bp}=bm[j];
          assert.deepEqual(ap,bp,'Material color/opacity changed');
          if(ar!==br||an!==bn){
            changedMaterials++;
            assert.equal(br,.42);assert.equal(bn,.35);
            assert.equal(ar,variant.id==='dielectric'?.42:.65);assert.equal(an,0);
          }
        }
      }
      assert.equal(changedMaterials,1,'Expected exactly one changed hull material per actual model');
      actual.changedHullMaterials=changedMaterials;`+
  source.slice(checkEnd+'      actual.changedNormalMeshes=changedNormals;'.length);
replace("  assert.deepEqual(report.errors,[]);",
`  for(const variant of report.variants.slice(1))for(let i=0;i<variant.captures.length;i++){
    assert.deepEqual(variant.captures[i].cameras,report.variants[0].captures[i].cameras,'Capture camera changed');
  }
  const prior=JSON.parse(await readFile(path.join(scratch,'overnight-vessel-normals-01','report.json')));
  const previous=prior.variants.find(variant=>variant.id==='hull-normals');
  assert.deepEqual(report.variants[0].captures.filter(capture=>capture.file.includes('native')).map(capture=>capture.sha256),
    previous.captures.filter(capture=>capture.file.includes('native')).map(capture=>capture.sha256),
    'Source09 paint control differs from prior exact hull-normal prototype');
  report.controlNativeFramesMatchPrior=9;
  assert.deepEqual(report.errors,[]);`);
const adapter=path.join(scratch,'overnight-hull-paint-generated-01.mjs');
await writeFile(adapter,source,{flag:'wx'});
await import(pathToFileURL(adapter));
