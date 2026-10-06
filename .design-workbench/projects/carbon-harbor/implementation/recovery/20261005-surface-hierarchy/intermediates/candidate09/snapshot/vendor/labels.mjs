export function placeBadge(anchors, size, obstacles, viewport, maxLeaderLength = 96) {
  const overlaps = (a, b) => a.left < b.right + 6 && a.right > b.left - 6 && a.top < b.bottom + 6 && a.bottom > b.top - 6;
  for (const anchor of anchors) {
    for (const gap of [18, 42, 72]) {
      const candidates = [
        [anchor.x - size.width / 2, anchor.y - size.height - gap],
        [anchor.x - size.width / 2, anchor.y + gap],
        [anchor.x + gap, anchor.y - size.height / 2],
        [anchor.x - size.width - gap, anchor.y - size.height / 2],
      ];
      for (const [left, top] of candidates) {
        const rect = { left, top, right: left + size.width, bottom: top + size.height };
        if (left < 12 || top < 12 || rect.right > viewport.width - 12 || rect.bottom > viewport.height - 12 || obstacles.some(other => overlaps(rect, other))) continue;
        const end = { x: Math.max(left, Math.min(rect.right, anchor.x)), y: Math.max(top, Math.min(rect.bottom, anchor.y)) };
        const length = Math.hypot(end.x - anchor.x, end.y - anchor.y);
        if (length <= maxLeaderLength) return { ...rect, anchor, end, length };
      }
    }
  }
  return null;
}
