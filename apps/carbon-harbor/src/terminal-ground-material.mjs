export const TERMINAL_GROUND_MATERIAL_VERSION = 'terminal-spine-stone-soil-v4';

const VARYINGS = `
varying vec3 terminalGroundPosition;
varying vec3 terminalGroundWorldNormal;`;

const ANCHOR = `
terminalGroundPosition = transformed;
terminalGroundWorldNormal = transformNormalByInverseViewMatrix(transformedNormal, viewMatrix);`;

const FILTER = `
float terminalGroundFilter(vec2 p) {
  // The shared two-octave surfaceFbm has a highest frequency multiplier of 2.03.
  return 1. - smoothstep(.35, 1.1, length(fwidth(p)) * 2.03);
}`;

function colorSource(dry) {
  return `
vec2 terminalGroundP = terminalGroundPosition.xz;
vec2 terminalGroundSoilP = terminalGroundP * .82 + terminalGroundPosition.y * vec2(.9, -1.2);
// A retains the earlier weatheredMaterial projection; B breaks its directional bias.
vec2 terminalGroundGrainAP = terminalGroundP * 9.4 + terminalGroundPosition.y * vec2(4.7, 11.3);
vec2 terminalGroundGrainBP = vec2(terminalGroundPosition.z, -terminalGroundPosition.x) * 9.4
  + terminalGroundPosition.y * vec2(-8.1, 5.9) + vec2(19.2, 7.6);
float terminalGroundSlope = 1. - clamp(abs(terminalGroundWorldNormal.y)
  / max(length(terminalGroundWorldNormal), 1e-8), 0., 1.);
float terminalGroundRegionFilter = terminalGroundFilter(terminalGroundP * .13);
float terminalGroundSoilFilter = terminalGroundFilter(terminalGroundSoilP);
float terminalGroundGrainAFilter = terminalGroundFilter(terminalGroundGrainAP);
float terminalGroundGrainBFilter = terminalGroundFilter(terminalGroundGrainBP);
float terminalGroundRegionNoise = surfaceFbm(terminalGroundP * .13) / .8288;
float terminalGroundSoilNoise = surfaceFbm(terminalGroundSoilP + vec2(31.7, 8.3)) / .8288;
float terminalGroundGrainANoise = surfaceFbm(terminalGroundGrainAP) / .8288;
float terminalGroundGrainBNoise = surfaceFbm(terminalGroundGrainBP) / .8288;
float terminalGroundRegion = mix(.5, clamp(terminalGroundRegionNoise, 0., 1.), terminalGroundRegionFilter);
float terminalGroundSoilPatch = mix(.5, smoothstep(.24, .76, terminalGroundSoilNoise), terminalGroundSoilFilter);
float terminalGroundGrain = .8 * (clamp(terminalGroundGrainANoise, 0., 1.) - .5) * terminalGroundGrainAFilter
  + .2 * (clamp(terminalGroundGrainBNoise, 0., 1.) - .5) * terminalGroundGrainBFilter;
// Preserve the old .88 + .192 * surfaceFbm mean and amplitude, fading toward its mean.
float terminalGroundWear = .88 + .192 * .8288 * (.5 + terminalGroundGrain);
float terminalGroundMiddleGain = 1. + (terminalGroundSoilPatch - .5) * .13;
float terminalGroundRegionGain = 1. + (terminalGroundRegion - .5) * .03;
// Geometry determines exposure; soil variation modulates it, not isolated painted patches.
float terminalGroundSlopeExposure = smoothstep(.025, .16, terminalGroundSlope);
float terminalGroundRockExposure = clamp(terminalGroundSlopeExposure * mix(.38, .62, terminalGroundSoilPatch), 0., .62);
vec3 terminalGroundRockTint = ${dry ? 'vec3(.83, .94, 1.12)' : 'vec3(.91, .98, 1.07)'};
vec3 terminalGroundAlbedo = mix(vec3(1.), terminalGroundRockTint, terminalGroundRockExposure)
  * terminalGroundWear * terminalGroundMiddleGain * terminalGroundRegionGain;
diffuseColor.rgb *= terminalGroundAlbedo;
// Fold the middle field into weathered stone shoulders, without another FBM call.
// Differentiate the unmasked height, not slope/color/footprint mask boundaries.
float terminalGroundSoilHeight = abs(terminalGroundSoilNoise - .5) * .008;
float terminalGroundGrainAHeight = terminalGroundGrainANoise * .0012;
float terminalGroundGrainBHeight = terminalGroundGrainBNoise * .0012;
vec2 terminalGroundSoilDifferential = vec2(dFdx(terminalGroundSoilHeight), dFdy(terminalGroundSoilHeight));
vec2 terminalGroundGrainADifferential = vec2(dFdx(terminalGroundGrainAHeight), dFdy(terminalGroundGrainAHeight));
vec2 terminalGroundGrainBDifferential = vec2(dFdx(terminalGroundGrainBHeight), dFdy(terminalGroundGrainBHeight));
vec2 terminalGroundHeightDifferential = terminalGroundSoilDifferential * terminalGroundRockExposure * terminalGroundSoilFilter
  + (.8 * terminalGroundGrainADifferential * terminalGroundGrainAFilter
    + .2 * terminalGroundGrainBDifferential * terminalGroundGrainBFilter) * mix(.2, .4, terminalGroundRockExposure);`;
}

