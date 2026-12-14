import * as THREE from 'three';
import { Reflector } from './vendor/Reflector.js';

export const WATER_REFLECTION_VERSION = 'harbor-planar-coherent-v3';

const attached = new WeakSet();
const UNIFORMS = `
uniform sampler2D harborReflection;
uniform mat4 harborReflectionMatrix;
uniform float harborReflectionEnabled;`;
const REFLECTION = `
if (harborReflectionEnabled > 0.) {
  vec4 mirrorPosition = harborReflectionMatrix * vec4(waterPosition, 1.);
  if (mirrorPosition.w > 1e-5) {
    vec2 mirrorUv = mirrorPosition.xy / mirrorPosition.w;
    // Project the material's world-space slope, so ripples follow the camera's orientation.
    vec4 mirrorAxisX = harborReflectionMatrix[0], mirrorAxisZ = harborReflectionMatrix[2];
    vec2 mirrorTangentX = mirrorAxisX.xy - mirrorUv * mirrorAxisX.w;
    vec2 mirrorTangentZ = mirrorAxisZ.xy - mirrorUv * mirrorAxisZ.w;
    float mirrorScale = max(max(length(mirrorTangentX), length(mirrorTangentZ)), 1e-6);
    vec2 mirrorOffset = (mirrorTangentX * combined.x + mirrorTangentZ * combined.y) * (.012 / mirrorScale);
    // Never normalize the noisy slope itself: that flips tiny grazing-angle slopes into full-size offsets.
    mirrorOffset *= min(1., .0024 / max(length(mirrorOffset), 1e-6));
    mirrorUv += mirrorOffset;
    float mirrorEdge = min(min(mirrorUv.x, mirrorUv.y), min(1. - mirrorUv.x, 1. - mirrorUv.y));
    if (mirrorEdge > 0.) {
      // One bilinear sample retains narrow cranes and quay silhouettes; no blur kernel.
      vec4 reflected = texture2D(harborReflection, clamp(mirrorUv, vec2(.5 / 768.), vec2(1. - .5 / 768.)));
      float facing = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
      float fresnel = .0204 + .9796 * pow(1. - facing, 5.);
      float reflectionWeight = clamp(reflected.a, 0., 1.) * (.22 + .68 * fresnel)
        * smoothstep(0., 2. / 768., mirrorEdge);
      vec3 reflectedColor = reflected.rgb / max(reflected.a, .001);
      outgoingLight = mix(outgoingLight, reflectedColor * vec3(.94, .98, 1.), reflectionWeight * harborReflectionEnabled);
    }
  }
}
`;

function codeOnly(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*/g, comment => comment.replace(/[^\n\r]/g, ' '));
}

function validateChunks(shader) {
  if (!shader || typeof shader !== 'object' || !shader.uniforms || typeof shader.uniforms !== 'object'
    || Array.isArray(shader.uniforms)) {
    throw new TypeError('waterReflection requires a shader object with uniforms.');
  }
  if (typeof shader.vertexShader !== 'string') throw new TypeError('waterReflection requires a vertexShader string.');
  if (typeof shader.fragmentShader !== 'string') throw new TypeError('waterReflection requires a fragmentShader string.');
  const code = codeOnly(shader.fragmentShader);
  let previous = -1;
  for (const chunk of ['common', 'normal_fragment_maps', 'opaque_fragment']) {
    const marker = `#include <${chunk}>`, index = code.indexOf(marker);
    if (index < 0 || code.indexOf(marker, index + marker.length) >= 0) {
      throw new Error(`waterReflection expected exactly one fragmentShader marker ${marker}.`);
    }
    if (index <= previous) throw new Error(`waterReflection unexpected fragmentShader chunk order at ${marker}.`);
    previous = index;
  }
  if (/\bharborReflection(?:Matrix|Enabled)?\b/.test(code)
    || ['harborReflection', 'harborReflectionMatrix', 'harborReflectionEnabled'].some(key => Object.hasOwn(shader.uniforms, key))) {
    throw new Error('waterReflection cannot transform an already reflected shader.');
  }
}

