import { prepareElevatedRoadPlan, type ElevatedRoadPlanRequest, type ElevatedRoadPlanResponse } from "./elevatedRoads";

self.onmessage = ({ data }: MessageEvent<ElevatedRoadPlanRequest>) => {
  const start = performance.now();
  let plan: ElevatedRoadPlanResponse["plan"] = null;
  try {
    plan = prepareElevatedRoadPlan(data.roads);
  } catch {
    // Tell the renderer to retain its existing spans and use the fallback.
  }
  self.postMessage({ revision: data.revision, plan, computeMs: performance.now() - start } satisfies ElevatedRoadPlanResponse);
};