const ROUGHNESS = `
roughnessFactor = clamp(roughnessFactor * mix(1., .9, terminalGroundRockExposure)
  + (terminalGroundSoilPatch - .5) * .025, .82, 1.);`;

const NORMAL = `
vec3 terminalGroundDx = dFdx(-vViewPosition), terminalGroundDy = dFdy(-vViewPosition);
vec3 terminalGroundR1 = cross(terminalGroundDy, normal), terminalGroundR2 = cross(normal, terminalGroundDx);
float terminalGroundDet = dot(terminalGroundDx, terminalGroundR1);
vec3 terminalGroundGradient = sign(terminalGroundDet)
  * (terminalGroundHeightDifferential.x * terminalGroundR1 + terminalGroundHeightDifferential.y * terminalGroundR2);
// Cap tangent perturbation before normalization; degenerate derivatives retain the original normal.
terminalGroundGradient *= min(1., abs(terminalGroundDet) * .16 / max(length(terminalGroundGradient), 1e-10));
if (abs(terminalGroundDet) > 1e-10) normal = normalize(abs(terminalGroundDet) * normal - terminalGroundGradient);`;

const REQUIRED_CHUNKS = {
  vertexShader: ['common', 'defaultnormal_vertex', 'begin_vertex', 'project_vertex', 'worldpos_vertex', 'shadowmap_vertex'],
  fragmentShader: ['common', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_begin',
    'normal_fragment_maps', 'lights_physical_fragment', 'lights_fragment_begin']
};

function withoutComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*/g,
    comment => comment.replace(/[^\r\n]/g, ' '));
}

function validateNoise(noiseGLSL) {
  if (typeof noiseGLSL !== 'string' || !noiseGLSL.trim()) {
    throw new TypeError('terminalGroundMaterial requires shared noiseGLSL source.');
  }
  const code = withoutComments(noiseGLSL);
  if (!/\bfloat\s+surfaceFbm\s*\(\s*vec2\s+\w+\s*\)\s*\{/.test(code)) {
    throw new TypeError('terminalGroundMaterial noiseGLSL must define float surfaceFbm(vec2).');
  }
  if (/\buniform\b|\bterminalGround\w*\b/.test(code)) {
    throw new TypeError('terminalGroundMaterial noiseGLSL must not add uniforms or reserved terminalGround identifiers.');
  }
}

function readDry(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)
    || Reflect.ownKeys(options).some(key => key !== 'dry')) {
    throw new TypeError('terminalGroundMaterial options must contain only dry.');
  }
  const { dry = true } = options;
  if (typeof dry !== 'boolean') throw new TypeError('terminalGroundMaterial dry must be a boolean.');
  return dry;
}

