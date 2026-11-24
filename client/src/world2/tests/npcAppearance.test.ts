import assert from "node:assert/strict";
import { buildSliceCast, type SliceAnchors } from "../gameplay/npcs";

const p = { x: 0, y: 0, z: 0 };
const anchors: SliceAnchors = { office: p, shop: p, plaza: p, residential: p, street: [p, p, p, p] };
const sz = buildSliceCast(anchors, "sz").map((entry) => entry.npc);
const hk = buildSliceCast(anchors, "hk").map((entry) => entry.npc);
const hz = buildSliceCast(anchors, "hz").map((entry) => entry.npc);

assert.ok(sz.every((npc) => npc.gender && npc.build && npc.height && npc.skinTone && npc.hairColor), "Shenzhen cast has complete physical identity profiles");
assert.ok(hk.every((npc) => npc.gender && npc.build && npc.height && npc.skinTone && npc.hairColor), "Hong Kong cast has complete physical identity profiles");
assert.ok(hz.every((npc) => npc.gender && npc.build && npc.height && npc.skinTone && npc.hairColor), "Huizhou cast has complete physical identity profiles");
assert.equal(sz.find((npc) => npc.name === "小美")?.gender, "female");
assert.equal(sz.find((npc) => npc.name === "阿强")?.gender, "male");
assert.notEqual(sz.find((npc) => npc.name === "小美")?.build, sz.find((npc) => npc.name === "陈伯")?.build);
assert.ok(new Set([...sz, ...hk, ...hz].map((npc) => `${npc.gender}:${npc.build}:${npc.height}:${npc.skinTone}:${npc.hairColor}:${npc.faceStyle}`)).size >= 12,
  "the three-city cast has visibly distinct stable profiles");
console.log("npcAppearance.test.ts: all three city casts have authored, diverse physical identities");
