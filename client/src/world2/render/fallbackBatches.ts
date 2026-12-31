import { Group, Mesh, type Material } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Only the untransformed, opaque world-space building shells are eligible.
// Keep source meshes for individual roof/wall queries. Invalidate a whole
// cell synchronously on any visibility change before rebuilding it later.
export function createFallbackBatches(root: Group) {
  type Cell = { groups: Set<Group>; batches: Mesh[]; hidden: Mesh[] };
  const cells = new Map<string, Cell>();
  const owners = new WeakMap<Group, Cell>();
  const dirty = new Set<Cell>();
  function invalidate(cell: Cell) {
    for (const mesh of cell.hidden) mesh.visible = true;
    cell.hidden.length = 0;
    for (const batch of cell.batches) {
      batch.removeFromParent();
      batch.geometry.dispose();
    }
    cell.batches.length = 0;
    dirty.add(cell);
  }
  return {
    add(group: Group, [x, z]: [number, number]) {
      const key = Math.floor(x / 80) + "," + Math.floor(z / 80);
      let cell = cells.get(key);
      if (!cell)
        cells.set(key, (cell = { groups: new Set(), batches: [], hidden: [] }));
      cell.groups.add(group);
      owners.set(group, cell);
      dirty.add(cell);
    },
    remove(group: Group) {
      const cell = owners.get(group);
      if (!cell) return;
      invalidate(cell);
      cell.groups.delete(group);
      owners.delete(group);
      if (!cell.groups.size) {
        dirty.delete(cell);
        for (const [key, value] of cells)
          if (cell === value) {
            cells.delete(key);
            break;
          }
      }
    },
    show(group: Group, visible: boolean) {
      if (visible === group.visible) return;
      const cell = owners.get(group);
      if (cell) invalidate(cell);
      group.visible = visible;
    },
    update() {
      const cell = dirty.values().next().value;
      if (!cell) return;
      invalidate(cell);
      dirty.delete(cell);
      if (cell.groups.size < 2) return;
      const byMaterial = new Map<Material, Mesh[]>();
      for (const group of cell.groups) {
        if (!group.visible) continue;
        for (const mesh of group.children) {
          if (
            !(mesh instanceof Mesh) ||
            !mesh.visible ||
            Array.isArray(mesh.material) ||
            mesh.type !== "Mesh" ||
            !mesh.matrix.equals(root.matrix) ||
            mesh.material.transparent ||
            mesh.geometry.morphAttributes.position
          )
            continue;
          let list = byMaterial.get(mesh.material);
          if (!list) byMaterial.set(mesh.material, (list = []));
          list.push(mesh);
        }
      }
      let remaining = 24000;
      for (const [material, list] of byMaterial) {
        if (list.length < 2) continue;
        const vertices = list.reduce(
          (n, m) => n + m.geometry.getAttribute("position").count,
          0,
        );
        if (vertices > remaining) continue;
        const source = list[0]!.geometry;
        const layout = Object.keys(source.attributes).sort().join(",");
        if (
          list.some(
            (m) =>
              !!m.geometry.index !== !!source.index ||
              Object.keys(m.geometry.attributes).sort().join(",") !== layout,
          )
        )
          continue;
        const geometry = mergeGeometries(
          list.map((m) => m.geometry),
          false,
        );
        if (!geometry) continue;
        remaining -= vertices;
        const batch = new Mesh(geometry, material);
        batch.name = "fallback-cell";
        batch.matrixAutoUpdate = false;
        root.add(batch);
        cell.batches.push(batch);
        for (const mesh of list) {
          mesh.visible = false;
          cell.hidden.push(mesh);
        }
      }
    },
  };
}
