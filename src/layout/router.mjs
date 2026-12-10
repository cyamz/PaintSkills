import { CANVAS_W, CANVAS_H, buildBezierEdge } from "./utils.mjs";

export function layoutRouter(flow) {
  const nodes = flow.nodes || [];
  const edges = flow.edges || [];

  // Group nodes by discrete order column
  const colValues = [...new Set(nodes.map((n) => n.order ?? 0))].sort((a, b) => a - b);
  const numCols = Math.max(1, colValues.length);
  const padX = 20;
  const usableW = CANVAS_W - padX * 2;
  const colGap = numCols > 1 ? 36 : 0;
  const nodeW = Math.min(148, Math.max(118, Math.floor((usableW - colGap * (numCols - 1)) / numCols)));
  const totalGridW = nodeW * numCols + colGap * (numCols - 1);
  const startX = Math.round((CANVAS_W - totalGridW) / 2);

  const nodeH = 74;
  const positioned = [];
  const nodeMap = new Map();

  colValues.forEach((orderVal, colIdx) => {
    const group = nodes
      .filter((n) => (n.order ?? 0) === orderVal)
      .sort((a, b) => (a.lane ?? 0) - (b.lane ?? 0));

    const x = startX + colIdx * (nodeW + colGap);
    const count = group.length;
    const topMargin = 48;
    const bottomMargin = 38;
    const usableH = CANVAS_H - topMargin - bottomMargin;

    group.forEach((node, rowIdx) => {
      let y;
      if (count === 1) {
        y = Math.round((CANVAS_H - nodeH) / 2);
      } else {
        const span = Math.max(0, usableH - nodeH);
        y = Math.round(topMargin + (span * rowIdx) / (count - 1));
      }
      const box = {
        ...node,
        x,
        y,
        w: nodeW,
        h: nodeH,
        cx: Math.round(x + nodeW / 2),
        cy: Math.round(y + nodeH / 2),
      };
      positioned.push(box);
      nodeMap.set(node.id, box);
    });
  });

  const routedEdges = edges
    .map((e) => buildBezierEdge(e, nodeMap))
    .filter(Boolean);

  // Compute deterministic reject edge from the first entry node for "miss" scenarios
  const entry = positioned[0] || { cx: 85, y: 165, h: 74 };
  const rejectShield = { x: Math.min(entry.cx + 125, CANVAS_W - 180), y: CANVAS_H - 74, w: 164, h: 52 };
  const rejectEdge = {
    id: "__reject__",
    d: `M ${entry.cx} ${entry.y + entry.h} C ${entry.cx} ${rejectShield.y + 10}, ${rejectShield.x - 36} ${rejectShield.y + 26}, ${rejectShield.x} ${rejectShield.y + 26}`,
    shield: rejectShield,
  };

  return {
    viewBox: `0 0 ${CANVAS_W} ${CANVAS_H}`,
    topology: "router",
    nodes: positioned,
    edges: routedEdges,
    rejectEdge,
  };
}
