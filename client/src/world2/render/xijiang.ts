import { liedeAxisX, liedeHalfSpanWidth } from "./liedeDeck";
import reaches from "../data/bridgeReaches.json";
import { ringContains } from "./shoreGeometry";

// ENU metres. The full-city tiles lack the Xijiang multipolygon here.
// Approximate banks, inset from the two riverside paths and Century Avenue.
export const xijiangReach: [number, number][] = [
  [-152300,-55415],[-151800,-55442],[-151550,-55419],[-151390,-55425],
  [-150970,-55474],[-150380,-55544],[-150280,-55557],
  [-150280,-54225],[-150720,-54117],[-151180,-54075],[-151460,-54064],
  [-151850,-54139],[-152300,-54252],[-152300,-55415],
];
export function inXijiang(x: number,z: number) {
  return x >= -152300 && x <= -150280 && z >= -55557 && z <= -54064 && ringContains(xijiangReach,x,z);
}

// Centre of the pair of road axes, not the centre of either carriageway.
export const yuejiang = { x: -151345.4, z: -54830, yaw: Math.atan2(49.07,689.30) };
export const yuejiangWays = new Set(["r529110328","r529110339","r1075168068","r1205711859",
  "r1023911661","r1023911662","r529110326","r529110329"]);

export const chongxiPad: [number,number][] = [[-151526,-55496],[-151509,-55496],[-151509,-55479],[-151526,-55479]];

// Restore a save on the river span to its deck instead of the nearest bank.
export function yuejiangDeckAt(x:number,z:number) {
  if (!inXijiang(x,z)) return undefined;
  const axes = [
    [[-151283.17,-54106.08],[-151299.52,-54292.87],[-151348.59,-54982.17],[-151355.85,-55084.3],[-151387.91,-55620.38]],
    [[-151312.43,-54248.3],[-151363.84,-54980.79],[-151370.31,-55072.83],[-151396.28,-55620.75]],
  ] as const;
  for (const line of axes) for (let i=1;i<line.length;i++) {
    const [a,b]=line[i-1]!, [c,d]=line[i]!;
    if (z<=b && z>=d && Math.abs(x-a-(z-b)*(c-a)/(d-b)) < 5.4) return 10.15;
  }
  return undefined;
}

// Coast snapping must not move a saved driver from the middle of a bridge to land.
// Leave approaches to the streamed grade and ramp solver.
export function crossingDeckAt(x: number, z: number) {
  if (z >= -62965 && z <= -62510 && Math.abs(x - liedeAxisX(z)) <= liedeHalfSpanWidth) return 5.3;
  const yuejiangY = yuejiangDeckAt(x, z);
  if (yuejiangY !== undefined) return yuejiangY;
  for (const {bounds, points, y, radius} of reaches.decks) {
    if (x < bounds[0]! - radius || z < bounds[1]! - radius ||
        x > bounds[2]! + radius || z > bounds[3]! + radius) continue;
    const ends = [points[0]!, points[points.length - 1]!];
    if (ends.some(p => Math.hypot(x - p[0]!, z - p[1]!) < 65)) continue;
    for (let i = 1; i < points.length; i++) {
      const a = points[i-1]!, b = points[i]!;
      const dx = b[0]! - a[0]!, dz = b[1]! - a[1]!;
      const u = x - a[0]!, v = z - a[1]!;
      const t = Math.max(0, Math.min(1, (u*dx + v*dz) / (dx*dx + dz*dz || 1)));
      if ((u-t*dx)**2 + (v-t*dz)**2 <= radius**2) return y;
    }
  }
  return undefined;
}
