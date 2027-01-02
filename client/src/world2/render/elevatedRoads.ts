import { alignLiedeDeck, isLiedeSpan } from "./liedeDeck";
import { surfaceCanvas } from "./surfaceKit";
import { createBridgeArchitecture } from "./bridgeArchitecture";
import { yuejiangWays, yuejiang } from "./xijiang";
import { crossingPart } from "./crossingGarden";
import * as THREE from "three";
import type { SliceRoad } from "../cityData";
import bridgeClearanceProfiles from "../data/bridgeClearanceProfiles.json";
import type { PhysicsWorld } from "../physics";
import { isElevatedRoad, isMotorTunnelMouth, ROAD_Y, carriagewayWidth, sidewalkWidth } from "./roads";
import { registerWetPavement } from "./wetPavement";

type Point = [number, number];
type Collider = ReturnType<PhysicsWorld["world"]["createCollider"]>;
type Approach = { x: number; z: number; dx: number; dz: number; width: number; height: number; grade: number; length: number; stairDown?: boolean };
type Profile = { road: SliceRoad; heights: number[]; widths: number[]; approaches: Approach[]; stairs: boolean; miterTurns?: boolean };
type Support = { x: number; z: number; height: number };
const nodeKey = ([x, z]: Point) => `${Math.round(x * 4)}:${Math.round(z * 4)}`;
const layer = (road: SliceRoad) => Math.max(1, road.layer ?? 0);
export const PEDESTRIAN_STEP_HEIGHT = 0.18;
const PEDESTRIAN_UNDERPASS_CLEARANCE = 2.65;
const pedestrian = (road: SliceRoad) => /^(footway|steps|cycleway|path|pedestrian|corridor)$/.test(road.kind);
const widthOf = carriagewayWidth;
const crossingHeight = (road: SliceRoad) => 5.3 + (layer(road) - 1) * 4.8;
const horizontalLength = (points: Point[]) => points.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - points[i]![0], z - points[i]![1]), 0);

/** A short cross-link between opposing stair flights is a level landing. */
function isStairTurnLanding(points: Point[], end: number): boolean {
  const before = points[end - 2], start = points[end - 1], finish = points[end], after = points[end + 1];
  if (!before || !start || !finish || !after) return false;
  const incoming = new THREE.Vector2(start[0] - before[0], start[1] - before[1]);
  const link = new THREE.Vector2(finish[0] - start[0], finish[1] - start[1]);
  const outgoing = new THREE.Vector2(after[0] - finish[0], after[1] - finish[1]);
  const length = link.length();
  if (length < 0.5 || length > 6 || Math.min(incoming.length(), outgoing.length()) < length * 1.35) return false;
  incoming.normalize();
  link.normalize();
  outgoing.normalize();
  return incoming.dot(outgoing) < -0.8 && Math.abs(incoming.dot(link)) < 0.55 && Math.abs(outgoing.dot(link)) < 0.55;
}

function extendStairTurnLandings(road: SliceRoad, heights: number[], approaches: Approach[]) {
  const points: Point[] = [];
  const adjustedHeights: number[] = [];
  const add = (point: Point, height: number) => {
    points.push(point);
    adjustedHeights.push(height);
  };
  const setback = (corner: Point, toward: Point, landingLength?: number): Point => {
    const distance = Math.hypot(toward[0] - corner[0], toward[1] - corner[1]);
    const t = landingLength === undefined ? Math.min(0.22, 1.25 / distance) : landingLength / distance;
    return [THREE.MathUtils.lerp(corner[0], toward[0], t), THREE.MathUtils.lerp(corner[1], toward[1], t)];
  };
  const endLanding = (point: Point, neighbor: Point, height: number, nextHeight: number) => {
    if (height < nextHeight + 0.12) return 0;
    const linked = approaches.filter((approach) => nodeKey([approach.x, approach.z]) === nodeKey(point));
    const length = Math.hypot(neighbor[0] - point[0], neighbor[1] - point[1]);
    if (length < 2) return 0;
    const x = (neighbor[0] - point[0]) / length, z = (neighbor[1] - point[1]) / length;
    for (const peer of linked) {
      const crossing = Math.abs(x * peer.dz - z * peer.dx);
      if (crossing < 0.55) continue;
      if (linked.length > 1 && (Math.abs(peer.grade) < 0.25 ||
          linked.some((other) => other.dx * peer.dx + other.dz * peer.dz < -0.8))) {
        // The flight must reach deck height before it enters the side of a
        // shared deck. Otherwise the deck edge is a step over the stair.
        return Math.min(length * 0.45, peer.width / (2 * crossing) + 0.18);
      }
    }
    const peer = linked.length === 1 ? linked[0] : undefined;
    const dot = peer ? x * peer.dx + z * peer.dz : 1;
    return dot > -0.88 && dot < 0.35 ? Math.min(length * 0.22, 1.25) : 0;
  };
  const last = road.points.length - 1;
  const startLanding = endLanding(road.points[0]!, road.points[1]!, heights[0]!, heights[1]!);
  const finalLanding = endLanding(road.points[last]!, road.points[last - 1]!, heights[last]!, heights[last - 1]!);
  for (let i = 0; i <= last; i++) {
    const point = road.points[i]!;
    const y = heights[i]!;
    if (i === last && finalLanding > 0) {
      add(setback(point, road.points[i - 1]!, finalLanding), y);
    }
    // Start and end the level area before the mitered corners so risers
    // and the wheel channel terminate square to the flight.
    if (isStairTurnLanding(road.points, i + 1)) add(setback(point, road.points[i - 1]!), y);
    add(point, y);
    if (isStairTurnLanding(road.points, i)) add(setback(point, road.points[i + 1]!), y);
    if (i === 0 && startLanding > 0) add(setback(point, road.points[1]!, startLanding), y);
  }
  return points.length > road.points.length ? { road: { ...road, points }, heights: adjustedHeights } : { road, heights };
}

/** Some mapped switchbacks are multiple flights separated by an untagged
 * short footway landing. Carry the deck elevation through those shared nodes. */
function stairNetwork(roads: SliceRoad[], decks: SliceRoad[]) {
  const steps = roads.filter((road) => road.kind === "steps" && (road.layer ?? 0) >= 0);
  const ends = (road: SliceRoad) => [nodeKey(road.points[0]!), nodeKey(road.points.at(-1)!)];
  const stepEnds = new Set(steps.flatMap(ends));
  const deckNodes = new Set(decks.filter(pedestrian).flatMap((road) => road.points.map(nodeKey)));
  const landings = roads.filter((road) => road.kind === "footway" && !isElevatedRoad(road) &&
    (road.layer ?? 0) === 0 && horizontalLength(road.points) <= 14 &&
    ends(road).some((key) => stepEnds.has(key)) && ends(road).every((key) => stepEnds.has(key) || deckNodes.has(key)));
  const candidates = [...steps, ...landings];
  const byNode = new Map<string, SliceRoad[]>();
  for (const road of candidates) for (const key of new Set(road.points.map(nodeKey))) {
    const ways = byNode.get(key) ?? [];
    ways.push(road);
    byNode.set(key, ways);
  }
  const connected = new Set<SliceRoad>();
  const queue: SliceRoad[] = [];
  function add(road: SliceRoad) {
    if (connected.has(road)) return;
    connected.add(road);
    queue.push(road);
  }
  for (const key of deckNodes) for (const road of byNode.get(key) ?? []) add(road);
  for (const road of steps) if (isElevatedRoad(road)) add(road);
  for (const road of queue) for (const point of road.points) {
    for (const peer of byNode.get(nodeKey(point)) ?? []) add(peer);
  }
  return { roads: queue, byNode, ends };
}

// Deck top to deck top. Allow for the upper slab, vehicle headroom and
// ordinary height variations across sloping carriageways.
const DECK_CROSSING_CLEARANCE = 5.7;
const APPROACH_MAX_GRADE = 0.085;
const SHORT_APPROACH_MAX_GRADE = 0.12;

// Layer changes can be tagged on just the last few metres of a long bridge.
// Spread an otherwise impassable drop back along the connected approach. Only
// constrain steep runs, leaving normal grades, underpasses and footways alone.
function foldedJunction(points: readonly Point[], i: number) {
  if (!i || i === points.length - 1) return false;
  const [x,z] = points[i]!, [a,b] = points[i-1]!, [c,d] = points[i+1]!;
  return (a-x)*(c-x)+(b-z)*(d-z) > 0.5*Math.hypot(a-x,b-z)*Math.hypot(c-x,d-z);
}

function easeShortMotorApproaches(profiles: Profile[], sources: ReadonlyMap<string, SliceRoad>) {
  const endpoints = new Map<string, {profile: Profile; index: number}[]>();
  const queue = new Set<Profile>();
  const limit = 0.16;
  for (const profile of profiles) {
    const {road, heights} = profile;
    if (pedestrian(road)) continue;
    for (const index of [0, heights.length - 1]) {
      const key = nodeKey(road.points[index]!);
      const group = endpoints.get(key) ?? [];
      group.push({profile,index});
      endpoints.set(key,group);
    }
    for (let i=1; i<heights.length; i++) {
      const a=road.points[i-1]!, b=road.points[i]!;
      if (Math.abs(heights[i]!-heights[i-1]!) > limit * Math.hypot(b[0]-a[0],b[1]-a[1])) {
        queue.add(profile);
        break;
      }
    }
  }
  // Include a branch meeting an interior mapped vertex, but never a coincident
  // interpolation sample from an unrelated flyover.
  const interior = new Map<Profile, number[]>();
  for (const profile of profiles) {
    if (pedestrian(profile.road)) continue;
    const source = sources.get(profile.road.id);
    if (!source) continue;
    for (let i=1; i<source.points.length-1; i++) {
      const vertex = source.points[i]!;
      const group = endpoints.get(nodeKey(vertex));
      if (!group) continue;
      const index = profile.road.points.indexOf(vertex);
      if (index < 0) continue;
      group.push({profile,index});
      const indices = interior.get(profile) ?? [];
      indices.push(index);
      interior.set(profile,indices);
    }
  }
  // Decks at the same mapped fork must share a grade while the two
  // carriageways still overlap. Never join an interpolated crossing.
  type Arm = { profile: Profile; index: number; step: number };
  const align = (a: Arm, b: Arm) => {
    const p = a.profile, q = b.profile;
    if (p === q || Math.abs(p.heights[a.index]! - q.heights[b.index]!) > 0.1) return;
    const [x, z] = p.road.points[a.index]!;
    const [bx0, bz0] = q.road.points[b.index]!;
    if (x !== bx0 || z !== bz0) return;
    const [ax, az] = p.road.points[a.index + a.step]!;
    const [bx, bz] = q.road.points[b.index + b.step]!;
    const dot = (ax - x) * (bx - x) + (az - z) * (bz - z);
    if (dot <= 0.8 * Math.hypot(ax - x, az - z) * Math.hypot(bx - x, bz - z)) return;

    let i = a.index, j = b.index, u = 0, v = 0;
    // Walk both independently sampled centre lines in distance order.
    while (Math.max(u, v) < 150) {
      const m = i + a.step, n = j + b.step;
      const c = p.road.points[i]!, d = q.road.points[j]!;
      const e = p.road.points[m], f = q.road.points[n];
      if (!e || !f) break;
      const nextU = u + Math.hypot(e[0] - c[0], e[1] - c[1]);
      const nextV = v + Math.hypot(f[0] - d[0], f[1] - d[1]);
      if (nextU <= nextV) { i = m; u = nextU; }
      else { j = n; v = nextV; }
      if (i === a.index || j === b.index) continue;
      if (!i || !j || i === p.heights.length - 1 || j === q.heights.length - 1) break;
      const [px, pz] = p.road.points[i]!, [qx, qz] = q.road.points[j]!;
      if (Math.hypot(px - qx, pz - qz) > (p.widths[i]! + q.widths[j]!) / 2) break;
      // Allow the normal rise along the sampling offset and a 3 cm seam.
      const delta = limit * Math.abs(u - v) + 0.03;
      if (p.heights[i]! > q.heights[j]! + delta) {
        p.heights[i] = q.heights[j]! + delta;
        queue.add(p);
      } else if (q.heights[j]! > p.heights[i]! + delta) {
        q.heights[j] = p.heights[i]! + delta;
        queue.add(q);
      }
    }
  };
  const forks: Arm[][] = [];
  for (const group of endpoints.values()) {
    if (group.length < 2) continue;
    const arms: Arm[] = [];
    for (const { profile, index } of group) {
      if (index > 0) arms.push({ profile, index, step: -1 });
      if (index < profile.heights.length - 1) arms.push({ profile, index, step: 1 });
    }
    forks.push(arms);
  }
  // A short connector can share pavement with forks at both ends.
  // Sweep back to propagate the far merge to the first set of lanes.
  const alignFork = (arms: Arm[]) => {
    for (let i = 1; i < arms.length; i++) {
      for (let j = 0; j < i; j++) align(arms[i]!, arms[j]!);
    }
  };
  for (const arms of forks) alignFork(arms);
  for (let i = forks.length - 1; i >= 0; i--) {
    const arms = forks[i]!;
    if (arms.some(arm => queue.has(arm.profile))) alignFork(arms);
  }
  for (const profile of queue) {
    queue.delete(profile);
    const {road, heights} = profile;
    const last = heights.length - 1;
    const joints = [0, last, ...(interior.get(profile) ?? [])];
    const before = joints.map(i => heights[i]!);
    // A mapped slip road can fold back at the junction (SkyPier).
    // Both halves occupy the same pavement until their widths separate.
    const flat = new Set<number>();
    for (const at of interior.get(profile) ?? []) {
      if (!foldedJunction(road.points, at)) continue;
      const [x,z] = road.points[at]!;
      let lo = at, hi = at;
      const near = ([px,pz]: Point) => Math.hypot(px-x,pz-z) < profile.widths[at]! * 1.45;
      while (lo > 0 && near(road.points[lo-1]!)) lo--;
      while (hi < last && near(road.points[hi+1]!)) hi++;
      for (let i = lo; i < hi; i++) flat.add(i);
    }
    for (const step of [1, -1]) {
      const end = step === 1 ? last : 0;
      for (let i=last-end; i!==end; i+=step) {
        const a=road.points[i]!, b=road.points[i+step]!;
        const cap = heights[i]! + (flat.has(Math.min(i, i+step)) ? 0 : limit * Math.hypot(b[0]-a[0],b[1]-a[1]));
        if (heights[i+step]! > cap) heights[i+step] = cap;
      }
    }
    joints.forEach((at,k) => {
      if (before[k]! - heights[at]! < 0.001) return;
      for (const {profile: peer,index} of endpoints.get(nodeKey(road.points[at]!))!) {
        if (peer === profile || Math.abs(peer.heights[index]! - before[k]!) > 0.1 ||
            peer.heights[index]! <= heights[at]!) continue;
        peer.heights[index] = heights[at]!;
        queue.add(peer);
      }
    });
  }
}

