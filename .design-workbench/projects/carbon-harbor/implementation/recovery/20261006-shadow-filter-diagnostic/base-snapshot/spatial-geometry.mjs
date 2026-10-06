import { eased, relief } from './motion.mjs';
import { vesselFootprint, clearsQuays } from './vessel-contract.mjs';

function insideRing([x, y], ring) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const a = ring[index], b = ring[previous];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export function containsLand(polygons, point) {
  return polygons.some(polygon => insideRing(point, polygon[0]) && !polygon.slice(1).some(hole => insideRing(point, hole)));
}
export function portPoint(port, placement, [x, z]) {
  const cosine = Math.cos(placement.rotation), sine = Math.sin(placement.rotation);
  return [port.longitudeLatitude[0] + (cosine * x + sine * z) * placement.scale / 2,
    port.longitudeLatitude[1] - (-sine * x + cosine * z) * placement.scale / 2];
}
export function portPlacement(port, polygons) {
  for (const factor of [1, .85, .75, .65, .55, .45, .35, .25, .2, .15]) {
    for (let degrees = 0; degrees < 360; degrees += 15) {
      for (const boatDegrees of [90, 270, 45, 135]) {
        const placement = { scale: port.relativeModelScale * factor, rotation: degrees * Math.PI / 180, boatRotation: boatDegrees * Math.PI / 180, berth: [0, 2.08] };
        if (!clearsQuays(placement.boatRotation, placement.berth)) continue;
        const waterPoints = vesselFootprint(placement.boatRotation, placement.berth).map(point => portPoint(port, placement, point));
        if (waterPoints.some(point => containsLand(polygons, point))) continue;
        const landSideBuildings = [-1.35, -.74, -.13, .48, 1.09].filter(x => containsLand(polygons, portPoint(port, placement, [x, -.48]))).length;
        if (landSideBuildings < 3) continue;
        return { ...placement, portId: port.id, anchor: [...port.longitudeLatitude], waterPoints, landSideBuildings };
      }
    }
  }
  throw new Error(`No coastline-fitting representative berth exists for ${port.id}`);
}
export function portRelief(lon, lat, placements) {
  let height = relief(lon, lat);
  for (const placement of placements) {
    const distance = Math.hypot(2 * (lon - placement.anchor[0]), 2 * (lat - placement.anchor[1]));
    const apron = Math.max(1.1, placement.scale * 2.5), transition = Math.max(1.6, placement.scale * 1.8);
    const blend = eased(Math.max(0, Math.min(1, (distance - apron) / transition)));
    height = Math.min(height, .035 + (height - .035) * blend);
  }
  return height;
}
