import { eased, relief } from './motion.mjs';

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
function hullPoints(rotation) {
  const outline = [[-.34, -.9], [.34, -.9], [.34, .58], [0, 1.25], [-.34, .58]];
  const points = [[0, 0]];
  for (let index = 0; index < outline.length; index++) {
    const a = outline[index], b = outline[(index + 1) % outline.length];
    for (let step = 0; step < 5; step++) points.push([a[0] + (b[0] - a[0]) * step / 5, a[1] + (b[1] - a[1]) * step / 5]);
  }
  return points.map(([x, z]) => [Math.cos(rotation) * x + Math.sin(rotation) * z, 1.88 - Math.sin(rotation) * x + Math.cos(rotation) * z]);
}
export function portPlacement(port, polygons) {
  for (const factor of [.65, .55, .45, .35, .25, .2, .15]) {
    for (let degrees = 0; degrees < 360; degrees += 15) {
      for (const boatDegrees of [0, 45, 90, 135]) {
        const placement = { scale: port.relativeModelScale * factor, rotation: degrees * Math.PI / 180, boatRotation: boatDegrees * Math.PI / 180 };
        const waterPoints = hullPoints(placement.boatRotation).map(point => portPoint(port, placement, point));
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
    const blend = eased(Math.max(0, Math.min(1, (distance - placement.scale * 2.5) / (placement.scale * 1.8))));
    height = Math.min(height, .035 + (height - .035) * blend);
  }
  return height;
}