function shaderAnchors(shader) {
  if (!shader || typeof shader !== 'object') {
    throw new TypeError('terminalGroundMaterial requires a MeshStandard shader object.');
  }
  const anchors = {};
  for (const [stage, chunks] of Object.entries(REQUIRED_CHUNKS)) {
    if (typeof shader[stage] !== 'string') {
      throw new TypeError(`terminalGroundMaterial requires a ${stage} string.`);
    }
    const code = withoutComments(shader[stage]);
    if (/\bterminalGround\w*\b/.test(code)) {
      throw new Error(`terminalGroundMaterial ${stage} already contains reserved terminalGround identifiers.`);
    }
    anchors[stage] = {};
    let previous = -1;
    for (const chunk of chunks) {
      const marker = `#include <${chunk}>`;
      const matches = [...code.matchAll(new RegExp(`^[\\t ]*#include[\\t ]+<${chunk}>[\\t ]*(?=\\r?$)`, 'gm'))];
      if (matches.length !== 1) {
        throw new Error(`terminalGroundMaterial expected exactly one ${stage} marker ${marker}.`);
      }
      const match = matches[0];
      if (match.index <= previous) {
        throw new Error(`terminalGroundMaterial unexpected ${stage} chunk order at ${marker}.`);
      }
      previous = match.index;
      anchors[stage][chunk] = match.index + match[0].length;
    }
  }
  const viewVaryings = withoutComments(shader.fragmentShader).match(/\bvarying\s+vec3\s+vViewPosition\s*;/g);
  if (viewVaryings?.length !== 1) {
    throw new Error('terminalGroundMaterial requires exactly one MeshStandard vViewPosition varying.');
  }
  return anchors;
}

function insert(source, anchors, additions) {
  for (const [chunk, addition] of Object.entries(additions).sort(([a], [b]) => anchors[b] - anchors[a])) {
    source = source.slice(0, anchors[chunk]) + addition + source.slice(anchors[chunk]);
  }
  return source;
}

/** Pure, atomic source transform. Requires the shared two-octave, [0, .8288] surfaceFbm. */
export function transformTerminalGroundShader(shader, noiseGLSL, options = {}) {
  validateNoise(noiseGLSL);
  const dry = readDry(options);
  const anchors = shaderAnchors(shader);
  return {
    ...shader,
    vertexShader: insert(shader.vertexShader, anchors.vertexShader, { common: VARYINGS, worldpos_vertex: ANCHOR }),
    fragmentShader: insert(shader.fragmentShader, anchors.fragmentShader, {
      common: `${VARYINGS}\n${noiseGLSL}\n${FILTER}`,
      color_fragment: colorSource(dry),
      roughnessmap_fragment: ROUGHNESS,
      normal_fragment_maps: NORMAL
    })
  };
}

/**
 * Owned terminal-inland material, not an atlas or land-cover classification.
 * Four FBM calls: broad region, stone/soil shoulders, two oblique scale-9.4 grains.
 * Terminal landform's actual geometric slopes expose cooler stone through the
 * retained dry/temperate soil colors; folded stone relief has a .004 height cap.
 * Original foreground grain gain is retained. Geometric slopes own the stone
 * hierarchy; middle-field variation cannot fragment it into unrelated patches.
 * Tangent perturbation is capped at .16 so finish stays below the authored form.
 * No height-based caps or bands.
 * World +Y supplies slope. This does not certify visual or GPU behavior.
 * Dry defaults true. No added uniforms, textures, geometry, displacement or loops;
 * all lighting, vertex colors and shadows remain MeshStandard's responsibility.
 */
export function terminalGroundMaterial(THREE, noiseGLSL, options = {}) {
  validateNoise(noiseGLSL);
  const dry = readDry(options);
  if (typeof THREE?.MeshStandardMaterial !== 'function') {
    throw new TypeError('terminalGroundMaterial requires THREE.MeshStandardMaterial.');
  }
  const material = new THREE.MeshStandardMaterial({
    color: dry ? '#8d795d' : '#747565', vertexColors: true, roughness: .94, metalness: 0, envMapIntensity: .18
  });
  material.name = `terminal-inland-${dry ? 'dry' : 'temperate'}-soil-rock`;
  material.userData.assetFamily = 'terminal-ground-material';
  material.onBeforeCompile = shader => {
    const transformed = transformTerminalGroundShader(shader, noiseGLSL, { dry });
    shader.vertexShader = transformed.vertexShader;
    shader.fragmentShader = transformed.fragmentShader;
  };
  material.customProgramCacheKey = () =>
    `carbon-harbor-terminal-ground:${TERMINAL_GROUND_MATERIAL_VERSION}:${dry ? 'dry' : 'temperate'}:${noiseGLSL}`;
  return material;
}
