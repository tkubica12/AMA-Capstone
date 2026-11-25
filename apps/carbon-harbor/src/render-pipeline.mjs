// Cinematic post-processing for the main atlas: MSAA scene target, ambient occlusion, close-up depth of
// field and a filmic grade. Built only from three r185 addons (vendored at build).
import * as THREE from 'three';
import { FullScreenQuad } from './vendor/postprocessing/Pass.js';
import { GTAOPass } from './vendor/postprocessing/GTAOPass.js';
import { SimplexNoise } from './vendor/math/SimplexNoise.js';
import { fxProfile, aoRadius, aoWeight, aoFadeDepth } from './render-quality.mjs';

const VERTEX = `precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const DEPTH = `
uniform highp sampler2D tDepth;
uniform float cameraNear;
uniform float cameraFar;
float viewDistance(const in vec2 uv) {
  return -perspectiveDepthToViewZ(textureLod(tDepth, uv, 0.0).x, cameraNear, cameraFar);
}`;

const COC = `
uniform float focusDistance;
uniform float focusRange;
uniform float maxBlur;
float circleOfConfusion(const in float z) {
  return clamp((abs(z - focusDistance) - focusRange) / focusDistance, 0.0, 1.0) * maxBlur;
}`;

// AO multiplies the linear HDR scene; the reduced-resolution AO is upsampled with depth-aware weights.
const AO = `
uniform sampler2D tAO;
uniform float aoIntensity;
uniform float aoFade;
float ambientOcclusion(const in vec2 uv, const in float z) {
  vec2 size = vec2(textureSize(tAO, 0));
  vec2 p = uv * size - .5, base = floor(p), f = p - base;
  float sum = 0.0, weights = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 offset = vec2(float(i - (i / 2) * 2), float(i / 2));
    vec2 tap = (base + offset + .5) / size;
    vec2 bilinear = mix(1.0 - f, f, offset);
    float similarity = 1.0 / (1e-3 + abs(viewDistance(tap) - z) / max(z, 1e-3) * 60.0);
    float weight = bilinear.x * bilinear.y * similarity;
    sum += textureLod(tAO, tap, 0.0).r * weight; weights += weight;
  }
  float ao = weights > 1e-5 ? sum / weights : 1.0;
  return mix(1.0, ao, aoIntensity * (1.0 - smoothstep(aoFade * .5, aoFade, z)));
}`;

// Golden-angle gather at half resolution; nearer in-focus samples never smear into a blurred background.
const DOF_GATHER = `precision highp float;
#include <packing>
uniform sampler2D tColor;
uniform vec2 texel;
${DEPTH}
${COC}
in vec2 vUv;
out vec4 fragColor;
void main() {
  float z = viewDistance(vUv), radius = circleOfConfusion(z);
  vec3 color = textureLod(tColor, vUv, 0.0).rgb;
  if (radius < .5) { fragColor = vec4(color, 1.0); return; }
  float weights = 1.0;
  for (int i = 0; i < DOF_TAPS; i++) {
    float t = (float(i) + .5) / float(DOF_TAPS), r = sqrt(t) * radius, angle = float(i) * 2.39996323;
    vec2 tap = vUv + vec2(cos(angle), sin(angle)) * r * texel;
    float tapZ = viewDistance(tap), tapRadius = circleOfConfusion(tapZ);
    float weight = tapZ < z ? smoothstep(r - 1.0, r + 1.0, tapRadius) : 1.0;
    color += textureLod(tColor, tap, 0.0).rgb * weight; weights += weight;
  }
  fragColor = vec4(color / weights, 1.0);
}`;

// Tone mapping and sRGB as the renderer would, then depth-aware local clarity, subtle maritime split-tone and vignette.
const FINISH = `precision highp float;
#include <packing>
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
uniform sampler2D tColor;
uniform vec2 resolution;
uniform float vignette;
uniform float contrast;
uniform float saturation;
${DEPTH}
${AO}
#ifdef USE_DOF
uniform sampler2D tBlur;
${COC}
#endif
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec3 color = texture(tColor, vUv).rgb;
  float z = viewDistance(vUv);
  float clarityWeight = 1.0;
  #ifdef USE_DOF
    float coc = circleOfConfusion(z);
    clarityWeight = 1.0 - smoothstep(.2, .8, coc);
  #endif
  // Subtle depth-aware unsharp clarity on in-focus architectural detail; skips depth discontinuities to avoid halos.
  vec2 stepUv = 1.25 / resolution;
  vec3 localAvg = vec3(0.0); float localW = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 dir = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0);
    vec2 tap = vUv + dir * stepUv;
    float w = 1.0 / (1.0 + abs(viewDistance(tap) - z) / max(z, 1e-3) * 45.0);
    localAvg += textureLod(tColor, tap, 0.0).rgb * w; localW += w;
  }
  if (localW > 1e-4) color = max(vec3(0.0), color + (color - localAvg / localW) * (.13 * clarityWeight));
  color *= ambientOcclusion(vUv, z);
  #ifdef USE_DOF
    color = mix(color, texture(tBlur, vUv).rgb, smoothstep(.6, 2.2, coc));
  #endif
  color = ACESFilmicToneMapping(color);
  color = sRGBTransferOETF(vec4(color, 1.0)).rgb;
  float luma = dot(color, vec3(.2126, .7152, .0722));
  color = mix(vec3(luma), color, saturation);
  color = clamp(color + contrast * (color - .5) * (1.0 - abs(2.0 * color - 1.0)), 0.0, 1.0);
  // Restrained maritime split-toning: cool deep-navy shadow nuance, gentle warm sunlit highlight polish.
  float shadowBand = (1.0 - smoothstep(.05, .42, luma)) * smoothstep(0.0, .06, luma);
  float hiBand = smoothstep(.55, .95, luma);
  color = clamp(color + shadowBand * vec3(-.006, .001, .011) + hiBand * vec3(.010, .005, -.004), 0.0, 1.0);
  vec2 centred = (vUv - .5) * vec2(resolution.x / resolution.y, 1.0);
  color *= 1.0 - vignette * smoothstep(.58, 1.28, length(centred));
  fragColor = vec4(color, 1.0);
}`;

// View-space normals rebuilt once from depth at occlusion resolution (GTAO's own path rebuilds them per denoise tap).
const NORMALS = `precision highp float;
#include <packing>
uniform highp sampler2D tDepth;
uniform mat4 cameraProjectionMatrixInverse;
in vec2 vUv;
out vec4 fragColor;
vec3 viewPosition(const in vec2 uv, const in float depth) {
  vec4 clip = vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0), view = cameraProjectionMatrixInverse * clip;
  return view.xyz / view.w;
}
float fetchDepth(const in ivec2 p) { return texelFetch(tDepth, p, 0).x; }
void main() {
  vec2 size = vec2(textureSize(tDepth, 0));
  ivec2 p = ivec2(vUv * size);
  float c0 = fetchDepth(p);
  float l2 = fetchDepth(p - ivec2(2, 0)), l1 = fetchDepth(p - ivec2(1, 0)), r1 = fetchDepth(p + ivec2(1, 0)), r2 = fetchDepth(p + ivec2(2, 0));
  float b2 = fetchDepth(p - ivec2(0, 2)), b1 = fetchDepth(p - ivec2(0, 1)), t1 = fetchDepth(p + ivec2(0, 1)), t2 = fetchDepth(p + ivec2(0, 2));
  vec2 uv = (vec2(p) + .5) / size;
  vec3 centre = viewPosition(uv, c0);
  vec3 dx = abs((2.0 * l1 - l2) - c0) < abs((2.0 * r1 - r2) - c0) ? centre - viewPosition(uv - vec2(1.0 / size.x, 0.0), l1) : viewPosition(uv + vec2(1.0 / size.x, 0.0), r1) - centre;
  vec3 dy = abs((2.0 * b1 - b2) - c0) < abs((2.0 * t1 - t2) - c0) ? centre - viewPosition(uv - vec2(0.0, 1.0 / size.y), b1) : viewPosition(uv + vec2(0.0, 1.0 / size.y), t1) - centre;
  fragColor = vec4(packNormalToRGB(normalize(cross(dx, dy))), 1.0);
}`;

// GTAO's denoiser noise is random per page load; a fixed seed keeps captures identical across refreshes.
function seededNoise(size = 64, seed = 0x5eed) {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const simplex = new SimplexNoise({ random }), data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
    const index = (i * size + j) * 4;
    data[index] = (simplex.noise(i, j) * .5 + .5) * 255;
    data[index + 1] = (simplex.noise(i + size, j) * .5 + .5) * 255;
    data[index + 2] = (simplex.noise(i, j + size) * .5 + .5) * 255;
    data[index + 3] = (simplex.noise(i + size, j + size) * .5 + .5) * 255;
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.needsUpdate = true;
  return texture;
}

const raw = (fragmentShader, uniforms, defines = {}) => new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
});

/** One frame = scene into an MSAA target, then the profile's passes; `render` never changes scene state. */
export class CinematicPipeline {
  constructor(renderer, scene, camera, { level = 'high' } = {}) {
    Object.assign(this, { renderer, scene, camera, level, width: 0, height: 0, disposed: false });
    this.profile = fxProfile(level);
    if (!this.profile) throw new RangeError('The off level renders directly; it has no pipeline');
    const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.profile.msaa, depthTexture });
    this.sceneTarget.texture.name = 'fx.scene';
    const depth = () => ({ tDepth: { value: depthTexture }, cameraNear: { value: camera.near }, cameraFar: { value: camera.far } });
    this.normalTarget = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.normalTarget.texture.name = 'fx.normals';
    this.normals = raw(NORMALS, { tDepth: { value: depthTexture }, cameraProjectionMatrixInverse: { value: camera.projectionMatrixInverse } });
    this.gtao = new GTAOPass(scene, camera, 1, 1);
    this.gtao.setGBuffer(depthTexture, this.normalTarget.texture);
    this.gtao.output = GTAOPass.OUTPUT.Off;
    this.gtao.pdNoiseTexture.dispose(); this.gtao.pdNoiseTexture = seededNoise();
    this.gtao.pdMaterial.uniforms.tNoise.value = this.gtao.pdNoiseTexture;
    this.gtao.updateGtaoMaterial({ samples: this.profile.ao.samples, distanceExponent: 1.2, distanceFallOff: 1, scale: 1.4 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 12, rings: 3, samples: this.profile.ao.denoise });
    const aoUniforms = { tAO: { value: this.gtao.pdRenderTarget.texture }, aoIntensity: { value: this.profile.ao.intensity }, aoFade: { value: 1e4 } };
    if (this.profile.dof) {
      this.blurTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
      this.blurTarget.texture.name = 'fx.dof';
      this.dofUniforms = { focusDistance: { value: 1 }, focusRange: { value: 1 }, maxBlur: { value: 0 } };
      this.dofGather = raw(DOF_GATHER, { tColor: { value: this.sceneTarget.texture }, texel: { value: new THREE.Vector2() },
        ...depth(), ...this.dofUniforms }, { DOF_TAPS: 28 });
    }
    const finishDefines = { ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '', USE_AO: '' };
    this.finishVariants = new Map();
    this.finishUniforms = { tColor: { value: this.sceneTarget.texture }, resolution: { value: new THREE.Vector2() },
      toneMappingExposure: { value: renderer.toneMappingExposure }, vignette: { value: .13 }, contrast: { value: .13 }, saturation: { value: 1.07 },
      ...depth(), ...aoUniforms, ...(this.profile.dof ? { tBlur: { value: this.blurTarget.texture }, ...this.dofUniforms } : {}) };
    this.finish = dof => {
      const key = dof ? 'dof' : 'plain';
      if (!this.finishVariants.has(key)) this.finishVariants.set(key, raw(FINISH, this.finishUniforms, { ...finishDefines, ...(dof ? { USE_DOF: '' } : {}) }));
      return this.finishVariants.get(key);
    };
    this.quad = new FullScreenQuad(null);
  }
  setSize(width, height) {
    width = Math.max(1, Math.floor(width)); height = Math.max(1, Math.floor(height));
    if (width === this.width && height === this.height) return;
    this.width = width; this.height = height;
    this.profile = fxProfile(this.level, { width, height });
    this.sceneTarget.setSize(width, height);
    const ao = this.profile.ao.scale, aoWidth = Math.max(1, Math.ceil(width * ao)), aoHeight = Math.max(1, Math.ceil(height * ao));
    this.normalTarget.setSize(aoWidth, aoHeight);
    this.gtao.setSize(aoWidth, aoHeight);
    this.blurTarget?.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    this.dofGather?.uniforms.texel.value.set(1 / width, 1 / height);
    this.finishUniforms.resolution.value.set(width, height);
  }
  pass(material, target) {
    this.renderer.setRenderTarget(target);
    this.quad.material = material; this.quad.render(this.renderer);
  }
  /**
   * focus: null or { distance, range, strength } from closeUpFocus; distance: camera-to-target / zoom
   * (sizes the occlusion radius). Returns the scene triangle count of this frame.
   */
  render({ focus = null, distance = 30 } = {}) {
    const { renderer, camera } = this, previous = renderer.getRenderTarget();
    const radius = aoRadius(distance);
    this.gtao.updateGtaoMaterial({ radius, thickness: radius });
    this.finishUniforms.aoIntensity.value = this.profile.ao.intensity * aoWeight(distance);
    this.finishUniforms.aoFade.value = aoFadeDepth(distance);
    for (const material of [this.dofGather, ...this.finishVariants.values()]) {
      if (!material) continue;
      material.uniforms.cameraNear.value = camera.near; material.uniforms.cameraFar.value = camera.far;
    }
    renderer.setRenderTarget(this.sceneTarget);
    renderer.render(this.scene, camera);
    // Post passes add to this frame's counters instead of replacing the scene's (renderer.info stays meaningful).
    const triangles = renderer.info.render.triangles, autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    this.pass(this.normals, this.normalTarget);
    this.gtao.render(renderer, null, this.sceneTarget);
    const dof = Boolean(this.dofGather && focus && focus.strength > 0);
    if (dof) {
      this.dofUniforms.focusDistance.value = focus.distance;
      this.dofUniforms.focusRange.value = focus.range;
      this.dofUniforms.maxBlur.value = 2.5 * this.height / 1080 * focus.strength;
      this.pass(this.dofGather, this.blurTarget);
    }
    this.finishUniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    this.pass(this.finish(dof), null);
    renderer.info.autoReset = autoReset;
    renderer.setRenderTarget(previous);
    this.lastFrame = { dof, focus: dof ? { ...focus } : null, aoRadius: +radius.toFixed(4), aoSize: [this.normalTarget.width, this.normalTarget.height] };
    return triangles;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.sceneTarget.depthTexture.dispose(); this.sceneTarget.dispose(); this.normalTarget.dispose(); this.normals.dispose();
    this.gtao.dispose(); this.gtao.gtaoNoiseTexture?.dispose(); this.gtao.normalRenderTarget?.dispose(); this.gtao.gtaoMaterial.dispose(); this.gtao.blendMaterial.dispose();
    this.blurTarget?.dispose(); this.dofGather?.dispose();
    for (const material of this.finishVariants.values()) material.dispose();
    this.quad.dispose();
  }
}

/** GPU time per frame from EXT_disjoint_timer_query_webgl2 where the browser exposes it (results arrive later). */
export class GpuFrameTimer {
  constructor(gl) {
    this.gl = gl; this.ext = gl.getExtension?.('EXT_disjoint_timer_query_webgl2') ?? null; this.pending = []; this.active = null;
  }
  get supported() { return Boolean(this.ext); }
  begin() {
    if (!this.ext || this.active || this.pending.length > 6) return;
    this.active = this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.active);
  }
  end() {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending.push(this.active); this.active = null;
  }
  /** Completed frame times in milliseconds (disjoint results are dropped). */
  poll() {
    const results = [], gl = this.gl;
    while (this.pending.length) {
      const query = this.pending[0];
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) results.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(query); this.pending.shift();
    }
    return results;
  }
  dispose() { for (const query of this.pending) this.gl.deleteQuery(query); this.pending = []; this.active = null; }
}
