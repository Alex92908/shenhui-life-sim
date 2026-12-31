import * as THREE from "three";
import tunnelCuts from "../data/tunnelCuts.json";
import accessRoads from "../data/westKowloonVehiclePassages.json";

// The mapped access roads pass through the West Kowloon and Maritime Square podiums.
// Keep the enclosing buildings and cut the same sloped passage in both
// their facade triangles and their static collision triangles.
const podiumIds = new Set(["b25608839", "b1415166820", "b114437465",...tunnelCuts.flatMap(c=>c.buildings)]);
type Plane = (x: number, y: number, z: number) => number;
const passages = [...accessRoads,...tunnelCuts].flatMap(({ width, points }) => points.slice(1).map((to, i) => {
  const [ax, ay, az] = points[i] as [number, number, number];
  const [bx, by, bz] = to as [number, number, number];
  const length = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / length, dz = (bz - az) / length;
  const grade = (by - ay) / length;
  const across = (x: number, z: number) => -dz * (x - ax) + dx * (z - az);
  const along = (x: number, z: number) => dx * (x - ax) + dz * (z - az);
  const relativeY = (x: number, y: number, z: number) => y - ay - grade * along(x, z);
  const edge = width * 0.5 + 0.7;
  const planes: Plane[] = [
    (x, _y, z) => along(x, z) + 0.9,
    (x, _y, z) => length + 0.9 - along(x, z),
    (x, _y, z) => edge + across(x, z),
    (x, _y, z) => edge - across(x, z),
    (x, y, z) => relativeY(x, y, z) + 0.58,
    (x, y, z) => 4.85 - relativeY(x, y, z),
  ];
  const pad = edge + 0.9;
  return {
    planes,
    bounds: new THREE.Box3(
      new THREE.Vector3(Math.min(ax, bx) - pad, Math.min(ay, by) - 0.8, Math.min(az, bz) - pad),
      new THREE.Vector3(Math.max(ax, bx) + pad, Math.max(ay, by) + 5.1, Math.max(az, bz) + pad),
    ),
  };
}));
const bounds = passages.reduce((box, p) => box.union(p.bounds), new THREE.Box3());

// The cuts now span the whole bay. Keep point and block queries local.
const cells = new Map<number,typeof passages>();
const cell = (v:number) => Math.floor(v/256);
const key = (x:number,z:number) => x*65536+z;
for (const p of passages) {
  for (let x=cell(p.bounds.min.x);x<=cell(p.bounds.max.x);x++)
    for (let z=cell(p.bounds.min.z);z<=cell(p.bounds.max.z);z++) {
      const k=key(x,z);
      if (!cells.has(k)) cells.set(k,[]);
      cells.get(k)!.push(p);
    }
}

export function overlapsPodiumVehiclePassages(rect: { minX: number; maxX: number; minZ: number; maxZ: number }): boolean {
  for (let x=cell(Math.max(rect.minX,bounds.min.x));x<=cell(Math.min(rect.maxX,bounds.max.x));x++)
    for (let z=cell(Math.max(rect.minZ,bounds.min.z));z<=cell(Math.min(rect.maxZ,bounds.max.z));z++)
      if (cells.get(key(x,z))?.some(({ bounds: cut }) => rect.maxX >= cut.min.x && rect.minX <= cut.max.x &&
        rect.maxZ >= cut.min.z && rect.minZ <= cut.max.z)) return true;
  return false;
}

export const hasPodiumVehiclePassage = (buildingId: string) => podiumIds.has(buildingId);

export function isInsidePodiumVehiclePassage(x: number, y: number, z: number): boolean {
  if (x < bounds.min.x || x > bounds.max.x || y < bounds.min.y || y > bounds.max.y || z < bounds.min.z || z > bounds.max.z) return false;
  return cells.get(key(cell(x),cell(z)))?.some(({ planes }) => planes.every((plane) => plane(x, y, z) >= 0)) ?? false;
}

type Vertex = { world: number[]; attributes: number[]; index?: number };

function splitByPlane(polygon: Vertex[], plane: Plane): [inside: Vertex[], outside: Vertex[]] {
  const inside: Vertex[] = [], outside: Vertex[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!;
    const da = plane(a.world[0]!, a.world[1]!, a.world[2]!);
    const db = plane(b.world[0]!, b.world[1]!, b.world[2]!);
    (da >= 0 ? inside : outside).push(a);
    if ((da >= 0) === (db >= 0)) continue;
    const t = da / (da - db);
    const cut = {
      world: a.world.map((v, j) => THREE.MathUtils.lerp(v, b.world[j]!, t)),
      attributes: a.attributes.map((v, j) => THREE.MathUtils.lerp(v, b.attributes[j]!, t)),
    };
    inside.push(cut);
    outside.push(cut);
  }
  return [inside, outside];
}

