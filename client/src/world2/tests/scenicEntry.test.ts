import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import * as THREE from "three";
import { latLonToEnu } from "../cityData";
import { isCoastalWater, type CoastData } from "../render/mappedCoast";
import { buildSafeCruiseRoute, createScenicAttractionsSystem, type ScenicEntryPhase } from "../render/scenicAttractions";

Object.defineProperty(globalThis, "document", {
  value: { createElement: () => ({ getContext: () => null }) },
});

const scene = new THREE.Scene();
const system = createScenicAttractionsSystem(scene, () => 0, { x: 0, z: 0 });
try {
  const { coaster, happyValleyTicketBooth } = system.getAttractionLocations();
  assert.ok(coaster.x > 2600 && coaster.x < 2800 && coaster.z > 150 && coaster.z < 270,
    "Snowy Eagle must remain in the north of Happy Valley, near Shangri-La");
  const entries = [
    { mode: "coaster", id: "sz_happy_valley", name: "欢乐谷", useVip: false },
    { mode: "coaster", id: "sz_happy_valley", name: "欢乐谷", useVip: true },
    { mode: "coaster", id: "hk_ocean_park", name: "香港海洋公园", useVip: false },
    { mode: "coaster", id: "gz_chimelong_coaster", name: "广州长隆欢乐世界", useVip: true },
    { mode: "disneyland", id: "hk_disneyland", name: "香港迪士尼", useVip: false },
  ] as const;
  for (const { mode, id, name, useVip } of entries) {
    const start = system.startTicketedEntry(mode, { x: 0, z: 0 }, null, {
      attractionName: name,
      attractionId: id,
      price: 230,
      methodLabel: "微信",
      verifyCode: "test",
      useVip,
    });
    const phases = new Set<ScenicEntryPhase>();
    let verified = false;
    let boarded = false;
    let player = start;
    for (let i = 0; i < 720 && !boarded; i++) {
      const phase = system.snapshot().entryPhase;
      phases.add(phase);
      const result = system.update(1 / 60, player, null, true);
      verified ||= result.turnstileVerified === true;
      if (result.overridePlayerPos) {
        player = result.overridePlayerPos;
        const point = new THREE.Vector3(player.x, player.y, player.z);
        assert.ok(!system.ticketBoothBounds.some(({ bounds }) => bounds.containsPoint(point)));
      }
      if (phase === "boarding") assert.ok(verified, "the ticket must be verified before boarding");
      boarded = result.completedRideMode === mode;
    }
    assert.deepEqual([...phases], ["booth", "queue", "turnstile", "boarding"]);
    assert.ok(boarded);
    assert.equal(system.snapshot().rideMode, mode);
    if (mode === "coaster") {
      assert.ok(Math.abs(player.z - start.z + 30.35) < 0.01);
      assert.ok(Math.abs(player.y - 2.75) < 0.01, "boarding ends above the station deck");
      if (id === "gz_chimelong_coaster") assert.ok(start.x < -60_000 && start.z < -45_000);
      else if (id === "hk_ocean_park") assert.ok(start.x > 20_000 && start.z > 30_000);
      else {
        assert.ok(Math.abs(player.z - coaster.z - 24) < 0.01);
        assert.ok(Math.hypot(start.x - happyValleyTicketBooth.x, start.z - happyValleyTicketBooth.z) < 0.01);
      }
      const seat = system.getRideSeatSocket(mode)!.getWorldPosition(new THREE.Vector3());
      assert.ok(Math.hypot(seat.x - player.x, seat.z - player.z) < 2, "train waits at the selected park's station");
    } else {
      const seat = system.getRideSeatSocket(mode)?.getWorldPosition(new THREE.Vector3());
      assert.ok(seat && Math.hypot(player.x - seat.x, player.z - seat.z) < 11, "boarding ends next to the local carousel");
      assert.ok(Math.hypot(start.x - coaster.x, start.z - coaster.z) > 20_000);
    }
    const exit = system.stopRide();
    assert.ok(exit);
    assert.ok(Math.hypot(exit.x - start.x, exit.z - start.z) < 10, "exit returns to the local plaza");
  }
  for (const venue of [
    { id: "fs_shunde_eye", name: "顺德眼", xRange: [-68_000, -66_000], roof: false },
    { id: "zs_qijiang_ferris", name: "缤纷幻彩摩天轮", xRange: [-62_000, -59_000], roof: true },
    { id: "sz_bay_glory", name: "湾区之光", xRange: [-8_000, -7_000], roof: false },
  ]) {
    const start = system.startTicketedEntry("ferris", { x: 0, z: 0 }, null, {
      attractionId: venue.id, attractionName: venue.name, price: 0,
      methodLabel: "测试", verifyCode: "test", useVip: true,
    });
    assert.ok(start.x > venue.xRange[0]! && start.x < venue.xRange[1]!);
    const phases = new Set<ScenicEntryPhase>();
    let player = start;
    let verified = false;
    let boarded = false;
    for (let frame = 0; frame < 720 && !boarded; frame++) {
      phases.add(system.snapshot().entryPhase);
      const result = system.update(1 / 60, player, null, true);
      player = result.overridePlayerPos ?? player;
      verified ||= result.turnstileVerified === true;
      boarded = result.completedRideMode === "ferris";
    }
    assert.deepEqual([...phases], ["booth", "queue", "turnstile", "boarding"]);
    assert.ok(verified && boarded);
    const seat = system.getRideSeatSocket("ferris")!.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.hypot(seat.x - player.x, seat.z - player.z) < 3);
    assert.ok(Math.abs(seat.y - (venue.roof ? 18.36 : 0.36)) < 0.1);
    const exit = system.stopRide();
    assert.ok(exit);
    assert.ok(Math.hypot(exit.x - start.x, exit.z - start.z) < 10);
  }
  for (const venue of [
    { id: "zh_chimelong_fireworks", name: "海洋王国烟花", zhuhai: true },
    { id: "sz_world_night_fireworks", name: "世界之窗烟花", zhuhai: false },
  ]) {
    const start = system.startTicketedEntry("fireworks", { x: 0, z: 0 }, null, {
      attractionId: venue.id, attractionName: venue.name, price: 0,
      methodLabel: "测试", verifyCode: "test", useVip: false,
    });
    assert.equal(system.snapshot().entryPhase, "booth");
    let verified = false;
    for (let frame = 0; frame < 360; frame++) {
      const result = system.update(1 / 60, start, null, true);
      verified ||= result.turnstileVerified === true;
    }
    assert.ok(verified);
    assert.equal(system.snapshot().rideMode, "fireworks");
    assert.equal(system.snapshot().hikePeakName, venue.name);
    const view = system.getRideSeatSocket("fireworks")!.getWorldPosition(new THREE.Vector3());
    const effects = scene.getObjectByName("scenic-fireworks")!;
    assert.equal(view.x < -40_000, venue.zhuhai);
    assert.ok(Math.hypot(view.x - start.x, view.z - start.z) < 250);
    assert.ok(effects.visible && Math.hypot(view.x - effects.position.x, view.z - effects.position.z) < 250);
    const exit = system.stopRide();
    assert.ok(exit);
    assert.ok(Math.hypot(exit.x - start.x, exit.z - start.z) < 10);
  }

  // Cruise ship routes must stay strictly in open water (never sail onto Shenzhen Bay Park grass or shore!)
  const bayCoast = JSON.parse(
    zlib.gunzipSync(fs.readFileSync("client/public/world2/cities/bay-coast.json.gz")).toString("utf8"),
  ) as CoastData;
  const gbaOrigin = { lat: 22.54875, lon: 113.9515 };
  const isWater = (x: number, z: number) => isCoastalWater(bayCoast, x, z);
  for (const [label, lat, lon] of [
    ["Shenzhen Bay", 22.5210, 113.9510],
    ["Victoria Harbour", 22.2930, 114.1720],
  ] as const) {
    const [ox, oz] = latLonToEnu(lat, lon, gbaOrigin);
    const route = buildSafeCruiseRoute({ x: ox, z: oz }, 0.08, isWater);
    for (let i = 0; i < 72; i++) {
      const p = route.getPointAt(i / 72);
      assert.equal(isWater(p.x, p.z), true, `${label} cruise point #${i} (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) must be in water`);
      for (const [dx, dz] of [[30, 0], [-30, 0], [0, 30], [0, -30]] as const) {
        assert.equal(isWater(p.x + dx, p.z + dz), true, `${label} cruise hull clearance at #${i} must stay off shore`);
      }
    }
  }
} finally {
  system.dispose();
}
