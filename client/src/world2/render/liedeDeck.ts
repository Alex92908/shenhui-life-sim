// Shared ENU axis of the shell pylon and its suspended edge beams.
// Two three-lane strips and two promenades occupy the 38 m cross section.
export const liedeAxisX = (z: number) => -64052 + (z + 62849) * Math.tan(0.036);
export const liedeHalfSpanWidth = 19;
const bands = new Map<number, readonly [number, number]>([
  [233809684, [-11, 0]], [440897019, [0, 11]],
  [455095997, [-liedeHalfSpanWidth, -11]], [455095998, [11, liedeHalfSpanWidth]],
] as const);

export const isLiedeSpan = (osmId: number) => bands.has(osmId);

export function alignLiedeDeck(osmId: number, points: [number, number][], widths: number[]) {
  const band = bands.get(osmId);
  if (!band) return;
  const [left, right] = band;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, z] = points[i]!;
    // Retain mapped approach junctions and blend back to their original widths.
    const t = Math.min(1, (z + 63000) / 32, (-62470 - z) / 36);
    if (t <= 0) continue;
    const blend = t * t * (3 - 2 * t);
    points[i] = [x + (liedeAxisX(z) + (left + right) / 2 - x) * blend, z];
    widths[i] = widths[i]! + ((right - left) * Math.cos(0.036) - widths[i]!) * blend;
  }
}
