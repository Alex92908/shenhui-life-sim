import assert from "node:assert/strict";
import {
  computeOpenPilotLateral,
  LongitudinalPidController,
  planLocalRoadChain,
  sampleRouteLookahead,
} from "../gameplay/openPilotL4";
import { createSocialEthicsEngine } from "../gameplay/socialEthics";
import { smoothRoadChainWithBezier } from "../gameplay/laneGraph";
import { createCareerStoryLoop } from "../gameplay/careerStoryLoop";

// 1. Simulate L4 Autopilot tracking an L-shaped 90-degree urban intersection (East 100m -> South 100m)
{
  const path = [
    { x: 0, z: 0 },
    { x: 50, z: 0 },
    { x: 100, z: 0 },
    { x: 100, z: 50 },
    { x: 100, z: 100 },
  ];
  let x = 2;
  let z = 1.6;
  let heading = 0; // +X east
  let speedMs = 4;
  let segIdx = 0;
  const pid = new LongitudinalPidController();
  const dt = 0.05;
  let maxCrossTrack = 0;

  for (let step = 0; step < 520; step++) {
    const ld = Math.max(7.0, Math.min(16.5, 7.0 + speedMs * 0.65));
    const proj = sampleRouteLookahead({ x, z }, path, segIdx, ld, 1.65);
    segIdx = proj.segIdx;
    maxCrossTrack = Math.max(maxCrossTrack, Math.abs(proj.crossTrackRightM - 1.65));
    if (proj.remainingM < 10) break;

    const cmd = computeOpenPilotLateral(
      { x, z, heading, speedMs, wheelbaseM: 2.7 },
      proj.lookTarget,
      0,
      36,
      proj,
    );
    const lon = pid.step(cmd.targetSpeedKmh, speedMs * 3.6, dt);
    const accel = lon.brake ? -7.5 : lon.throttle * 4.5 - 0.35;
    speedMs = Math.max(0, Math.min(12, speedMs + accel * dt));
    heading += cmd.steer * 1.6 * Math.min(1, speedMs / 6) * dt;
    x += Math.cos(heading) * speedMs * dt;
    z += Math.sin(heading) * speedMs * dt;
  }

  const distToEnd = Math.hypot(x - 100, z - 100);
  assert.ok(distToEnd < 14, `Expected L4 to arrive near (100,100), got (${x.toFixed(1)}, ${z.toFixed(1)}), dist=${distToEnd.toFixed(1)}`);
  assert.ok(maxCrossTrack < 7.5, `Expected L4 to stay glued to road corridor without cutting corners, maxCrossTrack=${maxCrossTrack.toFixed(2)}m`);
}

// 2. Verify connected OSM road-graph A* router stays on dry roads and rejects water-submerged roads
{
  const roads = [
    // Dry E-W road
    { kind: "secondary", points: [[0, 0], [60, 0], [120, 0]] as [number, number][] },
    // Dry N-S intersecting road
    { kind: "tertiary", points: [[120, 0], [120, 60], [120, 120]] as [number, number][] },
    // Submerged shortcut road in water (must be rejected!)
    { kind: "residential", points: [[0, 0], [60, 60], [120, 120]] as [number, number][] },
  ];
  const isWater = (x: number, z: number) => x > 20 && x < 100 && z > 20 && z < 100;
  const chain = planLocalRoadChain({ x: 5, z: 2 }, 0, { x: 120, z: 120 }, roads, isWater);
  assert.ok(chain.length >= 3, `Expected multi-segment road chain, got ${chain.length}`);
  assert.ok(chain.every((pt) => !isWater(pt.x, pt.z)), "Road chain must never route through water");
}

// 3. Verify Social Ethics & Civic Reputation engine transitions coherently
{
  const ethics = createSocialEthicsEngine();
  ethics.reset();
  assert.equal(ethics.snapshot().tierId, "citizen");
  for (let i = 0; i < 6; i++) {
    ethics.onWorldEvent({ type: "explosion", pos: { x: 0, y: 0, z: 0 }, radius: 40, severity: 1, timestamp: Date.now() });
  }
  assert.equal(ethics.snapshot().tierId, "outlaw");
  const good = ethics.recordGoodDeed(140, "积极参与湾区志愿服务");
  assert.equal(good.tierChanged, true);
  assert.equal(ethics.snapshot().tierId, "exemplar");
}

// 4. Verify Bezier intersection corner smoothing & Bay Area career progression loop
{
  const corner = [{ x: 0, z: 0 }, { x: 40, z: 0 }, { x: 40, z: 40 }];
  const smoothed = smoothRoadChainWithBezier(corner, 8, 5);
  assert.ok(smoothed.length >= 6, `Expected smooth Bezier corner samples, got ${smoothed.length}`);
  assert.ok(smoothed.some((p) => p.x > 32 && p.x < 40 && p.z > 0 && p.z < 8), "Expected rounded Bezier arc inside 90-deg corner");

  const career = createCareerStoryLoop();
  career.reset();
  const res1 = career.evaluate({ money: 400, ridesCount: 0, autopilotMeters: 0, homeRented: false, furnitureCount: 0, civicHonor: 20 });
  assert.equal(res1.newlyCompleted.length, 1);
  assert.equal(res1.newlyCompleted[0]!.id, "ch1_first_income");
  assert.equal(res1.state.completedCount, 1);
}

console.log("PASS autopilotL4: Stanley+PurePursuit 90-deg tracking, Bezier lane graph, career loop, and social ethics verified");
