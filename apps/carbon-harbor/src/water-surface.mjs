export const WATER_SURFACE_MATERIAL_VERSION = 'water-projected-detail-v5';

const VERTEX_COMMON = '\nvarying vec3 waterPosition;';
const WORLD_ANCHOR = '\nwaterPosition = (modelMatrix * vec4(transformed, 1.)).xyz;';
const FRAGMENT_COMMON = `
uniform float waterTime;
varying vec3 waterPosition;
float harborWaterFootprint(vec2 p) {
  vec2 dx = dFdx(p), dy = dFdy(p);
  float xx = dot(dx, dx), yy = dot(dy, dy), xy = dot(dx, dy);
  // Largest singular value: catch grazing footprints even when one screen axis is tiny.
  return sqrt(max(.5 * (xx + yy + sqrt(max((xx - yy) * (xx - yy) + 4. * xy * xy, 0.))), 0.));
}
float harborWaterFieldFilter(vec2 p) {
  return 1. - smoothstep(.08, .45, harborWaterFootprint(p));
}`;

function fields(surfaceScale, regional, detail) {
  return `
vec2 waterP = waterPosition.xz * ${glslFloat(surfaceScale)};
mat2 waterBodyTurn = mat2(.8, -.6, .6, .8);
mat2 waterFineTurn = mat2(.923077, .384615, -.384615, .923077);
vec2 waterBodyUv = (waterBodyTurn * waterP) * vec2(3.2, 5.) + vec2(-.045, .031) * waterTime;
vec2 waterFineUv = (waterFineTurn * waterP) * vec2(9., 12.) + vec2(.085, -.055) * waterTime;
float waterBodyVisibility = harborWaterFieldFilter(waterBodyUv);
float waterFineVisibility = harborWaterFieldFilter(waterFineUv);
vec2 waterCurrentUv = waterP * .16;
float waterCurrentFilter = harborWaterFieldFilter(waterCurrentUv * 2.03);
float waterCurrent = clamp(surfaceFbm(waterCurrentUv) / .8288, 0., 1.);
float waterPatch = mix(.5, waterCurrent, waterCurrentFilter * waterBodyVisibility);${detail ? DETAIL_FIELD : ''}
diffuseColor.rgb *= .98 + .04 * waterPatch;${regional ? `
// Crosswind ripples resolve only at harbor scale. Filter raw UVs before perturbing the normal.
float waterNear = 1. - smoothstep(9., 25., length(vViewPosition));
vec2 waterWindUv = waterP * vec2(4.3, 15.) + vec2(.15, -.12) * waterTime;
float waterWindVisibility = harborWaterFieldFilter(waterWindUv);
diffuseColor.rgb += vec3(.002, .034, .043) * waterNear * (.5 + waterPatch);` : ''}`;
}

