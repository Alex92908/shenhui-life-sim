import assert from "node:assert/strict";
import { officialBusHops, type MappedBusRoute } from "../data/busRoutes";

const route: MappedBusRoute = {
  ref: "M191",
  name: "高新园线",
  stops: [
    ["高新园", 0, 0],
    ["大冲", 400, 0],
    ["科技园", 800, 0],
  ],
};
const loaded = [
  { name: "高新园公交站", x: 4, z: 2 },
  { name: "科技园", x: 805, z: -3 },
  { name: "大冲", x: 390, z: 8 },
  { name: "附近商场", x: 30, z: 20 },
];

const hops = officialBusHops({ name: "高新园", x: 0, z: 0 }, loaded, [route]);
assert.deepEqual(hops.map((hop) => hop.name), ["大冲", "科技园"]);
assert.equal(hops[0]?.route, "M191 高新园线");
assert.equal(hops.some((hop) => hop.name === "附近商场"), false);

const broken: MappedBusRoute = {
  ref: "1",
  name: "缺站",
  stops: [["高新园", 0, 0], ["未加载站", 200, 0], ["科技园", 800, 0]],
};
assert.deepEqual(officialBusHops({ name: "高新园", x: 0, z: 0 }, loaded, [broken]), []);

console.log("PASS bus rides follow the mapped stop order and do not skip a missing stop");