/** Pure transform compatible with both ocean v12 and the shared water-surface factory. */
export function transformWaterReflectionShader(shader, { texture, matrix, enabled } = {}) {
  validateChunks(shader);
  const vertex = codeOnly(shader.vertexShader), fragment = codeOnly(shader.fragmentShader);
  if (!/\bvarying\s+vec3\s+waterPosition\s*;/.test(vertex)
    || !/\bwaterPosition\s*=/.test(vertex)
    || !/\bvarying\s+vec3\s+waterPosition\s*;/.test(fragment)
    || !/\buniform\s+float\s+waterTime\s*;/.test(fragment)
    || !/\bvarying\s+vec3\s+vViewPosition\s*;/.test(fragment)
    || !/\bvec2\s+combined\s*=/.test(fragment)) {
    throw new Error('waterReflection requires the waterPosition/waterTime/combined material shader contract.');
  }
  const combined = fragment.search(/\bvec2\s+combined\s*=/);
  if (combined < fragment.indexOf('#include <normal_fragment_maps>')
    || combined > fragment.indexOf('#include <opaque_fragment>')) {
    throw new Error('waterReflection requires combined after normal_fragment_maps and before opaque_fragment.');
  }
  for (const [name, uniform] of Object.entries({ texture, matrix, enabled })) {
    if (!uniform || typeof uniform !== 'object' || Array.isArray(uniform) || !Object.hasOwn(uniform, 'value')) {
      throw new TypeError(`waterReflection requires a caller-owned ${name} uniform.`);
    }
  }
  if (texture.value?.isTexture !== true) {
    throw new TypeError('waterReflection requires a texture uniform containing a THREE.Texture.');
  }
  if (matrix.value?.isMatrix4 !== true || matrix.value.elements?.length !== 16
    || !Array.from(matrix.value.elements).every(value => Number.isFinite(value) && Number.isFinite(Math.fround(value)))) {
    throw new TypeError('waterReflection requires a matrix uniform containing a finite GPU THREE.Matrix4.');
  }
  if (!Number.isFinite(shader.uniforms.waterTime?.value) || !Number.isFinite(Math.fround(shader.uniforms.waterTime.value * 2))
    || !Number.isFinite(enabled.value) || !Number.isFinite(Math.fround(enabled.value))) {
    throw new TypeError('waterReflection requires finite waterTime and enabled uniforms.');
  }
  const common = '#include <common>', opaque = '#include <opaque_fragment>';
  const commonEnd = fragment.indexOf(common) + common.length;
  let fragmentShader = shader.fragmentShader.slice(0, commonEnd) + UNIFORMS + shader.fragmentShader.slice(commonEnd);
  const opaqueStart = codeOnly(fragmentShader).indexOf(opaque);
  fragmentShader = fragmentShader.slice(0, opaqueStart) + REFLECTION + fragmentShader.slice(opaqueStart);
  return { ...shader, fragmentShader, uniforms: { ...shader.uniforms,
    harborReflection: texture, harborReflectionMatrix: matrix, harborReflectionEnabled: enabled } };
}

function assertWritable(object, key) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  if (descriptor ? !descriptor.writable : !Object.isExtensible(object)) {
    throw new TypeError(`waterReflection requires mutable shader ${key}.`);
  }
}

