const edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

export function refineTriangulation(points, indices, height, maximumEdge = 1.2, maximumError = .018, maximumVertices = 500000) {
  const vertices = points.map(point => [...point]), heights = vertices.map(height);
  const triangles = new Map(), edges = new Map(), samples = new Map(), heap = [];
  let nextTriangle = 0;
  const enqueue = edge => {
    heap.push(edge); let index = heap.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (heap[parent].priority >= edge.priority) break;
      heap[index] = heap[parent]; index = parent;
    }
    heap[index] = edge;
  };
  const dequeue = () => {
    const first = heap[0], last = heap.pop();
    if (heap.length) {
      let index = 0;
      while (index * 2 + 1 < heap.length) {
        let child = index * 2 + 1;
        if (child + 1 < heap.length && heap[child + 1].priority > heap[child].priority) child++;
        if (heap[child].priority <= last.priority) break;
        heap[index] = heap[child]; index = child;
      }
      heap[index] = last;
    }
    return first;
  };
  const addTriangle = triangle => {
    const id = nextTriangle++; triangles.set(id, triangle);
    for (let side = 0; side < 3; side++) {
      const a = triangle[side], b = triangle[(side + 1) % 3], key = edgeKey(a, b);
      let edge = edges.get(key);
      if (!edge) {
        const p = vertices[a], q = vertices[b];
        let sample = samples.get(key);
        if (!sample) {
          const point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          sample = { point, height: height(point) }; samples.set(key, sample);
        }
        const length = Math.hypot(p[0] - q[0], p[1] - q[1]);
        edge = { a, b, key, incidents: new Set(), sample, priority: length,
          requiresRefinement: length > maximumEdge || Math.abs(sample.height - (heights[a] + heights[b]) / 2) > maximumError };
        edges.set(key, edge);
        if (edge.requiresRefinement) enqueue(edge);
      }
      edge.incidents.add(id);
      if (edge.incidents.size > 2) throw new Error('Terrain has a non-manifold edge');
    }
  };
  const removeTriangle = id => {
    const triangle = triangles.get(id); triangles.delete(id);
    for (let side = 0; side < 3; side++) {
      const key = edgeKey(triangle[side], triangle[(side + 1) % 3]), edge = edges.get(key);
      edge.incidents.delete(id); if (!edge.incidents.size) edges.delete(key);
    }
  };
  for (let index = 0; index < indices.length; index += 3) addTriangle(Array.from(indices.slice(index, index + 3)));
  while (heap.length) {
    let edge = dequeue();
    if (edges.get(edge.key) !== edge) continue;
    const requested = edge;
    // Bisect the longest incident edge first; error-first splits can cycle through slivers.
    for (;;) {
      let longest = edge;
      for (const id of edge.incidents) {
        const triangle = triangles.get(id);
        for (let side = 0; side < 3; side++) {
          const candidate = edges.get(edgeKey(triangle[side], triangle[(side + 1) % 3]));
          if (candidate.priority > longest.priority + 1e-9) longest = candidate;
        }
      }
      if (longest === edge) break;
      edge = longest;
    }
    if (edge !== requested) enqueue(requested);
    const incidentTriangles = [...edge.incidents].map(id => ({ id, triangle: triangles.get(id) }));
    const midpoint = vertices.length; vertices.push(edge.sample.point); heights.push(edge.sample.height);
    for (const { id } of incidentTriangles) removeTriangle(id);
    for (const { triangle } of incidentTriangles) {
      const side = triangle.findIndex((a, index) => edgeKey(a, triangle[(index + 1) % 3]) === edge.key);
      const a = triangle[side], b = triangle[(side + 1) % 3], c = triangle[(side + 2) % 3];
      addTriangle([a, midpoint, c]); addTriangle([midpoint, b, c]);
    }
    if (vertices.length > maximumVertices || triangles.size > 1000000) throw new Error(`Terrain refinement exceeds the bounded geometry budget: ${JSON.stringify({
      edge: [vertices[edge.a], vertices[edge.b]], heights: [heights[edge.a], heights[edge.b]], midpoint: edge.sample, priority: edge.priority, triangles: triangles.size,
    })}`);
  }
  const refinedIndices = [...triangles.values()].flat();
  return { vertices, heights, indices: refinedIndices, boundaries: boundaryEdges(refinedIndices) };
}

export function boundaryEdges(indices) {
  const edges = new Map();
  for (let index = 0; index < indices.length; index += 3) for (let side = 0; side < 3; side++) {
    const a = indices[index + side], b = indices[index + (side + 1) % 3], key = edgeKey(a, b), edge = edges.get(key);
    if (edge) edge.count++;
    else edges.set(key, { a, b, count: 1 });
  }
  if ([...edges.values()].some(edge => edge.count > 2)) throw new Error('Terrain has a non-manifold edge');
  return [...edges.values()].filter(edge => edge.count === 1).map(edge => [edge.a, edge.b]);
}
