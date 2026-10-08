import { createReliefNormalData } from './elevation.mjs';

export const ATLAS_TERRAIN_MATERIAL_VERSION = 'illustrative-terrain-detail-v9';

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

const RELIEF_COLOR = `
vec3 atlasSurfaceNormal = normalize(atlasWorldNormal);
vec2 atlasCoordinate = vec2(atlasLongitude, atlasLatitude);
vec2 atlasEdge = min(atlasCoordinate - atlasReliefBounds.xy, atlasReliefBounds.zw - atlasCoordinate);
float atlasReliefWeight = smoothstep(0., 1., min(atlasEdge.x, atlasEdge.y))
  * smoothstep(.035, .18, atlasWorldPosition.y) * .72;
vec2 atlasReliefUv = (atlasCoordinate - atlasReliefBounds.xy) / (atlasReliefBounds.zw - atlasReliefBounds.xy);
atlasReliefUv = (atlasReliefUv * (atlasReliefSize - 1.) + .5) / atlasReliefSize;
vec3 atlasMeasuredNormal = normalize(texture2D(atlasReliefMap, atlasReliefUv).rgb * 2. - 1.);
atlasSurfaceNormal = normalize(mix(atlasSurfaceNormal, atlasMeasuredNormal, atlasReliefWeight));`;

const COLOR = `
vec2 atlasP = atlasWorldPosition.xz;
float atlasLatitude = -atlasP.y * .5 + 36.;
float atlasLongitude = atlasP.x * .5 + 15.;
float atlasSlope = 1. - clamp(normalize(atlasWorldNormal).y, 0., 1.);
float atlasRegionFilter = atlasTerrainFilter(atlasP * .08);
float atlasSoilFilter = atlasTerrainFilter(atlasP * .5);
float atlasRegionNoise = clamp(surfaceFbm(atlasP * .08) / .8288, 0., 1.);
float atlasSoilNoise = clamp(surfaceFbm(atlasP * .5 + vec2(31.7, 8.3)) / .8288, 0., 1.);
float atlasRegion = mix(.5, atlasRegionNoise, atlasRegionFilter);
float atlasSoilPatch = mix(.5, atlasSoilNoise, atlasSoilFilter);
// Broad climate context is illustrative, not measured vegetation or land cover.
float atlasAtlantic = (1. - smoothstep(-7., -2., atlasLongitude)) * smoothstep(37., 44., atlasLatitude);
float atlasOlive = clamp(smoothstep(34., 48., atlasLatitude) + .16 * atlasAtlantic, 0., 1.);
float atlasUpland = smoothstep(.3, 1.5, atlasWorldPosition.y);
vec3 atlasDrySoil = vec3(.32, .235, .135);
vec3 atlasOliveSoil = vec3(.145, .20, .105);
vec3 atlasSoil = mix(atlasDrySoil, atlasOliveSoil, atlasOlive);
float atlasContactWidth = fwidth(atlasSlope);
float atlasSlopeExposure = smoothstep(.035 - atlasContactWidth, .32 + atlasContactWidth, atlasSlope);
float atlasRockExposure = atlasSlopeExposure * mix(.52, .82, atlasUpland)
  * smoothstep(.035, .18, atlasWorldPosition.y);
// Muted limestone/slate separates the measured range faces from soil, without
// the old white finish or a height-only cap on every rounded summit.
vec3 atlasStone = mix(vec3(.30, .315, .295), vec3(.275, .30, .285), atlasOlive);
vec3 atlasAlbedo = mix(atlasSoil, atlasStone, atlasRockExposure);
float atlasFinishGain = 1. + (atlasRegion - .5) * .04 + (atlasSoilPatch - .5) * .025;
diffuseColor.rgb *= atlasAlbedo * atlasFinishGain;`;

// User-directed illustrative terrain (2026-10-08): baked measured elevation and
// bathymetry anchor ridges and coasts; colour, snow and fine ridges are craft.
const DETAIL_UNIFORMS = `
uniform sampler2D atlasDetailMap;
uniform vec4 atlasDetailBounds;
uniform float atlasDetailStrength;
vec3 atlasLinear(vec3 c) { return pow(c, vec3(2.2)); }
float atlasDetailMetres(float code) { float c = code * 2. - 1.; return sign(c) * c * c * 6000.; }`;