function separateCrossingMotorDecks(profiles: readonly Profile[], sources: ReadonlyMap<string, SliceRoad>) {
  type Deck = { profile: Profile; source: SliceRoad; distance: number[]; base: number[]; ceiling: number[]; halfWidth: number; grade: number };
  type Span = { deck: Deck; a: Point; b: Point; start: number; length: number };
  type Joint = { deck: Deck; index: number; end: boolean };
  const spans = new Map<string, Span[]>();
  const joints = new Map<string, Joint[]>();
  type Crossing = { lower: Deck; upperStart: number; upperEnd: number; lowerStart: number; lowerEnd: number };
  const crossings = new Map<Deck, Crossing[]>();
  const changed = new Set<Deck>();
  const decks: Deck[] = [];
  const roadPriority = (r: SliceRoad) => /^(motorway|trunk|primary)$/.test(r.kind) ? 2 : r.kind.endsWith("_link") ? 0 : 1;
  const mappedLayer = (deck: Deck) => deck.source.layer ?? 0;
  const compare = (a: Deck, b: Deck) => mappedLayer(a) - mappedLayer(b) ||
    roadPriority(a.source) - roadPriority(b.source) || a.source.id.localeCompare(b.source.id);
  const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx;
  const firstSampleAt = (distances: number[], value: number) => {
    let low = 0, high = distances.length - 1;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (distances[mid]! < value) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  const highestAlong = (deck: Deck, start: number, end: number) => {
    const first = firstSampleAt(deck.distance, start);
    const last = firstSampleAt(deck.distance, end);
    let highest = -Infinity;
    for (let i = Math.max(0, first - 1); i <= last; i++) highest = Math.max(highest, deck.profile.heights[i]!);
    return highest;
  };
  const check = (one: Span, two: Span) => {
    const { a, b } = one;
    const vx = b[0] - a[0], vz = b[1] - a[1];
    const wx = two.b[0] - two.a[0], wz = two.b[1] - two.a[1];
    const det = cross(vx, vz, wx, wz);
    const sine = Math.abs(det) / (one.length * two.length);
    // Shallow joins and parallel carriageways are handled by the deck seams.
    if (sine < 0.25) return;
    const dx = two.a[0] - a[0], dz = two.a[1] - a[1];
    const t = cross(dx, dz, wx, wz) / det;
    const u = cross(dx, dz, vx, vz) / det;
    if (t < 0 || t > 1 || u < 0 || u > 1) return;
    const key = nodeKey([a[0] + vx * t, a[1] + vz * t]);
    const atNode = joints.get(key);
    if (atNode?.some((joint) => joint.deck === one.deck) && atNode.some((joint) => joint.deck === two.deck) &&
        (mappedLayer(one.deck) === mappedLayer(two.deck) || atNode.some((joint) =>
          joint.end && (joint.deck === one.deck || joint.deck === two.deck)))) return;

    const [upper, lower, upperT, lowerT] = compare(one.deck, two.deck) > 0 ? [one, two, t, u] : [two, one, u, t];
    const cosine = Math.abs(vx * wx + vz * wz) / (one.length * two.length);
    const uMid = upper.start + upper.length * upperT;
    const lMid = lower.start + lower.length * lowerT;
    const uExtent = (lower.deck.halfWidth + upper.deck.halfWidth * cosine + 0.6) / sine;
    const lExtent = (upper.deck.halfWidth + lower.deck.halfWidth * cosine + 0.6) / sine;
    const entry = { lower: lower.deck, upperStart: uMid - uExtent, upperEnd: uMid + uExtent,
      lowerStart: lMid - lExtent, lowerEnd: lMid + lExtent };
    const bucket = crossings.get(upper.deck);
    if (bucket) bucket.push(entry);
    else crossings.set(upper.deck, [entry]);
  };

  for (const profile of profiles) {
    if (pedestrian(profile.road)) continue;
    const source = sources.get(profile.road.id)!;
    const points = profile.road.points;
    const distance = [0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      distance.push(distance[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const base = profile.heights.slice();
    const lastDistance = distance.at(-1)!;
    // Preserve the gentler limit on normal approaches. An existing steep
    // ramp can use more of its mapped run without making it steeper.
    let grade = APPROACH_MAX_GRADE;
    for (let i = 1; i < base.length; i++) {
      const run = distance[i]! - distance[i - 1]!;
      if (run > 0.001) grade = Math.max(grade, Math.min(SHORT_APPROACH_MAX_GRADE, Math.abs(base[i]! - base[i - 1]!) / run));
    }
    const ceiling = distance.map((fromStart, i) => Math.max(base[i]!, Math.min(
      base[0]! < 0.25 ? base[0]! + fromStart * grade : Infinity,
      base.at(-1)! < 0.25 ? base.at(-1)! + (lastDistance - fromStart) * grade : Infinity,
    )));
    const deck = { profile, source, distance, base, ceiling, halfWidth: widthOf(source) / 2, grade };
    decks.push(deck);
    const original = new Set(source.points);
    for (let i = 0; i < points.length; i++) {
      if (!original.has(points[i]!)) continue;
      const key = nodeKey(points[i]!);
      const joint = { deck, index: i, end: i === 0 || i === points.length - 1 };
      const bucket = joints.get(key);
      if (bucket) bucket.push(joint);
      else joints.set(key, [joint]);
    }
  }

  const cell = 48;
  for (const deck of decks) {
    let start = 0;
    const points = deck.source.points;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.001) continue;
      const span = { deck, a, b, start, length };
      start += length;
      const tested = new Set<Span>();
      for (let gx = Math.floor(Math.min(a[0], b[0]) / cell); gx <= Math.floor(Math.max(a[0], b[0]) / cell); gx++) {
        for (let gz = Math.floor(Math.min(a[1], b[1]) / cell); gz <= Math.floor(Math.max(a[1], b[1]) / cell); gz++) {
          const k = `${gx}:${gz}`;
          const bucket = spans.get(k) ?? [];
          for (const other of bucket) {
            if (other.deck === deck || tested.has(other)) continue;
            tested.add(other);
            check(span, other);
          }
          bucket.push(span);
          spans.set(k, bucket);
        }
      }
    }
  }

  // The new clearance tapers along the road and through its actual joins.
  // Keep ground abutments pinned, including on short neighbouring segments.
  const extendApproaches = () => {
    for (const deck of changed) {
      changed.delete(deck);
      const { distance, profile: { heights, road }, base } = deck;
      const last = heights.length - 1;
      const raise = (i: number, height: number) => {
        const next = Math.min(deck.ceiling[i]!, height);
        if (next > heights[i]!) heights[i] = next;
      };
      for (let i = 1; i <= last; i++) raise(i, heights[i - 1]! - deck.grade * (distance[i]! - distance[i - 1]!));
      for (let i = last - 1; i >= 0; i--) raise(i, heights[i + 1]! - deck.grade * (distance[i + 1]! - distance[i]!));
      const sourceNodes = new Set(deck.source.points);
      for (let i = 0; i <= last; i++) {
        if (heights[i]! <= base[i]! + 0.001 || !sourceNodes.has(road.points[i]!)) continue;
        for (const { deck: peer, index, end } of joints.get(nodeKey(road.points[i]!)) ?? []) {
          if (peer === deck || (!end && i !== 0 && i !== last) ||
              Math.abs(base[i]! - peer.base[index]!) > 1.85 || peer.base[index]! < 0.25 ||
              peer.ceiling[index]! < heights[i]! - 0.001 ||
              peer.profile.heights[index]! >= heights[i]! - 0.001) continue;
          peer.profile.heights[index] = heights[i]!;
          changed.add(peer);
        }
      }
    }
  };

  // In a three-level interchange, clearance for the highest deck uses
  // the corrected middle deck. Calculate the spans in vertical order.
  for (const [deck, overlaps] of [...crossings].sort(([a], [b]) => compare(a, b))) {
    for (const { lower, upperStart, upperEnd, lowerStart, lowerEnd } of overlaps) {
      const target = highestAlong(lower, lowerStart, lowerEnd) + DECK_CROSSING_CLEARANCE;
      const from = Math.max(0, firstSampleAt(deck.distance, upperStart) - 1);
      const to = firstSampleAt(deck.distance, upperEnd);
      for (let i = from; i <= to; i++) {
        const next = Math.min(deck.ceiling[i]!, target);
        if (deck.profile.heights[i]! >= next) continue;
        deck.profile.heights[i] = next;
        changed.add(deck);
      }
    }
    extendApproaches();
  }
}

// These longitudinal profiles resolve constrained approaches as a group.
// Their anchor heights are shared by the render deck, rails and colliders.
const clearanceProfiles: Readonly<Record<string, {
  start: number[];
  end: number[];
  length: number;
  points: number[][];
}>> = bridgeClearanceProfiles;

function applyBridgeClearanceProfile(profile: Profile) {
  const repair = clearanceProfiles[profile.road.id];
  if (!repair) return;
  const { points } = profile.road;
  const first = points[0]!, last = points.at(-1)!;
  // A clipped way or changed alignment must continue to use the live planner.
  if (Math.hypot(first[0] - repair.start[0]!, first[1] - repair.start[1]!) > 0.02 ||
      Math.hypot(last[0] - repair.end[0]!, last[1] - repair.end[1]!) > 0.02 ||
      Math.abs(horizontalLength(points) - repair.length) > 0.05) return;
  let distance = 0;
  let anchor = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) distance += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
    while (anchor + 2 < repair.points.length && distance > repair.points[anchor + 1]![0]!) anchor++;
    const [start, from] = repair.points[anchor]!;
    const [end, to] = repair.points[anchor + 1]!;
    profile.heights[i] = THREE.MathUtils.lerp(from!, to!, THREE.MathUtils.clamp((distance - start!) / (end! - start!), 0, 1));
  }
}

// At these Shenzhen interchanges the surveyed at-grade lanes pass the first
// few metres of the OSM "bridge" way. The adjoining ways carry the abutments.
// Continue the grade on those aligned approaches instead of starting it over
// the traffic lanes themselves.
const SHAHE_APPROACHES: Record<string, readonly [string | null, string | null]> = {
  r25529163: ["r1466213100", "r1463622147"],
  r25529187: ["r1463622135", "r25529188"],
  r220885821: ["r1463622136", "r220885830"],
  r220885829: ["r1315349880", "r1463622149"],
  r586124745: ["r96326141", null],
  r962785757: ["r783215146", "r962785767"],
  r962785761: ["r783215147", "r962785764"],
};

function extendShaheClearance(profile: Profile, roads: ReadonlyMap<string, SliceRoad>): void {
  const approaches = SHAHE_APPROACHES[profile.road.id];
  if (!approaches) return;
  const { points } = profile.road;
  const minDeck = 5.65;
  const extension = (id: string | null, at: Point): Point[] => {
    const road = id && roads.get(id);
    if (!road) return [];
    const path = nodeKey(road.points[0]!) === nodeKey(at) ? road.points :
      nodeKey(road.points.at(-1)!) === nodeKey(at) ? [...road.points].reverse() : [];
    const approach: Point[] = [];
    let remaining = 72;
    for (let i = 1; i < path.length && remaining > 0.01; i++) {
      const [ax, az] = path[i - 1]!, [bx, bz] = path[i]!;
      const span = Math.hypot(bx - ax, bz - az);
      const run = Math.min(remaining, span);
      if (run < 0.01) continue;
      const count = Math.ceil(run / 1.35);
      for (let j = 1; j <= count; j++) {
        const t = j * run / (count * span);
        approach.push([THREE.MathUtils.lerp(ax, bx, t), THREE.MathUtils.lerp(az, bz, t)]);
      }
      remaining -= run;
    }
    return approach;
  };
  const lead = extension(approaches[0], points[0]!);
  const tail = extension(approaches[1], points.at(-1)!);
  if (!lead.length && !tail.length) return;
  // Repair the lower carriageway clearance; retain any higher deck such as a
  // connection to a second viaduct and ease into an unchanged joint.
  const deckLength = horizontalLength(points);
  let along = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) along += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
    const entry = lead.length ? 1 : THREE.MathUtils.smoothstep(along, 0, 36);
    const exit = tail.length ? 1 : THREE.MathUtils.smoothstep(deckLength - along, 0, 36);
    profile.heights[i] = Math.max(minDeck * Math.min(entry, exit), profile.heights[i]!);
  }
  const runHeights = (at: Point, path: Point[], deckY: number) => {
    const length = horizontalLength([at, ...path]);
    let travel = 0;
    return path.map((p, i) => {
      const prior = path[i - 1] ?? at;
      travel += Math.hypot(p[0] - prior[0], p[1] - prior[1]);
      return deckY * (1 - THREE.MathUtils.smoothstep(travel, 0, length));
    });
  };
  const leadY = runHeights(points[0]!, lead, profile.heights[0]!);
  const tailY = runHeights(points.at(-1)!, tail, profile.heights.at(-1)!);
  const entryWidth = profile.widths[0]!;
  const exitWidth = profile.widths.at(-1)!;
  profile.road = { ...profile.road, points: [...lead.reverse(), ...points, ...tail] };
  profile.heights = [...leadY.reverse(), ...profile.heights, ...tailY];
  profile.widths = [...lead.map(() => entryWidth), ...profile.widths, ...tail.map(() => exitWidth)];
}

const FOOTBRIDGE_LANDINGS: Readonly<Record<string, {
  span: Point[];
  entry?: [Point, Point];
  exit?: [Point, Point];
  end?: Point | null;
}>> = {
  // 后海大道: both flights follow the paths along the boulevard.
  r238454309: {
    span: [[-2435.06, 4800.25], [-2477.61, 4806.32]],
    entry: [[-2435.40, 4798.05], [-2437.87, 4782.02]],
    exit: [[-2477.16, 4808.48], [-2473.85, 4824.36]],
  },
  // 海德二道: the middle node is the connection to the mall walkway.
  r775709343: {
    span: [[-2217.76, 3099.62], [-2216.08, 3086.6], [-2215.06, 3076.03]],
    entry: [[-2215.55, 3099.89], [-2199.46, 3101.90]],
    exit: [[-2212.87, 3076.30], [-2196.79, 3078.31]],
  },
  // 深圳湾大街: the southern walkway is the landing at 天利中央广场.
  r775735664: {
    span: [[-2294.87, 3084.57], [-2292.95, 3069.54], [-2292.55, 3066.37]],
    end: null,
  },
  // 海岸城西座: turn the flights in the verge clear of the building face.
  r775735666: {
    span: [[-2077.33, 3103.67], [-2075.87, 3092.88]],
    end: [-2076.21, 3095.36],
    exit: [[-2077.99, 3095.08], [-2093.98, 3092.54]],
  },
  r775735667: {
    span: [[-2008.07, 3112.61], [-2006.53, 3101.71]],
    end: [-2006.81, 3103.69],
    exit: [[-2008.60, 3103.50], [-2024.71, 3101.81]],
  },
  r775735668: {
    span: [[-1777.81, 3147.53], [-1776.30, 3135.66], [-1775.66, 3130.67]],
    exit: [[-1773.47, 3130.94], [-1757.39, 3132.94]],
  },
  r775735669: {
    span: [[-1913.80, 3124.37], [-1912.35, 3113.43]],
    exit: [[-1910.16, 3113.70], [-1894.08, 3115.70]],
  },
  // The mapped stairway already reaches the south verge. Add the missing north flight.
  r775735697: {
    span: [[-2249.56, 3092.53], [-2249.42, 3091.39], [-2248.37, 3082.74], [-2247.08, 3072.13]],
    entry: [[-2251.18, 3093.71], [-2264.12, 3103.11]],
  },
};

function applyFootbridgeLandings(profile: Profile, road: SliceRoad, heightsByRoad: Map<SliceRoad, number[]>): void {
  const repair = FOOTBRIDGE_LANDINGS[road.id];
  if (!repair || repair.span.length !== road.points.length || road.points.some(([x, z], i) =>
    Math.hypot(x - repair.span[i]![0], z - repair.span[i]![1]) > 0.02)) return;

  const spanHeight = crossingHeight(road);
  const span = repair.end === undefined ? road.points : road.points.slice(0, -1);
  if (repair.end) span.push(repair.end);
  const entry = repair.entry ? [...repair.entry].reverse() : [];
  const exit = repair.exit ?? [];
  const points = [...entry, ...span, ...exit];
  const heights = points.map((_, i) =>
    (i === 0 && entry.length > 0) || (i === points.length - 1 && exit.length > 0) ? 0 : spanHeight);
  const width = widthOf(road);
  profile.road = { ...road, points };
  profile.heights = heights;
  profile.widths = points.map(() => width);
  profile.miterTurns = true;
  const mappedNodes = new Set(span);
  heightsByRoad.set(road, road.points.map((point) => mappedNodes.has(point) ? spanHeight : 0));
}

/** Joins require a shared mapped node. An XZ crossing alone never connects
 * upper and lower decks. Stairways can connect to a path with another layer tag. */
