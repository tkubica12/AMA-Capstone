// Shared dressing for ambient animals placed in a diorama (atlas and port previews): a soft character fill,
// an ordered-dither fade on opaque materials (no see-through limbs, no program switch) and a contact shadow.

// Constant indirect fill for ambient animals, in linear albedo units (keeps shaded sides readable).
export const ANIMAL_FILL = .2;
// Coat tints applied in the dioramas: a caramel dromedary stays readable against pale desert sand.
export const ANIMAL_TINT = Object.freeze({ dromedary: '#b3a08f' });

/** Patches an animal's materials once; returns its materials and the shared fade uniform (1 = opaque). */
export function dressAnimal(animal, speciesId) {
  const materials = new Set();
  animal.traverse(object => { if (object.material) for (const item of [object.material].flat()) materials.add(item); });
  const fade = { value: 1 };
  for (const material of materials) {
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      compile?.call(material, shader, renderer);
      shader.uniforms.animalFade = fade;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float animalFade;
float animalDither(vec2 p) { return fract(52.9829189 * fract(dot(floor(p), vec2(.06711056, .00583715)))); }`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (animalFade < .999 && animalDither(gl_FragCoord.xy) >= animalFade) discard;')
        .replace('#include <aomap_fragment>',
          `reflectedLight.indirectDiffuse += diffuseColor.rgb * ${ANIMAL_FILL.toFixed(3)};\n#include <aomap_fragment>`);
    };
    material.customProgramCacheKey = () => `${key.call(material)}|${compile?.toString() ?? ''}|animal-fill-dither`;
    if (ANIMAL_TINT[speciesId] && material.userData.furUniforms) material.color.set(ANIMAL_TINT[speciesId]);
  }
  return { materials: [...materials], fade };
}

/** A soft radial alpha texture for animal contact shadows (one per renderer owner). */
export function contactShadowTexture(THREE) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d'), gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, '#fff'); gradient.addColorStop(.45, '#bbb'); gradient.addColorStop(1, '#000');
  context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** The flat contact shadow under an animal (hidden until placed). */
export function contactShadow(THREE, texture) {
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    color: '#1b1a16', alphaMap: texture, transparent: true, opacity: .42, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  blob.name = 'animal-contact-shadow'; blob.renderOrder = 1; blob.visible = false;
  return blob;
}