const DETAIL_COLOR = `
vec2 atlasP = atlasWorldPosition.xz;
float atlasLatitude = -atlasP.y * .5 + 36.;
float atlasLongitude = atlasP.x * .5 + 15.;
vec2 atlasCoordinate = vec2(atlasLongitude, atlasLatitude);
vec2 atlasDetailUv = vec2((atlasLongitude - atlasDetailBounds.x) / (atlasDetailBounds.z - atlasDetailBounds.x),
  (atlasDetailBounds.w - atlasLatitude) / (atlasDetailBounds.w - atlasDetailBounds.y));
vec2 atlasDetailEdge = min(atlasCoordinate - atlasDetailBounds.xy, atlasDetailBounds.zw - atlasCoordinate);
float atlasDetailWeight = smoothstep(0., .25, min(atlasDetailEdge.x, atlasDetailEdge.y));
vec3 atlasDetail = texture2D(atlasDetailMap, atlasDetailUv).rgb;
float atlasMetres = atlasDetailMetres(atlasDetail.b);
float atlasBroadMetres = atlasDetailMetres(texture2D(atlasDetailMap, atlasDetailUv, 4.).b);
float atlasValleyMetres = atlasDetailMetres(texture2D(atlasDetailMap, atlasDetailUv, 2.).b);
vec2 atlasDetailXZ = atlasDetail.rg * 2. - 1.;
// High ground keeps more of its baked slope so ranges read as cut ridges, not soft swells.
float atlasHighGround = smoothstep(400., 2000., atlasMetres);
vec3 atlasDetailNormal = vec3(atlasDetailXZ.x * atlasDetailStrength * (1. + .45 * atlasHighGround),
  sqrt(max(1. - dot(atlasDetailXZ, atlasDetailXZ), 0.)), atlasDetailXZ.y * atlasDetailStrength * (1. + .45 * atlasHighGround));
// Illustrative sub-texel ridges, derivative-filtered so overview pixels stay calm.
float atlasRugged = smoothstep(150., 1400., atlasMetres) * .65 + .35;
vec2 atlasFine = surfaceGradient(atlasP * 23.) * .5 + surfaceGradient(atlasP * 61. + vec2(5.3, 1.7)) * .35
  + surfaceGradient(atlasP * 157. + vec2(2.1, 9.7)) * .25;
atlasDetailNormal.xz += atlasFine * atlasRugged * atlasDetailWeight * .55;
// Broad illustrative climate: arid south/east, Mediterranean scrub, temperate and boreal north.
float atlasRegionNoise = clamp(surfaceFbm(atlasP * .35) / .8288, 0., 1.);
float atlasAtlantic = (1. - smoothstep(-6., -2., atlasLongitude)) * smoothstep(40.5, 43., atlasLatitude);
float atlasContinental = smoothstep(27., 38., atlasLongitude) * (1. - smoothstep(41.5, 47., atlasLatitude));
float atlasHumid = smoothstep(34., 48.5, atlasLatitude + (atlasRegionNoise - .5) * 3.) + .35 * atlasAtlantic
  - .5 * atlasContinental + .22 * smoothstep(500., 2200., atlasMetres) * smoothstep(30., 38., atlasLatitude);
atlasHumid = clamp(atlasHumid, 0., 1.);
float atlasArid = 1. - smoothstep(.08, .45, atlasHumid);
// Desert flats: illustrative dunes whose crest direction wanders regionally to avoid tiling.
float atlasWindTurn = (atlasRegionNoise - .5) * 1.6;
vec2 atlasWind = mat2(cos(atlasWindTurn + .64), sin(atlasWindTurn + .64), -sin(atlasWindTurn + .64), cos(atlasWindTurn + .64)) * atlasP;
float atlasFlat = 1. - smoothstep(.05, .25, 1. - clamp(atlasDetailNormal.y, 0., 1.));
atlasDetailNormal.xz += (surfaceGradient(atlasWind * vec2(9., 34.)) * vec2(.6, .2)
  + surfaceGradient(atlasWind * vec2(27., 96.) + vec2(4.4, 8.1)) * vec2(.22, .07)) * atlasArid * atlasFlat * atlasDetailWeight;
vec3 atlasMeshNormal = normalize(atlasWorldNormal);
// Partial-derivative blend keeps the mesh's broad slope and adds baked detail slope.
vec3 atlasSurfaceNormal = normalize(mix(atlasMeshNormal,
  vec3(atlasMeshNormal.x * .55 + atlasDetailNormal.x, atlasMeshNormal.y * atlasDetailNormal.y, atlasMeshNormal.z * .55 + atlasDetailNormal.z),
  atlasDetailWeight * smoothstep(.02, .08, atlasWorldPosition.y)));
float atlasSlope = 1. - clamp(atlasSurfaceNormal.y, 0., 1.);
float atlasPatchNoise = mix(.5, clamp(surfaceFbm(atlasP * 2.1 + vec2(31.7, 8.3)) / .8288, 0., 1.), atlasTerrainFilter(atlasP * 2.1));
float atlasGrainNoise = mix(.5, clamp(surfaceFbm(atlasP * 9. + vec2(3.1, 17.)) / .8288, 0., 1.), atlasTerrainFilter(atlasP * 9.));
float atlasCloseNoise = mix(.5, clamp(surfaceFbm(atlasP * 37. + vec2(9.4, 2.2)) / .8288, 0., 1.), atlasTerrainFilter(atlasP * 37.));
float atlasBoreal = smoothstep(56., 63., atlasLatitude);
vec3 atlasSand = mix(atlasLinear(vec3(.80, .60, .37)), atlasLinear(vec3(.86, .70, .48)), atlasPatchNoise);
// Illustrative desert palette: ochre ergs, rust plateaus and dark hamada around measured uplands.
float atlasOchre = clamp(surfaceFbm(atlasP * .28 + vec2(11.2, 4.6)) / .8288, 0., 1.);
atlasSand = mix(atlasSand, atlasLinear(vec3(.76, .50, .29)), smoothstep(.4, .85, atlasOchre) * .5);
atlasSand = mix(atlasSand, atlasLinear(vec3(.50, .36, .25)), smoothstep(250., 900., atlasMetres) * smoothstep(.35, .65, atlasRegionNoise) * .5);
atlasSand = mix(atlasSand, atlasLinear(vec3(.88, .76, .56)), smoothstep(.55, .9, 1. - atlasOchre) * .3);
vec3 atlasDesertRock = mix(atlasLinear(vec3(.55, .35, .21)), atlasLinear(vec3(.42, .28, .19)), atlasGrainNoise);
vec3 atlasScrub = mix(atlasLinear(vec3(.62, .55, .37)), atlasLinear(vec3(.47, .48, .29)), atlasPatchNoise);
vec3 atlasTemperate = mix(atlasLinear(vec3(.36, .43, .22)), atlasLinear(vec3(.25, .33, .17)), atlasPatchNoise);
// Mixed farmland, brown uplands and darker forest instead of one uniform green.
atlasTemperate = mix(atlasTemperate, atlasLinear(vec3(.45, .43, .27)), smoothstep(.45, .85, atlasOchre) * .4);
atlasTemperate = mix(atlasTemperate, atlasLinear(vec3(.17, .25, .14)), smoothstep(.5, .75, atlasGrainNoise) * smoothstep(200., 900., atlasMetres) * .7);
atlasTemperate = mix(atlasTemperate, atlasLinear(vec3(.20, .27, .18)), atlasBoreal);
vec3 atlasGround = mix(atlasSand, atlasScrub, smoothstep(.05, .5, atlasHumid));
atlasGround = mix(atlasGround, atlasTemperate, smoothstep(.45, .9, atlasHumid));
float atlasStreak = mix(.5, clamp(surfaceFbm(atlasWind * vec2(1.4, 7.)) / .8288, 0., 1.), atlasTerrainFilter(atlasWind * vec2(1.4, 7.)));
atlasGround *= 1. + ((atlasStreak - .5) * .22 + (atlasCloseNoise - .5) * .12) * atlasArid * (1. - smoothstep(.05, .25, atlasSlope));
atlasGround *= 1. + (atlasCloseNoise - .5) * .1 * (1. - atlasArid);
vec3 atlasRock = mix(atlasLinear(vec3(.47, .44, .40)), atlasLinear(vec3(.33, .31, .29)), atlasGrainNoise);
atlasRock = mix(atlasDesertRock, atlasRock, smoothstep(.2, .6, atlasHumid));
float atlasRockExposure = smoothstep(.12, .5, atlasSlope + (atlasGrainNoise - .5) * .2)
  * (.55 + .45 * smoothstep(300., 1500., atlasMetres));
vec3 atlasAlbedo = mix(atlasGround, atlasRock, atlasRockExposure);
// Close-range illustrative outcrops and gravel; filtered to the mean at overview scale.
float atlasSpeckle = mix(.5, surfaceNoise(atlasP * 150. + vec2(7.3, 3.9)), atlasTerrainFilter(atlasP * 150.));
float atlasOutcrop = smoothstep(.56, .72, atlasCloseNoise + (atlasSpeckle - .5) * .25) * atlasTerrainFilter(atlasP * 37.);
atlasAlbedo = mix(atlasAlbedo, atlasRock * .85, atlasOutcrop * .55 * (.4 + .6 * atlasArid));
atlasAlbedo *= 1. + (atlasSpeckle - .5) * .16;
// Illustrative snow line: lower and broader so the Atlas and Taurus crests also carry caps.
float atlasSnowLine = 2350. - 55. * (atlasLatitude - 46.);
float atlasSnow = smoothstep(atlasSnowLine - 450., atlasSnowLine + 300., atlasMetres + (atlasGrainNoise - .5) * 600.)
  * (1. - smoothstep(.4, .8, atlasSlope));
atlasAlbedo = mix(atlasAlbedo, atlasLinear(vec3(.90, .93, .95)), atlasSnow);
// Baked cavity: valleys below their surroundings darken, crests lift slightly.
float atlasCavity = clamp((atlasMetres - atlasBroadMetres) / 700. + (atlasMetres - atlasValleyMetres) / 350., -1., 1.);
float atlasOcclusion = mix(1., clamp(1. + atlasCavity * .42, .55, 1.14), atlasDetailWeight);
atlasAlbedo *= atlasOcclusion * (1. + (atlasRegionNoise - .5) * .12);
vec3 atlasLegacy = mix(vec3(.32, .235, .135), vec3(.145, .20, .105), clamp(smoothstep(34., 48., atlasLatitude), 0., 1.));
diffuseColor.rgb *= mix(atlasLegacy, atlasAlbedo, atlasDetailWeight);`;

