export const CANVAS_W = 760;
export const CANVAS_H = 400;

export function buildBezierEdge(edge, nodeMap) {
  const from = nodeMap.get(edge.from);
  const to = nodeMap.get(edge.to);
  if (!from || !to) return null;

  // Self-loop above the node (e.g. bounded batch-fix re-verify)
  if (edge.from === edge.to) {
    const x1 = from.x + from.w * 0.78;
    const x2 = from.x + from.w * 0.22;
    const yTop = from.y;
    const arcY = Math.max(12, yTop - 44);
    return {
      ...edge,
      d: `M ${x1} ${yTop} C ${x1} ${arcY}, ${x2} ${arcY}, ${x2} ${yTop}`,
      labelX: from.cx,
      labelY: Math.max(16, arcY + 4),
    };
  }

  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;

  // Backward edge in pipeline/loop -> bottom return arc to avoid overlaps
  if (dx < -10) {
    const x1 = from.cx;
    const y1 = from.y + from.h;
    const x2 = to.cx;
    const y2 = to.y + to.h;
    const dropY = Math.min(CANVAS_H - 18, Math.max(y1, y2) + 52);
    return {
      ...edge,
      d: `M ${x1} ${y1} C ${x1} ${dropY}, ${x2} ${dropY}, ${x2} ${y2}`,
      labelX: (x1 + x2) / 2,
      labelY: dropY - 6,
    };
  }

  // Same-column vertical link (top -> bottom or bottom -> top)
  if (Math.abs(dx) < 24) {
    if (dy > 0) {
      const y1 = from.y + from.h;
      const y2 = to.y;
      // If skipping over an intermediate node in same column, curve neatly on the right side
      if (dy > from.h + 80) {
        const rx = from.x + from.w;
        const pad = 34;
        return {
          ...edge,
          d: `M ${rx} ${from.cy} C ${rx + pad} ${from.cy}, ${rx + pad} ${to.cy}, ${rx} ${to.cy}`,
          labelX: rx + pad + 6,
          labelY: (from.cy + to.cy) / 2,
        };
      }
      const midY = (y1 + y2) / 2;
      return {
        ...edge,
        d: `M ${from.cx} ${y1} C ${from.cx} ${midY}, ${to.cx} ${midY}, ${to.cx} ${y2}`,
        labelX: from.cx + 8,
        labelY: midY,
      };
    } else {
      const y1 = from.y;
      const y2 = to.y + to.h;
      const midY = (y1 + y2) / 2;
      return {
        ...edge,
        d: `M ${from.cx} ${y1} C ${from.cx} ${midY}, ${to.cx} ${midY}, ${to.cx} ${y2}`,
        labelX: from.cx + 8,
        labelY: midY,
      };
    }
  }

  // Standard forward connection left -> right
  const x1 = from.x + from.w;
  const y1 = from.cy;
  const x2 = to.x;
  const y2 = to.cy;

  // Fan-out from top/bottom of a hub when target is strongly offset vertically
  if (Math.abs(dy) > 95 && x2 - x1 < 95) {
    const startY = dy < 0 ? from.y : from.y + from.h;
    return {
      ...edge,
      d: `M ${from.cx} ${startY} C ${from.cx} ${y2}, ${x2 - 28} ${y2}, ${x2} ${y2}`,
      labelX: (from.cx + x2) / 2,
      labelY: y2 - 8,
    };
  }

  const c1x = x1 + (x2 - x1) * 0.5;
  const c2x = x2 - (x2 - x1) * 0.5;
  return {
    ...edge,
    d: `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`,
    labelX: (x1 + x2) / 2,
    labelY: (y1 + y2) / 2 - 8,
  };
}
