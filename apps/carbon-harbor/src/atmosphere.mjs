export const ATMOSPHERE_CLOUDS_VERSION = 'edge-clouds-v2';

const VERTEX = `
varying vec3 cloudWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.);
  cloudWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragment = noiseGLSL => `
uniform float cloudTime;
uniform vec2 cloudViewport;
uniform float cloudOpacity;
varying vec3 cloudWorld;
${noiseGLSL}
float cloudDensity(vec2 p) {
  float value = 0., amp = .5;
  mat2 turn = mat2(.8, -.6, .6, .8);
  for (int i = 0; i < 5; i++) {
    value += amp * surfaceNoise(p);
    p = turn * p * 2.07 + vec2(3.1, 1.7); amp *= .5;
  }
  return value;
}
void main() {
  vec2 drift = vec2(.0045, .0018) * cloudTime;
  vec2 cloudP = cloudWorld.xz * .085 + drift;
  float cloudField = cloudDensity(cloudP);
  float cloudSun = cloudDensity(cloudP + vec2(-.07, -.05));
  float cloudWisp = surfaceNoise(cloudP * 3.4 - drift * 1.3);
  float cloudCover = smoothstep(.47, .76, cloudField + (cloudWisp - .5) * .08);
  vec2 cloudScreen = gl_FragCoord.xy / cloudViewport;
  float cloudEdge = min(min(cloudScreen.x, 1. - cloudScreen.x), min(cloudScreen.y, 1. - cloudScreen.y));
  // Clouds frame the atlas edges only; the working centre and nearby ports stay clear.
  float cloudMask = 1. - smoothstep(.015, .15, cloudEdge);
  cloudMask *= smoothstep(14., 36., distance(cloudWorld, cameraPosition));
  float cloudLit = clamp(.52 + (cloudField - cloudSun) * 2.6 + smoothstep(.52, .88, cloudField) * .35, 0., 1.);
  vec3 cloudColor = mix(vec3(.52, .63, .74), vec3(.99, .97, .94), cloudLit);
  gl_FragColor = vec4(cloudColor, cloudCover * cloudCover * .35 * cloudMask * cloudOpacity + cloudCover * .65 * cloudMask * cloudOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Illustrative edge clouds above the regional atlas: one transparent plane, no depth
 * writes, no picking and no shadows. The caller owns and advances time.value.
 */
export function atmosphereClouds(THREE, noiseGLSL, { time, height = 3.4, opacity = .7 } = {}) {
  if (typeof THREE?.ShaderMaterial !== 'function') throw new TypeError('atmosphereClouds requires THREE.ShaderMaterial.');
  if (typeof noiseGLSL !== 'string' || !/\bfloat\s+surfaceNoise\s*\(\s*vec2\s+\w+\s*\)\s*\{/.test(noiseGLSL)) {
    throw new TypeError('atmosphereClouds noiseGLSL must define float surfaceNoise(vec2).');
  }
  if (!time || !Number.isFinite(time.value)) throw new TypeError('atmosphereClouds requires a caller-owned { value } time uniform.');
  if (!Number.isFinite(height) || !Number.isFinite(opacity) || opacity < 0 || opacity > 1) throw new RangeError('Invalid cloud height or opacity');
  const geometry = new THREE.PlaneGeometry(420, 300); geometry.rotateX(-Math.PI / 2);
  const viewport = new THREE.Vector2(1, 1);
  const material = new THREE.ShaderMaterial({
    name: 'atmosphere-clouds', vertexShader: VERTEX, fragmentShader: fragment(noiseGLSL),
    uniforms: { cloudTime: time, cloudViewport: { value: viewport }, cloudOpacity: { value: opacity } },
    transparent: true, depthWrite: false, fog: false, toneMapped: true
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = height; mesh.renderOrder = 10; mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.raycast = () => {};
  mesh.onBeforeRender = renderer => renderer.getDrawingBufferSize(viewport);
  mesh.userData.atmosphere = ATMOSPHERE_CLOUDS_VERSION;
  return mesh;
}