// Illustrative depth colour from baked ETOPO1-derived bathymetry; not navigation data.
const DETAIL_FIELD = `
float waterLat = -waterPosition.z * .5 + 36., waterLon = waterPosition.x * .5 + 15.;
vec2 waterDetailUv = vec2((waterLon - waterDetailBounds.x) / (waterDetailBounds.z - waterDetailBounds.x),
  (waterDetailBounds.w - waterLat) / (waterDetailBounds.w - waterDetailBounds.y));
vec2 waterDetailEdge = min(vec2(waterLon, waterLat) - waterDetailBounds.xy, waterDetailBounds.zw - vec2(waterLon, waterLat));
float waterDetailWeight = smoothstep(0., 2., min(waterDetailEdge.x, waterDetailEdge.y));
float waterCode = texture2D(waterDetailMap, waterDetailUv).b * 2. - 1.;
float waterDepth = max(-sign(waterCode) * waterCode * waterCode * 6000., 0.);
float waterShelf = texture2D(waterDetailMap, waterDetailUv, 3.).b * 2. - 1.;
float waterBroad = texture2D(waterDetailMap, waterDetailUv, 5.).b * 2. - 1.;
waterDepth = mix(waterDepth, max(-sign(waterShelf) * waterShelf * waterShelf * 6000., 0.), .35);
waterDepth = mix(waterDepth, max(-sign(waterBroad) * waterBroad * waterBroad * 6000., 0.), .2);
// Break contour-like bands with a gentle depth wobble before the colour ramp.
waterDepth *= .8 + .4 * waterCurrent;
vec3 waterDeep = pow(vec3(.026, .145, .255), vec3(2.2));
vec3 waterOpen = pow(vec3(.043, .235, .36), vec3(2.2));
vec3 waterShelfColor = pow(vec3(.075, .355, .45), vec3(2.2));
vec3 waterShallow = pow(vec3(.18, .48, .53), vec3(2.2));
vec3 waterTint = mix(waterShallow, waterShelfColor, smoothstep(2., 95., waterDepth));
waterTint = mix(waterTint, waterOpen, smoothstep(45., 920., waterDepth));
waterTint = mix(waterTint, waterDeep, smoothstep(700., 3600., waterDepth));
// Soft coastal rim: very shallow water near land lifts slightly, illustrative not surveyed.
waterTint = mix(waterTint, pow(vec3(.34, .63, .62), vec3(2.2)), (1. - smoothstep(0., 13., waterDepth)) * .42);
waterTint *= 1. + (waterPatch - .5) * .16;
diffuseColor.rgb = mix(diffuseColor.rgb, waterTint, waterDetailWeight);`;

const DETAIL_COMMON = `
uniform sampler2D waterDetailMap;
uniform vec4 waterDetailBounds;`;

const roughnessSource = regional => `
// Unresolved ripples become roughness, rather than flickering point highlights.
roughnessFactor = clamp(roughnessFactor + .11 * (1. - waterBodyVisibility)
  + .04 * (1. - waterFineVisibility), ${regional ? '.26, .44' : '.15, .32'});`;

const normalSource = regional => `
// Transform each noise gradient back to world XZ; no globally phase-locked wave crests.
vec2 waterBodySlope = transpose(waterBodyTurn) * (surfaceGradient(waterBodyUv) * vec2(.64, 1.));
vec2 waterFineSlope = transpose(waterFineTurn) * (surfaceGradient(waterFineUv) * vec2(.75, 1.));
// Derivatives are taken only on raw coordinates, never on these already filtered slopes.
vec2 combined = (waterBodySlope * ${regional ? '.05' : '.12'} * waterBodyVisibility
  + waterFineSlope * ${regional ? '.012' : '.045'} * waterFineVisibility) * (.85 + .3 * waterPatch);${regional ? `
if (waterNear > 0.) {
  vec2 waterWindSlope = surfaceGradient(waterWindUv) * vec2(.32, 1.) * waterWindVisibility;
  combined += waterNear * (combined * .85 + .066 * waterWindSlope);
}` : ''}
combined *= min(1., .24 / max(length(combined), 1e-6));
normal = normalize(normal + mat3(viewMatrix) * vec3(-combined.x, 0., -combined.y));`;

const REQUIRED_CHUNKS = {
  vertexShader: ['common', 'defaultnormal_vertex', 'normal_vertex', 'begin_vertex', 'project_vertex', 'worldpos_vertex'],
  fragmentShader: ['common', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_begin',
    'normal_fragment_maps', 'lights_physical_fragment', 'opaque_fragment']
};

function codeOnly(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*/g, comment => comment.replace(/[^\n\r]/g, ' '));
}

function glslFloat(value) {
  const literal = String(value);
  return /[.eE]/.test(literal) ? literal : `${literal}.0`;
}

