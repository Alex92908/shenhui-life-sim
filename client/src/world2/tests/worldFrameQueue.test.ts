import assert from "node:assert/strict";
import { createWorldFrameQueue } from "../render/worldFrameQueue";

const queue = createWorldFrameQueue();
const terrain = queue.forTask("terrain");
const roads = queue.forTask("roads");
const executed: Array<[string, number]> = [];

terrain.request((time) => {
  executed.push(["terrain", time]);
  terrain.request((nextTime) => executed.push(["next terrain slice", nextTime]));
});
roads.request((time) => executed.push(["roads", time]));
const stale = terrain.request(() => assert.fail("A cancelled slice must not run"));
terrain.cancel(stale);

assert.equal(queue.run(10), 1);
assert.deepEqual(executed, [["terrain", 10]]);
assert.equal(queue.run(20), 1);
assert.equal(queue.run(30), 1);
assert.equal(queue.run(40), 0);
assert.deepEqual(executed, [["terrain", 10], ["roads", 20], ["next terrain slice", 30]]);
assert.equal(queue.stats().tasks.terrain?.runs, 2);
assert.equal(queue.stats().tasks.roads?.runs, 1);

roads.request(() => assert.fail("Disposal must clear pending slices"));
queue.dispose();
assert.equal(roads.request(() => assert.fail("A disposed queue cannot accept new work")), 0);
assert.equal(queue.run(50), 0);
console.log("worldFrameQueue: terrain and road preparation yield between game frames");

const mixed = createWorldFrameQueue();
const order: string[] = [];
for (const name of ["trees", "lights", "walls", "streets"]) {
  mixed.forTask(name, name === "walls" || name === "streets").request(() => order.push(name));
}
for (let i = 0; i < 4; i++) mixed.run(i);
assert.deepEqual(order, ["walls", "trees", "streets", "lights"]);
