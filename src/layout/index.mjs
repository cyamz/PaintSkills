import { CANVAS_W, placeEdgeLabels } from "./utils.mjs";
import { layoutRouter } from "./router.mjs";
import { layoutPipeline } from "./pipeline.mjs";
import { layoutFilter } from "./filter.mjs";
import { layoutLoop } from "./loop.mjs";

export function computeLayout(flow) {
  const topology = flow?.topology || "router";
  let layout;
  switch (topology) {
    case "pipeline":
      layout = layoutPipeline(flow);
      break;
    case "filter":
      layout = layoutFilter(flow);
      break;
    case "loop":
      layout = layoutLoop(flow);
      break;
    case "router":
    default:
      layout = layoutRouter(flow);
      break;
  }

  // Shift edge labels out of node boxes (same pass for every topology). The drawable
  // width comes from the layout's own viewBox: loop draws on a wider canvas than CANVAS_W.
  const vb = String(layout.viewBox || "").trim().split(/\s+/).map(Number);
  const canvasW = Number.isFinite(vb[2]) && vb[2] > 0 ? vb[2] : CANVAS_W;
  const { edges, collisions } = placeEdgeLabels(layout.edges, layout.nodes, canvasW);
  return { ...layout, edges, labelCollisions: collisions };
}
