// Bay Area Life 2.0 — Stage 1 character loader tests.
//
// Covers the Mixamo swap in client/src/world2/gameplay/character.ts:
// variant definitions (URLs + scales), the core clip file map, and the
// fallback chain (Mixamo -> Quaternius -> primitives) when no GLB is
// present. The fallback test relies on relative-URL fetch failing in
// Node, which is exactly the "files not copied in" case — in the
// browser the same code path runs on a 404.
//
// Pure Node (three.js imports headless fine — no scene render, no DOM).
// Run with: node client/src/world2/tests/run-tests.mjs

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { closeMixamoCycle } from "../gameplay/locomotionCycle";
import * as THREE from "three";
import { fitHandContacts, type FingerContact } from "../gameplay/handContact";
import {
  CHARACTER_GLB_URL,
  CHARACTER_VARIANT,
  MIXAMO_CORE_CLIPS,
  MIXAMO_SCALE,
  QUATERNIUS_SCALE,
  VARIANT_DEFS,
  loadCharacterRig,
} from "../gameplay/character";

let passed = 0;
function test(name: string, fn: () => void | Promise<void>): void {
  // Collected and run sequentially in main() below (top-level await).
  tests.push({ name, fn });
}
const tests: { name: string; fn: () => void | Promise<void> }[] = [];

test("default variant is michelle; player URL points at michelle.glb", () => {
  assert.equal(CHARACTER_VARIANT, "michelle");
  assert.equal(VARIANT_DEFS.michelle.url, "./models/characters/michelle.glb");
  assert.equal(CHARACTER_GLB_URL, "./models/characters/michelle.glb");
});

test("male variant is remy.glb at Mixamo scale", () => {
  assert.equal(VARIANT_DEFS.remy.url, "./models/characters/remy.glb?v=3");
  assert.equal(VARIANT_DEFS.remy.scale, MIXAMO_SCALE);
  assert.equal(VARIANT_DEFS.remy.mixamo, true);
  assert.equal(VARIANT_DEFS.michelle.mixamo, true);
  assert.equal(MIXAMO_SCALE, 1.22);
});

test("quaternius fallback is the locomotion GLB at its own scale, clips embedded", () => {
  assert.equal(
    VARIANT_DEFS.quaternius.url,
    "./models/characters/quaternius-casual-female-locomotion.glb",
  );
  assert.equal(VARIANT_DEFS.quaternius.scale, QUATERNIUS_SCALE);
  assert.equal(VARIANT_DEFS.quaternius.mixamo, false);
  assert.equal(QUATERNIUS_SCALE, 1.16);
});

test("core clip map: locomotion and seated idle use the staged filenames", () => {
  assert.deepEqual(MIXAMO_CORE_CLIPS, {
    idle: "Standing_Idle.glb",
    walk: "Walking.glb",
    run: "Running.glb",
    jump: "Jump.glb",
    sit: "Sitting_Idle.glb",
  });
});

test("Mixamo walk and run loop without a pose snap or changing the source", async () => {
  for (const state of ["walk", "run"] as const) {
    const file = await readFile(new URL(`../../../public/models/characters/anims/${MIXAMO_CORE_CLIPS[state]}`, import.meta.url));
    const gltf = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "");
    const source = gltf.animations[0]!;
    const clip = closeMixamoCycle(source, state);
    assert.ok(state === "walk" ? clip.duration < source.duration : clip.duration > source.duration);
    const original = source.tracks.find((track) => track.name.endsWith("LeftFoot.quaternion"))!;
    assert.notDeepEqual(original.values.slice(0, 4), original.values.slice(-4));

    for (const track of clip.tracks) {
      const width = track.getValueSize();
      assert.equal(track.times[0], 0);
      assert.ok(Math.abs(track.times.at(-1)! - clip.duration) < 1e-6);
      assert.deepEqual(track.values.slice(0, width), track.values.slice(-width));
    }
  }
});

test("the street helmet visor stays transparent without a refraction pass", async () => {
  const file = await readFile(new URL("../../../public/models/accessories/helmet-courier-street.glb", import.meta.url));
  const length = file.readUInt32LE(12);
  const gltf = JSON.parse(file.toString("utf8", 20, 20 + length));
  const visor = gltf.materials.find((material: { name: string }) => material.name === "HelmetVisor");
  assert.equal(visor.alphaMode, "BLEND");
  assert.ok(visor.pbrMetallicRoughness.baseColorFactor[3] < 1);
  assert.ok(!gltf.extensionsUsed.includes("KHR_materials_transmission"));
});

test("fallback chain: no GLBs present -> primitive rig, actor is not a GLB", async () => {
  // Mixamo character fetch fails -> Quaternius fetch fails -> primitives.
  const rig = await loadCharacterRig("michelle");
  assert.equal(rig.kind, "primitive");
  assert.equal(rig.variant, "primitive");
  assert.equal(rig.url, null);
  const actor = rig.createActor({ faceSeed: "test" });
  assert.equal(actor.isGlb, false);
  assert.ok(actor.group instanceof THREE.Group);
  actor.dispose();
});

test("fallback chain: quaternius variant also falls back to primitives here", async () => {
  const rig = await loadCharacterRig("quaternius");
  assert.equal(rig.kind, "primitive");
  const actor = rig.createActor({});
  assert.equal(actor.isGlb, false);
  actor.dispose();
});

test("rig is cached per variant: same promise, same rig object", async () => {
  const a = loadCharacterRig("remy");
  const b = loadCharacterRig("remy");
  assert.equal(a, b);
  assert.equal(await a, await b);
});

test("grip trials keep joint samples in the moving prop frame and restore the hand", () => {
  const wrist = new THREE.Group(), rim = new THREE.Group();
  wrist.position.set(-41814, 1, 29020);
  wrist.rotation.set(.2, .1, .4);
  wrist.scale.setScalar(.84);
  wrist.add(rim);
  rim.position.set(.01, .069, .012);
  const a = new THREE.Bone(), b = new THREE.Bone(), c = new THREE.Bone();
  wrist.add(a);
  a.add(b);
  b.add(c);
  a.position.y = .025;
  b.position.y = .03;
  c.position.y = .022;
  const finger: FingerContact = {
    bones: [a, b, c], tip: new THREE.Vector3(0, .02, 0),
    target: new THREE.Vector3(0, .015, .025),
  };
  let count = 0;
  const grip = fitHandContacts(rim, [finger], point => {
    // Compare against full scene-graph transforms for each trial.
    const i = Math.floor(count / 4) % 3;
    const local = (finger.bones[i + 1]?.position ?? finger.tip).clone()
      .multiplyScalar([0, .25, .55, .85][count++ % 4]!);
    const expected = rim.worldToLocal(finger.bones[i]!.localToWorld(local));
    assert.ok(point.distanceTo(expected) < 1e-8);
    return Math.hypot(point.y, point.z) - .015;
  });
  assert.ok(count > 12);
  const pose = () => finger.bones.map(bone => bone.quaternion.toArray());
  const held = pose();
  grip.restore();
  assert.deepEqual(pose(), Array(3).fill([0, 0, 0, 1]));
  grip.apply();
  assert.deepEqual(pose(), held);
});

for (const t of tests) {
  await t.fn();
  passed++;
  console.log(`  ok — ${t.name}`);
}
console.log(`character.test.ts: ${passed}/${tests.length} passed`);
