import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=await readFile(path.join(scratch,'overnight-roof-isolation-01','capture-adapter.mjs'),'utf8');
function replace(before,after){assert.equal(source.split(before).length,2,`Expected one adapter anchor: ${before}`);source=source.replace(before,after);}
replace("'overnight-roof-isolation-01'","'overnight-vessel-normals-01'");
const start=source.indexOf('const anchor='),end=source.indexOf('const cases=');
assert.ok(start>0&&end>start);
source=source.slice(0,start)+`const utility=await readFile(path.join(root,'tools','ui-framework-tools','node_modules','three','examples','jsm','utils','BufferGeometryUtils.js'));
const utilityPath=path.join('vendor','BufferGeometryUtils.js');
const helper=\`
function smoothVesselNormals(geometry) {
  // The library's fixed 0.01-unit weld grid is too coarse for this model.
  // Scale only a disposable normal source; rendered positions stay untouched.
  const source = geometry.clone();
  source.scale(1000, 1000, 1000);
  toCreasedNormals(source, Math.PI / 3);
  geometry.setAttribute('normal', source.getAttribute('normal').clone());
  source.dispose();
}
\`;
const hullAnchor='  geometry.rotateY(Math.PI);';
const foreAnchor='  const forecastle = new THREE.Mesh(foreGeometry, deck);';
assert.equal(original.split(hullAnchor).length,2);assert.equal(original.split(foreAnchor).length,2);
const prepared="import { toCreasedNormals } from './vendor/BufferGeometryUtils.js';\\n"+original.replace('export function vessel(',helper+'\\nexport function vessel(');
const hull=prepared.replace(hullAnchor,hullAnchor+'\\n  smoothVesselNormals(geometry);');
const variants=[
  ['control',original],
  ['hull-normals',hull],
  ['hull-foredeck-normals',hull.replace(foreAnchor,'  smoothVesselNormals(foreGeometry);\\n'+foreAnchor)],
];
`+source.slice(end);
replace("await mkdir(output,{recursive:false});","await mkdir(output,{recursive:false});\nawait writeFile(path.join(output,'BufferGeometryUtils.js'),utility,{flag:'wx'});");
replace("const effective=files.map(file=>file.path==='world.mjs'?{...file,sha256:hash(source)}:file);",
  "const effective=[...files.map(file=>file.path==='world.mjs'?{...file,sha256:hash(source)}:file),{path:utilityPath,sha256:hash(utility)}];");
replace("await context.route('**/world.mjs',route=>route.fulfill({contentType:'text/javascript',body:source}));",
  "await context.route('**/world.mjs',route=>route.fulfill({contentType:'text/javascript',body:source}));\n      await context.route('**/vendor/BufferGeometryUtils.js',route=>route.fulfill({contentType:'text/javascript',body:utility}));");
replace('Diagnostic isolation only: roof receiving shadows versus procedural diffuse weathering. Identical geometry, material roughness, cameras and lighting; not a candidate adoption or visual acceptance.',
  'Normal-only component probe. Unchanged actual positions, indices, UVs, all other attributes, transforms, lighting, materials and camera. Hull/bootstripe versus hull/bootstripe/foredeck normal smoothing; not a candidate promotion or software acceptance.');
replace("              return{meshes,width:canvas.width,height:canvas.height,roofMatrix:roof.matrixWorld.toArray(),",
`              const modelGeometry=[],objects=[];
              rig.model.traverse(object=>{if(object.isMesh)objects.push(object);});
              const digest=async attribute=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
                new Uint8Array(attribute.array.buffer,attribute.array.byteOffset,attribute.array.byteLength))),byte=>byte.toString(16).padStart(2,'0')).join('');
              for(const object of objects){
                const attributes={};
                for(const[name,attribute]of Object.entries(object.geometry.attributes))
                  attributes[name]={sha256:await digest(attribute),itemSize:attribute.itemSize,type:attribute.array.constructor.name,count:attribute.count};
                const materials=Array.isArray(object.material)?object.material:[object.material];
                modelGeometry.push({name:object.name,type:object.geometry.type,attributes,
                  index:object.geometry.index?await digest(object.geometry.index):null,
                  instanceMatrix:object.isInstancedMesh?await digest(object.instanceMatrix):null,
                  matrix:object.matrixWorld.toArray(),groups:object.geometry.groups,
                  castShadow:object.castShadow,receiveShadow:object.receiveShadow,
                  materials:materials.map(material=>({color:material.color?.getHexString(),roughness:material.roughness,metalness:material.metalness,opacity:material.opacity}))});
              }
              return{modelGeometry,meshes,width:canvas.width,height:canvas.height,roofMatrix:roof.matrixWorld.toArray(),`);
replace("assert.deepEqual(actual.samples,baseline.samples,'Actual roof projection or geometric shadow rays changed');",
`assert.deepEqual(actual.samples,baseline.samples,'Actual roof projection or geometric shadow rays changed');
      assert.equal(actual.modelGeometry.length,baseline.modelGeometry.length);
      let changedNormals=0;
      for(let i=0;i<actual.modelGeometry.length;i++){
        const a=actual.modelGeometry[i],b=baseline.modelGeometry[i];
        const {normal:an,...aa}=a.attributes,{normal:bn,...ba}=b.attributes;
        assert.deepEqual({...a,attributes:aa},{...b,attributes:ba},'A non-normal surface, matrix or material changed');
        assert.deepEqual({...an,sha256:null},{...bn,sha256:null});
        if(an.sha256!==bn.sha256)changedNormals++;
      }
      assert.equal(changedNormals,variant.id==='hull-normals'?2:3);
      actual.changedNormalMeshes=changedNormals;`);
const adapter=path.join(scratch,'overnight-vessel-normals-generated-01.mjs');
await writeFile(adapter,source,{flag:'wx'});
await import(pathToFileURL(adapter));