function validateNoise(noiseGLSL) {
  if (typeof noiseGLSL !== 'string' || !noiseGLSL.trim()) {
    throw new TypeError('waterSurfaceMaterial requires shared noiseGLSL source.');
  }
  const code = codeOnly(noiseGLSL);
  if (/\b(?:water[A-Z]\w*|harborWater\w*|combined)\b/.test(code)) {
    throw new TypeError('waterSurfaceMaterial noiseGLSL contains a reserved water symbol.');
  }
  for (const [type, name] of [['float', 'surfaceFbm'], ['vec2', 'surfaceGradient']]) {
    const definition = new RegExp(`\\b${type}\\s+${name}\\s*\\(\\s*vec2\\s+\\w+\\s*\\)\\s*\\{`, 'g');
    if ([...code.matchAll(definition)].length !== 1) {
      throw new TypeError(`waterSurfaceMaterial noiseGLSL must define exactly one ${type} ${name}(vec2).`);
    }
  }
}

function validateTime(time) {
  if (!time || typeof time !== 'object' || Array.isArray(time)
    || !Number.isFinite(time.value) || !Number.isFinite(Math.fround(time.value * 2))) {
    throw new TypeError('waterSurfaceMaterial time must be a caller-owned { value: finite GPU float } uniform.');
  }
}

function validateOptions(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('waterSurfaceMaterial requires an options object with time.');
  }
  const { surfaceScale = 1, time, regional = false, detail } = options;
  if (!Number.isFinite(surfaceScale) || surfaceScale < 1 / 64 || surfaceScale > 64) {
    throw new RangeError('waterSurfaceMaterial surfaceScale must be finite and between 1/64 and 64.');
  }
  validateTime(time);
  if (typeof regional !== 'boolean') throw new TypeError('waterSurfaceMaterial regional must be boolean.');
  if (detail !== undefined && (!regional || !detail?.texture || !Array.isArray(detail.bounds) ||
      detail.bounds.length !== 4 || !detail.bounds.every(Number.isFinite))) {
    throw new TypeError('waterSurfaceMaterial detail requires regional water and { texture, bounds[4] }.');
  }
  return { surfaceScale, time, regional, detail };
}

function validateShader(shader) {
  if (!shader || typeof shader !== 'object') {
    throw new TypeError('waterSurfaceMaterial requires a MeshPhysical shader object.');
  }
  if (!shader.uniforms || typeof shader.uniforms !== 'object' || Array.isArray(shader.uniforms)) {
    throw new TypeError('waterSurfaceMaterial requires a shader uniforms object.');
  }
  for (const [stage, chunks] of Object.entries(REQUIRED_CHUNKS)) {
    if (typeof shader[stage] !== 'string') throw new TypeError(`waterSurfaceMaterial requires a ${stage} string.`);
    const code = codeOnly(shader[stage]);
    let previous = -1;
    for (const chunk of chunks) {
      const marker = `#include <${chunk}>`, index = code.indexOf(marker);
      if (index < 0 || code.indexOf(marker, index + marker.length) >= 0) {
        throw new Error(`waterSurfaceMaterial expected exactly one ${stage} marker ${marker}.`);
      }
      if (index <= previous) throw new Error(`waterSurfaceMaterial unexpected ${stage} chunk order at ${marker}.`);
      previous = index;
    }
    if (/\b(?:water[A-Z]\w*|harborWater\w*|combined)\b/.test(code)) {
      throw new Error(`waterSurfaceMaterial already transformed or reserved water symbol in ${stage}.`);
    }
  }
  if (!/\bvarying\s+vec3\s+vViewPosition\s*;/.test(codeOnly(shader.fragmentShader))) {
    throw new Error('waterSurfaceMaterial requires the MeshPhysical vViewPosition varying.');
  }
  if (Object.hasOwn(shader.uniforms, 'waterTime')) {
    throw new Error('waterSurfaceMaterial cannot replace an existing waterTime uniform.');
  }
}

function insert(source, chunk, addition) {
  const marker = `#include <${chunk}>`, end = codeOnly(source).indexOf(marker) + marker.length;
  return source.slice(0, end) + addition + source.slice(end);
}

