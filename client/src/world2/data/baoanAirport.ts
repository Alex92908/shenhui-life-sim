import { latLonToEnu } from "../cityData";

const point = (lat: number, lon: number) => latLonToEnu(lat, lon, { lat: 22.54875, lon: 113.9515 });

// OSM ways 539432340, 156066354 and 1291861219 from the bundled Shenzhen extract.
export const BAOAN_RUNWAYS = [
  { ref: "15/33", width: 45, south: point(22.625581, 113.8181535), north: point(22.6529516, 113.8031515) },
  { ref: "16L/34R", width: 60, south: point(22.6238722, 113.80163), north: point(22.6544554, 113.7848691) },
  { ref: "16R/34L", width: 45, south: point(22.630055, 113.7922342), north: point(22.6590634, 113.7763366) },
];

// T3 entrance 15, node 6828853935.
const [terminalX, terminalZ] = point(22.624898, 113.8094638);
export const BAOAN_TERMINAL = { name: "深圳宝安国际机场 T3 航站楼", x: terminalX, z: terminalZ + 12 };

export type AirportRunway = { ref: string; width: number; south: [number, number]; north: [number, number] };
export type AirportSite = {
  name: string;
  door: [x: number, z: number, nx: number, nz: number, osmEntrance: number | null];
  runway: AirportRunway;
};

export function regionalSightseeingFlight({ runway }: AirportSite) {
  const dx = runway.north[0] - runway.south[0], dz = runway.north[1] - runway.south[1];
  const length = Math.hypot(dx, dz);
  const point = (along: number, altitude: number, name: string, side = 0) => ({
    x: runway.south[0] + (dx * along - dz * side) / length,
    z: runway.south[1] + (dz * along + dx * side) / length,
    altitude, name,
  });
  return [
    point(95, 0.18, runway.ref),
    point(length * 0.4, 0.18, "滑跑"),
    point(length * 0.69, 120, "起飞"),
    point(length + 1400, 330, "爬升"),
    point(length + 2400, 410, "观光巡航", -2300),
    point(800, 410, "沿城巡航", -3800),
    point(-2300, 240, "返航", -2400),
    point(-2700, 150, "五边进近"),
    point(-1400, 90, "进近"),
    point(200, 0.18, "接地"),
    point(length * 0.49, 0.18, "滑跑结束"),
  ];
}

const runway = BAOAN_RUNWAYS[0]!;
const dx = runway.north[0] - runway.south[0];
const dz = runway.north[1] - runway.south[1];
const length = Math.hypot(dx, dz);
function flightPoint(distance: number, altitude: number, name: string, sideways = 0) {
  return {
    x: runway.south[0] + (dx * distance - dz * sideways) / length,
    z: runway.south[1] + (dz * distance + dx * sideways) / length,
    altitude, name,
  };
}

export const BAOAN_SIGHTSEEING_FLIGHT = [
  flightPoint(90, 0.18, "33 跑道"),
  flightPoint(970, 0.18, "滑跑"),
  flightPoint(1_750, 145, "起飞"),
  flightPoint(3_320, 340, "爬升"),
  flightPoint(3_780, 410, "珠江口", -2_300),
  flightPoint(1_300, 410, "沿海巡航", -3_800),
  flightPoint(-2_200, 240, "返航", -2_600),
  flightPoint(-2_600, 160, "五边进近"),
  flightPoint(-1_400, 95, "进近"),
  flightPoint(230, 0.18, "33 跑道 · 接地"),
  flightPoint(1_100, 0.18, "滑跑结束"),
];
