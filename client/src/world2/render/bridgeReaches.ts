import data from "../data/bridgeReaches.json";
import type { SliceGreenArea } from "../cityData";
import { ringContains } from "./shoreGeometry";

function ring(points: number[][]): [number, number][] {
  return points.map(p => [p[0]!, p[1]!]);
}

export const riverCells = new Map<string, SliceGreenArea[]>(
  Object.entries(data.water).map(([key, areas]) => [key, areas.map(area => ({
    ...area, footprint: ring(area.footprint), holes: area.holes.map(ring),
  }))]),
);

export const outsideReaches = new Map(Object.entries(data.outside).map(
  ([key, runs]) => [key, runs.map(ring)],
));

export function insideReach(x: number, z: number) {
  const cell = riverCells.get(Math.floor(x / 2000) + "," + Math.floor(z / 2000));
  return cell?.some(area => ringContains(area.footprint, x, z) &&
    !area.holes?.some(hole => ringContains(hole, x, z))) ?? false;
}
