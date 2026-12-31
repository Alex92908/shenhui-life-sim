import assert from "node:assert/strict";
import * as THREE from "three";
import { buildRaincoatMesh, buildUmbrellaMesh, NPC_RAINCOAT_CATALOG, RAINCOAT_CATALOG, UMBRELLA_CATALOG } from "../render/umbrellas";

const rainGear = [
  ...UMBRELLA_CATALOG.filter((spec) => spec.transparent).map(buildUmbrellaMesh),
  ...RAINCOAT_CATALOG.filter((spec) => spec.translucent).map((spec) => buildRaincoatMesh(spec)),
];
assert.ok(rainGear.length > 0);

for (const gear of rainGear) {
  let clearPlastic = false;
  gear.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!(material instanceof THREE.MeshPhysicalMaterial)) continue;
      assert.equal(material.transmission, 0, `${gear.name} must not trigger a second street render`);
      clearPlastic ||= material.transparent && material.opacity < 1 && material.clearcoat > 0;
    }
  });
  assert.ok(clearPlastic, `${gear.name} keeps transparent plastic with specular highlights`);
}

assert.ok(NPC_RAINCOAT_CATALOG.every(s=>s.longCut));
assert.ok(NPC_RAINCOAT_CATALOG[0]!.translucent);
const pending=buildRaincoatMesh(NPC_RAINCOAT_CATALOG[0]!,()=>{});
assert.equal(pending.children.length,0,"no short poncho while fitted coat is loading");
