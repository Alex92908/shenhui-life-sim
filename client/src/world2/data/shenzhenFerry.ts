// Gold Coast Pier and Nan'ao Shuangyong Pier are mapped OSM ferry terminals.
// The sea waypoints are game routing checked against the mapped coast,
// rather than navigation coordinates published by the operator.
export const SHENZHEN_FERRY_DOCKS = [
  { name: "盐田金色海岸码头", x: 33172.9, z: -4239.6, berth: [33203, -4238.2] as [number, number] },
  { name: "南澳双拥码头", x: 54831, z: 1639, berth: [54814, 1562] as [number, number] },
] as const;

const WATER_ROUTE: readonly [number, number][] = [
  SHENZHEN_FERRY_DOCKS[0].berth, [35700, -2400], [50850, -300], SHENZHEN_FERRY_DOCKS[1].berth,
];

export const SHENZHEN_FERRY_FARE = 38;

export function shenzhenFerryRoute(from: 0 | 1) {
  return from === 0 ? [...WATER_ROUTE] : [...WATER_ROUTE].reverse();
}

export function nearestShenzhenFerryDock(x: number, z: number) {
  const [west, east] = SHENZHEN_FERRY_DOCKS;
  return Math.hypot(x - west.x, z - west.z) <= Math.hypot(x - east.x, z - east.z) ? 0 as const : 1 as const;
}
