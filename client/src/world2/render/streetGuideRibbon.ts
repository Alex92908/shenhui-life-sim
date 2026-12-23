// Bay Area Life 2.0 — 3D Street Ground Navigation Light Ribbon
// Renders a crisp, lightweight animated chevron trail on the pavement guiding the player
// toward the active career beacon, delivery stop, or onboarding objective (zero UI clutter).

import * as THREE from "three";

export interface StreetGuideRibbon {
  update(
    dt: number,
    playerPos: { x: number; z: number },
    target: { x: number; z: number } | null,
    groundAt: (x: number, z: number) => number,
    visible: boolean,
  ): void;
  dispose(): void;
}

export function createStreetGuideRibbon(scene: THREE.Scene): StreetGuideRibbon {
  const group = new THREE.Group();
  group.name = "world2-street-guide-ribbon";
  group.visible = false;
  scene.add(group);

  const CHEVRON_COUNT = 14;
  // Crisp forward-pointing chevron shape extruded flat on XZ plane
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.52);
  shape.lineTo(0.46, -0.18);
  shape.lineTo(0.26, -0.34);
  shape.lineTo(0, 0.08);
  shape.lineTo(-0.26, -0.34);
  shape.lineTo(-0.46, -0.18);
  shape.closePath();

  const chevronGeo = new THREE.ShapeGeometry(shape);
  chevronGeo.rotateX(-Math.PI / 2);

  const chevrons: THREE.Mesh[] = [];
  const mats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < CHEVRON_COUNT; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(chevronGeo, mat);
    m.renderOrder = 6;
    group.add(m);
    chevrons.push(m);
    mats.push(mat);
  }

  let phase = 0;

  return {
    update(dt, playerPos, target, groundAt, visible) {
      if (!visible || !target) {
        group.visible = false;
        return;
      }
      const dx = target.x - playerPos.x;
      const dz = target.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.0) {
        group.visible = false;
        return;
      }
      group.visible = true;
      phase = (phase + dt * 2.8) % 1;
      const maxSpan = Math.min(dist - 2.0, 46);
      const nx = dx / dist;
      const nz = dz / dist;
      const yaw = Math.atan2(nx, nz);

      for (let i = 0; i < CHEVRON_COUNT; i++) {
        const frac = (i + phase) / CHEVRON_COUNT;
        const d = 2.4 + frac * maxSpan;
        const m = chevrons[i]!;
        if (d > dist - 1.5) {
          m.visible = false;
          continue;
        }
        m.visible = true;
        const cx = playerPos.x + nx * d;
        const cz = playerPos.z + nz * d;
        const cy = groundAt(cx, cz) + 0.12;
        m.position.set(cx, cy, cz);
        m.rotation.y = yaw;
        // Fade smoothly at both ends and pulse forward along the wave
        const edgeFade = Math.sin(frac * Math.PI);
        const pulse = 0.55 + 0.45 * Math.sin((frac * 2.5 - phase * 2) * Math.PI * 2);
        mats[i]!.opacity = 0.28 + 0.58 * edgeFade * pulse;
        const sc = 0.85 + 0.25 * edgeFade;
        m.scale.set(sc, 1, sc);
      }
    },
    dispose() {
      scene.remove(group);
      chevronGeo.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
