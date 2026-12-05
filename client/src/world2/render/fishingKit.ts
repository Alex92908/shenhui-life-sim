import * as THREE from "three";

export interface RealisticFishRig {
  group: THREE.Group;
  tailPivot: THREE.Group;
  bodyMat: THREE.MeshPhysicalMaterial;
}

/**
 * Sculpted 3D fish with streamlined LatheGeometry body, forked crescent tail fin (animated wag),
 * dorsal/pectoral fins, metallic clearcoat scales & glossy eyes.
 */
export function createRealisticFish(
  bodyColor = 0xf59e0b,
  finColor = 0xfde047,
  scale = 1,
): RealisticFishRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    metalness: 0.48,
    roughness: 0.22,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.25, roughness: 0.3 });
  const finMat = new THREE.MeshPhysicalMaterial({
    color: finColor,
    roughness: 0.32,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  // Streamlined fish body profile (head at +Z, tail peduncle at -Z)
  const pts = [
    new THREE.Vector2(0.0, -0.34),
    new THREE.Vector2(0.035, -0.26),
    new THREE.Vector2(0.085, -0.14),
    new THREE.Vector2(0.135, 0.02),
    new THREE.Vector2(0.14, 0.14),
    new THREE.Vector2(0.105, 0.26),
    new THREE.Vector2(0.045, 0.34),
    new THREE.Vector2(0.0, 0.37),
  ];
  const bodyGeo = new THREE.LatheGeometry(pts, 16);
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.scale(0.44, 1.0, 1.0);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);

  // Subtle silver belly stripe
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 10), bellyMat);
  belly.scale.set(0.38, 0.55, 2.2);
  belly.position.set(0, -0.048, 0.05);

  // Dorsal fin along back
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0, 0);
  dorsalShape.quadraticCurveTo(0.08, 0.14, 0.24, 0.07);
  dorsalShape.lineTo(0.26, 0);
  dorsalShape.closePath();
  const dorsalGeo = new THREE.ShapeGeometry(dorsalShape);
  dorsalGeo.rotateY(Math.PI / 2);
  const dorsal = new THREE.Mesh(dorsalGeo, finMat);
  dorsal.position.set(0, 0.11, 0.14);

  // Left & right pectoral fins + glossy eyes
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const eyePupilMat = new THREE.MeshBasicMaterial({ color: 0x090d16 });
  for (const side of [-1, 1] as const) {
    const pec = new THREE.Mesh(new THREE.CircleGeometry(0.075, 10, 0, Math.PI * 0.85), finMat);
    pec.scale.set(0.7, 1.3, 1);
    pec.position.set(side * 0.056, -0.02, 0.12);
    pec.rotation.y = side * 0.65;
    pec.rotation.z = side * -0.4;
    const eyeRing = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), eyeWhiteMat);
    eyeRing.position.set(side * 0.042, 0.032, 0.245);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), eyePupilMat);
    pupil.position.set(side * 0.052, 0.032, 0.254);
    group.add(pec, eyeRing, pupil);
  }

  // Animated forked crescent tail fin
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -0.32);
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(-0.18, 0.16);
  tailShape.quadraticCurveTo(-0.09, 0.0, -0.18, -0.16);
  tailShape.closePath();
  const tailGeo = new THREE.ShapeGeometry(tailShape);
  tailGeo.rotateY(Math.PI / 2);
  const tailMesh = new THREE.Mesh(tailGeo, finMat);
  tailPivot.add(tailMesh);

  group.add(bodyMesh, belly, dorsal, tailPivot);
  group.scale.setScalar(scale);
  return { group, tailPivot, bodyMat };
}

/** Pro blue-and-white insulated fishing cooler / live-well fish box (鱼箱). */
export function createFishingCoolerBox(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: 0x0284c7, roughness: 0.28, clearcoat: 0.65 });
  const lidMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, clearcoat: 0.75 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.4 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.34), bodyMat);
  box.position.y = 0.17;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.055, 0.37), lidMat);
  lid.position.y = 0.355;
  // Twin front latches + top carry handle + side rod holder tube
  for (const sx of [-0.15, 0.15]) {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.024), trimMat);
    latch.position.set(sx, 0.33, 0.185);
    g.add(latch);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 14, Math.PI), trimMat);
  handle.position.set(0, 0.38, 0);
  const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.26, 10), trimMat);
  holder.position.set(0.30, 0.22, 0);
  g.add(box, lid, handle, holder);
  return g;
}

/** Long-handled aluminum landing net with translucent nylon mesh bag (抄网). */
export function createLandingNet(): THREE.Group {
  const g = new THREE.Group();
  const alloyMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.26 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
  const meshMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    wireframe: true,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 1.38, 10), alloyMat);
  shaft.position.y = 0.69;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.28, 10), gripMat);
  grip.position.y = 0.14;
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.014, 8, 18), alloyMat);
  hoop.rotation.x = Math.PI / 2;
  hoop.position.set(0, 1.38, 0.28);
  const netBag = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.11, 0.44, 14, 4, true), meshMat);
  netBag.position.set(0, 1.16, 0.28);
  g.add(shaft, grip, hoop, netBag);
  return g;
}

/** Authentic red-white striped fishing float/bobber + submerged leader line + metallic J-hook (浮漂+鱼钩). */
export function createBobberAndHook(): THREE.Group {
  const g = new THREE.Group();
  // Spindle float body (red top, white bottom) + high-vis fluorescent tip antenna
  const topHalf = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.35, roughness: 0.22 }),
  );
  topHalf.scale.set(0.82, 1.35, 0.82);
  const botHalf = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 12, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }),
  );
  botHalf.scale.set(0.82, 1.35, 0.82);
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.010, 0.22, 8),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
  );
  antenna.position.y = 0.16;
  // Submerged leader line + metallic curved J-hook
  const leader = new THREE.Mesh(
    new THREE.CylinderGeometry(0.003, 0.003, 0.52, 6),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.72 }),
  );
  leader.position.y = -0.32;
  const hookMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.9, roughness: 0.18 });
  const hookShank = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 6), hookMat);
  hookShank.position.y = -0.58;
  const hookBend = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 6, 12, Math.PI * 1.15), hookMat);
  hookBend.position.set(0.025, -0.62, 0);
  hookBend.rotation.z = Math.PI * 0.95;
  g.add(topHalf, botHalf, antenna, leader, hookShank, hookBend);
  return g;
}

/** Dynamic taut fishing line mesh connecting rod tip -> bobber/hook in local group space. */
export function createFishingLine(): { line: THREE.Line; setEndpoints: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => void } {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(3 * 3); // 3 vertices for subtle natural catenary sag
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const line = new THREE.Line(
    geo,
    new THREE.LineBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.82 }),
  );
  line.frustumCulled = false;
  return {
    line,
    setEndpoints(ax, ay, az, bx, by, bz) {
      pos[0] = ax; pos[1] = ay; pos[2] = az;
      pos[3] = (ax + bx) * 0.5;
      pos[4] = (ay + by) * 0.5 - 0.18; // subtle natural line curve
      pos[5] = (az + bz) * 0.5;
      pos[6] = bx; pos[7] = by; pos[8] = bz;
      (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    },
  };
}
