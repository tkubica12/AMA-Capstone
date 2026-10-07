export const ATLAS_TERRAIN_MATERIAL_VERSION = 'region-graded-relief-finish-v5';

const VARYINGS = `
varying vec3 atlasWorldPosition;
varying vec3 atlasWorldNormal;`;

const WORLD_ANCHOR = `
atlasWorldPosition = (modelMatrix * vec4(transformed, 1.)).xyz;
atlasWorldNormal = transformNormalByInverseViewMatrix(transformedNormal, viewMatrix);`;

const FILTER = `
float atlasTerrainFilter(vec2 p) {
  // Filter against the highest octave of the supplied two-octave surfaceFbm.
  return 1. - smoothstep(.35, 1.1, length(fwidth(p)) * 2.03);
}`;

const COLOR = `
vec2 atlasP = atlasWorldPosition.xz;
// Complementary orthographic fields suppress the edge-on projection on cliffs.
vec2 atlasStoneP = mat2(.8, -.6, .6, .8) * atlasWorldPosition.zy;
vec2 atlasFinishP = mat2(.6, .8, -.8, .6) * atlasWorldPosition.xy;
vec3 atlasProjectionNormal = normalize(atlasWorldNormal);
vec2 atlasProjectionWeights = atlasProjectionNormal.xz * atlasProjectionNormal.xz;
float atlasStoneWeight = (atlasProjectionWeights.x + .02)
  / (atlasProjectionWeights.x + atlasProjectionWeights.y + .04);
float atlasLatitude = -atlasP.y * .5 + 36.;
float atlasSlope = 1. - clamp(normalize(atlasWorldNormal).y, 0., 1.);
float atlasRegionFilter = atlasTerrainFilter(atlasP * .14);
float atlasSoilFilter = atlasTerrainFilter(atlasP * .72);
// At the frozen native overview, the old 6x upper octave was only ~1–2 pixels.
float atlasStoneFilter = atlasTerrainFilter(atlasStoneP * 3.);
float atlasFinishFilter = atlasTerrainFilter(atlasFinishP * 3.);
float atlasRegionNoise = clamp(surfaceFbm(atlasP * .14) / .8288, 0., 1.);
float atlasSoilNoise = clamp(surfaceFbm(atlasP * .72 + vec2(31.7, 8.3)) / .8288, 0., 1.);
float atlasStoneNoise = clamp(surfaceFbm(atlasStoneP * 3. + vec2(17.3, 9.1)) / .8288, 0., 1.);
float atlasFinishNoise = clamp(surfaceFbm(atlasFinishP * 3. + vec2(4.6, 23.8)) / .8288, 0., 1.);
float atlasRegion = mix(.5, atlasRegionNoise, atlasRegionFilter);
float atlasSoilPatch = mix(.5, atlasSoilNoise, atlasSoilFilter);
// Use the broad field chiefly for soil retention along existing slopes, not clouds.
float atlasSoilTone = mix(.42, .58, atlasSoilPatch);
float atlasContactOffset = (atlasSoilPatch - .5) * .028;
// Broaden the hillside transition, not the soil noise; differentiate raw inputs only.
float atlasContactWidth = .10 + fwidth(atlasSlope)
  + fwidth(atlasSoilNoise) * atlasSoilFilter * .028;
// Latitude is illustrative climate context, not surveyed land cover.
float atlasOlive = smoothstep(32., 48., atlasLatitude + (atlasRegion - .5) * 10.);
float atlasUpland = smoothstep(.42, 1.55, atlasWorldPosition.y);
atlasOlive *= 1. - .24 * atlasUpland;
vec3 atlasDrySoil = mix(vec3(.29, .205, .095), vec3(.42, .305, .16), atlasSoilTone);
vec3 atlasOliveSoil = mix(vec3(.10, .145, .052), vec3(.205, .255, .10), atlasSoilTone);
vec3 atlasSoil = mix(atlasDrySoil, atlasOliveSoil, atlasOlive);
atlasSoil *= mix(.96, 1.04, atlasRegion);
// Retain soil on shoulders instead of outlining a narrow, pale slope collar.
float atlasSlopeExposure = smoothstep(.18 - atlasContactWidth, .18 + atlasContactWidth,
  atlasSlope + atlasContactOffset) * smoothstep(.008, .04, atlasSlope)
  * smoothstep(.055, .5, atlasWorldPosition.y);
// Elevation may reinforce exposed slopes, not paint pale horizontal ridge caps.
float atlasUplandExposure = atlasUpland * .12 * atlasSlopeExposure;
float atlasRockExposure = clamp(1. - (1. - atlasSlopeExposure) * (1. - atlasUplandExposure), 0., .86);
float atlasStonePatch = mix(
  mix(.5, atlasFinishNoise, atlasFinishFilter),
  mix(.5, atlasStoneNoise, atlasStoneFilter), atlasStoneWeight);
vec3 atlasStone = mix(vec3(.265, .285, .265), vec3(.35, .365, .34), atlasStonePatch);
vec3 atlasAlbedo = mix(atlasSoil, atlasStone, atlasRockExposure);
float atlasFinishContrast = mix(.05, .10, atlasRockExposure);
atlasAlbedo *= 1. + (atlasStonePatch - .5) * atlasFinishContrast;
diffuseColor.rgb *= atlasAlbedo;
// Differentiate only the unmasked fields; exposure and filtering scale the result.
float atlasStoneHeight = atlasStoneNoise * .009;
float atlasFinishHeight = atlasFinishNoise * .009;
vec2 atlasStoneDifferential = vec2(dFdx(atlasStoneHeight), dFdy(atlasStoneHeight));
vec2 atlasFinishDifferential = vec2(dFdx(atlasFinishHeight), dFdy(atlasFinishHeight));
vec2 atlasHeightDifferential = (
  atlasStoneDifferential * atlasStoneFilter * atlasStoneWeight
  + atlasFinishDifferential * atlasFinishFilter * (1. - atlasStoneWeight))
  * mix(.04, .8, atlasRockExposure);`;

