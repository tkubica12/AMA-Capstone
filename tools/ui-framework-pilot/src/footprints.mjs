export const TREE_SITES = [[-12,1],[-12,4],[-12,8],[-5,7],[-5,-1],[-12,-8],[-11,-4],[-6,-9],[-4,-8],[5,-8],[11,-8],[12,-3],[12,2],[12,5],[10,8],[5,8],[5,4],[5,0]];
export const TREE_CLEARANCE = .18;

export function circleBoxClearance({ x, z, radius }, { minX, maxX, minZ, maxZ }) {
  const dx = Math.max(minX - x, 0, x - maxX), dz = Math.max(minZ - z, 0, z - maxZ);
  return Math.hypot(dx, dz) - radius;
}

export function placeTrees(buildings, landmarks) {
  const placed = [];
  for (const [index, site] of TREE_SITES.entries()) {
    const radius = index % 4 ? .36 : .5;
    const candidates = [{ x: site[0], z: site[1], radius }];
    for (let distance = .25; distance <= 2; distance += .25) {
      for (let angle = 0; angle < 16; angle++) candidates.push({
        x: site[0] + Math.cos(angle * Math.PI / 8) * distance,
        z: site[1] + Math.sin(angle * Math.PI / 8) * distance, radius,
      });
    }
    const tree = candidates.find(candidate =>
      Math.abs(candidate.x) + radius <= 13.5 && Math.abs(candidate.z) + radius <= 9.5 &&
      (Math.abs(candidate.x) - radius >= 3.4 || candidate.z + radius <= -7.4) &&
      buildings.every(building => circleBoxClearance(candidate, building) >= TREE_CLEARANCE) &&
      landmarks.every(item => Math.hypot(candidate.x - item.x, candidate.z - item.z) >= radius + item.radius + TREE_CLEARANCE) &&
      placed.every(other => Math.hypot(candidate.x - other.x, candidate.z - other.z) >= radius + other.radius + TREE_CLEARANCE));
    if (!tree) throw new Error(`No collision-free tree placement within two units of ${site}`);
    placed.push({ ...tree, original: [...site] });
  }
  return placed;
}