export function planElevatedRoads(roads: readonly SliceRoad[]): Profile[] {
  const valid = roads.filter((road) =>
    road.points.length >= 2 &&
    !/^(proposed|construction|abandoned|razed)$/i.test(road.kind) &&
    road.points.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z)),
  ).map((road) => {
    if (!pedestrian(road)) return road;
    // Detail tiles can add a second point only centimeters from the same
    // mapped joint. Remove that tiny segment before calculating the normals.
    const points = road.points.filter((point, i) =>
      i === road.points.length - 1 || nodeKey(point) !== nodeKey(road.points[i + 1]!));
    return points.length === road.points.length ? road : { ...road, points };
  }).filter((road) => road.points.length >= 2);
  const decks = valid.filter((road) => isElevatedRoad(road) && road.kind !== "steps");
  // Spatial index of ground-level motor roads so NO elevated bridge or footbridge ramp
  // can ever dip below 5.3 m clearance across a perpendicular drivable carriageway!
  const MOTOR_CELL = 64;
  type MotorSeg = { ax: number; az: number; bx: number; bz: number; clearR: number; roadId: string; layer: number; service: boolean };
  const motorGrid = new Map<string, MotorSeg[]>();
  const elevatedMotorGrid = new Map<string, MotorSeg[]>();
  const groundMotorByNode = new Map<string, Set<string>>();
  for (const r of valid) {
    if (pedestrian(r) || (r.tunnel && r.tunnel !== "no")) continue;
    const elevated = isElevatedRoad(r);
    if (!elevated && (r.layer ?? 0) !== 0) continue;
    const clearR = widthOf(r) * 0.5 + 2.8;
    if (!elevated) for (const pt of r.points) {
      const nk = nodeKey(pt);
      let s = groundMotorByNode.get(nk);
      if (!s) { s = new Set(); groundMotorByNode.set(nk, s); }
      s.add(r.id);
    }
    for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1]!;
      const [bx, bz] = r.points[i]!;
      const seg: MotorSeg = { ax, az, bx, bz, clearR, roadId: r.id, layer: layer(r), service: r.kind === "service" };
      const x0 = Math.floor((Math.min(ax, bx) - clearR) / MOTOR_CELL);
      const x1 = Math.floor((Math.max(ax, bx) + clearR) / MOTOR_CELL);
      const z0 = Math.floor((Math.min(az, bz) - clearR) / MOTOR_CELL);
      const z1 = Math.floor((Math.max(az, bz) + clearR) / MOTOR_CELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = `${gx},${gz}`;
          const b = motorGrid.get(k);
          if (b) b.push(seg);
          else motorGrid.set(k, [seg]);
          if (elevated) {
            const upper = elevatedMotorGrid.get(k);
            if (upper) upper.push(seg);
            else elevatedMotorGrid.set(k, [seg]);
          }
        }
      }
    }
  }
  const isOverMotorRoad = (px: number, pz: number, ignoreRoadIds?: Set<string>): boolean => {
    const bucket = motorGrid.get(`${Math.floor(px / MOTOR_CELL)},${Math.floor(pz / MOTOR_CELL)}`);
    if (!bucket) return false;
    for (let i = 0; i < bucket.length; i++) {
      const s = bucket[i]!;
      if (ignoreRoadIds && ignoreRoadIds.has(s.roadId)) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const len2 = dx * dx + dz * dz;
      const t = len2 > 1e-4 ? THREE.MathUtils.clamp(((px - s.ax) * dx + (pz - s.az) * dz) / len2, 0, 1) : 0;
      const fx = s.ax + dx * t, fz = s.az + dz * t;
      if ((px - fx) ** 2 + (pz - fz) ** 2 <= s.clearR * s.clearR) return true;
    }
    return false;
  };
  const inferredDeckHeights = new Map<SliceRoad, number>();
  const deckHeight = (road: SliceRoad) => {
    if ((!pedestrian(road) && road.kind !== "service") || layer(road) < 3) return crossingHeight(road);
    const cached = inferredDeckHeights.get(road);
    if (cached !== undefined) return cached;
    // High OSM layer values specify draw order, not height in storeys.
    // Raise a footbridge above a lower viaduct only where one actually crosses it.
    let height = 5.3;
    for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
      const count = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
      for (let j = 0; j <= count; j++) {
        const x = THREE.MathUtils.lerp(ax, bx, j / count), z = THREE.MathUtils.lerp(az, bz, j / count);
        for (const seg of elevatedMotorGrid.get(`${Math.floor(x / MOTOR_CELL)},${Math.floor(z / MOTOR_CELL)}`) ?? []) {
          if (seg.roadId === road.id || seg.layer >= layer(road) || seg.service) continue;
          const dx = seg.bx - seg.ax, dz = seg.bz - seg.az;
          const t = THREE.MathUtils.clamp(((x - seg.ax) * dx + (z - seg.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          if (Math.hypot(x - seg.ax - dx * t, z - seg.az - dz * t) < seg.clearR) {
            height = Math.max(height, 5.3 + (seg.layer - 1) * 4.8 + DECK_CROSSING_CLEARANCE);
          }
        }
      }
    }
    inferredDeckHeights.set(road, height);
    return height;
  };
  const byNode = new Map<string, Array<{ road: SliceRoad; at: number }>>();
  const addNodes = (road: SliceRoad) => {
    road.points.forEach((point, at) => {
      const key = nodeKey(point);
      const list = byNode.get(key);
      if (list) list.push({ road, at });
      else byNode.set(key, [{ road, at }]);
    });
  };
  for (const road of decks) addNodes(road);
  const groundFootNodes = new Set(valid.filter((road) => pedestrian(road) && !isElevatedRoad(road))
    .flatMap((road) => road.points.map(nodeKey)));
  const stairs = stairNetwork(valid, decks);
  for (const road of stairs.roads) addNodes(road);
  const profiles: Profile[] = [];
  const sourceById = new Map(valid.map((road) => [road.id, road]));
  const heightsByRoad = new Map<SliceRoad, number[]>();

  type DeckMeta = {
    road: SliceRoad;
    length: number;
    foot: boolean;
    tall: number;
    clearance: number;
    bridgeWidth: number;
    effStart: number;
    effEnd: number;
    profileIdx: number;
  };
  const deckMetas: DeckMeta[] = [];

  const sampleDeckProfile = (
    road: SliceRoad,
    length: number,
    foot: boolean,
    tall: number,
    clearance: number,
    bridgeWidth: number,
    effStart: number,
    effEnd: number,
  ): { points: Point[]; heights: number[]; widths: number[]; origHeights: number[] } => {
    const bothVary = Math.abs(effStart - clearance) > 0.05 && Math.abs(effEnd - clearance) > 0.05;
    const steepFootApproach = foot && Math.max(Math.abs(effStart - clearance), Math.abs(effEnd - clearance)) > 0.36 * length;
    const maxRampFrac = bothVary ? (steepFootApproach ? 0.5 : 0.48) : (effStart || effEnd ? (steepFootApproach ? 1 : 0.92) : 0.47);
    const defaultRamp = Math.min(foot ? Math.max(20, clearance / 0.14) : clearance / 0.065, length * maxRampFrac);
    const points: Point[] = [];
    const distances: number[] = [];
    let along = 0;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!, b = road.points[i]!;
      const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (span < 0.001) continue;
      const count = Math.ceil(span / 1.35);
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        const t = j / count;
        const pt: Point = j === 0 ? a : j === count ? b : [THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)];
        points.push(pt);
        distances.push(along + t * span);
      }
      along += span;
    }
    const highestEnd = Math.max(effStart, effEnd);
    if (foot && highestEnd > 0.25 && highestEnd < clearance &&
        !points.some(([x, z]) => isOverMotorRoad(x, z))) {
      // A ramp down into a park follows its landing height. Keeping the
      // nominal road-clearance crest here creates a hump before the joint.
      clearance = highestEnd;
    }
    // For pedestrian bridges crossing a motor road, shorten the ramp length smoothly so
    // the deck reaches full clearance BEFORE entering the motor carriageway rather than
    // hard-snapping mid-ramp into an unclimbable vertical cliff.
    let rampStart = defaultRamp;
    let rampEnd = defaultRamp;
    if (foot && (effStart < tall - 0.1 || effEnd < tall - 0.1)) {
      const minRamp = Math.max(8, tall / 0.65);
      let firstRoadDist = Infinity;
      let lastRoadDist = -Infinity;
      for (let i = 0; i < points.length; i++) {
        const pt = points[i]!;
        if (isOverMotorRoad(pt[0], pt[1])) {
          const d = distances[i]!;
          if (d < firstRoadDist) firstRoadDist = d;
          if (d > lastRoadDist) lastRoadDist = d;
        }
      }
      if (effStart < tall - 0.1 && firstRoadDist < rampStart && firstRoadDist > 4) {
        rampStart = Math.max(minRamp, Math.min(rampStart, firstRoadDist));
      }
      if (effEnd < tall - 0.1 && (length - lastRoadDist) < rampEnd && (length - lastRoadDist) > 4) {
        rampEnd = Math.max(minRamp, Math.min(rampEnd, length - lastRoadDist));
      }
    }
    const junctionLanding = (point: Point, height: number) => {
      if (!foot || height < 0.25) return 0;
      return (byNode.get(nodeKey(point)) ?? []).some(({ road: peer, at }) =>
        peer !== road && pedestrian(peer) && at > 0 && at < peer.points.length - 1 &&
        peer.points.slice(1, -1).some((other) => other !== peer.points[at] &&
          Math.hypot(other[0] - point[0], other[1] - point[1]) <= 4.5 &&
          (byNode.get(nodeKey(other)) ?? []).some(({ road: branch }) => branch !== peer && pedestrian(branch))))
        ? Math.min(1.8, length * 0.12) : 0;
    };
    const startLanding = junctionLanding(road.points[0]!, effStart);
    const endLanding = junctionLanding(road.points.at(-1)!, effEnd);
    const heights: number[] = [];
    const widths: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const distance = distances[i]!;
      const rampBlend = (d: number, run: number, rise: number) => {
        return foot && Math.abs(rise) > 0.36 * run
          ? THREE.MathUtils.clamp(d / run, 0, 1)
          : THREE.MathUtils.smoothstep(d, 0, run);
      };
      const left = rampBlend(Math.max(0, distance - startLanding), Math.max(0.01, rampStart - startLanding), effStart - clearance);
      const right = rampBlend(Math.max(0, length - distance - endLanding), Math.max(0.01, rampEnd - endLanding), effEnd - clearance);
      const h = clearance + (effStart - clearance) * (1 - left) + (effEnd - clearance) * (1 - right);
      heights.push(h);
      widths.push(bridgeWidth);
    }
    if (foot) {
      const branchNodes = road.points.slice(1, -1)
        .filter((p) => (byNode.get(nodeKey(p)) ?? []).some(({ road: peer }) => peer !== road && pedestrian(peer)))
        .map((p) => points.indexOf(p)).filter((i) => i >= 0);
      for (let i = 1; i < branchNodes.length; i++) {
        const from = branchNodes[i - 1]!, to = branchNodes[i]!;
        if (distances[to]! - distances[from]! > 4.5) continue;
        // Two adjacent branches share one level landing. A separate rise
        // through each mouth leaves isolated treads and rails across the turn.
        const height = Math.min(heights[from]!, heights[to]!);
        for (let j = 1; j < points.length - 1; j++) {
          const distance = distances[j]!;
          const gap = Math.max(0, distances[from]! - distance, distance - distances[to]!);
          const blend = 1 - THREE.MathUtils.smoothstep(gap, 0.85, 4.5);
          heights[j] = THREE.MathUtils.lerp(heights[j]!, height, blend);
        }
      }
    }
    const origHeights = road.points.map((p) => {
      const idx = points.indexOf(p);
      return idx >= 0 ? heights[idx]! : clearance;
    });
    return { points, heights, widths, origHeights };
  };

  // Layer describes a way, not the elevation of its individual vertices.
  // For a large layer change require the exact mapped vertex and an
  // approach parallel to the main carriageway, not just a nearby node.
  const mergesAtVertex = (road: SliceRoad, point: Point, peer: SliceRoad, at: number) => {
    const [x, z] = point;
    const vertex = peer.points[at]!;
    if (vertex[0] !== x || vertex[1] !== z) return false;
    const [a, b] = road.points.at(point === road.points[0] ? 1 : -2)!;
    const aligned = ([c, d]: Point) => {
      const scale = Math.hypot(a - x, b - z) * Math.hypot(c - x, d - z);
      return scale > 0 && (a - x) * (c - x) + (b - z) * (d - z) > 0.9 * scale;
    };
    return aligned(peer.points[at - 1]!) || aligned(peer.points[at + 1]!);
  };
  const connectedPeersAt = (road: SliceRoad, foot: boolean, point: Point) => {
    const k = nodeKey(point);
    return (byNode.get(k) ?? []).filter(({ road: peer, at }) => peer !== road &&
      (foot ? pedestrian(peer) : !pedestrian(peer) &&
        (Math.abs(layer(peer) - layer(road)) <= 1 || at === 0 || at === peer.points.length - 1 ||
          mergesAtVertex(road, point, peer, at))));
  };

  for (const road of decks) {
    const length = horizontalLength(road.points);
    if (length < 0.5) continue;
    const foot = pedestrian(road);
    const tall = deckHeight(road);
    // The first point of a mapped loop is a seam in the same deck, even if
    // its only access connects at an interior node on the opposite side.
    const closedFootDeck = foot && road.points.length >= 4 &&
      nodeKey(road.points[0]!) === nodeKey(road.points.at(-1)!);
    const endHeight = (point: Point) => {
      if (closedFootDeck) return tall;
      if (!foot && (groundMotorByNode.has(nodeKey(point)) || isMotorTunnelMouth(point))) return 0;
      const peers = connectedPeersAt(road, foot, point);
      if (!peers.length) return 0;
      return foot ? tall : Math.max(tall, ...peers.map(({ road: peer }) => deckHeight(peer)));
    };
    const start = endHeight(road.points[0]!);
    const end = endHeight(road.points.at(-1)!);
    if (road.bridge === "viaduct" && (foot || road.kind === "service") && (start > 0) !== (end > 0)) {
      const looseEnd = nodeKey(start > 0 ? road.points.at(-1)! : road.points[0]!);
      const connectsToGround = (foot ? groundFootNodes : groundMotorByNode).has(looseEnd);
      // Do not invent a near-vertical descent from a dangling access spur.
      if (!connectsToGround && length < 12 && Math.max(start, end) / length > (foot ? 0.85 : 0.30)) continue;
    }

    // Collect ground-level motor roads directly connected to this motor bridge's own start/end
    // abutments so a drivable highway bridge ALWAYS ramps smoothly from y = 0 at its entrance
    // instead of creating a 5.3m vertical cliff wall!
    const connectedGroundIds = new Set<string>();
    if (!foot) {
      for (const endPt of [road.points[0]!, road.points.at(-1)!]) {
        const linked = groundMotorByNode.get(nodeKey(endPt));
        if (linked) for (const id of linked) connectedGroundIds.add(id);
      }
    }
    // Check if this elevated bridge crosses any NON-connected ground-level motor road
    const crossesMotorRoad = road.points.some(([px, pz]) => isOverMotorRoad(px, pz, foot ? undefined : connectedGroundIds));
    // Any bridge crossing a motor road reaches full >= 5.3m clearance when long enough,
    // but short ground-to-ground road bridges (start === 0 && end === 0) must cap crest
    // height so smoothstep ramps never turn into unclimbable 35–45° arches.
    const clearance = start > 0 || end > 0
      ? tall
      : foot
        ? (crossesMotorRoad ? tall : Math.min(tall, length * 0.14))
        : crossesMotorRoad
          ? Math.min(tall, Math.max(0.6, length * 0.095))
          : Math.min(tall, length * 0.055);
    // Never allow a free, unconnected bridge endpoint (`start === 0` or `end === 0`) to float
    // in mid-air as a 5.3m cliff! Free endpoints always ramp cleanly down to ground level (y = 0);
    // skip short dangling orphan footbridge stubs whose unconnected ends terminate over a road.
    const startOverRoad = isOverMotorRoad(road.points[0]![0], road.points[0]![1]);
    const endOverRoad = isOverMotorRoad(road.points.at(-1)![0], road.points.at(-1)![1]);
    if (foot && ((start === 0 && startOverRoad) || (end === 0 && endOverRoad))) {
      continue;
    }
    const bridgeWidth = road.kind === "cycleway" ? Math.max(3.8, widthOf(road)) : widthOf(road);
    const sampled = sampleDeckProfile(road, length, foot, tall, clearance, bridgeWidth, start, end);
    heightsByRoad.set(road, sampled.origHeights);
    const profileIdx = profiles.length;
    profiles.push({ road: { ...road, points: sampled.points }, heights: sampled.heights, widths: sampled.widths, approaches: [], stairs: false });
    deckMetas.push({ road, length, foot, tall, clearance, bridgeWidth, effStart: start, effEnd: end, profileIdx });
  }

  // Pass 2: Shared-node height harmonization (2 iterations).
  // When a branch ramp splits off an interior node of an ascending/descending main viaduct
  // (e.g. Guangzhou 广州大道中 -> 中山一立交 ramp r457900649 at y=2.6m), snap the branch's
  // endpoint to the host deck's ACTUAL ramp elevation instead of floating at full crossingHeight!
  for (let iter = 0; iter < 2; iter++) {
    let anyChanged = false;
    for (const meta of deckMetas) {
      const resolveEnd = (point: Point, fallback: number): number => {
        if (!meta.foot && (groundMotorByNode.has(nodeKey(point)) || isMotorTunnelMouth(point))) return 0;
        const peers = connectedPeersAt(meta.road, meta.foot, point);
        // A crossing in plan view does not give a ramp an upper landing.
        // Only a shared road node can join decks at a raised height.
        if (!peers.length) {
          const points = meta.road.points;
          return meta.foot && points.length >= 4 && nodeKey(points[0]!) === nodeKey(points.at(-1)!) ? fallback : 0;
        }
        const interiorHeights: number[] = [];
        const endpointHeights: number[] = [];
        for (const { road: peer, at } of peers) {
          const peerH = heightsByRoad.get(peer)?.[at];
          if (peerH === undefined) continue;
          if (at > 0 && at < peer.points.length - 1) interiorHeights.push(peerH);
          else endpointHeights.push(peerH);
        }
        if (interiorHeights.length) {
          return interiorHeights.reduce((a, b) => a + b, 0) / interiorHeights.length;
        }
        if (endpointHeights.length) {
          return Math.max(fallback, ...endpointHeights);
        }
        return fallback;
      };
      const nextStart = resolveEnd(meta.road.points[0]!, meta.effStart);
      const nextEnd = resolveEnd(meta.road.points.at(-1)!, meta.effEnd);
      if (Math.abs(nextStart - meta.effStart) > 0.02 || Math.abs(nextEnd - meta.effEnd) > 0.02) {
        meta.effStart = nextStart;
        meta.effEnd = nextEnd;
        const nextClearance = !meta.foot ? Math.max(meta.clearance, Math.min(nextStart, nextEnd) > 0 ? Math.max(nextStart, nextEnd) : Math.max(meta.clearance, (nextStart + nextEnd) * 0.5)) : meta.clearance;
        const sampled = sampleDeckProfile(
          meta.road, meta.length, meta.foot, meta.tall, nextClearance, meta.bridgeWidth, nextStart, nextEnd,
        );
        heightsByRoad.set(meta.road, sampled.origHeights);
        profiles[meta.profileIdx] = {
          road: { ...meta.road, points: sampled.points },
          heights: sampled.heights,
          widths: sampled.widths,
          approaches: [],
          stairs: false,
        };
        anyChanged = true;
      }
    }
    if (!anyChanged) break;
  }

  separateCrossingMotorDecks(profiles, sourceById);
  // A fork shares a level throat. Independent easing on the two exit ramps
  // otherwise exposes the underside of the longer branch across the shorter one.
  const forks = new Map<string, { profile: Profile; start: boolean }[]>();
  for (const profile of profiles) {
    if (pedestrian(profile.road)) continue;
    for (const start of [true, false]) {
      const key = nodeKey(profile.road.points.at(start ? 0 : -1)!);
      const arms = forks.get(key) ?? [];
      arms.push({ profile, start });
      forks.set(key, arms);
    }
  }
  for (const arms of forks.values()) {
    if (arms.length < 3) continue;
    const height = Math.max(...arms.map(({profile,start}) => profile.heights.at(start ? 0 : -1)!));
    if (height < 1) continue;
    const throat = Math.max(...arms.map(({profile}) => widthOf(profile.road)));
    for (const { profile, start } of arms) {
      const { points } = profile.road;
      const end = start ? points.length-1 : 0;
      const step = start ? 1 : -1;
      const origin = start ? 0 : points.length-1;
      const last = profile.heights[end]!;
      const length = points.reduce((sum,p,i) => i ? sum + Math.hypot(p[0]-points[i-1]![0],p[1]-points[i-1]![1]) : 0, 0);
      const flat = Math.min(throat, length * 0.22);
      if (length < 1 || Math.abs(profile.heights[origin]! - height) > 0.1) continue;
      let run = 0;
      for (let i=origin;i!==end;i+=step) {
        const a = points[i]!, b = points[i+step]!;
        const floor = height - Math.max(0,run-flat)*Math.max(0.14,(height-last)/(length-flat));
        profile.heights[i] = Math.max(profile.heights[i]!,floor);
        run += Math.hypot(b[0]-a[0],b[1]-a[1]);
      }
    }
  }
  for (const meta of deckMetas) {
    const profile = profiles[meta.profileIdx]!;
    if (meta.foot) {
      applyFootbridgeLandings(profile, meta.road, heightsByRoad);
      continue;
    }
    applyBridgeClearanceProfile(profile);
    extendShaheClearance(profile, sourceById);
  }
  // Apply after precomputed clearances too, or the next way can meet a cliff.
  easeShortMotorApproaches(profiles, sourceById);
  // Lowering a steep fork can leave a hump on its longer exit. Where
  // the two ramps still share pavement, match the descending grade.
  for (const arms of forks.values()) {
    if (arms.length < 3) continue;
    const exits = arms.filter(({profile, start}) =>
      profile.heights.at(start ? 0 : -1)! > profile.heights.at(start ? -1 : 0)! + 1);
    // A crossing or T-junction has independent grades, unlike two
    // outbound lanes which overlap for several metres after a split.
    if (exits.length < 2) continue;
    const directions = exits.map(({profile, start}) => {
      const points = profile.road.points;
      const a = points.at(start ? 0 : -1)!, b = points.at(start ? 1 : -2)!;
      return new THREE.Vector2(b[0]-a[0], b[1]-a[1]).normalize();
    });
    for (const [k, {profile, start}] of exits.entries()) {
      const adjacentDescent = exits.some(({profile: peer, start: fromStart}, n) => {
        if (k === n || directions[k]!.dot(directions[n]!) < 0.5) return false;
        const i = fromStart ? 0 : peer.heights.length - 1, j = i + (fromStart ? 1 : -1);
        const a = peer.road.points[i]!, b = peer.road.points[j]!;
        return peer.heights[i]! - peer.heights[j]! >= 0.15 * Math.hypot(a[0]-b[0], a[1]-b[1]);
      });
      if (!adjacentDescent) continue;
      const { heights, road } = profile;
      const origin = start ? 0 : heights.length-1, step = start ? 1 : -1;
      if (heights[origin+step]! <= heights[origin]!) continue;
      const drop = heights[origin]! - heights.at(start ? -1 : 0)!;
      const width = Math.min(widthOf(road), drop / 0.16);
      let run = 0;
      for (let i=origin+step; i>0 && i<heights.length-1; i+=step) {
        const a = road.points[i-step]!, b = road.points[i]!;
        run += Math.hypot(a[0]-b[0],a[1]-b[1]);
        const cap = heights[origin]! - Math.min(width, run)*0.16 + Math.max(0,run-width)*0.16;
        if (run > width && cap >= heights[i]!) break;
        heights[i] = Math.min(heights[i]!, cap);
      }
    }
  }
  for (const meta of deckMetas) {
    if (meta.foot) continue;
    const profile = profiles[meta.profileIdx]!;
    const heightAtNode = new Map(profile.road.points.map((point, i) => [point, profile.heights[i]!]));
    const previous = heightsByRoad.get(meta.road)!;
    heightsByRoad.set(meta.road, meta.road.points.map((point, i) => heightAtNode.get(point) ?? previous[i]!));
  }

  const linkedWays = new Set(stairs.roads);
  const edges = new Map<string, Array<{ key: string; distance: number }>>();
  const deckHeights = new Map<string, number>();
  const groundEnds = new Set<string>();
  for (const road of stairs.roads) {
    for (const point of road.points) {
      const key = nodeKey(point);
      for (const peer of byNode.get(key) ?? []) {
        const y = pedestrian(peer.road) ? heightsByRoad.get(peer.road)?.[peer.at] : undefined;
        if (y !== undefined) deckHeights.set(key, Math.max(y, deckHeights.get(key) ?? 0));
      }
    }
    for (const key of stairs.ends(road)) {
      if (stairs.byNode.get(key)?.filter((way) => linkedWays.has(way)).length === 1) groundEnds.add(key);
    }
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!, b = road.points[i]!;
      const distance = road.kind === "steps" && !isStairTurnLanding(road.points, i)
        ? Math.max(0.01, Math.hypot(a[0] - b[0], a[1] - b[1]))
        : 0;
      for (const [from, to] of [[nodeKey(a), nodeKey(b)], [nodeKey(b), nodeKey(a)]] as const) {
        const neighbors = edges.get(from) ?? [];
        neighbors.push({ key: to, distance });
        edges.set(from, neighbors);
      }
    }
  }
  // Level landings connect the flights without consuming any of the rise.
  function distancesFrom(sources: Iterable<[string, number]>) {
    const result = new Map<string, { distance: number; height: number }>();
    const queue: string[] = [];
    for (const [key, height] of sources) {
      queue.push(key);
      result.set(key, { distance: 0, height });
    }
    for (const key of queue) {
      const from = result.get(key)!;
      for (const edge of edges.get(key) ?? []) {
        const distance = from.distance + edge.distance;
        if ((result.get(edge.key)?.distance ?? Infinity) <= distance) continue;
        result.set(edge.key, { distance, height: from.height });
        queue.push(edge.key);
      }
    }
    return result;
  }
  const fromDeck = distancesFrom([...deckHeights].filter(([, y]) => y > 0));
  const fromStreet = distancesFrom([...groundEnds].filter((key) => !deckHeights.get(key)).map((key) => [key, 0]));
  for (const road of stairs.roads) {
    const anchors = road.points.map((point) => {
      const key = nodeKey(point);
      const exact = deckHeights.get(key);
      if (exact !== undefined) return exact;
      const high = fromDeck.get(key), low = fromStreet.get(key);
      if (!high) return null;
      return low ? high.height * low.distance / (high.distance + low.distance || 1) : high.height;
    });
    const connected = anchors.some((y) => y !== null);
    // Never generate a floating staircase climbing 5.5m into thin air when not connected to an actual bridge deck!
    if (!connected) continue;
    anchors[0] ??= 0;
    anchors[anchors.length - 1] ??= 0;
    const distances = [0];
    for (let i = 1; i < road.points.length; i++) {
      distances.push(distances[i - 1]! + Math.hypot(road.points[i]![0] - road.points[i - 1]![0], road.points[i]![1] - road.points[i - 1]![1]));
    }
    const heights = anchors.map((value, index) => {
      if (value !== null) return value;
      let before = index - 1, after = index + 1;
      while (anchors[before] === null) before--;
      while (anchors[after] === null) after++;
      return THREE.MathUtils.lerp(anchors[before]!, anchors[after]!, (distances[index]! - distances[before]!) /
        Math.max(0.001, distances[after]! - distances[before]!));
    });
    if (road.kind !== "steps" && !heights.some((y) => y > 0.05)) continue;
    const width = Math.max(2.05, widthOf(road));
    heightsByRoad.set(road, heights);
    profiles.push({ road, heights, widths: heights.map(() => width), approaches: [], stairs: road.kind === "steps" });
  }

  // A retained scrap of elevated footway can give a stair a valid height
  // anchor even when the rest of its span was rejected. Remove that isolated
  // fragment with the flight, before generating rails, planters and collision.
  const footByNode = new Map<string, Profile[]>();
  const footProfiles = profiles.filter(({ road }) => pedestrian(road));
  for (const profile of footProfiles) {
    const original = sourceById.get(profile.road.id)!;
    for (const key of new Set(original.points.map(nodeKey))) {
      const connected = footByNode.get(key) ?? [];
      connected.push(profile);
      footByNode.set(key, connected);
    }
  }
  const visited = new Set<Profile>();
  const orphaned = new Set<Profile>();
  for (const first of footProfiles) {
    if (visited.has(first)) continue;
    visited.add(first);
    const component = [first];
    let span = 0, stairCount = 0, raised = false, straightFlight = false;
    for (const profile of component) {
      const original = sourceById.get(profile.road.id)!;
      if (profile.stairs) {
        stairCount++;
        straightFlight ||= original.points.length === 2;
      }
      else span += horizontalLength(profile.road.points);
      raised ||= profile.heights.some((height) => height > PEDESTRIAN_UNDERPASS_CLEARANCE);
      for (const point of original.points) for (const peer of footByNode.get(nodeKey(point)) ?? []) {
        if (visited.has(peer)) continue;
        visited.add(peer);
        component.push(peer);
      }
    }
    if (stairCount !== 1 || !straightFlight || span >= 9 || !raised) continue;
    for (const profile of component) {
      orphaned.add(profile);
      heightsByRoad.delete(sourceById.get(profile.road.id)!);
    }
  }
  for (let i = profiles.length - 1; i >= 0; i--) {
    if (orphaned.has(profiles[i]!)) profiles.splice(i, 1);
  }

  for (const profile of profiles) {
    const original = sourceById.get(profile.road.id)!;
    const isFoot = pedestrian(original);
    for (let pi = 0; pi < original.points.length; pi++) {
      const p = original.points[pi]!;
      const height = heightsByRoad.get(original)?.[pi];
      if (height === undefined || height < 0.25) continue;
      for (const { road, at } of byNode.get(nodeKey(p)) ?? []) {
        if (road === original || pedestrian(road) !== isFoot) continue;
        const peerHeight = heightsByRoad.get(road)?.[at];
        if (peerHeight === undefined || Math.abs(peerHeight - height) > (isFoot ? 0.4 : 1.85)) continue;
        for (const otherIndex of [at - 1, at + 1]) {
          const other = road.points[otherIndex];
          if (!other) continue;
          const dx = other[0] - p[0], dz = other[1] - p[1];
          const distance = Math.hypot(dx, dz);
          if (distance < 0.001) continue;
          const rise = (heightsByRoad.get(road)?.[otherIndex] ?? peerHeight) - peerHeight;
          profile.approaches.push({ x: p[0], z: p[1], dx: dx / distance, dz: dz / distance, width: road.kind === "steps" ? Math.max(2.05, widthOf(road)) : widthOf(road), height,
            grade: rise / distance, length: distance,
            stairDown: road.kind === "steps" && rise < -0.12 && (at === 0 || at === road.points.length - 1) });
        }
      }
    }
  }
  for (const profile of profiles) {
    if (!profile.stairs) continue;
    const adjusted = extendStairTurnLandings(profile.road, profile.heights, profile.approaches);
    if (adjusted.road === profile.road) continue;
    const width = profile.widths[0]!;
    profile.road = adjusted.road;
    profile.heights = adjusted.heights;
    profile.widths = adjusted.heights.map(() => width);
  }
  for (const { road, widths } of profiles) alignLiedeDeck(road.osmId, road.points, widths);
  return profiles;
}

