// Run from the repository root with standalone/node_modules/.bin/tsx.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { FullCityTileStreamer } from "../client/src/world2/fullCityTiles";
import type { FullCityTileIndex, SliceCity } from "../client/src/world2/cityData";

async function audit() {
  const index: FullCityTileIndex = JSON.parse(readFileSync("client/public/world2/cities/full/index.json", "utf8"));
  const corners = new Map<string, Set<string>>();
  // Build the expected coverage independently by indexing the four corners of every tile.
  for (const cell of index.cells) {
    const [x, z] = cell.split(",").map(Number);
    for (const a of [x!, x!+1]) for (const b of [z!, z!+1]) {
      const key = a + "," + b;
      if (!corners.has(key)) corners.set(key, new Set());
      corners.get(key)!.add(cell);
    }
  }
  const counts = [0,0,0,0,0];
  let active = new Set<string>();
  const streamer = new FullCityTileStreamer(index, async source => ({source} as SliceCity),
    (_, tiles) => { active = new Set(tiles.map(tile => tile.source)); });
  for (const [key, expected] of corners) {
    const [x, z] = key.split(",").map(Number);
    streamer.update({x: x!*index.cellSizeM+1, z: z!*index.cellSizeM+1});
    await Promise.resolve();
    assert.deepEqual(active, expected, key);
    counts[expected.size]!++;
  }
  streamer.dispose();
  console.log(JSON.stringify({ cells: index.cells.length, corners: corners.size, byTileCount: counts }));
}
void audit();