const RELIEF_UNIFORMS = `
uniform sampler2D atlasReliefMap;
uniform vec4 atlasReliefBounds;
uniform vec2 atlasReliefSize;`;
const RELIEF_NORMAL = `
normal = normalize(mat3(viewMatrix) * atlasSurfaceNormal);`;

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
export function transformAtlasTerrainShader(shader, noiseGLSL, measuredRelief = false, detail = false) {
  if (typeof measuredRelief !== 'boolean') throw new TypeError('measuredRelief must be boolean');
  if (typeof detail !== 'boolean') throw new TypeError('detail must be boolean');
  if (measuredRelief && detail) throw new TypeError('Choose either the measured relief grid or the terrain detail map');
  validateNoise(noiseGLSL);
  if (detail && !/\bvec2\s+surfaceGradient\s*\(\s*vec2\s+\w+\s*\)\s*\{/.test(shaderCode(noiseGLSL))) {
    throw new TypeError('atlasTerrainMaterial detail requires noiseGLSL to define vec2 surfaceGradient(vec2).');
  }
  if (detail && !/\bfloat\s+surfaceNoise\s*\(\s*vec2\s+\w+\s*\)\s*\{/.test(shaderCode(noiseGLSL))) {
    throw new TypeError('atlasTerrainMaterial detail requires noiseGLSL to define float surfaceNoise(vec2).');
  }
  validateShader(shader);
  let vertexShader = insertAfterChunk(shader.vertexShader, 'worldpos_vertex', WORLD_ANCHOR);
  vertexShader = insertAfterChunk(vertexShader, 'common', VARYINGS);
  const color = detail ? DETAIL_COLOR : measuredRelief ? COLOR.replace('float atlasSlope', `${RELIEF_COLOR}\nfloat atlasSlope`)
    .replace('clamp(normalize(atlasWorldNormal).y', 'clamp(atlasSurfaceNormal.y') : COLOR;
  let fragmentShader = insertAfterChunk(shader.fragmentShader, 'color_fragment', color);
  fragmentShader = insertAfterChunk(fragmentShader, 'common',
    `${VARYINGS}\n${measuredRelief ? RELIEF_UNIFORMS : ''}\n${noiseGLSL}\n${FILTER}\n${detail ? DETAIL_UNIFORMS : ''}`);
  if (measuredRelief || detail) fragmentShader = insertAfterChunk(fragmentShader, 'normal_fragment_maps', RELIEF_NORMAL);
  return {
    ...shader,
    vertexShader,
    fragmentShader
  };
}

/**
 * Optional retained DEM normals add measured surface detail. An optional caller-owned
 * terrain detail texture ({ texture, bounds, strength }) instead supplies baked
 * measured elevation plus illustrative ridges; the caller disposes that texture.
 */
export function atlasTerrainMaterial(THREE, noiseGLSL, reliefGrid, detail) {
  validateNoise(noiseGLSL);
  if (typeof THREE?.MeshStandardMaterial !== 'function') {
    throw new TypeError('atlasTerrainMaterial requires THREE.MeshStandardMaterial.');
  }
  if (detail !== undefined && (reliefGrid !== undefined || !detail?.texture || !Array.isArray(detail.bounds) ||
      detail.bounds.length !== 4 || !detail.bounds.every(Number.isFinite) || typeof THREE.Vector4 !== 'function')) {
    throw new TypeError('Terrain detail requires { texture, bounds[4] } and no relief grid');
  }
  const detailStrength = { value: detail?.strength ?? 1.9 };
  let relief;
  if (reliefGrid !== undefined) {
    if (typeof THREE.DataTexture !== 'function' || typeof THREE.Vector4 !== 'function' ||
        typeof THREE.Vector2 !== 'function') throw new TypeError('Terrain relief requires THREE texture and vector constructors');
    relief = createReliefNormalData(reliefGrid);
  }
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: .92,
    envMapIntensity: .18
  });
  let texture;
  if (relief) {
    texture = new THREE.DataTexture(relief.data, relief.width, relief.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    material.defines.ATLAS_DEM_RELIEF = 1;
    material.addEventListener('dispose', () => {
      if (!texture) return;
      texture.dispose(); texture = null;
    });
  }
  material.onBeforeCompile = shader => {
    if (relief && !texture) throw new Error('Cannot compile disposed terrain relief material');
    const transformed = transformAtlasTerrainShader(shader, noiseGLSL, Boolean(relief), Boolean(detail));
    shader.vertexShader = transformed.vertexShader;
    shader.fragmentShader = transformed.fragmentShader;
    if (relief) {
      shader.uniforms.atlasReliefMap = { value: texture };
      shader.uniforms.atlasReliefBounds = { value: new THREE.Vector4(...relief.bounds) };
      shader.uniforms.atlasReliefSize = { value: new THREE.Vector2(relief.width, relief.height) };
    }
    if (detail) {
      shader.uniforms.atlasDetailMap = { value: detail.texture };
      shader.uniforms.atlasDetailBounds = { value: new THREE.Vector4(...detail.bounds) };
      shader.uniforms.atlasDetailStrength = detailStrength;
    }
  };
  material.userData.detailStrength = detailStrength;
  // Include the exact injected source so differing shared helpers cannot alias.
  material.customProgramCacheKey = () => `carbon-harbor-atlas-terrain:${ATLAS_TERRAIN_MATERIAL_VERSION}:${Boolean(relief)}:${Boolean(detail)}:${noiseGLSL}`;
  return material;
}
