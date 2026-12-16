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

// ---- Edge label placement (labels must never sit on top of a node box) ----

// Approximate rendered width of an edge label drawn at font-size="10":
// CJK / fullwidth code points are ~10px wide, everything else ~5.7px, plus 3px padding each side.
export function textWidth10(text) {
  let units = 0;
  for (const ch of String(text ?? "")) {
    units += ch.codePointAt(0) > 0x2e7f ? 10 : 5.7;
  }
  return units + 6;
}

// Bounding box a label would occupy when drawn at the edge's current (labelX, labelY) anchor.
// The anchor is the text baseline; the box starts 10px above it and is 12px tall.
export function labelBox(edge) {
  if (!edge || !edge.label || !Number.isFinite(edge.labelX)) return null;
  const w = textWidth10(edge.label);
  return { x: edge.labelX - w / 2, y: edge.labelY - 10, w, h: 12 };
}

// Open-interval overlap: boxes that only share an edge do not count as overlapping.
function boxesOverlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Move labels that would be drawn over a node box (or off the canvas, or over an
// already-placed label) to the first candidate anchor that is clear. Never touches `d`:
// the guide cat walks the line, so the curve itself must stay exactly where it was.
// Returns { edges, collisions }: a new edges array (input untouched; label-free edges are
// returned as-is) and the ids of labels that stayed on a node even after every candidate.
// `canvasW` is the drawable width; the loop topology draws on a wider canvas than CANVAS_W.
export function placeEdgeLabels(edges, nodes, canvasW = CANVAS_W) {
  const canvasH = CANVAS_H;
  const nodeById = new Map((nodes || []).map((n) => [n.id, n]));
  const obstacles = (nodes || [])
    .filter((n) => [n.x, n.y, n.w, n.h].every(Number.isFinite))
    .map((n) => ({ x: n.x - 3, y: n.y - 3, w: n.w + 6, h: n.h + 6 }));
  const placed = [];
  const collisions = [];

  const out = (edges || []).map((edge) => {
    const box = labelBox(edge);
    if (!box) return edge;
    const from = nodeById.get(edge.from);
    const to = nodeById.get(edge.to);
    if (!from || !to) return edge;

    const half = box.w / 2;
    const anchorBox = (x, y) => ({ x: x - half, y: y - 10, w: box.w, h: 12 });
    const usable = (candidate) =>
      candidate.x >= 0 &&
      candidate.y >= 0 &&
      candidate.x + candidate.w <= canvasW &&
      candidate.y + candidate.h <= canvasH &&
      !obstacles.some((o) => boxesOverlap(candidate, o)) &&
      !placed.some((p) => boxesOverlap(candidate, p));

    const lx = edge.labelX;
    const ly = edge.labelY;
    const candidates = [
      [lx, Math.min(from.y, to.y) - 5],
      [lx, Math.max(from.y + from.h, to.y + to.h) + 13],
      [from.x + from.w + 3 + half, to.y - 5],
      [from.x + from.w + 3 + half, to.y + to.h + 13],
      [to.x - 3 - half, from.y - 5],
      [to.x - 3 - half, from.y + from.h + 13],
      [lx, ly - 14],
      [lx, ly + 14],
      [lx, ly - 28],
      [lx, ly + 28],
    ];

    let chosen = null;
    if (usable(box)) {
      chosen = [lx, ly];
    } else {
      for (const candidate of candidates) {
        if (usable(anchorBox(candidate[0], candidate[1]))) {
          chosen = candidate;
          break;
        }
      }
    }

    // Even an unmovable label occupies the space it sits in: later labels must avoid it too.
    placed.push(chosen ? anchorBox(chosen[0], chosen[1]) : box);
    if (!chosen) {
      collisions.push(edge.id);
      return edge;
    }
    if (chosen[0] === lx && chosen[1] === ly) return edge;
    return { ...edge, labelX: chosen[0], labelY: chosen[1] };
  });

  return { edges: out, collisions };
}
