import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

assert.ok(Date.now()<Date.parse('2026-10-06T05:40:00Z'),'Past new-experiment cutoff');
const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-hull-paint-generated-01.mjs'),'utf8')).replaceAll('\r\n','\n');
function replace(before,after){assert.equal(source.split(before).length,2,`Expected one anchor: ${before}`);source=source.replace(before,after);}
replace("'overnight-hull-paint-01'","'overnight-bridge-glazing-01'");
const start=source.indexOf('const anchor='),end=source.indexOf('const cases=');
assert.ok(start>0&&end>start);
const helper=`
function vesselBridgeWindows(group, { cabin, glass, dark }, detail) {
  const shapes = [[.048, .066, .04, .058, .005], [.04, .058, .035, .052, .002]];
  const geometries = shapes.map(([width, height, insideWidth, insideHeight, depth]) => {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, -height / 2); shape.lineTo(width / 2, -height / 2);
    shape.lineTo(width / 2, height / 2); shape.lineTo(-width / 2, height / 2); shape.closePath();
    const aperture = new THREE.Path();
    aperture.moveTo(-insideWidth / 2, -insideHeight / 2); aperture.lineTo(-insideWidth / 2, insideHeight / 2);
    aperture.lineTo(insideWidth / 2, insideHeight / 2); aperture.lineTo(insideWidth / 2, -insideHeight / 2); aperture.closePath();
    shape.holes.push(aperture);
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  });
  geometries.push(new THREE.PlaneGeometry(.035, .052));
  const poses = [-.18, -.12, -.06, 0, .06, .12, .18].map(x => ({ position: [x, .65, -.4545], rotation: 0 }));
  if (detail) for (const side of [-1, 1]) for (const z of [-.677, -.619, -.561, -.503])
    poses.push({ position: [side * .2355, .65, z], rotation: side * Math.PI / 2 });
  const assembly = new THREE.Group(); assembly.name = 'navigation-glazing'; group.add(assembly);
  [cabin, dark, glass].forEach((material, layer) => {
    const mesh = new THREE.InstancedMesh(geometries[layer], material, poses.length);
    mesh.name = ['bridge-window-frame', 'bridge-window-gasket', 'bridge-window-glass'][layer];
    mesh.castShadow = true; mesh.receiveShadow = true;
    poses.forEach((pose, index) => {
      const transform = new THREE.Object3D();
      transform.position.fromArray(pose.position); transform.rotation.y = pose.rotation;
      if (layer === 2) transform.translateZ(.001);
      transform.updateMatrix(); mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.computeBoundingBox(); mesh.computeBoundingSphere(); assembly.add(mesh);
  });
}
`;
source=source.slice(0,start)+`
const front="    box(group, [.04, .058, .008], [x, .65, -.426], glass);";
const sides="    for (let window = 0; window < 4; window++) box(group, [.009, .058, .04], [side * .249, .65, -.685 + window * .068], glass);";
const roof="  box(group, [.51, .025, .33], [0, .712, -.58], cabin);";
for(const anchor of [front,sides,roof])assert.equal(original.split(anchor).length,2);
const flush=original.replace(front,front.replace('-.426','-.4505')).replace(sides,sides.replace('side * .249','side * .24'));
const framed=original.replace('export function vessel(',${JSON.stringify(helper)}+'\\nexport function vessel(')
  .replace(front,'').replace(sides,'').replace(roof,roof+'\\n  vesselBridgeWindows(group, { cabin, glass, dark }, detail);');
const variants=[['control',original],['flush-placement',flush],['recessed-frames',framed]];
`+source.slice(end);
replace('Source09 material-only hull-paint comparison: current roughness.42 metalness.35 versus dielectric.42/0 and matte dielectric.65/0. Geometry including normals, colors, all other materials, transforms, shadows, lighting and cameras unchanged. Not a candidate promotion or acceptance.',
  'Source09 navigation glazing comparison: original applied panes, placement-only attachment, and opaque inset panes with actual extruded aperture frames/gaskets. The cabin body/roof/hull and all material/light/camera settings remain original. No transparent-interior or full integration claim.');
replace("modelGeometry.push({name:object.name,type:object.geometry.type,attributes,",
  "modelGeometry.push({bridgeWindow:object.name.startsWith('bridge-window-')||materials.some(material=>material.color?.getHexString()==='8ab4bd'),name:object.name,type:object.geometry.type,attributes,");
replace('assert.deepEqual(actual.roofMatrix,baseline.roofMatrix);assert.equal(actual.meshes,baseline.meshes);',
  'assert.deepEqual(actual.roofMatrix,baseline.roofMatrix);assert.equal(actual.meshes-baseline.meshes,variant.id===\'recessed-frames\'?1:0);');