export function waterReflection(water) {
  const material = water?.material;
  if (!water?.isMesh || !material?.isMeshPhysicalMaterial || !Number.isFinite(water.position.y)
    || typeof material.onBeforeCompile !== 'function' || typeof material.customProgramCacheKey !== 'function') {
    throw new TypeError('waterReflection requires a water mesh with one MeshPhysicalMaterial and finite elevation.');
  }
  if (attached.has(material)) throw new Error('waterReflection is already attached to this material.');
  const probe = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: 768, textureHeight: 768, multisample: 0, clipBias: .002 });
  probe.rotation.x = -Math.PI / 2; probe.position.y = water.position.y; probe.updateMatrixWorld(true);
  const inversePlane = probe.matrixWorld.clone().invert();
  const matrix = { value: new THREE.Matrix4() }, texture = { value: probe.getRenderTarget().texture }, enabled = { value: 0 };
  const compile = material.onBeforeCompile, cacheKey = material.customProgramCacheKey;
  const reflectionCompile = function (shader, renderer) {
    validateChunks(shader);
    // Stage the entire callback chain: even a late contract failure leaves the input untouched.
    const working = { ...shader, uniforms: { ...shader.uniforms } };
    compile.call(material, working, renderer);
    const transformed = transformWaterReflectionShader(working, { texture, matrix, enabled });
    assertWritable(shader, 'vertexShader');
    assertWritable(shader, 'fragmentShader');
    const uniforms = Object.entries(transformed.uniforms)
      .filter(([key, value]) => !Object.hasOwn(shader.uniforms, key) || shader.uniforms[key] !== value);
    for (const [key] of uniforms) assertWritable(shader.uniforms, key);
    shader.vertexShader = transformed.vertexShader;
    shader.fragmentShader = transformed.fragmentShader;
    for (const [key, value] of uniforms) shader.uniforms[key] = value;
  };
  const reflectionKey = () => JSON.stringify([cacheKey.call(material), WATER_REFLECTION_VERSION, UNIFORMS, REFLECTION]);
  material.onBeforeCompile = reflectionCompile;
  material.customProgramCacheKey = reflectionKey;
  material.needsUpdate = true;
  attached.add(material);
  let disposed = false;
  const viewport = new THREE.Vector4(), scissor = new THREE.Vector4(), clearColor = new THREE.Color();
  const cameraPosition = new THREE.Vector3();
  return {
    update(renderer, scene, camera, width, height, strength = 1) {
      if (disposed) return false;
      if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw new RangeError('Invalid water reflection strength.');
      if (!Number.isFinite(width) || !Number.isFinite(height) || width < 0 || height < 0) {
        enabled.value = 0;
        throw new RangeError('waterReflection viewport dimensions must be finite and non-negative.');
      }
      enabled.value = strength && Math.min(width, height) >= 192 && camera.getWorldPosition(cameraPosition).y > water.position.y ? strength : 0;
      if (!enabled.value) return false;
      renderer.getViewport(viewport); renderer.getScissor(scissor); renderer.getClearColor(clearColor);
      const scissorTest = renderer.getScissorTest(), background = scene.background, clearAlpha = renderer.getClearAlpha(), visible = water.visible;
      const target = renderer.getRenderTarget(), xr = renderer.xr.enabled, shadowAuto = renderer.shadowMap.autoUpdate;
      try {
        water.visible = false; scene.background = null; renderer.setClearColor('#000000', 0); renderer.setScissorTest(false);
        if (scene.children.some(child => child.isLight && child.castShadow && child.shadow.needsUpdate)) renderer.shadowMap.needsUpdate = true;
        probe.onBeforeRender(renderer, scene, camera);
        // The vendor matrix expects plane-local positions; the water shader already uses world space.
        matrix.value.copy(probe.material.uniforms.textureMatrix.value).multiply(inversePlane);
      } catch (error) {
        enabled.value = 0;
        throw error;
      } finally {
        renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = shadowAuto; renderer.setRenderTarget(target);
        water.visible = visible; scene.background = background; renderer.setClearColor(clearColor, clearAlpha);
        renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
      }
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true; enabled.value = 0; attached.delete(material);
      if (material.onBeforeCompile === reflectionCompile) material.onBeforeCompile = compile;
      if (material.customProgramCacheKey === reflectionKey) material.customProgramCacheKey = cacheKey;
      material.needsUpdate = true;
      probe.geometry.dispose(); probe.dispose();
    },
  };
}
