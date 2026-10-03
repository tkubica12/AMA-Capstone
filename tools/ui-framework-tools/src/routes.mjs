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