const checkStart=source.indexOf('      assert.equal(actual.modelGeometry.length,baseline.modelGeometry.length);');
const checkEnd=source.indexOf('      actual.changedHullMaterials=changedMaterials;');
assert.ok(checkStart>0&&checkEnd>checkStart);
source=source.slice(0,checkStart)+`
      const unchanged=items=>items.filter(item=>!item.bridgeWindow).map(item=>JSON.stringify(item)).sort();
      assert.deepEqual(unchanged(actual.modelGeometry),unchanged(baseline.modelGeometry),'Geometry/material outside bridge-window assembly changed');
      assert.deepEqual(actual.shadow,baseline.shadow);
      const a=actual.modelGeometry.filter(item=>item.bridgeWindow),b=baseline.modelGeometry.filter(item=>item.bridgeWindow);
      assert.equal(b.length,2);assert.equal(a.length,variant.id==='recessed-frames'?3:2);
      if(variant.id==='flush-placement')for(let i=0;i<a.length;i++){
        const {instanceMatrix:am,...ap}=a[i],{instanceMatrix:bm,...bp}=b[i];
        assert.deepEqual(ap,bp,'Placement-only candidate changed geometry/material');assert.notEqual(am,bm);
      }
      actual.outsideGlazingExact=true;
`+source.slice(checkEnd+'      actual.changedHullMaterials=changedMaterials;'.length);
replace('      await page.evaluate(()=>window.cityFramework.dispose());',`
      record.geometryChecks=await page.evaluate(async variantId=>{
        const THREE=await import('three'),{vessel}=await import('./world.mjs');
        const checks=[];
        for(const detail of [false,true])for(const loading of [false,true]){
          const model=vessel('#244452',{detail,loading}),group=model.children[0];
          const panes=[];
          model.traverse(object=>{
            if(!object.isMesh)return;
            if(object.name==='bridge-window-glass'||object.material.color?.getHexString()==='8ab4bd')panes.push(object);
          });
          let paneCount=0;const offsets=[];
          for(const pane of panes){
            pane.geometry.computeBoundingBox();
            const matrix=new THREE.Matrix4();
            for(let i=0;i<pane.count;i++){
              pane.getMatrixAt(i,matrix);const center=new THREE.Vector3().setFromMatrixPosition(matrix);
              const box=pane.geometry.boundingBox.clone().applyMatrix4(matrix);paneCount++;
              const front=Math.abs(center.x)<.21;
              const offset=front?box.min.z+.455:Math.abs(center.x)-(box.max.x-box.min.x)/2-.235;
              offsets.push(offset);
              if(variantId==='control'&&Math.abs(offset-(front?.025:.0095))>1e-6)throw new Error('Original stand-off diagnosis differs');
              if(variantId==='flush-placement'&&Math.abs(offset-.0005)>1e-6)throw new Error('Pane not attached');
              if(variantId==='recessed-frames'){
                if(Math.abs(offset-.0015)>1e-6)throw new Error('Inset pane depth differs');
                const frame=group.getObjectByName('bridge-window-frame'),gasket=group.getObjectByName('bridge-window-gasket');
                if(!frame||!gasket||frame.count!==pane.count||gasket.count!==pane.count)throw new Error('Frame/pane instance mismatch');
                frame.getMatrixAt(i,matrix);
                const inverse=matrix.clone().invert();
                const local=center.clone().applyMatrix4(inverse);
                if(Math.abs(local.x)>1e-6||Math.abs(local.y)>1e-6||Math.abs(local.z-.001)>1e-6)throw new Error('Pane not inside aperture');
                const ray=new THREE.Raycaster(new THREE.Vector3(0,0,.02),new THREE.Vector3(0,0,-1),0,.04);
                for(const rim of [frame,gasket]){
                  const mesh=new THREE.Mesh(rim.geometry,rim.material);mesh.updateMatrixWorld();
                  if(ray.intersectObject(mesh).length)throw new Error('Window center aperture obstructed');
                }
                if(front){
                  if(box.min.x<-.213-1e-6||box.max.x>.213+1e-6)throw new Error('Front pane beyond cabin flat face');
                }else if(box.min.z<-.703-1e-6||box.max.z>-.477+1e-6)throw new Error('Side pane beyond cabin flat face');
              }
            }
          }
          if(paneCount!==(detail?15:7))throw new Error('Missing navigation panes');
          checks.push({detail,loading,paneCount,minWallOffset:Math.min(...offsets),maxWallOffset:Math.max(...offsets)});
          const geometries=new Set(),materials=new Set();
          model.traverse(object=>{if(object.isInstancedMesh)object.dispose();if(object.geometry)geometries.add(object.geometry);if(object.material)materials.add(object.material);});
          geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose());
        }
        return checks;
      },id);
      await page.evaluate(()=>window.cityFramework.dispose());`);
const adapter=path.join(scratch,'overnight-bridge-glazing-generated-01.mjs');
await writeFile(adapter,source,{flag:'wx'});
await import(pathToFileURL(adapter));
