import * as THREE from 'three';

export function maritimeSky(sunPosition, fillPosition) {
  const width = 256, height = 128, pixels = new Float32Array(width * height * 4);
  const zenith = new THREE.Color('#2d5f90'), midSky = new THREE.Color('#7eb2cf'), horizon = new THREE.Color('#e0ebe9');
  const warmHaze = new THREE.Color('#f7e6ce'), ocean = new THREE.Color('#16384e'), coastalBounce = new THREE.Color('#4a6167');
  const sunTint = new THREE.Color('#fff2dc'), coolFill = new THREE.Color('#8bc4e8');
  const sunDir = sunPosition.clone().normalize(), fillDir = fillPosition.clone().normalize();
  const color = new THREE.Color();
  for (let y = 0; y < height; y++) {
    // Three's equirectUv maps -Y to v=0 and +Y to v=1; DataTexture uploads row zero at v=0.
    const latitude = Math.PI * ((y + .5) / height - .5);
    const dy = Math.sin(latitude), horizontal = Math.cos(latitude);
    for (let x = 0; x < width; x++) {
      const az = ((x + .5) / width - .5) * Math.PI * 2;
      const dx = horizontal * Math.cos(az), dz = horizontal * Math.sin(az);
      const sunDot = Math.max(0, dx * sunDir.x + dy * sunDir.y + dz * sunDir.z);
      const fillDot = Math.max(0, dx * fillDir.x + dy * fillDir.y + dz * fillDir.z);
      if (dy >= 0) {
        color.copy(horizon).lerp(midSky, Math.pow(dy, .48)).lerp(zenith, Math.pow(dy, 1.35));
        const horizonGlow = Math.exp(-((dy / .26) ** 2)) * Math.pow(sunDot, 2.5);
        color.lerp(warmHaze, Math.min(.55, horizonGlow * .55));
      } else {
        color.copy(coastalBounce).lerp(ocean, Math.pow(-dy, .42));
      }
      const halo = 1.55 * Math.pow(sunDot, 10), core = 9 * Math.pow(sunDot, 220);
      const skyRim = .34 * Math.pow(fillDot, 3.5);
      const skyBand = dy > 0 ? .22 * Math.exp(-(((dy - .34) / .24) ** 2)) : 0;
      const index = (y * width + x) * 4;
      pixels[index] = color.r + sunTint.r * (halo + core) + coolFill.r * (skyRim + skyBand);
      pixels[index + 1] = color.g + sunTint.g * (halo + core) + coolFill.g * (skyRim + skyBand);
      pixels[index + 2] = color.b + sunTint.b * (halo + core) + coolFill.b * (skyRim + skyBand);
      pixels[index + 3] = 1;
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping; texture.needsUpdate = true;
  return texture;
}

export function studioEnvironment(renderer, sun = new THREE.Vector3(-50, 38, -35), fill = new THREE.Vector3(45, 22, 42)) {
  const texture = maritimeSky(sun, fill), generator = new THREE.PMREMGenerator(renderer);
  try { return generator.fromEquirectangular(texture); }
  finally { texture.dispose(); generator.dispose(); }
}
