import assert from "node:assert/strict";
import * as THREE from "three";
import type { CharacterRig } from "../gameplay/character";
import { createRemoteCrowdManager, type RemotePeerInput } from "../gameplay/remoteCrowd";

// P3 Multiplayer Verification: 10Hz 120-peer AOI sync, disconnect/reconnect recovery, and frame budget
async function run() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 5, 12);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const stubRig: CharacterRig = {
    kind: "primitive",
    variant: "primitive",
    url: null,
    createActor() {
      const group = new THREE.Group();
      return {
        group,
        isGlb: false,
        setState() {},
        playJump() {},
        setFacing(angle: number) { group.rotation.y = angle; },
        setBikePedaling() {},
        update() {},
        dispose() {},
      };
    },
  };
  const mgr = createRemoteCrowdManager(scene, stubRig);

  // 1. Spawn 120 concurrent peers (mix of pedestrians + vehicles)
  const peers: RemotePeerInput[] = [];
  for (let i = 0; i < 120; i++) {
    const angle = (i / 120) * Math.PI * 2;
    const radius = 8 + (i % 15) * 4;
    peers.push({
      id: `p3-peer-${i}`,
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      yaw: angle,
      color: 0x3b82f6,
      vehicle: i % 3 === 0 ? "运动轿跑" : null,
    });
  }

  mgr.syncPeers(peers);
  assert.equal(mgr.stats().totalPeers, 120, "all 120 peers should be tracked");

  // 2. Simulate 20 ticks at 10Hz+ (dt=0.016s render ticks + peer position updates)
  const t0 = performance.now();
  for (let tick = 0; tick < 20; tick++) {
    for (const p of peers) {
      p.x += Math.cos(p.yaw) * 0.4;
      p.z += Math.sin(p.yaw) * 0.4;
    }
    mgr.syncPeers(peers);
    mgr.update(0.016, { x: 0, z: 0 }, camera, () => 0, false);
  }
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 250, `20 ticks of 120-peer sync+update should stay well under 250ms (got ${elapsedMs.toFixed(1)}ms)`);

  // 3. Simulate disconnect (empty peer list) followed by reconnect
  mgr.syncPeers([]);
  assert.equal(mgr.stats().totalPeers, 0, "disconnect clears active peer slots cleanly");
  mgr.syncPeers(peers.slice(0, 25));
  assert.equal(mgr.stats().totalPeers, 25, "reconnect restores peers cleanly without leaking");

  mgr.dispose();
  console.log(`PASS p3Multiplayer: 120 peers x 20 ticks in ${elapsedMs.toFixed(1)}ms + disconnect/reconnect verified`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
