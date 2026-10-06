import * as THREE from 'three';
import { Reflector } from './vendor/Reflector.js';

export function waterReflection(water) {
  const probe = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: 768, textureHeight: 768, multisample: 0, clipBias: .002 });
  probe.rotation.x = -Math.PI / 2; probe.position.y = water.position.y; probe.updateMatrixWorld(true);
  const inversePlane = probe.matrixWorld.clone().invert();
  const matrix = { value: new THREE.Matrix4() }, texture = { value: probe.getRenderTarget().texture }, enabled = { value: 0 };
  const compile = water.material.onBeforeCompile, cacheKey = water.material.customProgramCacheKey;
  water.material.onBeforeCompile = shader => {
    compile.call(water.material, shader);
    shader.uniforms.harborReflection = texture; shader.uniforms.harborReflectionMatrix = matrix; shader.uniforms.harborReflectionEnabled = enabled;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D harborReflection;
      uniform mat4 harborReflectionMatrix;
      uniform float harborReflectionEnabled;`)
      .replace('#include <opaque_fragment>', `
        if (harborReflectionEnabled > .5) {
          vec4 mirrorPosition = harborReflectionMatrix * vec4(waterPosition, 1.);
          vec2 mirrorUv = mirrorPosition.xy / mirrorPosition.w;
          mirrorUv += combined * vec2(.014, .008) + surfaceGradient(waterPosition.xz * vec2(11., 6.) + waterTime * .05) * vec2(.003, .0012);
          vec4 reflected = texture2D(harborReflection, mirrorUv) * .4;
          reflected += texture2D(harborReflection, mirrorUv + vec2(.0015, .0015)) * .15;
          reflected += texture2D(harborReflection, mirrorUv + vec2(-.0015, .0015)) * .15;
          reflected += texture2D(harborReflection, mirrorUv + vec2(.0015, -.0015)) * .15;
          reflected += texture2D(harborReflection, mirrorUv - vec2(.0015, .0015)) * .15;
          float facing = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
          float fresnel = .06 + .94 * pow(1. - facing, 3.);
          float reflectionWeight = reflected.a * .36 * (.32 + fresnel);
          vec3 reflectedColor = reflected.rgb / max(reflected.a, .001);
          outgoingLight = mix(outgoingLight, reflectedColor * vec3(.82, .93, 1.), reflectionWeight);
        }
        #include <opaque_fragment>`);
  };
  water.material.customProgramCacheKey = () => `${cacheKey.call(water.material)}-harbor-planar-v1`;
  water.material.needsUpdate = true;
  const viewport = new THREE.Vector4(), scissor = new THREE.Vector4(), clearColor = new THREE.Color();
  return {
    update(renderer, scene, camera, width, height) {
      enabled.value = Math.min(width, height) >= 192 && camera.getWorldPosition(new THREE.Vector3()).y > water.position.y ? 1 : 0;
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
      } finally {
        renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = shadowAuto; renderer.setRenderTarget(target);
        water.visible = visible; scene.background = background; renderer.setClearColor(clearColor, clearAlpha);
        renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
      }
      return true;
    },
    dispose() { probe.geometry.dispose(); probe.dispose(); },
  };
}