const supportCellSize = 64;
type GroundSegment = { ax: number; az: number; bx: number; bz: number; clearance: number; motor: boolean };
type ProfileBounds = { minX: number; minZ: number; maxX: number; maxZ: number };

/** Pure data shared by the worker and the synchronous fallback. */
export function prepareElevatedRoadPlan(roads: readonly SliceRoad[]) {
  const profiles = planElevatedRoads(roads);
  const profileBounds = new Map<Profile, ProfileBounds>();
  for (const profile of profiles) {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const [x, z] of profile.road.points) {
      minX = Math.min(minX, x); minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x); maxZ = Math.max(maxZ, z);
    }
    const pad = profile.widths.reduce((max, width) => Math.max(max, width), 0) / 2 + 2.4;
    profileBounds.set(profile, { minX: minX - pad, minZ: minZ - pad, maxX: maxX + pad, maxZ: maxZ + pad });
  }
  const groundSegments = new Map<string, GroundSegment[]>();
  for (const road of profiles.length ? roads : []) {
    if ((road.layer ?? 0) !== 0 || isElevatedRoad(road)) continue;
    const clearance = widthOf(road) / 2 + sidewalkWidth(road.kind) + 1.05;
    for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
      if (!Number.isFinite(ax + az + bx + bz)) continue;
      const segment = { ax, az, bx, bz, clearance, motor: !pedestrian(road) };
      const minX = Math.floor((Math.min(ax, bx) - clearance) / supportCellSize);
      const maxX = Math.floor((Math.max(ax, bx) + clearance) / supportCellSize);
      const minZ = Math.floor((Math.min(az, bz) - clearance) / supportCellSize);
      const maxZ = Math.floor((Math.max(az, bz) + clearance) / supportCellSize);
      for (let gx = minX; gx <= maxX; gx++) for (let gz = minZ; gz <= maxZ; gz++) {
        const key = `${gx},${gz}`;
        const bucket = groundSegments.get(key);
        if (bucket) bucket.push(segment);
        else groundSegments.set(key, [segment]);
      }
    }
  }
  return { profiles, profileBounds, groundSegments };
}

type ElevatedRoadPlan = ReturnType<typeof prepareElevatedRoadPlan>;
export type ElevatedRoadPlanRequest = { roads: SliceRoad[]; revision: number };
export type ElevatedRoadPlanResponse = {
  revision: number;
  plan: ElevatedRoadPlan | null;
  computeMs: number;
};

function insideApproach(approaches: Approach[], p: THREE.Vector3): boolean {
  const minAlong = -1.35;
  const maxAcrossPad = 0.45;
  const maxVert = 1.35;
  return approaches.some((approach) => {
    const dx = p.x - approach.x, dz = p.z - approach.z;
    const along = dx * approach.dx + dz * approach.dz;
    const across = Math.abs(dx * approach.dz - dz * approach.dx);
    const matchesGrade = Math.abs(p.y - ROAD_Y - approach.height - Math.max(0, along) * approach.grade) < maxVert;
    return matchesGrade &&
      along > minAlong && along < Math.min(18, approach.length) + 0.55 && across < approach.width / 2 + maxAcrossPad;
  });
}

