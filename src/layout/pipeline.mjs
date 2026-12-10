import { CANVAS_W, CANVAS_H, buildBezierEdge } from "./utils.mjs";

export function layoutPipeline(flow) {
  const nodes = [...(flow.nodes || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.lane ?? 0) - (b.lane ?? 0));
  const edges = flow.edges || [];
  const colValues = [...new Set(nodes.map((n) => n.order ?? 0))].sort((a, b) => a - b);
  const numCols = Math.max(1, colValues.length);

  const padX = 22;
  const colGap = 32;
  const nodeW = Math.min(156, Math.max(116, Math.floor((CANVAS_W - padX * 2 - colGap * (numCols - 1)) / numCols)));
  const totalW = nodeW * numCols + colGap * (numCols - 1);
  const startX = Math.round((CANVAS_W - totalW) / 2);
  const nodeH = 78;

  const positioned = [];
  const nodeMap = new Map();

  colValues.forEach((col, cIdx) => {
    const group = nodes.filter((n) => (n.order ?? 0) === col);
    const x = startX + cIdx * (nodeW + colGap);
    group.forEach((node, rIdx) => {
      const y = group.length === 1
        ? Math.round((CANVAS_H - nodeH) / 2 - 14)
        : Math.round(70 + rIdx * 116);
      const box = { ...node, x, y, w: nodeW, h: nodeH, cx: Math.round(x + nodeW / 2), cy: Math.round(y + nodeH / 2) };
      positioned.push(box);
      nodeMap.set(node.id, box);
    });
  });

  const routedEdges = edges.map((e) => buildBezierEdge(e, nodeMap)).filter(Boolean);
  const entry = positioned[0] || { cx: 90, y: 150, h: 78 };
  const rejectShield = { x: Math.min(entry.cx + 120, CANVAS_W - 180), y: CANVAS_H - 72, w: 164, h: 52 };
  const rejectEdge = {
    id: "__reject__",
    d: `M ${entry.cx} ${entry.y + entry.h} C ${entry.cx} ${rejectShield.y + 8}, ${rejectShield.x - 36} ${rejectShield.y + 26}, ${rejectShield.x} ${rejectShield.y + 26}`,
    shield: rejectShield,
  };

  return { viewBox: `0 0 ${CANVAS_W} ${CANVAS_H}`, topology: "pipeline", nodes: positioned, edges: routedEdges, rejectEdge };
}