export function cutPodiumVehiclePassages(geometry: THREE.BufferGeometry, worldMatrix?: THREE.Matrix4): THREE.BufferGeometry {
  const work = cutPodiumVehiclePassageSteps(geometry, worldMatrix);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

export function* cutPodiumVehiclePassageSteps(geometry: THREE.BufferGeometry, worldMatrix?: THREE.Matrix4): Generator<void, THREE.BufferGeometry> {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const worldBounds = geometry.boundingBox!.clone();
  if (worldMatrix) worldBounds.applyMatrix4(worldMatrix);
  if (!worldBounds.intersectsBox(bounds)) return geometry;
  const relevant = passages.filter((passage) => worldBounds.intersectsBox(passage.bounds));
  if (!relevant.length) return geometry;

  const attributes = Object.entries(geometry.attributes);
  const position = geometry.attributes.position!;
  const index = geometry.index;
  const count = index?.count ?? position.count;
  const added = attributes.map(() => [] as number[]);
  const indices: number[] = [];
  let nextIndex = position.count;
  let touched = false;
  const vertexIndex = (vertex: Vertex) => {
    if (vertex.index !== undefined) return vertex.index;
    let offset = 0;
    attributes.forEach(([, a], k) => {
      for (let n = 0; n < a.itemSize; n++) added[k]!.push(vertex.attributes[offset + n]!);
      offset += a.itemSize;
    });
    vertex.index = nextIndex++;
    return vertex.index;
  };
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
  const result = new THREE.BufferGeometry();
  const p = new THREE.Vector3(), triangleBounds = new THREE.Box3();
  const originals = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const cornerIndices = [0, 0, 0];
  for (const group of groups) {
    const groupStart = indices.length;
    for (let t = group.start; t + 2 < Math.min(count, group.start + group.count); t += 3) {
      if ((t - group.start) % 3072 === 0) yield;
      triangleBounds.makeEmpty();
      for (let n = 0; n < 3; n++) {
        const i = index ? index.getX(t + n) : t + n;
        cornerIndices[n] = i;
        p.fromBufferAttribute(position, i);
        if (worldMatrix) p.applyMatrix4(worldMatrix);
        originals[n]!.copy(p);
        triangleBounds.expandByPoint(p);
      }
      if (!triangleBounds.intersectsBox(bounds)) {
        indices.push(cornerIndices[0]!, cornerIndices[1]!, cornerIndices[2]!);
        continue;
      }
      const cutters = relevant.filter((passage) => triangleBounds.intersectsBox(passage.bounds));
      if (!cutters.length) {
        indices.push(cornerIndices[0]!, cornerIndices[1]!, cornerIndices[2]!);
        continue;
      }
      touched = true;
      let kept: Vertex[][] = [originals.map((v, n) => ({
        world: v.toArray(),
        index: cornerIndices[n]!,
        attributes: attributes.flatMap(([, a]) => Array.from({ length: a.itemSize }, (_, j) => a.getComponent(cornerIndices[n]!, j))),
      }))];
      for (const { planes } of cutters) {
        const outside: Vertex[][] = [];
        for (let polygon of kept) {
          for (const plane of planes) {
            const [inside, remainder] = splitByPlane(polygon, plane);
            if (remainder.length >= 3) outside.push(remainder);
            polygon = inside;
            if (polygon.length < 3) break;
          }
        }
        kept = outside;
      }
      for (const polygon of kept) {
        for (let j = 1; j + 1 < polygon.length; j++) {
          indices.push(vertexIndex(polygon[0]!), vertexIndex(polygon[j]!), vertexIndex(polygon[j + 1]!));
        }
      }
    }
    result.addGroup(groupStart, indices.length - groupStart, group.materialIndex);
  }
  if (!touched) return geometry;
  for (const [k, [name, a]] of attributes.entries()) {
    yield;
    const values = new Float32Array(nextIndex * a.itemSize);
    if (a instanceof THREE.BufferAttribute && a.array instanceof Float32Array && !a.normalized) values.set(a.array);
    else for (let i = 0; i < a.count; i++) {
      for (let n = 0; n < a.itemSize; n++) values[i * a.itemSize + n] = a.getComponent(i, n);
    }
    values.set(added[k]!, a.count * a.itemSize);
    result.setAttribute(name, new THREE.BufferAttribute(values, a.itemSize));
  }
  result.setIndex(indices);
  return result;
}
