import { createPhysicsWorld, addGroundPlane, createVehicle } from "../physics";
import { createCityLawSystem } from "../gameplay/cityLaw";
import { createWorldEventBus } from "../gameplay/worldEventBus";
import assert from "node:assert/strict";
import * as THREE from "three";
import { actorHeading, setActorHeading } from "../gameplay/actorFacing";
import { buildSliceCast, createNpcGroup, type SliceAnchors } from "../gameplay/npcs";

const p = { x: 0, y: 0, z: 0 };
const anchors: SliceAnchors = { office: p, shop: p, plaza: p, residential: p, street: [p, p, p, p] };
const sz = buildSliceCast(anchors, "sz").map((entry) => entry.npc);
const hk = buildSliceCast(anchors, "hk").map((entry) => entry.npc);
const hz = buildSliceCast(anchors, "hz").map((entry) => entry.npc);

// Model streaming used to copy a quaternion into an XYZ Euler. Beyond
// 90 degrees that representation can retain half-turns on X and Z.
for (const initial of [-Math.PI, -2.2, -1.7, 1.7, 2.2, Math.PI]) {
  const old = new THREE.Group();
  const replacement = new THREE.Group();
  old.rotation.y = initial;
  setActorHeading(replacement, actorHeading(old.quaternion));
  for (const heading of [initial, initial + 0.3, -initial, 0]) {
    setActorHeading(replacement, heading);
    // NPC steering also updates only the yaw between turns.
    replacement.rotation.y = heading;
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(replacement.quaternion);
    assert.ok(forward.x * Math.sin(heading) + forward.z * Math.cos(heading) > 0.99999,
      "A streamed NPC must face its heading across the full turn");
  }
}

assert.ok(sz.every((npc) => npc.gender && npc.build && npc.height && npc.skinTone && npc.hairColor), "Shenzhen cast has complete physical identity profiles");
assert.ok(hk.every((npc) => npc.gender && npc.build && npc.height && npc.skinTone && npc.hairColor), "Hong Kong cast has complete physical identity profiles");
assert.ok(hz.every((npc) => npc.gender && npc.build && npc.height && npc.skinTone && npc.hairColor), "Huizhou cast has complete physical identity profiles");
assert.equal(sz.find((npc) => npc.name === "小美")?.gender, "female");
assert.equal(sz.find((npc) => npc.name === "阿强")?.gender, "male");
assert.notEqual(sz.find((npc) => npc.name === "小美")?.build, sz.find((npc) => npc.name === "陈伯")?.build);
assert.ok(new Set([...sz, ...hk, ...hz].map((npc) => `${npc.gender}:${npc.build}:${npc.height}:${npc.skinTone}:${npc.hairColor}:${npc.faceStyle}`)).size >= 12,
  "the three-city cast has visibly distinct stable profiles");
console.log("npcAppearance.test.ts: all three city casts have authored, diverse physical identities");

for (const heading of [Math.PI - 0.02, -Math.PI + 0.02]) {
  const scene = new THREE.Scene();
  const avatar = new THREE.Group();
  avatar.rotation.y = heading;
  let state = "";
  const pedestrian = createNpcGroup({
    scene,
    crowd: null,
    nav: null,
    rig: {
      kind: "glb", variant: "remy", url: null,
      createActor: () => ({
        group: avatar, isGlb: true,
        setState(value) { state = value; },
        setFacing(yaw) { avatar.rotation.y = yaw; },
        setBikePedaling() {}, playJump() {}, update() {}, dispose() {},
      }),
    },
    cast: [{ npc: sz[0]!, role: "commuter", home: p, waypoints: [{ x: 0, y: 0, z: 12 }] }],
  });
  try {
    const focus = { x: 0, y: 0, z: 4 };
    const initialZ = avatar.position.z;
    for (let frame = 0; frame < 8; frame++) pedestrian.update(1 / 120, focus);
    assert.equal(avatar.position.z, initialZ, "A pedestrian must turn in place before walking into the reversed route");
    assert.equal(state, "idle");
    for (let frame = 0; frame < 650; frame++) {
      const x = avatar.position.x;
      const z = avatar.position.z;
      pedestrian.update(1 / 120, focus);
      const dx = avatar.position.x - x;
      const dz = avatar.position.z - z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.002) continue;
      const forward = Math.sin(avatar.rotation.y) * dx + Math.cos(avatar.rotation.y) * dz;
      assert.ok(forward >= distance * 0.49, "A pedestrian must face each committed step, including detours around the player");
    }
    assert.equal(pedestrian.pedestrianPositions().length, 1);
    avatar.visible = false;
    assert.equal(pedestrian.pedestrianPositions().length, 0, "hidden walkers cannot stop traffic");
    assert.ok(avatar.position.z > 5, "The pedestrian must resume moving and pass the player after turning");
  } finally {
    pedestrian.dispose();
  }
}
console.log("PASS pedestrian reversals turn before moving, then face the committed detour");

{
  const physics = await createPhysicsWorld();
  const scene = new THREE.Scene();
  const avatar = new THREE.Group();
  const bus = createWorldEventBus();
  let injuries = 0;
  const law = createCityLawSystem(scene, () => 0, {
    jurisdiction:"mainland",physics,onArrest() {},onFine() {},onFireExtinguished() {},onFireHeatDamage() {},
  });
  bus.on("pedestrian_injury", event => {
    injuries++;
    law.reportOffense(1,"车辆撞伤行人",event.pos);
    law.dispatchAmbulance(event.pos,"npc");
  });
  const pedestrian = createNpcGroup({
    scene,physics,crowd:null,nav:null,
    onNpcVehicleInjured(info) {
      bus.emit({type:"pedestrian_injury",pos:{x:info.x,z:info.z},severity:info.severe ? 1 : .5,radius:16});
    },
    rig: {kind:"glb", variant:"remy",url:null,createActor:()=>({
      group:avatar,isGlb:true,setState(){},setFacing(){},setBikePedaling(){},playJump(){},update(){},dispose(){},
    })},
    cast:[{npc:sz[0]!,role:"commuter",home:p,waypoints:[p]}],
  });
  try {
    addGroundPlane(physics,40);
    const car=createVehicle(physics,0,-8,Math.PI/2);
    for (let i=0;i<150;i++) {
      car.drive(0,1,false);
      physics.step(1/60);
    }
    assert.equal(injuries,1,"one report per knockdown");
    assert.equal(law.snapshot().wantedStars,1);
    assert.ok(law.snapshot().ambulanceActive);
  } finally {
    pedestrian.dispose();
    law.dispose();
    physics.dispose();
  }
}
