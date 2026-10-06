import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

assert.ok(Date.now()<Date.parse('2026-10-06T05:40:00Z'),'Past the user-directed new-experiment cutoff');
const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-hull-paint-generated-01.mjs'),'utf8')).replaceAll('\r\n','\n');
function replace(before,after){assert.equal(source.split(before).length,2,`Expected one anchor: ${before}`);source=source.replace(before,after);}
replace("'overnight-hull-paint-01'","'overnight-shadow-filter-01'");
const start=source.indexOf('const anchor='),end=source.indexOf('const cases=');
assert.ok(start>0&&end>start);
source=source.slice(0,start)+`const anchor="  if (kind === 'port' && id === 'port-ain-sokhna') sun.shadow.bias *= 19.9 / 44.9;";
assert.equal(original.split(anchor).length,2);
const radius=value=>original.replace(anchor,anchor+"\\n  if (kind === 'port' && id === 'port-ain-sokhna') sun.shadow.radius = "+value+";");
const variants=[['control',original],['half-radius',radius(.5)],['zero-radius',radius(0)]];
`+source.slice(end);
assert.equal(source.split("'world.mjs'").length,4);
source=source.replaceAll("'world.mjs'","'miniatures.mjs'");
replace("'**/world.mjs'","'**/miniatures.mjs'");
replace('worldSha256:hash(source)','miniaturesSha256:hash(source)');
replace('variants:[],errors:[]','variants:[],errors:[],warnings:[]');
replace("page.on('console',message=>{if(message.type()==='error')report.errors.push(`${id}: ${message.text()}`);});",
  "page.on('console',message=>{if(message.type()==='error')report.errors.push(`${id}: ${message.text()}`);else if(message.type()==='warning')report.warnings.push(`${id}: ${message.text()}`);});");
replace('Source09 material-only hull-paint comparison: current roughness.42 metalness.35 versus dielectric.42/0 and matte dielectric.65/0. Geometry including normals, colors, all other materials, transforms, shadows, lighting and cameras unchanged. Not a candidate promotion or acceptance.',
  'Source09 Ain Sokhna shadow-filter radius comparison: default1 versus.5 versus0, same actual PCF algorithm/map size/light/cameras/geometry/materials/casters/receivers. No removed shadows or VSM substitution. Other port/vessel settings unchanged. Not a candidate promotion or acceptance.');
replace('shadow:{bias:rig.sun.shadow.bias,normalBias:rig.sun.shadow.normalBias,mapSize:rig.sun.shadow.mapSize.toArray()},',
  'shadow:{bias:rig.sun.shadow.bias,normalBias:rig.sun.shadow.normalBias,mapSize:rig.sun.shadow.mapSize.toArray(),radius:rig.sun.shadow.radius,rendererType:views.renderer.shadowMap.type},');
const checkStart=source.indexOf('      let changedMaterials=0;'),checkEnd=source.indexOf('      actual.changedHullMaterials=changedMaterials;');
assert.ok(checkStart>0&&checkEnd>checkStart);
source=source.slice(0,checkStart)+`      assert.deepEqual(actual.modelGeometry,baseline.modelGeometry,'Actual geometry, normals, materials, transforms or shadow flags changed');
      const {radius:actualRadius,...actualShadow}=actual.shadow,{radius:baseRadius,...baseShadow}=baseline.shadow;
      assert.deepEqual(actualShadow,baseShadow,'Shadow map, bias or actual renderer algorithm changed');
      assert.equal(baseRadius,1);
      assert.equal(actual.shadow.rendererType,1,'Installed renderer must use actual PCFShadowMap');
      assert.equal(actualRadius,item.id==='vessel'?1:variant.id==='half-radius'?.5:0);
      actual.geometryAndMaterialsExact=true;`+
  source.slice(checkEnd+'      actual.changedHullMaterials=changedMaterials;'.length);
replace('  report.controlNativeFramesMatchPrior=9;',
`  report.controlNativeFramesMatchPrior=9;
  for(const variant of report.variants.slice(1)){
    assert.deepEqual(variant.captures.filter(capture=>capture.scene==='vessel'&&capture.file.includes('native')).map(capture=>capture.sha256),
      report.variants[0].captures.filter(capture=>capture.scene==='vessel'&&capture.file.includes('native')).map(capture=>capture.sha256),
      'Unchanged independent vessel view differs');
  }`);
const adapter=path.join(scratch,'overnight-shadow-filter-generated-01.mjs');
await writeFile(adapter,source,{flag:'wx'});
await import(pathToFileURL(adapter));