const deckCells = new WeakMap<Profile, Map<string, number[]>>();
const DECK_CELL = 32;

function indexedDeckSegments(profile: Profile, x: number, z: number, pad = 0): Iterable<number> {
  const { road, widths } = profile;
  const pts = road.points;
  let cells = deckCells.get(profile);
  if (!cells) {
    cells = new Map();
    deckCells.set(profile, cells);
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!;
      const margin = Math.max(widths[i - 1]!, widths[i]!) / 2 + 2.4;
      for (let gx = Math.floor((Math.min(ax, bx) - margin) / DECK_CELL); gx <= Math.floor((Math.max(ax, bx) + margin) / DECK_CELL); gx++) {
        for (let gz = Math.floor((Math.min(az, bz) - margin) / DECK_CELL); gz <= Math.floor((Math.max(az, bz) + margin) / DECK_CELL); gz++) {
          const key = `${gx},${gz}`;
          const bucket = cells.get(key);
          if (bucket) bucket.push(i);
          else cells.set(key, [i]);
        }
      }
    }
  }
  if (pad <= 2.4) return cells.get(`${Math.floor(x / DECK_CELL)},${Math.floor(z / DECK_CELL)}`) ?? [];
  const reach = pad - 2.4;
  const segments = new Set<number>();
  for (let gx = Math.floor((x - reach) / DECK_CELL); gx <= Math.floor((x + reach) / DECK_CELL); gx++) {
    for (let gz = Math.floor((z - reach) / DECK_CELL); gz <= Math.floor((z + reach) / DECK_CELL); gz++) {
      for (const i of cells.get(`${gx},${gz}`) ?? []) segments.add(i);
    }
  }
  return segments;
}

function deckHeightOnProfile(profile: Profile, x: number, z: number, pad = 0.35): number | null {
  const { road, heights, widths } = profile;
  const pts = road.points;
  let bestY: number | null = null;
  let bestDistSq = Infinity;
  for (const i of indexedDeckSegments(profile, x, z, pad)) {
    const [ax, az] = pts[i - 1]!;
    const [bx, bz] = pts[i]!;
    const halfW = Math.max(widths[i - 1]!, widths[i]!) / 2 + pad;
    if (
      x < Math.min(ax, bx) - halfW || x > Math.max(ax, bx) + halfW ||
      z < Math.min(az, bz) - halfW || z > Math.max(az, bz) + halfW
    ) continue;
    const dx = bx - ax, dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1) : 0;
    const px = ax + t * dx, pz = az + t * dz;
    const segHalfW = (widths[i - 1]! + (widths[i]! - widths[i - 1]!) * t) / 2 + pad;
    const distSq = (x - px) ** 2 + (z - pz) ** 2;
    if (distSq <= segHalfW * segHalfW) {
      const y = ROAD_Y + heights[i - 1]! + (heights[i]! - heights[i - 1]!) * t;
      // Pick the closest segment to (x, z), NOT the highest segment within halfW
      // (a wide 11m motorway ramp overlaps 4+ uphill segments; taking max y caused
      // stair-stepped +35cm height spikes that jackhammered driving vehicles!).
      if (bestY === null || distSq < bestDistSq - 1e-4 || (Math.abs(distSq - bestDistSq) <= 1e-4 && y > bestY)) {
        bestDistSq = distSq;
        bestY = y;
      }
    }
  }
  return bestY;
}

/** Resolve a coastal or elevated save against the actual road grade before
 * shore snapping. Ground-level saves under a flyover must remain below it. */
export function bridgeSpawnFloor(roads: readonly SliceRoad[], x: number, z: number, savedY?: number) {
  const nearby = roads.some(road => {
    if (!isElevatedRoad(road) || pedestrian(road)) return false;
    const radius = widthOf(road) / 2 + 2;
    return road.points.some(([ax, az], i) => {
      if (!i) return false;
      const [bx, bz] = road.points[i-1]!;
      const dx = bx - ax, dz = bz - az;
      const t = THREE.MathUtils.clamp(((x-ax)*dx + (z-az)*dz)/(dx*dx+dz*dz || 1),0,1);
      return (ax+t*dx-x)**2 + (az+t*dz-z)**2 <= radius**2;
    });
  });
  if (!nearby) return undefined;
  let best: number | undefined;
  for (const profile of planElevatedRoads(roads)) {
    if (pedestrian(profile.road)) continue;
    const y = deckHeightOnProfile(profile,x,z,0);
    if (y === null || y < 0.25 || (savedY !== undefined && Math.abs(y-savedY)>1.45)) continue;
    if (best === undefined || (savedY === undefined ? y > best : Math.abs(y-savedY)<Math.abs(best-savedY))) best = y;
  }
  return best;
}

// Profiles are immutable once published. Cache node keys across all adjacent
// ramp checks so long spans are not rescanned for every pair of neighboring ways.
const profileNodes = new WeakMap<Profile, Set<string>>();
function sharesNodeWith(a: Profile, b: Profile): boolean {
  const touchesEnd = (p: Profile, other: Profile) => {
    let keys = profileNodes.get(p);
    if (!keys) {
      keys = new Set(p.road.points.map(nodeKey));
      profileNodes.set(p, keys);
    }
    return keys.has(nodeKey(other.road.points[0]!)) || keys.has(nodeKey(other.road.points.at(-1)!));
  };
  return touchesEnd(a,b) || touchesEnd(b,a);
}

function overlapsVehicleDeck(
  peers: readonly Profile[],
  x: number,
  y: number,
  z: number,
  clearance: number,
  pad: number,
): boolean {
  return peers.some((other) => {
    const otherY = deckHeightOnProfile(other, x, z, pad);
    return otherY !== null && Math.abs(otherY - y) < clearance;
  });
}

function quad(out: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void {
  for (const vertex of [a, b, c, a, c, d]) out.push(vertex.x, vertex.y, vertex.z);
}

type DeckClearanceSection = {
  bounds: THREE.Box3;
  edges: readonly THREE.Vector3[];
};

function* indexDeckClearance(deck: number[], bounds: THREE.Box3) {
  const sections: DeckClearanceSection[] = [];
  for (let i = 0; i < deck.length; i += 18) {
    if (i % (18 * 64) === 0) yield;
    const edges = [0, 3, 6, 15].map((offset) => new THREE.Vector3().fromArray(deck, i + offset));
    const section = new THREE.Box3().setFromPoints(edges);
    // Include the underside of the 32 cm concrete slab and the rail at the deck edge.
    section.min.y -= 0.32;
    section.max.y += 1.05;
    bounds.union(section);
    sections.push({ bounds: section, edges });
  }
  return sections;
}

function deckTouchesVegetation(section: DeckClearanceSection, x: number, z: number, radius: number): boolean {
  let positive = false, negative = false;
  for (let i = 0; i < section.edges.length; i++) {
    const a = section.edges[i]!, b = section.edges[(i + 1) % section.edges.length]!;
    const dx = b.x - a.x, dz = b.z - a.z;
    const px = x - a.x, pz = z - a.z;
    const cross = dx * pz - dz * px;
    positive ||= cross > 1e-6;
    negative ||= cross < -1e-6;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq > 0 ? THREE.MathUtils.clamp((px * dx + pz * dz) / lengthSq, 0, 1) : 0;
    if ((px - dx * t) ** 2 + (pz - dz * t) ** 2 <= radius * radius) return true;
  }
  return positive !== negative;
}

function pedestrianPeers(profile: Profile, profiles: readonly Profile[]): Profile[] {
  return profiles.filter((peer) => {
    if (peer === profile || !pedestrian(peer.road)) return false;
    if (sharesNodeWith(profile, peer)) return true;
    // A repaired span can meet a parallel walkway at an interior landing,
    // with stairs leading to street level at both ends of the crossing.
    if (!profile.miterTurns && !peer.miterTurns) return false;
    const nodes = new Set(profile.road.points.map(nodeKey));
    return peer.road.points.some((point) => nodes.has(nodeKey(point)));
  });
}

function deckEdges(profile: Profile, connectedDecks: readonly Profile[]) {
  const { road, heights, widths, stairs } = profile;
  const points = road.points;
  const left: THREE.Vector3[] = [], right: THREE.Vector3[] = [];
  // End-to-end paths share a single cross-section. Independent end normals
  // leave a triangular opening at a bend, even when the centerlines touch.
  const seams = new Map<number, { center: Point; dx: number; dz: number; width: number; height: number }>();
  const last = points.length - 1;
  if (!stairs && last >= 3 && nodeKey(points[0]!) === nodeKey(points[last]!)) {
    const p = points[0]!, a = points[last - 1]!, b = points[1]!;
    const incoming = new THREE.Vector2(p[0] - a[0], p[1] - a[1]).normalize();
    const outgoing = new THREE.Vector2(b[0] - p[0], b[1] - p[1]).normalize();
    const direction = incoming.clone().add(outgoing).normalize();
    if (direction.lengthSq() > 0.01) {
      const seam = { center: p, dx: direction.x, dz: direction.y, height: heights[0]!,
        width: Math.max(widths[0]!, widths[last]!) / Math.max(0.55, direction.dot(incoming)) };
      seams.set(0, seam);
      seams.set(last, seam);
    }
  }
  if (connectedDecks.length) for (const i of [0, points.length - 1]) {
    if (seams.has(i)) continue;
    const point = points[i]!;
    if (heights[i]! < 0.25) continue;
    const key = nodeKey(point);
    const touching = connectedDecks.filter((peer) => peer.road.points.some((p) => nodeKey(p) === key));
    if (touching.length !== 1) continue;
    const peer = touching[0]!;
    const peerPoints = peer.road.points;
    const j = nodeKey(peerPoints[0]!) === key ? 0 : peerPoints.length - 1;
    const peerPoint = peerPoints[j]!;
    if (nodeKey(peerPoint) !== key || Math.abs(peer.heights[j]! - heights[i]!) > 0.18) continue;
    const neighbor = points[i === 0 ? 1 : i - 1]!;
    const peerNeighbor = peerPoints[j === 0 ? 1 : j - 1]!;
    const direction = new THREE.Vector2(neighbor[0] - point[0], neighbor[1] - point[1]).normalize();
    const opposite = new THREE.Vector2(peerNeighbor[0] - peerPoint[0], peerNeighbor[1] - peerPoint[1]).normalize();
    const dot = direction.dot(opposite);
    if (dot >= 0.35) continue;
    const miterScale = Math.sqrt(2 / (1 - dot));
    direction.sub(opposite).normalize().multiplyScalar(i === 0 ? 1 : -1);
    seams.set(i, {
      center: [(point[0] + peerPoint[0]) / 2, (point[1] + peerPoint[1]) / 2],
      dx: direction.x,
      dz: direction.y,
      width: Math.max(widths[i]!, peer.widths[j]!) * miterScale,
      height: (heights[i]! + peer.heights[j]!) / 2,
    });
  }
  for (let i = 0; i < points.length; i++) {
    const seam = seams.get(i);
    const p = seam?.center ?? points[i]!;
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!;
    const direction = new THREE.Vector2(seam?.dx ?? b[0] - a[0], seam?.dz ?? b[1] - a[1]).normalize();
    let halfWidth = (seam?.width ?? widths[i]!) / 2;
    if ((stairs || profile.miterTurns || !pedestrian(road)) && i > 0 && i < points.length - 1) {
      const incoming = new THREE.Vector2(p[0] - a[0], p[1] - a[1]).normalize();
      const outgoing = new THREE.Vector2(b[0] - p[0], b[1] - p[1]).normalize();
      // Use the turn bisector to meet both flight edges without folding
      // the short landing into a narrow, overlapping wedge.
      if (incoming.dot(outgoing) > -0.75) {
        direction.copy(incoming).add(outgoing).normalize();
        halfWidth /= Math.max(0.55, direction.dot(incoming));
      }
    }
    const y = ROAD_Y + (seam?.height ?? heights[i]!);
    left.push(new THREE.Vector3(p[0] - direction.y * halfWidth, y, p[1] + direction.x * halfWidth));
    right.push(new THREE.Vector3(p[0] + direction.y * halfWidth, y, p[1] - direction.x * halfWidth));
  }
  return { left, right, seams };
}

function insideDeckTriangle(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, clearance: number, depthTolerance = 0.65): boolean {
  const abX = b.x - a.x, abZ = b.z - a.z;
  const acX = c.x - a.x, acZ = c.z - a.z;
  const determinant = abX * acZ - abZ * acX;
  if (Math.abs(determinant) < 1e-6) return false;
  const px = p.x - a.x, pz = p.z - a.z;
  const u = (px * acZ - pz * acX) / determinant;
  const v = (abX * pz - abZ * px) / determinant;
  if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) return false;
  const height = a.y + u * (b.y - a.y) + v * (c.y - a.y) - p.y;
  return height > -depthTolerance && height < clearance;
}

export function buildElevatedRoadGeometry(
  profile: Profile,
  allProfiles?: readonly Profile[],
  isOnGroundMotorRoad?: (x: number, z: number) => boolean,
) {
  const work = buildElevatedRoadGeometrySteps(profile, allProfiles, isOnGroundMotorRoad);
  let result = work.next();
  while (!result.done) result = work.next();
  return result.value;
}

