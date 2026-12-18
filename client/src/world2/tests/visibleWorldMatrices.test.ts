import assert from "node:assert/strict";
import * as THREE from "three";
import { updateVisibleWorldMatrices } from "../render/visibleWorldMatrices";

const root = new THREE.Group();
const parent = new THREE.Group();
const hidden = new THREE.Group();
const frozen = new THREE.Object3D();
frozen.position.x = 5;
frozen.updateMatrix();
frozen.matrixAutoUpdate = false;
root.add(parent);
parent.add(hidden);
hidden.add(frozen);
updateVisibleWorldMatrices(root);
assert.equal(frozen.matrixWorld.elements[12], 5);

hidden.visible = false;
parent.position.x = 2;
updateVisibleWorldMatrices(root);
assert.equal(frozen.matrixWorld.elements[12], 5);

hidden.visible = true;
updateVisibleWorldMatrices(root);
assert.equal(frozen.matrixWorld.elements[12], 7);

const camera = new THREE.PerspectiveCamera();
camera.position.x = 4;
root.add(camera);
updateVisibleWorldMatrices(root);
assert.equal(camera.matrixWorldInverse.elements[12], -4);
