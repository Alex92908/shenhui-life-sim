import assert from "node:assert/strict";
import * as THREE from "three";
import { railContacts, railCarIndex, nearestRailContact, railApproach, sampleRailPath, RAIL_CAR_LENGTH } from "../gameplay/railCabinActivities";
import { getRailLineStyle } from "../data/gbaTransitLivery";
for (const hsr of [false, true]) {
  const contacts = railContacts(hsr);
  for (const car of [-1, 0, 1]) {
    const p = new THREE.Vector3(0, .87, car * RAIL_CAR_LENGTH);
    const seat = nearestRailContact(contacts, "seat", p);
    assert.ok(seat);
    assert.equal(railCarIndex(seat.position.z), car);
    const path = railApproach(p, seat.position);
    const end = sampleRailPath(path, 1000);
    assert.ok(end.done && end.position.distanceTo(seat.position) < 1e-6);
    for (const kind of ["horizontal", "vertical"] as const) {
      const grip = nearestRailContact(contacts, kind, p);
      assert.ok(grip?.hand);
    }
  }
}
assert.notEqual(getRailLineStyle("sz", "1号线").color, getRailLineStyle("sz", "4号线").color);
assert.equal(getRailLineStyle("sz", "4号线").badge, "4号线");
