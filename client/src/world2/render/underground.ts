import { roadTunnel } from "./roadTunnel";
import * as THREE from "three";
import { ShapeUtils } from "three";
import type { SliceCity, SliceUndergroundFeature } from "../cityData";

const palette: Record<SliceUndergroundFeature["kind"], number> = {
  metro_station: 0x40d9ff,
  metro_tunnel: 0x35a7ff,
  pedestrian_tunnel: 0x64e0c1,
  road_tunnel: 0xffb15b,
  underground_parking: 0x9ca9ff,
  subway_entrance: 0x4bffd2,
  parking_entrance: 0xffcb70,
};

function fillPolygon(points: [number, number][], y: number): THREE.BufferGeometry | null {
  const ring = points.length > 1 && points[0]![0] === points.at(-1)![0] && points[0]![1] === points.at(-1)![1]
    ? points.slice(0, -1)
    : points;
  const contour = ring.map(([x, z]) => new THREE.Vector2(x, -z));
  if (contour.length < 3) return null;
  const faces = ShapeUtils.triangulateShape(contour, []);
  if (!faces.length) return null;
  const positions = new Float32Array(faces.length * 9);
  let at = 0;
  for (const face of faces) {
    for (const index of face) {
      const p = contour[index]!;
      positions[at++] = p.x;
      positions[at++] = y;
      positions[at++] = -p.y;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function addLine(group: THREE.Group, points: [number, number][], y: number, color: number, opacity: number): void {
  if (points.length < 2) return;
  const positions: number[] = [];
  for (const [x, z] of points) positions.push(x, y, z);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthTest: false, depthWrite: false });
  const line = new THREE.Line(geometry, material);
  line.frustumCulled = false;
  group.add(line);
}

function addTunnel(group: THREE.Group, feature: SliceUndergroundFeature): void {
  const points = feature.points;
  if (!points || points.length < 2) return;
  const tunnel = roadTunnel(feature);
  if (tunnel) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(tunnel.positions,3));
    geometry.setIndex(new THREE.BufferAttribute(tunnel.indices,1));
    const surface = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: palette.road_tunnel, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
      depthTest: false, depthWrite: false,
    }));
    surface.userData.osmId = feature.osmId;
    group.add(surface);
    return;
  }
  const fallbackDepth = feature.kind === "metro_tunnel" ? 11 : feature.kind === "road_tunnel" ? 7 : 5;
  const depth = Math.max(2, feature.depthM ?? Math.max(fallbackDepth, Math.abs(feature.layer ?? -1) * 4));
  const y = -depth;
  const color = palette[feature.kind];
  addLine(group, points, y, color, 0.9);
  const radius = feature.kind === "metro_tunnel" ? 1.6 : feature.kind === "road_tunnel" ? 1.15 : 0.32;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const from = new THREE.Vector3(a[0], y, a[1]);
    const to = new THREE.Vector3(b[0], y, b[1]);
    const delta = new THREE.Vector3().subVectors(to, from);
    const length = delta.length();
    if (length < 0.15) continue;
    const geometry = new THREE.CylinderGeometry(radius, radius, length, 8, 1, true);
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    const segment = new THREE.Mesh(geometry, material);
    segment.position.copy(from).add(to).multiplyScalar(0.5);
    segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    segment.userData.osmId = feature.osmId;
    group.add(segment);
  }
}

function addEntrance(group: THREE.Group, feature: SliceUndergroundFeature): void {
  if (!feature.position) return;
  const [x, z] = feature.position;
  const color = palette[feature.kind];
  const depth = feature.kind === "subway_entrance" ? 7 : 4;
  // The staircase is a cutaway/X-ray object: it follows the mapped entrance
  // coordinate and descends below the street, visible only in underground view.
  for (let step = 0; step < 9; step++) {
    const y = -(depth * (step + 1)) / 9;
    const stair = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.18, 0.65),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.62, depthTest: false, depthWrite: false }),
    );
    stair.position.set(x, y, z + step * 0.65);
    stair.userData.osmId = feature.osmId;
    group.add(stair);
  }
  const marker = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.14, 20),
    new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false }),
  );
  marker.position.set(x, 0.12, z);
  marker.userData.osmId = feature.osmId;
  group.add(marker);
}

/** An OSM-aligned X-ray cutaway of stations, tunnels, parking and mapped entrances. */
export function createUndergroundLayer(scene: THREE.Scene, city: SliceCity): { setVisible(value: boolean): void; dispose(): void; count: number } {
  const group = new THREE.Group();
  group.name = "Mapped underground infrastructure X-ray";
  group.visible = false;
  const features = city.underground ?? [];
  for (const feature of features) {
    const color = palette[feature.kind];
    if (feature.footprint && feature.footprint.length >= 4) {
      const depth = Math.max(2, feature.depthM ?? Math.max(8, Math.abs(feature.layer ?? -1) * 4));
      const floor = fillPolygon(feature.footprint, -depth);
      if (floor) {
        const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
        const mesh = new THREE.Mesh(floor, material);
        mesh.userData.osmId = feature.osmId;
        group.add(mesh);
      }
      addLine(group, feature.footprint, -depth + 0.06, color, 0.95);
    }
    if (feature.points) addTunnel(group, feature);
    if (feature.position) addEntrance(group, feature);
  }
  scene.add(group);
  return {
    count: features.length,
    setVisible(value: boolean): void { group.visible = value; },
    dispose(): void {
      scene.remove(group);
      group.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => material.dispose());
      });
    },
  };
}
