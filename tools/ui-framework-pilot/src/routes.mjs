import * as THREE from 'three';
export function curveForRoute(route) {
  const points = route.points3 ? route.points3.map(point => new THREE.Vector3(...point))
    : route.points.map(([x, z]) => new THREE.Vector3(x, 2.4, z));
  if (route.kind !== 'road' || !route.points3) {
    const closed = points.length >= 4 && points[0].distanceToSquared(points.at(-1)) < 1e-12;
    return new THREE.CatmullRomCurve3(closed ? points.slice(0, -1) : points, closed);
  }
  const curve = new THREE.CurvePath();
  for (let i = 0; i < points.length - 1; i++) curve.add(new THREE.LineCurve3(points[i], points[i + 1]));
  return curve;
}

export function harborlightRouteClearances(data) {
  if (data.presentation !== 'midnight-model') throw new Error('Clearance guards are specific to the fixed Harborlight geometry profile');
  const dome = data.landmarks.find(landmark => landmark.type === 'dome');
  const roads = data.routes.filter(route => route.kind === 'road');
  const water = data.routes.filter(route => route.kind === 'water');
  if (!dome || !roads.length || !water.length) throw new Error('Dome, road and water routes are required for Harborlight clearance guards');
  // Fixed rendered profile: plinth radius 2.05, road half-width .37, marker ring radius .71 scaled by .32.
  const roadClearance = Math.min(...roads.flatMap(route => curveForRoute(route).getSpacedPoints(2048).map(point =>
    Math.hypot(point.x - dome.position[0], point.z - dome.position[1]) - 2.05 - .37)));
  const channelClearance = Math.min(...water.flatMap(route => curveForRoute(route).getSpacedPoints(2048).map(point =>
    Math.min(3.2 - Math.abs(point.x), point.z + 5.8, 8.2 - point.z) - .71 * .32)));
  return { roadClearance, channelClearance, sampledIntervalsPerRoute: 2048, scope: 'Dome plinth and a conservative entirely-water corridor; not general scene collision detection' };
}
