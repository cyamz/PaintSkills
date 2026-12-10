import { layoutRouter } from "./router.mjs";
import { layoutPipeline } from "./pipeline.mjs";
import { layoutFilter } from "./filter.mjs";
import { layoutLoop } from "./loop.mjs";

export function computeLayout(flow) {
  const topology = flow?.topology || "router";
  switch (topology) {
    case "pipeline":
      return layoutPipeline(flow);
    case "filter":
      return layoutFilter(flow);
    case "loop":
      return layoutLoop(flow);
    case "router":
    default:
      return layoutRouter(flow);
  }
}