const NORMAL = `
vec3 atlasDx = dFdx(-vViewPosition), atlasDy = dFdy(-vViewPosition);
vec3 atlasR1 = cross(atlasDy, normal), atlasR2 = cross(normal, atlasDx);
float atlasDet = dot(atlasDx, atlasR1);
vec3 atlasGradient = sign(atlasDet)
  * (atlasHeightDifferential.x * atlasR1 + atlasHeightDifferential.y * atlasR2);
// Bound perturbation at grazing angles without differentiating this limiter.
atlasGradient *= min(1., abs(atlasDet) * .16 / max(length(atlasGradient), 1e-10));
if (abs(atlasDet) > 1e-10) normal = normalize(abs(atlasDet) * normal - atlasGradient);`;

const REQUIRED_CHUNKS = {
  vertexShader: ['common', 'defaultnormal_vertex', 'begin_vertex', 'worldpos_vertex'],
  fragmentShader: ['common', 'color_fragment', 'normal_fragment_begin', 'normal_fragment_maps']
};

function shaderCode(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*/g,
    comment => comment.replace(/[^\n\r]/g, ' '));
}

function insertAfterChunk(source, chunk, addition) {
  const marker = `#include <${chunk}>`;
  const index = shaderCode(source).indexOf(marker) + marker.length;
  return source.slice(0, index) + addition + source.slice(index);
}

function validateNoise(noiseGLSL) {
  if (typeof noiseGLSL !== 'string' || !noiseGLSL.trim()) {
    throw new TypeError('atlasTerrainMaterial requires shared noiseGLSL source.');
  }
  const code = shaderCode(noiseGLSL);
  if (!/\bfloat\s+surfaceFbm\s*\(\s*vec2\s+\w+\s*\)\s*\{/.test(code)) {
    throw new TypeError('atlasTerrainMaterial noiseGLSL must define float surfaceFbm(vec2).');
  }
}

function validateShader(shader) {
  if (!shader || typeof shader !== 'object') {
    throw new TypeError('atlasTerrainMaterial requires a MeshStandard shader object.');
  }
  for (const [stage, chunks] of Object.entries(REQUIRED_CHUNKS)) {
    const source = shader[stage];
    if (typeof source !== 'string') {
      throw new TypeError(`atlasTerrainMaterial requires a ${stage} string.`);
    }
    const code = shaderCode(source);
    if (/\batlas(?:WorldPosition|WorldNormal|TerrainFilter)\b/.test(code)) {
      throw new Error(`atlasTerrainMaterial ${stage} already contains reserved terrain symbols.`);
    }
    let previous = -1;
    for (const chunk of chunks) {
      const marker = `#include <${chunk}>`;
      const index = code.indexOf(marker);
      if (index < 0 || code.indexOf(marker, index + marker.length) >= 0) {
        throw new Error(`atlasTerrainMaterial expected exactly one ${stage} marker ${marker}.`);
      }
      if (index <= previous) {
        throw new Error(`atlasTerrainMaterial unexpected ${stage} chunk order at ${marker}.`);
      }
      previous = index;
    }
  }
  if (!/\bvarying\s+vec3\s+vViewPosition\s*;/.test(shaderCode(shader.fragmentShader))) {
    throw new Error('atlasTerrainMaterial requires the MeshStandard vViewPosition varying.');
  }
}

/** Pure source transform; validation completes before either stage can be replaced. */
export function transformAtlasTerrainShader(shader, noiseGLSL) {
  validateNoise(noiseGLSL);
  validateShader(shader);
  let vertexShader = insertAfterChunk(shader.vertexShader, 'worldpos_vertex', WORLD_ANCHOR);
  vertexShader = insertAfterChunk(vertexShader, 'common', VARYINGS);
  let fragmentShader = insertAfterChunk(shader.fragmentShader, 'normal_fragment_maps', NORMAL);
  fragmentShader = insertAfterChunk(fragmentShader, 'color_fragment', COLOR);
  fragmentShader = insertAfterChunk(fragmentShader, 'common', `${VARYINGS}\n${noiseGLSL}\n${FILTER}`);
  return {
    ...shader,
    vertexShader,
    fragmentShader
  };
}

/** One independently owned material; no textures, geometry, lights or shared uniforms. */
export function atlasTerrainMaterial(THREE, noiseGLSL) {
  validateNoise(noiseGLSL);
  if (typeof THREE?.MeshStandardMaterial !== 'function') {
    throw new TypeError('atlasTerrainMaterial requires THREE.MeshStandardMaterial.');
  }
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: .92,
    envMapIntensity: .18
  });
  material.onBeforeCompile = shader => {
    const transformed = transformAtlasTerrainShader(shader, noiseGLSL);
    shader.vertexShader = transformed.vertexShader;
    shader.fragmentShader = transformed.fragmentShader;
  };
  // Include the exact injected source so differing shared helpers cannot alias.
  material.customProgramCacheKey = () => `carbon-harbor-atlas-terrain:${ATLAS_TERRAIN_MATERIAL_VERSION}:${noiseGLSL}`;
  return material;
}