function* buildElevatedRoadGeometrySteps(
  profile: Profile,
  allProfiles?: readonly Profile[],
  isOnGroundMotorRoad?: (x: number, z: number) => boolean,
) {
  const { road, widths, approaches, stairs } = profile;
  const vehicleDecks = (allProfiles ?? []).filter((other) => other.road.id !== road.id && !pedestrian(other.road));
  const connectedVehicleDecks: Profile[] = [];
  const unconnectedVehicleDecks: Profile[] = [];
  for (const other of vehicleDecks) {
    (sharesNodeWith(profile, other) ? connectedVehicleDecks : unconnectedVehicleDecks).push(other);
  }
  const points = road.points;
  const support: Support[] = [];
  const foot = pedestrian(road);
  const railHeight = foot ? 0.92 : 1.05;
  const profiles = allProfiles ?? [];
  const connectedDecks = foot ? pedestrianPeers(profile, profiles) : connectedVehicleDecks;
  const { left, right, seams } = deckEdges(profile, connectedDecks);
  const folded = !foot && points.some((_,i) => foldedJunction(points,i));
  const neighboringEdges = connectedDecks.map((peer) => {
    const neighbors = foot ? pedestrianPeers(peer, profiles)
      : vehicleDecks.filter((candidate) => candidate !== peer && sharesNodeWith(peer, candidate));
    if (!neighbors.includes(profile)) neighbors.push(profile);
    return { peer, edges: deckEdges(peer, neighbors) };
  });
  const crossesConnectedDeck = (point: THREE.Vector3, clearance: number, depthTolerance?: number) =>
    neighboringEdges.some(({ peer, edges }) => {
      for (const i of indexedDeckSegments(peer, point.x, point.z)) {
        const a = edges.left[i - 1]!, b = edges.left[i]!, c = edges.right[i]!, d = edges.right[i - 1]!;
        if (point.x < Math.min(a.x, b.x, c.x, d.x) || point.x > Math.max(a.x, b.x, c.x, d.x) ||
            point.z < Math.min(a.z, b.z, c.z, d.z) || point.z > Math.max(a.z, b.z, c.z, d.z)) continue;
        if (insideDeckTriangle(point, a, b, c, clearance, depthTolerance) ||
            insideDeckTriangle(point, a, c, d, clearance, depthTolerance)) return true;
      }
      return false;
    });
  const crossesFootDeck = (point: THREE.Vector3, clearance = 0.94) => crossesConnectedDeck(point, clearance);
  const stairMouths = foot && !stairs ? approaches.filter((approach) => approach.stairDown) : [];
  const crossesStairMouth = (point: THREE.Vector3) => stairMouths.some((approach) => {
    if (Math.abs(point.y - ROAD_Y - approach.height) > 0.35) return false;
    const dx = point.x - approach.x, dz = point.z - approach.z;
    const along = dx * approach.dx + dz * approach.dz;
    const across = Math.abs(dx * approach.dz - dz * approach.dx);
    // A railing follows the deck height. At a steep staircase the treads
    // can already be far below that edge, even though the mapped landing is
    // connected. Clear the stair's width on its side of the shared node.
    return along > 0.05 && along < approach.length + 0.15 && across < approach.width / 2;
  });
  const topOffset = ((road.osmId || 0) % 11) * 0.0007;
  let nextSupport = foot ? 9 : 15;
  let along = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)]!;
    const p = points[i]!;
    const y = left[i]!.y;
    along += Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (!stairs && along >= nextSupport && y > 2.3) {
      support.push({ x: p[0], z: p[1], height: y - 0.34 });
      nextSupport = along + (foot ? 14 : 18);
    }
  }
  // Anchor elevated footbridge/viaduct terminal landings (even short <15m spans) so cantilevers never float in thin air
  if (!stairs && points.length >= 2) {
    for (const endIdx of [0, points.length - 1]) {
      const endY = left[endIdx]!.y;
      if (endY > 2.4) {
        const p = points[endIdx]!;
        const nb = points[endIdx === 0 ? 1 : points.length - 2]!;
        const d = Math.hypot(nb[0] - p[0], nb[1] - p[1]) || 1;
        const inset = Math.min(1.1, d * 0.35);
        const sx = p[0] + ((nb[0] - p[0]) / d) * inset;
        const sz = p[1] + ((nb[1] - p[1]) / d) * inset;
        if (!support.some((s) => Math.hypot(s.x - sx, s.z - sz) < 4.5)) {
          support.push({ x: sx, z: sz, height: endY - 0.34 });
        }
      }
    }
  }
  const buffers = { deck: [] as number[], floor: [] as number[], floorBacking: [] as number[], rim: [] as number[], ramp: [] as number[], rails: [] as number[], railColliders: [] as number[], paint: [] as number[] };
  const offset = (p: THREE.Vector3, y: number) => p.clone().setY(p.y + y);
  let paintAlong = 0;
  for (let i = 1; i < left.length; i++) {
    yield;
    const a = left[i - 1]!, b = left[i]!, c = right[i]!, d = right[i - 1]!;
    const segMidLen = 0.5 * (a.distanceTo(b) + d.distanceTo(c));
    const prevPaintAlong = paintAlong;
    paintAlong += segMidLen;
    const startOffset = seams.has(i - 1) ? 0 : topOffset;
    const endOffset = seams.has(i) ? 0 : topOffset;
    quad(buffers.floor, a, b, c, d);
    // Solid anti-tunneling backing planes beneath sloped/steep ramp decks (e.g. Hong Kong Lin Cheung Road)
    // kept in a separate collider buffer so top deck weld vertices remain exact.
    if (Math.max(a.y, b.y) > 0.25 && Math.abs(b.y - a.y) > 0.12) {
      quad(buffers.floorBacking, offset(a, -0.24), offset(b, -0.24), offset(c, -0.24), offset(d, -0.24));
      quad(buffers.floorBacking, offset(a, -0.48), offset(b, -0.48), offset(c, -0.48), offset(d, -0.48));
    }
    if (foot && road.kind !== "cycleway" && Math.abs(a.y - b.y) > (stairs ? 0.001 : 0.04)) {
      // The visible treads have real risers. The walk collider follows the
      // nosings, so the same capsule can climb and descend without jumping.
      const count = Math.max(1, Math.ceil(Math.abs(b.y - a.y) / 0.165));
      for (let j = 0; j < count; j++) {
        if ((j & 31) === 0) yield;
        const t0 = j / count, t1 = (j + 1) / count;
        const nearL = a.clone().lerp(b, t0), nearR = d.clone().lerp(c, t0);
        const farL = a.clone().lerp(b, t1), farR = d.clone().lerp(c, t1);
        const top = Math.min(nearL.y + THREE.MathUtils.lerp(startOffset, endOffset, t0),
          farL.y + THREE.MathUtils.lerp(startOffset, endOffset, t1));
        const near = Math.max(nearL.y, top);
        const far = Math.max(farL.y, top);
        quad(buffers.deck, nearL.setY(top), farL.setY(top), farR.setY(top), nearR.setY(top));
        if (near > top) quad(buffers.rim, nearL, nearR, nearR.clone().setY(near), nearL.clone().setY(near));
        if (far > top) quad(buffers.rim, farL, farR, farR.clone().setY(far), farL.clone().setY(far));
      }
      // Flush top-of-stair landing transition cap extending 0.42m into the bridge deck so
      // the stair-to-bridge seam has ZERO height drop and ZERO corner notch!
      const highIsB = b.y >= a.y;
      const highY = Math.max(a.y, b.y);
      const highIndex = highIsB ? i : i - 1;
      if (highY > ROAD_Y + 1.5 && !seams.has(highIndex) &&
          (highIndex === 0 || highIndex === points.length - 1)) {
        const dir = highIsB ? b.clone().sub(a) : a.clone().sub(b);
        dir.y = 0;
        if (dir.lengthSq() > 1e-4) {
          dir.normalize().multiplyScalar(0.42);
          const hL = (highIsB ? b : a).clone().setY(highY + topOffset);
          const hR = (highIsB ? c : d).clone().setY(highY + topOffset);
          const eL = hL.clone().add(dir);
          const eR = hR.clone().add(dir);
          quad(buffers.deck, hL, eL, eR, hR);
          quad(buffers.rim, hL, offset(hL, -0.32), offset(eL, -0.32), eL);
          quad(buffers.rim, hR, eR, offset(eR, -0.32), offset(hR, -0.32));
        }
      }
      // End the wheel channel before the shared landing, including its raised curbs.
      const nearCenter = a.clone().lerp(d, 0.5), farCenter = b.clone().lerp(c, 0.5);
      const width = a.distanceTo(d);
      const channelOverDeck = (t: number) => crossesFootDeck(nearCenter.clone().lerp(farCenter, t), 0.12);
      let channelStart = 0, channelEnd = 1;
      if (channelOverDeck(0) || channelOverDeck(1)) {
        if (channelOverDeck(0.5)) {
          channelEnd = 0;
        } else {
          for (const edge of [0, 1]) {
            if (!channelOverDeck(edge)) continue;
            let inside = edge, outside = 0.5;
            for (let pass = 0; pass < 8; pass++) {
              const middle = (inside + outside) / 2;
              if (channelOverDeck(middle)) inside = middle;
              else outside = middle;
            }
            if (edge === 0) channelStart = outside;
            else channelEnd = outside;
          }
        }
      }
      if (width >= 1.55 && channelEnd > channelStart) {
        const half = Math.min(0.24, 0.28 / width);
        const curb = Math.min(0.035, 0.045 / width);
        const channelQuad = (out: number[], left: number, right: number, lift: number) => {
          const fromLeft = a.clone().lerp(d, left), fromRight = a.clone().lerp(d, right);
          const toLeft = b.clone().lerp(c, left), toRight = b.clone().lerp(c, right);
          quad(out,
            offset(fromLeft.clone().lerp(toLeft, channelStart), topOffset + lift),
            offset(fromLeft.lerp(toLeft, channelEnd), topOffset + lift),
            offset(fromRight.clone().lerp(toRight, channelEnd), topOffset + lift),
            offset(fromRight.lerp(toRight, channelStart), topOffset + lift));
        };
        channelQuad(buffers.ramp, 0.5 - half, 0.5 + half, 0.035);
        channelQuad(buffers.rim, 0.5 - half - curb, 0.5 - half, 0.062);
        channelQuad(buffers.rim, 0.5 + half, 0.5 + half + curb, 0.062);
      }
    } else {
      quad(buffers.deck, offset(a, startOffset), offset(b, endOffset), offset(c, endOffset), offset(d, startOffset));
    }
    if (foot) {
      quad(buffers.rim, a, offset(a, -0.32), offset(b, -0.32), b);
      quad(buffers.rim, d, c, offset(c, -0.32), offset(d, -0.32));
    }
    // 3D box-girder / stair-stringer underside soffit so bridges and stairs have solid structural thickness from below
    if (Math.min(a.y, b.y) > ROAD_Y + 0.36) {
      const soffitDrop = stairs ? -0.28 : -0.32;
      quad(buffers.rim, offset(a, soffitDrop), offset(b, soffitDrop), offset(c, soffitDrop), offset(d, soffitDrop));
    }
    // The road edge, barrier and collision all use the same clipped run.
    // A small probe beyond the edge keeps the outer barrier where two
    // decks share a boundary, while removing it inside a connected ramp.
    for (const [p, q, outer] of [[a, b, 1], [c, d, -1]] as const) {
      const count = Math.max(1, Math.ceil(p.distanceTo(q) / 0.7));
      const side = new THREE.Vector3(a.x - d.x + b.x - c.x, 0, a.z - d.z + b.z - c.z)
        .normalize().multiplyScalar(outer * 0.035);
      const probe = new THREE.Vector3();
      const blocksMotorDeck = (point: THREE.Vector3) => {
        // Trim only where another segment of this same folded road
        // covers the rail, keeping the outer guard and its collider.
        if (folded) {
          probe.copy(point).add(side);
          for (const j of indexedDeckSegments(profile, point.x, point.z)) {
            if (Math.abs(j-i) <= 1) continue;
            const l = left[j-1]!, r = right[j-1]!, u = left[j]!, v = right[j]!;
            if (insideDeckTriangle(probe,l,u,v,1.11,0.5) ||
                insideDeckTriangle(probe,l,v,r,1.11,0.5)) return true;
          }
        }
        // A parapet can reach another carriageway even when its base is
        // below that deck. Test the whole wall against the branch surface.
        if (connectedDecks.length &&
            crossesConnectedDeck(probe.copy(point).add(side), railHeight + 0.06, 0.42)) return true;
        if (connectedDecks.length && overlapsVehicleDeck(connectedVehicleDecks, point.x, point.y, point.z, 1.38, -0.5)) return true;
        return unconnectedVehicleDecks.some((other) => {
          const y = deckHeightOnProfile(other, point.x, point.z, 0.12);
          return y !== null && y - point.y > -0.42 && y - point.y < railHeight + 0.06;
        });
      };
      const blocksRail = (point: THREE.Vector3) => {
        if (stairs) return crossesFootDeck(point);
        if (foot && (crossesFootDeck(point) || crossesStairMouth(point) ||
            overlapsVehicleDeck(connectedVehicleDecks, point.x, point.y, point.z, 0.65, 0.45))) return true;
        if (!foot && (
          blocksMotorDeck(point) ||
          (!connectedDecks.length && insideApproach(approaches, point))
        )) return true;
        return (!foot && point.y < ROAD_Y + 0.55) ||
          (point.y < ROAD_Y + 2.6 && isOnGroundMotorRoad?.(point.x, point.z));
      };
      const trimToOpening = (solid: THREE.Vector3, opening: THREE.Vector3) => {
        const sample = new THREE.Vector3();
        for (let pass = 0; pass < 7; pass++) {
          sample.copy(solid).lerp(opening, 0.5);
          if (blocksRail(sample)) opening.copy(sample);
          else solid.copy(sample);
        }
      };
      const emitRail = (start: THREE.Vector3, end: THREE.Vector3) => {
        if (!foot) quad(buffers.rim, start, offset(start, -0.32), offset(end, -0.32), end);
        quad(buffers.rails, start, end, offset(end, railHeight), offset(start, railHeight));
        quad(buffers.railColliders, start, end, offset(end, railHeight), offset(start, railHeight));
      };
      for (let j = 0; j < count; j++) {
        if ((j & 31) === 0) yield;
        const start = p.clone().lerp(q, j / count), end = p.clone().lerp(q, (j + 1) / count);
        const mid = start.clone().lerp(end, 0.5);
        if (blocksRail(mid)) {
          if (!blocksRail(start)) {
            const edge = start.clone();
            trimToOpening(edge, mid.clone());
            emitRail(start, edge);
          }
          if (!blocksRail(end)) {
            const edge = end.clone();
            trimToOpening(edge, mid.clone());
            emitRail(edge, end);
          }
          continue;
        }
        if (blocksRail(start)) {
          const edge = mid.clone();
          trimToOpening(edge, start);
          start.copy(edge);
        }
        if (blocksRail(end)) {
          const edge = mid.clone();
          trimToOpening(edge, end);
          end.copy(edge);
        }
        emitRail(start, end);
      }
    }
    if (!foot) {
      const segW = widths[i]!;
      const isOneway = road.oneway === 1 || road.oneway === -1;
      const laneCount = Math.max(1, Math.min(6, Math.floor(Number(road.lanes ?? 0)) || Math.round(segW / 3.5)));
      const emitLaneMark = (lane: number, lineHalfW: number) => {
        const half = lineHalfW / segW;
        const center = a.clone().lerp(d, lane).lerp(b.clone().lerp(c, lane), 0.5);
        if (insideApproach(approaches, center) || overlapsVehicleDeck(vehicleDecks, center.x, center.y, center.z, 0.22, -0.25)) return;
        quad(buffers.paint,
          offset(a.clone().lerp(d, lane - half), 0.009), offset(b.clone().lerp(c, lane - half), 0.009),
          offset(b.clone().lerp(c, lane + half), 0.009), offset(a.clone().lerp(d, lane + half), 0.009));
      };
      // Continuous outer edge lines
      emitLaneMark(0.04, 0.065);
      emitLaneMark(0.96, 0.065);
      // Internal lane dividers: solid center line on two-way decks, crisp 3.2m dashed dividers between same-direction lanes
      const dashOn = Math.floor(((prevPaintAlong + paintAlong) * 0.5) / 3.2) % 2 === 0;
      for (let k = 1; k < laneCount; k++) {
        const frac = k / laneCount;
        const isTwoWayCenter = !isOneway && Math.abs(frac - 0.5) < 0.02;
        if (isTwoWayCenter || dashOn) {
          emitLaneMark(frac, isTwoWayCenter ? 0.07 : 0.055);
        }
      }
    }
  }
  return { ...buffers, support };
}