function assertWritable(object, key) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  if (descriptor ? !descriptor.writable : !Object.isExtensible(object)) {
    throw new TypeError(`waterSurfaceMaterial requires mutable shader ${key}.`);
  }
}

/** Pure, atomic source transform. Uniform values, including the caller clock, are not cloned. */
export function transformWaterSurfaceShader(shader, noiseGLSL, options = {}) {
  validateNoise(noiseGLSL);
  const { surfaceScale, time, regional, detail } = validateOptions(options);
  validateShader(shader);
  let vertexShader = insert(shader.vertexShader, 'common', VERTEX_COMMON);
  vertexShader = insert(vertexShader, 'worldpos_vertex', WORLD_ANCHOR);
  let fragmentShader = insert(shader.fragmentShader, 'common', `${FRAGMENT_COMMON}${detail ? DETAIL_COMMON : ''}\n${noiseGLSL}`);
  fragmentShader = insert(fragmentShader, 'color_fragment', fields(surfaceScale, regional, detail));
  fragmentShader = insert(fragmentShader, 'roughnessmap_fragment', roughnessSource(regional));
  fragmentShader = insert(fragmentShader, 'normal_fragment_maps', normalSource(regional));
  const detailUniforms = detail ? {
    waterDetailMap: { value: detail.texture },
    waterDetailBounds: { value: { x: detail.bounds[0], y: detail.bounds[1], z: detail.bounds[2], w: detail.bounds[3] } }
  } : {};
  return { ...shader, vertexShader, fragmentShader, uniforms: { ...shader.uniforms, waterTime: time, ...detailUniforms } };
}

/**
 * An independently owned, undisplaced material for horizontal water.
 * surfaceScale is spatial frequency [1/64, 64], not a near/far switch. Projected cell
 * footprints continuously transfer unresolved normal detail into roughness.
 * time remains owned and advanced by the caller.
 */
export function waterSurfaceMaterial(THREE, noiseGLSL, options = {}) {
  validateNoise(noiseGLSL);
  const { surfaceScale, time, regional, detail } = validateOptions(options);
  if (typeof THREE?.MeshPhysicalMaterial !== 'function') {
    throw new TypeError('waterSurfaceMaterial requires THREE.MeshPhysicalMaterial.');
  }
  const material = new THREE.MeshPhysicalMaterial({
    color: regional ? '#083f5e' : '#063d5c', roughness: regional ? .26 : .15, metalness: 0, ior: 1.333,
    specularIntensity: regional ? .56 : .88, envMapIntensity: regional ? .48 : .82,
    emissive: '#021f30', emissiveIntensity: .05
  });
  material.onBeforeCompile = shader => {
    const transformed = transformWaterSurfaceShader(shader, noiseGLSL, { surfaceScale, time, regional, detail });
    assertWritable(shader, 'vertexShader');
    assertWritable(shader, 'fragmentShader');
    assertWritable(shader.uniforms, 'waterTime');
    shader.vertexShader = transformed.vertexShader;
    shader.fragmentShader = transformed.fragmentShader;
    shader.uniforms.waterTime = time;
    if (detail) {
      shader.uniforms.waterDetailMap = transformed.uniforms.waterDetailMap;
      shader.uniforms.waterDetailBounds = transformed.uniforms.waterDetailBounds;
    }
  };
  material.onBeforeRender = () => validateTime(time);
  // Exact source identity, not a rounded scale or a collision-prone source hash.
  const key = JSON.stringify([WATER_SURFACE_MATERIAL_VERSION, surfaceScale, noiseGLSL,
    VERTEX_COMMON, WORLD_ANCHOR, FRAGMENT_COMMON, fields(surfaceScale, regional, detail), roughnessSource(regional), normalSource(regional)]);
  material.customProgramCacheKey = () => key;
  return material;
}