export function createElevatedRoads(
  scene: THREE.Scene,
  physics: PhysicsWorld,
  initial: SliceRoad[],
  warmMaterials?: (object: THREE.Object3D) => () => void,
  frameBudgetMs?: number,
  createPlanner?: () => Worker,
) {
  const root = new THREE.Group();
  root.name = "OSM elevated roads";
  scene.add(root);
  const asphalt = new THREE.MeshStandardMaterial({
    color: 0x31353b,
    roughness: 0.88,
    metalness: 0.08,
    envMapIntensity: 0.95,
    side: THREE.DoubleSide,
  });
  // World-space dark asphalt aggregate grain, subtle lane tire-wear sheen & 24m steel bridge expansion joints
  // so viaduct ramps match ground asphalt roads seamlessly with zero plastic-grey flatness!
  asphalt.onBeforeCompile = (shader) => {
    shader.uniforms.uDeckAggregate = { value: surfaceCanvas("asphalt") };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vElevAsphaltWp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvElevAsphaltWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uDeckAggregate;
varying vec3 vElevAsphaltWp;
float elevAsphaltHash(vec2 p) {
  p = fract(p * vec2(233.34, 851.73));
  p += dot(p, p + 23.45);
  return fract(p.x * p.y);
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  float dCam = distance(cameraPosition.xz, vElevAsphaltWp.xz);
  float fineFade = 1.0 - smoothstep(10.0, 46.0, dCam);
  float midFade = 1.0 - smoothstep(32.0, 125.0, dCam);
  float grain = (elevAsphaltHash(floor(vElevAsphaltWp.xz * 26.0)) - 0.5) * 0.12 * fineFade;
  // Sample the same asphalt as the streets. Attenuate detail toward
  // the horizon so the repeat pattern and joints do not shimmer.
  vec2 pavingUV = vElevAsphaltWp.xz / 8.0;
  float stone = dot(texture2D(uDeckAggregate, pavingUV).rgb, vec3(.25,.65,.1));
  float macro = clamp((stone - .102) * 5.3, -.34, .28) * midFade;
  // Steel bridge deck expansion joint every 24m
  float joint = smoothstep(0.493, 0.499, abs(fract((vElevAsphaltWp.x + vElevAsphaltWp.z) / 24.0) - 0.5)) * midFade;
  diffuseColor.rgb = diffuseColor.rgb * (1.0 + grain + macro) * (1.0 - joint * 0.35);
}`,
      );
  };
  asphalt.customProgramCacheKey = () => "world2-elevated-asphalt-v3";

  const concrete = new THREE.MeshStandardMaterial({
    color: 0xb7bdc4,
    roughness: 0.85,
    metalness: 0.04,
    envMapIntensity: 0.72,
    side: THREE.DoubleSide,
  });
  // World-space precast concrete parapet & box-girder panel joints + soffit ambient darkening
  concrete.onBeforeCompile = (shader) => {
    shader.uniforms.uDeckConcrete = { value: surfaceCanvas("concrete") };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uDeckConcrete;\nvarying vec3 vElevConcWp;\nvarying vec3 vElevConcWn;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvElevConcWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvElevConcWn = normalize(mat3(modelMatrix) * objectNormal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uDeckConcrete;\nvarying vec3 vElevConcWp;\nvarying vec3 vElevConcWn;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  float dCam = distance(cameraPosition.xz, vElevConcWp.xz);
  float seamFade = 1.0 - smoothstep(24.0, 110.0, dCam);
  float panelSeam = max(
    smoothstep(0.486, 0.498, abs(fract(vElevConcWp.x / 3.0) - 0.5)),
    smoothstep(0.486, 0.498, abs(fract(vElevConcWp.z / 3.0) - 0.5))
  ) * (1.0 - abs(vElevConcWn.y)) * seamFade;
  // Subtle underside soffit occlusion + ground splash weathering near y=0..1.5m
  float soffitAo = vElevConcWn.y < -0.35 ? 0.68 : 1.0;
  float baseAo = mix(0.84, 1.0, smoothstep(0.0, 1.8, vElevConcWp.y));
  vec2 panelUV = abs(vElevConcWn.y) > .7 ? vElevConcWp.xz :
    vec2(abs(vElevConcWn.x) > abs(vElevConcWn.z) ? vElevConcWp.z : vElevConcWp.x, vElevConcWp.y);
  float patina = dot(texture2D(uDeckConcrete, panelUV / 4.).rgb, vec3(.25,.65,.1));
  float finish = 1. + clamp((patina - .24) * 1.65, -.25, .17) * seamFade;
  diffuseColor.rgb *= finish * soffitAo * baseAo * (1.0 - panelSeam * 0.14);
}`,
      );
  };
  concrete.customProgramCacheKey = () => "world2-elevated-concrete-v3";
  registerWetPavement(asphalt, false);
  registerWetPavement(concrete, true);
  const guard = new THREE.MeshStandardMaterial({ color: 0x7c8789, metalness: 0.42, roughness: 0.55 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f7f8, roughness: 0.78 });
  const planterLeafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.04 });
  const planterBloomMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.04 });
  // Bearings have their own profile. Never stretch their GLB across thin steel tubes.
  const railTube = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  let pier: THREE.BufferGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 32);

  const bougainvilleaLeafGeo = new THREE.BufferGeometry();
  const bougainvilleaBloomGeo = new THREE.BufferGeometry();
  planterLeafMat.side = planterBloomMat.side = THREE.DoubleSide;
  crossingPart("Foliage", bougainvilleaLeafGeo);
  crossingPart("Flowers", bougainvilleaBloomGeo);
  const PLANTER_CULL_RADIUS_M = 165;
  const PLANTER_CULL_R2 = PLANTER_CULL_RADIUS_M * PLANTER_CULL_RADIUS_M;
  const PLANTER_MAX_INSTANCES = 1200;
  const planterLeafInst = new THREE.InstancedMesh(bougainvilleaLeafGeo, planterLeafMat, PLANTER_MAX_INSTANCES);
  planterLeafInst.name = "elevated-bougainvillea-foliage-batch";
  planterLeafInst.count = 0;
  planterLeafInst.visible = false;
  planterLeafInst.castShadow = false;
  planterLeafInst.receiveShadow = false;
  planterLeafInst.frustumCulled = false;
  planterLeafInst.matrixAutoUpdate = false;
  planterLeafInst.updateMatrix();
  root.add(planterLeafInst);
  const planterBloomInst = new THREE.InstancedMesh(bougainvilleaBloomGeo, planterBloomMat, PLANTER_MAX_INSTANCES);
  planterBloomInst.name = "elevated-bougainvillea-blooms-batch";
  planterBloomInst.count = 0;
  planterBloomInst.visible = false;
  planterBloomInst.castShadow = false;
  planterBloomInst.receiveShadow = false;
  planterBloomInst.frustumCulled = false;
  planterBloomInst.matrixAutoUpdate = false;
  planterBloomInst.updateMatrix();
  root.add(planterBloomInst);
  // Compile both deck and instanced material variants before the first span
  // enters the camera frustum. The proxies never enter the playable scene.
  const warmGeometry = new THREE.BufferGeometry()
    .setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3));
  warmGeometry.computeVertexNormals();
  const warmGroup = new THREE.Group();
  warmGroup.name = "elevated-road-materials";
  warmGroup.add(
    new THREE.Mesh(warmGeometry, asphalt),
    new THREE.Mesh(warmGeometry, concrete),
    new THREE.Mesh(warmGeometry, white),
    new THREE.InstancedMesh(railTube, guard, 1),
    new THREE.InstancedMesh(pier, concrete, 1),
    new THREE.InstancedMesh(bougainvilleaLeafGeo, planterLeafMat, 1),
    new THREE.InstancedMesh(bougainvilleaBloomGeo, planterBloomMat, 1),
  );
  const cancelWarmup = warmMaterials?.(warmGroup);
  let lastFocusX = 0;
  let lastFocusZ = 0;
  type SpanSurface = { position: Float32Array; normal: Float32Array };
  type LiveEntry = {
    bodies: Collider[];
    profile: Profile;
    deckBounds: THREE.Box2;
    vegetationBounds: THREE.Box3;
    vegetationDeck: DeckClearanceSection[];
    piers: Array<{ x: number; z: number; height: number }>;
    asphaltSurface: SpanSurface;
    concreteSurface: SpanSurface;
    paintSurface: SpanSurface;
    railMatrices: THREE.Matrix4[];
    planterMatrices: THREE.Matrix4[];
  };
  const live = new Map<string, LiveEntry>();
  let mergedObjects: THREE.Object3D[] = [];
  let meshDirty = false;
  const architecture = createBridgeArchitecture(root, geometry => {
    pier.dispose();
    pier = geometry;
    meshDirty = true;
  });
  let profiles: Profile[] = [];
  let groundSegments = new Map<string, GroundSegment[]>();
  let profileBounds = new Map<Profile, ProfileBounds>();
  const supportCell = (x: number, z: number) => `${Math.floor(x / supportCellSize)},${Math.floor(z / supportCellSize)}`;
  let planRevision = 0;
  let incoming: ElevatedRoadPlanRequest | null = { roads: initial, revision: planRevision };
  let planning: ElevatedRoadPlanRequest | null = null;
  let readyPlan: ElevatedRoadPlan | null = null;
  let worker: Worker | undefined;
  let forceSyncPlan = !createPlanner;
  let lastPlanComputeMs = 0;
  let lastPlanEnqueueMs = 0;
  let lastPlanApplyMs = 0;
  let plansPublished = 0;
  const recoverPlan = () => {
    worker?.terminate();
    worker = undefined;
    forceSyncPlan = true;
    if (planning?.revision === planRevision) incoming = planning;
    planning = null;
  };
  const queuePlan = (request: ElevatedRoadPlanRequest) => {
    if (forceSyncPlan || !createPlanner) {
      const started = performance.now();
      readyPlan = prepareElevatedRoadPlan(request.roads);
      lastPlanComputeMs = performance.now() - started;
      return;
    }
    try {
      if (!worker) {
        worker = createPlanner();
        worker.onmessage = ({ data }: MessageEvent<ElevatedRoadPlanResponse>) => {
          if (!data.plan) { recoverPlan(); return; }
          if (planning?.revision !== data.revision) return;
          planning = null;
          if (data.revision !== planRevision) return;
          readyPlan = data.plan;
          lastPlanComputeMs = data.computeMs;
        };
        worker.onerror = recoverPlan;
        worker.onmessageerror = recoverPlan;
      }
      planning = request;
      const started = performance.now();
      worker.postMessage(request);
      lastPlanEnqueueMs = performance.now() - started;
    } catch {
      planning = request;
      recoverPlan();
    }
  };
  let queued: Profile[] = [];
  let pendingSpan: { profile: Profile; work: Generator<void, void> } | undefined;
  let last = "";
  let tubes: THREE.InstancedMesh | undefined;
  // The concrete parapets and all physics remain on the full span.
  const syncRails = (x: number, z: number) => {
    if (!tubes) return;
    let n = 0;
    for (const { deckBounds: { min, max }, railMatrices } of live.values()) {
      if (x < min.x - 220 || x > max.x + 220 || z < min.y - 220 || z > max.y + 220) continue;
      for (const matrix of railMatrices) {
        const e = matrix.elements;
        const halfLength = Math.sqrt(e[4]**2 + e[5]**2 + e[6]**2) / 2;
        if ((e[12]-x)**2 + (e[14]-z)**2 <= (220 + halfLength)**2) tubes.setMatrixAt(n++, matrix);
      }
    }
    tubes.count = n;
    tubes.visible = n > 0;
    if (n) {
      tubes.instanceMatrix.clearUpdateRanges();
      tubes.instanceMatrix.addUpdateRange(0, n * 16);
      tubes.instanceMatrix.needsUpdate = true;
      tubes.computeBoundingSphere();
    }
  };
  const clearMerged = () => {
    tubes = undefined;
    for (const obj of mergedObjects) {
      obj.removeFromParent();
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      else if (obj instanceof THREE.Mesh && obj.geometry !== pier) obj.geometry.dispose();
    }
    mergedObjects = [];
  };
  const syncPlanters = (fx: number, fz: number) => {
    let idx = 0;
    for (const item of live.values()) {
      const list = item.planterMatrices;
      for (let i = 0; i < list.length && idx < PLANTER_MAX_INSTANCES; i++) {
        const m = list[i]!;
        const dx = m.elements[12]! - fx;
        const dz = m.elements[14]! - fz;
        if (dx * dx + dz * dz > PLANTER_CULL_R2) continue;
        planterLeafInst.setMatrixAt(idx, m);
        planterBloomInst.setMatrixAt(idx, m);
        idx++;
      }
      if (idx >= PLANTER_MAX_INSTANCES) break;
    }
    planterLeafInst.count = idx;
    planterBloomInst.count = idx;
    planterLeafInst.visible = idx > 0;
    planterBloomInst.visible = idx > 0;
    if (idx > 0) {
      planterLeafInst.instanceMatrix.needsUpdate = true;
      planterBloomInst.instanceMatrix.needsUpdate = true;
    }
  };
  const rebuildMerged = () => {
    clearMerged();
    let asphaltLen = 0, concreteLen = 0, paintLen = 0, railCount = 0, pierCount = 0;
    for (const item of live.values()) {
      asphaltLen += item.asphaltSurface.position.length;
      concreteLen += item.concreteSurface.position.length;
      paintLen += item.paintSurface.position.length;
      railCount += item.railMatrices.length;
      pierCount += item.piers.length;
    }
    const buildMergedMesh = (totalLen: number, pick: (e: LiveEntry) => SpanSurface, material: THREE.Material, name: string) => {
      if (totalLen === 0) return;
      const arr = new Float32Array(totalLen);
      const normals = new Float32Array(totalLen);
      let off = 0;
      for (const item of live.values()) {
        const src = pick(item);
        if (src.position.length === 0) continue;
        arr.set(src.position, off);
        normals.set(src.normal, off);
        off += src.position.length;
      }
      const geometry = new THREE.BufferGeometry()
        .setAttribute("position", new THREE.BufferAttribute(arr, 3))
        .setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      root.add(mesh);
      mergedObjects.push(mesh);
    };
    buildMergedMesh(asphaltLen, (e) => e.asphaltSurface, asphalt, "elevated-asphalt-batch");
    buildMergedMesh(concreteLen, (e) => e.concreteSurface, concrete, "elevated-concrete-batch");
    buildMergedMesh(paintLen, (e) => e.paintSurface, white, "elevated-paint-batch");
    if (railCount > 0) {
      const bars = new THREE.InstancedMesh(railTube, guard, railCount);
      bars.name = "elevated-rails-batch";
      tubes = bars;
      bars.castShadow = false;
      bars.receiveShadow = false;
      bars.matrixAutoUpdate = false;
      bars.updateMatrix();
      bars.instanceMatrix.needsUpdate = true;
      root.add(bars);
      mergedObjects.push(bars);
    }
    if (pierCount > 0) {
      const pierInst = new THREE.InstancedMesh(pier, concrete, pierCount);
      pierInst.name = "elevated-piers-batch";
      const dummy = new THREE.Object3D();
      let idx = 0;
      for (const item of live.values()) {
        for (let i = 0; i < item.piers.length; i++) {
          const p = item.piers[i]!;
          dummy.position.set(p.x, p.height / 2, p.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1.25, p.height, 1.25);
          dummy.updateMatrix();
          pierInst.setMatrixAt(idx++, dummy.matrix);
        }
      }
      pierInst.count = idx;
      pierInst.castShadow = false;
      pierInst.receiveShadow = false;
      pierInst.matrixAutoUpdate = false;
      pierInst.updateMatrix();
      pierInst.instanceMatrix.needsUpdate = true;
      root.add(pierInst);
      mergedObjects.push(pierInst);
    }
    syncRails(lastFocusX, lastFocusZ);
    syncPlanters(lastFocusX, lastFocusZ);
    meshDirty = false;
  };
  const release = (id: string) => {
    const old = live.get(id);
    if (!old) return;
    for (const body of old.bodies) physics.world.removeCollider(body, true);
    live.delete(id);
    meshDirty = true;
  };
  const supportClearsGround = (point: Support, peers: readonly Profile[]) => {
    for (const { ax, az, bx, bz, clearance } of groundSegments.get(supportCell(point.x, point.z)) ?? []) {
      if (point.x < Math.min(ax, bx) - clearance || point.x > Math.max(ax, bx) + clearance ||
          point.z < Math.min(az, bz) - clearance || point.z > Math.max(az, bz) + clearance) continue;
      const dx = bx - ax, dz = bz - az;
      const t = THREE.MathUtils.clamp(((point.x - ax) * dx + (point.z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if ((point.x - ax - t * dx) ** 2 + (point.z - az - t * dz) ** 2 < clearance ** 2) return false;
    }
    return peers.every((other) => deckHeightOnProfile(other, point.x, point.z, 2.4) === null);
  };
  const isOnGroundMotorRoad = (px: number, pz: number): boolean => {
    for (const { ax, az, bx, bz, clearance, motor } of groundSegments.get(supportCell(px, pz)) ?? []) {
      if (!motor) continue;
      const roadClear = Math.max(2.6, clearance - 0.15);
      if (px < Math.min(ax, bx) - roadClear || px > Math.max(ax, bx) + roadClear ||
          pz < Math.min(az, bz) - roadClear || pz > Math.max(az, bz) + roadClear) continue;
      const dx = bx - ax, dz = bz - az;
      const t = THREE.MathUtils.clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if ((px - ax - t * dx) ** 2 + (pz - az - t * dz) ** 2 < roadClear ** 2) return true;
    }
    return false;
  };
  function* spanSurface(values: number[]): Generator<void, SpanSurface> {
    const position = Float32Array.from(values);
    const normal = new Float32Array(position.length);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < position.length; i += 9) {
      if (i % (9 * 128) === 0) yield;
      a.fromArray(position, i);
      b.fromArray(position, i + 3);
      c.fromArray(position, i + 6);
      c.sub(b).cross(a.sub(b)).normalize();
      c.toArray(normal, i);
      c.toArray(normal, i + 3);
      c.toArray(normal, i + 6);
    }
    return { position, normal };
  }
  function* place(profile: Profile): Generator<void, void> {
    const { road } = profile;
    const bounds = profileBounds.get(profile)!;
    const peers = profiles.filter((other) => {
      if (other === profile) return false;
      const peer = profileBounds.get(other)!;
      return bounds.maxX >= peer.minX && bounds.minX <= peer.maxX && bounds.maxZ >= peer.minZ && bounds.minZ <= peer.maxZ;
    });
    const buffers = yield* buildElevatedRoadGeometrySteps(profile, peers, isOnGroundMotorRoad);
    // Use the rendered deck footprint: mitered corners, joined spans and stair caps
    // can extend past the half-width reported by the road centerline.
    const vegetationBounds = new THREE.Box3();
    const vegetationDeck = yield* indexDeckClearance(buffers.deck, vegetationBounds);
    const foot = pedestrian(road);
    const asphaltPos = foot ? buffers.ramp : buffers.deck;
    const concretePos = foot ? buffers.deck.concat(buffers.rim) : buffers.rim.concat(buffers.rails);
    const railMatrices: THREE.Matrix4[] = [];
    const planterMatrices: THREE.Matrix4[] = [];
    const planterStride = foot ? 20 : 16;
    if (buffers.rails.length) {
      const pairCount = buffers.rails.length / 18;
      const bar = new THREE.Object3D();
      const up = new THREE.Vector3(0, 1, 0);
      const from = new THREE.Vector3();
      const to = new THREE.Vector3();
      const axis = new THREE.Vector3();
      // Deck tessellation is for collision and grades. A straight tube can span
      // successive quads without repeating its end caps at every physics seam.
      const runs: { start: THREE.Vector3; end: THREE.Vector3; direction: THREE.Vector3; matrix: THREE.Matrix4 }[] = [];
      const appendTube = (length: number) => {
        if (length < 1e-6) return;
        axis.subVectors(to, from).normalize();
        let run = runs.find(r => r.end.distanceToSquared(from) < 1e-10 &&
          r.direction.dot(axis) > 1 - 1e-10 && r.start.distanceToSquared(to) <= 32 ** 2);
        if (!run) {
          run = { start: from.clone(), end: to.clone(), direction: axis.clone(), matrix: new THREE.Matrix4() };
          if (runs.length === 4) runs.shift();
          runs.push(run);
          railMatrices.push(run.matrix);
        }
        run.end.copy(to);
        const radius = foot ? 0.054 : 0.072;
        bar.position.copy(run.start).lerp(to, 0.5).addScaledVector(up, foot ? 0.92 : 1.14);
        bar.scale.set(radius, run.start.distanceTo(to) + (foot ? 0.025 : 0.03), radius);
        bar.quaternion.setFromUnitVectors(up, run.direction);
        run.matrix.compose(bar.position, bar.quaternion, bar.scale);
      };
      for (let i = 0; i < pairCount; i++) {
        if ((i & 63) === 0) yield;
        const at = i * 18;
        from.fromArray(buffers.rails, at);
        to.fromArray(buffers.rails, at + 3);
        const segLen = from.distanceTo(to);
        if (foot) {
          appendTube(segLen);
          if (i % 2 === 0) {
            bar.position.copy(from).addScaledVector(up, 0.46);
            bar.quaternion.identity();
            bar.scale.set(0.047, 0.92, 0.047);
            bar.updateMatrix();
            railMatrices.push(bar.matrix.clone());
          }
        } else if (segLen > 0.12) {
          // Galvanized steel top safety rail + stanchions crowning motor viaduct concrete Jersey parapets
          appendTube(segLen);
          if (i % 4 === 0) {
            bar.position.copy(from).addScaledVector(up, 1.07);
            bar.quaternion.identity();
            bar.scale.set(0.06, 0.16, 0.06);
            bar.updateMatrix();
            railMatrices.push(bar.matrix.clone());
          }
        }
        // Iconic Shenzhen overpass & viaduct organic bougainvillea planters (三角梅花槽) on elevated spans (y > 3.6m)
        if (!profile.stairs && from.y > ROAD_Y + 3.6 && i % planterStride === 0 && segLen > 0.35) {
          const dx = to.x - from.x, dz = to.z - from.z;
          const yaw = Math.atan2(dx, dz);
          bar.position.copy(from).lerp(to, 0.5);
          if (profile.approaches.some(({ x, z }) => Math.hypot(x - bar.position.x, z - bar.position.z) < (foot ? 7 : 13))) continue;
          // Never place a bridge-rail flower planter where another elevated deck overlaps horizontally at a similar height
          if (peers.some((other) => {
            const oh = deckHeightOnProfile(other, bar.position.x, bar.position.z, 0.85);
            return oh !== null && Math.abs(oh - bar.position.y) < 2.6;
          })) continue;
          const planterY = bar.position.y + (foot ? 0.896 : 1.08);
          const spanScale = Math.min(2.0, segLen * 2.1);
          if (foot) {
            const span = Math.hypot(dx, dz);
            bar.position.x -= dz / span * 0.20;
            bar.position.z += dx / span * 0.20;
          }
          bar.position.y = planterY;
          bar.rotation.set(0, yaw, 0);
          bar.scale.set(foot ? 0.8 : 1.05, 1.05, foot ? Math.min(1.25, spanScale) : spanScale);
          bar.updateMatrix();
          planterMatrices.push(bar.matrix.clone());
        }
      }
    }
    function* weld(data: number[]) {
      if (!data.length) return null;
      // Weld shared vertices by millimeter key so adjacent 1.35m bridge quads actually
      // share vertex indices — otherwise Rapier's FIX_INTERNAL_EDGES cannot detect internal
      // seams and vehicles suffer violent 15-20Hz ghost-edge collisions driving up ramps!
      const vertMap = new Map<string, number>();
      const verts: number[] = [];
      const indices = new Uint32Array(data.length / 3);
      for (let i = 0, vIdx = 0; i < data.length; i += 3, vIdx++) {
        if ((vIdx & 255) === 0) yield;
        const x = data[i]!, y = data[i + 1]!, z = data[i + 2]!;
        const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
        let idx = vertMap.get(key);
        if (idx === undefined) {
          idx = verts.length / 3;
          vertMap.set(key, idx);
          verts.push(x, y, z);
        }
        indices[vIdx] = idx;
      }
      return { vertices: Float32Array.from(verts), indices };
    }
    const floorShape = yield* weld(buffers.floor);
    const floorBackingShape = yield* weld(buffers.floorBacking);
    const barrierShape = yield* weld(buffers.railColliders);
    const asphaltSurface = yield* spanSurface(asphaltPos);
    const concreteSurface = yield* spanSurface(concretePos);
    const paintSurface = yield* spanSurface(buffers.paint);
    const clearSupports: Support[] = [];
    for (const [i, support] of buffers.support.entries()) {
      if ((i & 31) === 0) yield;
      if (yuejiangWays.has(road.id) && Math.abs(support.z-yuejiang.z)<321) continue;
      // The suspended span is carried by the shell pylon, not a forest of
      // autogenerated viaduct piers across the navigation channel.
      if (isLiedeSpan(road.osmId) && Math.abs(support.z + 62849) < 168) continue;
      if (supportClearsGround(support, peers)) clearSupports.push(support);
    }

    // A pending build owns no colliders. Replace the previous span and
    // publish the completed mesh in the same update as its collision.
    yield;
    release(road.id);
    const bodies: Collider[] = [];
    const addSurface = (data: typeof floorShape, floor = false) => {
      if (!data) return;
      const body = physics.world.createCollider(
        physics.rapier.ColliderDesc.trimesh(data.vertices, data.indices,
          physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED).setFriction(floor ? 0.12 : 0.8),
      );
      bodies.push(body);
      if (floor) physics.markWalkableSlope(body, road.id);
    };
    addSurface(floorShape, true);
    addSurface(floorBackingShape, true);
    addSurface(barrierShape);
    const piers: Array<{ x: number; z: number; height: number }> = [];
    for (const support of clearSupports) {
      piers.push({ x: support.x, z: support.z, height: support.height });
      bodies.push(physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(0.625, support.height / 2, 0.625)
        .setTranslation(support.x, support.height / 2, support.z)));
    }
    const deckBounds = new THREE.Box2();
    const point = new THREE.Vector2();
    for (const [x, z] of road.points) deckBounds.expandByPoint(point.set(x, z));
    deckBounds.expandByScalar(profile.widths.reduce((max, width) => Math.max(max, width), 0) / 2 + 0.85);
    live.set(road.id, { bodies, profile, deckBounds, vegetationBounds, vegetationDeck, piers,
      asphaltSurface, concreteSurface, paintSurface, railMatrices, planterMatrices });
    meshDirty = true;
  }
  return {
    setRoads(next: SliceRoad[]) {
      incoming = { roads: next, revision: ++planRevision };
      readyPlan = null;
    },
    planningStats: () => ({ mode: forceSyncPlan ? "main" : "worker", pending: Boolean(incoming || planning || readyPlan),
      plansPublished, lastPlanComputeMs, lastPlanEnqueueMs, lastPlanApplyMs }),
    get count() { return live.size; },
    isPierBlocked(x: number, z: number, radius = 1.25): boolean {
      const lim = radius + 0.85;
      const lim2 = lim * lim;
      for (const item of live.values()) {
        for (let i = 0; i < item.piers.length; i++) {
          const p = item.piers[i]!;
          const dx = p.x - x;
          const dz = p.z - z;
          if (dx * dx + dz * dz < lim2) return true;
        }
      }
      return false;
    },
    forEachActivePier(cb: (x: number, z: number) => void): void {
      for (const item of live.values()) {
        for (let i = 0; i < item.piers.length; i++) {
          const p = item.piers[i]!;
          cb(p.x, p.z);
        }
      }
    },
    blocksVegetation(x: number, z: number, radius: number, baseY: number, height: number): boolean {
      if (height <= 0) return false;
      const topY = baseY + height;
      const overlaps = ({ min, max }: THREE.Box3) =>
        x >= min.x - radius && x <= max.x + radius && z >= min.z - radius && z <= max.z + radius &&
        topY >= min.y && baseY <= max.y;
      for (const { vegetationBounds, vegetationDeck } of live.values()) {
        if (!overlaps(vegetationBounds)) continue;
        for (const section of vegetationDeck) {
          if (overlaps(section.bounds) && deckTouchesVegetation(section, x, z, radius)) return true;
        }
      }
      return false;
    },
    pedestrianDeckHeightAt(x: number, z: number, groundY: number, pad = 0): number | null {
      let lowest = Infinity;
      let obstruction = Infinity;
      for (const { profile, deckBounds: { min, max } } of live.values()) {
        if (x < min.x || x > max.x || z < min.y || z > max.y) continue;
        const y = deckHeightOnProfile(profile, x, z, Math.min(pad, 0.85));
        if (y === null || y <= groundY || y > groundY + PEDESTRIAN_UNDERPASS_CLEARANCE) continue;
        lowest = Math.min(lowest, y);
        // A shallow entry can overlap a second, low-clearance ramp. Keep the
        // obstructing deck even when the entry itself is closer to the ground.
        if (y > groundY + PEDESTRIAN_STEP_HEIGHT) obstruction = Math.min(obstruction, y);
      }
      return Number.isFinite(obstruction) ? obstruction : Number.isFinite(lowest) ? lowest : null;
    },
    deckHeightAt(x: number, z: number, currentFloorY?: number): number | null {
      let best: number | null = null;
      let bestDy = Infinity;
      for (const item of live.values()) {
        const { min, max } = item.deckBounds;
        if (x < min.x || x > max.x || z < min.y || z > max.y || pedestrian(item.profile.road)) continue;
        const y = deckHeightOnProfile(item.profile, x, z, 0.35);
        if (y === null || y < 0.04) continue;
        if (currentFloorY !== undefined) {
          // Only match decks reachable from the vehicle's current vertical level
          // (never pull a ground car up to a 5.3m overpass or jump between Layer 1 & Layer 2)
          if (y < currentFloorY - 1.45 || y > currentFloorY + 1.55) continue;
          const dy = Math.abs(y - currentFloorY);
          if (dy < bestDy) {
            bestDy = dy;
            best = y;
          }
        } else if (best === null || y > best) {
          best = y;
        }
      }
      return best;
    },
    roadDeckHeightAt(id: string, x: number, z: number): number | null {
      const item = live.get(id);
      return item ? deckHeightOnProfile(item.profile, x, z, 1.1) : null;
    },
    /** Returns the centerline point, height & direction of the elevated motor bridge deck containing (x, z). */
    nearestDeckCenter(x: number, z: number, currentFloorY?: number): { x: number; z: number; y: number; dirX: number; dirZ: number; halfW: number } | null {
      let best: { x: number; z: number; y: number; dirX: number; dirZ: number; halfW: number; score: number } | null = null;
      for (const item of live.values()) {
        const { road, heights, widths } = item.profile;
        const { min, max } = item.deckBounds;
        if (x < min.x || x > max.x || z < min.y || z > max.y || pedestrian(road)) continue;
        const pts = road.points;
        for (const i of indexedDeckSegments(item.profile, x, z, 0.55)) {
          const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!;
          const dx = bx - ax, dz = bz - az;
          const l2 = dx * dx + dz * dz;
          if (l2 < 1e-4) continue;
          const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
          const px = ax + t * dx, pz = az + t * dz;
          const halfW = (widths[i - 1]! + (widths[i]! - widths[i - 1]!) * t) * 0.5;
          const d2 = (x - px) ** 2 + (z - pz) ** 2;
          if (d2 <= (halfW + 0.55) ** 2) {
            const y = ROAD_Y + heights[i - 1]! + (heights[i]! - heights[i - 1]!) * t;
            if (y < 0.08) continue;
            if (currentFloorY !== undefined && (y < currentFloorY - 1.45 || y > currentFloorY + 1.55)) continue;
            // Prefer closest vertical level first, then closest bridge centerline
            const dy = currentFloorY !== undefined ? Math.abs(y - currentFloorY) : 0;
            const score = dy * dy * 12 + d2;
            if (!best || score < best.score) {
              const len = Math.sqrt(l2);
              best = { x: px, z: pz, y, dirX: dx / len, dirZ: dz / len, halfW, score };
            }
          }
        }
      }
      return best ? { x: best.x, z: best.z, y: best.y, dirX: best.dirX, dirZ: best.dirZ, halfW: best.halfW } : null;
    },
    update(x: number, z: number, visible: boolean) {
      root.visible = visible;
      if (!visible) return;
      architecture.update(x,z);
      if (incoming && !planning) {
        const request = incoming;
        incoming = null;
        queuePlan(request);
      }
      if (readyPlan) {
        const started = performance.now();
        const plan = readyPlan;
        readyPlan = null;
        pendingSpan = undefined;
        profiles = plan.profiles;
        groundSegments = plan.groundSegments;
        profileBounds = plan.profileBounds;
        last = "";
        lastPlanApplyMs = performance.now() - started;
        plansPublished++;
      }
      const cell = `${Math.floor(x / 28)},${Math.floor(z / 28)}`;
      let cellChanged = false;
      if (cell !== last) {
        lastFocusX = x;
        lastFocusZ = z;
        cellChanged = true;
        const nearby = profiles.flatMap((profile) => {
          const seaCrossing = /港珠澳大[桥橋]|深圳[湾灣]公路大[桥橋]|Shenzhen Bay Bridge/.test(profile.road.name ?? "");
          const maxR = yuejiangWays.has(profile.road.id) ? 2600 : seaCrossing ? 1350 : pedestrian(profile.road) ? 240 : 320;
          const bounds = profileBounds.get(profile)!;
          if (x < bounds.minX - maxR || x > bounds.maxX + maxR ||
              z < bounds.minZ - maxR || z > bounds.maxZ + maxR) return [];
          const pts = profile.road.points;
          let near = Infinity;
          for (let i = 1; i < pts.length; i++) {
            const [ax, az] = pts[i - 1]!;
            const [bx, bz] = pts[i]!;
            const dx = bx - ax, dz = bz - az;
            const lengthSq = dx * dx + dz * dz;
            const t = lengthSq > 0 ? THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lengthSq, 0, 1) : 0;
            near = Math.min(near, (ax + t * dx - x) ** 2 + (az + t * dz - z) ** 2);
          }
          return near < maxR * maxR ? [{ profile, near }] : [];
        }).sort((a, b) => a.near - b.near)
          // Never evict a driveable span within braking distance on a dense interchange.
          .filter(({ near, profile }, i) => i < 80 || (near <= 100 ** 2 && !pedestrian(profile.road)));
        const keep = new Set(nearby.map(({ profile }) => profile.road.id));
        for (const id of live.keys()) if (!keep.has(id)) release(id);
        queued = nearby.map(({ profile }) => profile).filter((profile) => live.get(profile.road.id)?.profile !== profile);
        if (pendingSpan) {
          if (keep.has(pendingSpan.profile.road.id)) queued = queued.filter((p) => p !== pendingSpan!.profile);
          else pendingSpan = undefined;
        }
        last = cell;
      }
      const budgetStart = performance.now();
      for (let k = 0; k < 6 && (k === 0 || performance.now() - budgetStart < 2.5); k++) {
        if (!pendingSpan) {
          const next = queued.shift();
          if (!next) break;
          pendingSpan = { profile: next, work: place(next) };
        }
        const work = pendingSpan.work;
        let step = work.next();
        while (!step.done && (frameBudgetMs === undefined || performance.now() - budgetStart < frameBudgetMs)) {
          step = work.next();
        }
        if (step.done) pendingSpan = undefined;
        if (frameBudgetMs !== undefined) break;
      }
      if (meshDirty) rebuildMerged();
      else if (cellChanged) { syncRails(x, z); syncPlanters(x, z); }
    },
    dispose() {
      architecture.dispose();
      worker?.terminate();
      cancelWarmup?.();
      warmGeometry.dispose();
      for (const id of live.keys()) release(id);
      clearMerged();
      planterLeafInst.removeFromParent();
      planterLeafInst.dispose();
      planterBloomInst.removeFromParent();
      planterBloomInst.dispose();
      root.removeFromParent();
      asphalt.dispose(); concrete.dispose(); guard.dispose(); railTube.dispose(); white.dispose(); planterLeafMat.dispose(); planterBloomMat.dispose(); pier.dispose(); bougainvilleaLeafGeo.dispose(); bougainvilleaBloomGeo.dispose();
    },
  };
}
