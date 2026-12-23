import * as THREE from "three";

// Street actors use expressions and embedded blinks, but never the player
// studio's face slider and viseme library. WebGL allocates a packed float
// texture for every exported target, even those that always stay at zero.
const liveExpressionTargets = new Set([
  "eyeBlinkLeft", "eyeBlinkRight", "blink", "eyesClosed", "Blink",
  "mouthSmile", "mouthSmileLeft", "mouthSmileRight", "smile", "Smile",
  "jawOpen", "mouthOpen", "JawOpen", "browDownLeft", "browDownRight", "browFurrow",
  "mouthFrownLeft", "mouthFrownRight", "cheekSquintLeft", "cheekSquintRight",
  "eyeLookOutLeft", "eyeLookInRight", "eyeLookInLeft", "eyeLookOutRight",
]);

function hasMorphDelta(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): boolean {
  if (attribute instanceof THREE.BufferAttribute) return attribute.array.some((value) => value !== 0);
  for (let vertex = 0; vertex < attribute.count; vertex++) {
    for (let component = 0; component < attribute.itemSize; component++) {
      if (attribute.getComponent(vertex, component) !== 0) return true;
    }
  }
  return false;
}

export function prepareStreetMorphs<T extends { [K in keyof T]: THREE.AnimationClip | undefined }>(source: THREE.Object3D, clips: T) {
  const meshes: THREE.Mesh[] = [];
  source.traverse((object) => {
    if (object instanceof THREE.Mesh && object.morphTargetDictionary && object.morphTargetInfluences) meshes.push(object);
  });
  const first = meshes[0];
  if (!first) return undefined;
  const names = Object.keys(first.morphTargetDictionary!).sort((a, b) =>
    first.morphTargetDictionary![a]! - first.morphTargetDictionary![b]!);
  if (names.length <= 8 || meshes.some(({ morphTargetDictionary, morphTargetInfluences }) =>
    morphTargetInfluences!.length !== names.length || names.some((name, i) => morphTargetDictionary![name] !== i))) return undefined;
  const retained = new Set<number>();
  for (const [i, name] of names.entries()) {
    if (liveExpressionTargets.has(name) || meshes.some((mesh) => mesh.morphTargetInfluences![i] !== 0)) retained.add(i);
  }
  for (const clip of Object.values<THREE.AnimationClip | undefined>(clips)) {
    for (const track of clip?.tracks ?? []) {
      if (!track.name.endsWith(".morphTargetInfluences")) {
        if (track.name.includes(".morphTargetInfluences[")) return undefined;
        continue;
      }
      if (track.getValueSize() !== names.length) return undefined;
      for (let i = 0; i < track.values.length; i++) {
        if (track.values[i] !== 0) retained.add(i % names.length);
      }
    }
  }
  const indices = [...retained].sort((a, b) => a - b);
  if (indices.length === 0 || indices.length === names.length) return undefined;

  const streetClips = { ...clips };
  for (const key of Object.keys(clips) as (keyof T)[]) {
    const clip = clips[key];
    if (!clip?.tracks.some((track) => track.name.endsWith(".morphTargetInfluences"))) continue;
    const tracks = clip.tracks.map((track) => {
      if (!track.name.endsWith(".morphTargetInfluences")) return track;
      const trimmed = track.clone();
      trimmed.values = new Float32Array(track.times.length * indices.length);
      for (let frame = 0; frame < track.times.length; frame++) {
        for (const [target, sourceIndex] of indices.entries()) {
          trimmed.values[frame * indices.length + target] = track.values[frame * names.length + sourceIndex]!;
        }
      }
      return trimmed;
    });
    streetClips[key] = new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode) as T[keyof T];
  }

  const layouts = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  for (const mesh of meshes) {
    const original = mesh.geometry;
    if (layouts.has(original)) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.name = original.name;
    // Share static vertex attributes and the retained deltas across this rig's actors.
    geometry.setIndex(original.index);
    for (const [name, attribute] of Object.entries(original.attributes)) geometry.setAttribute(name, attribute);
    geometry.groups = original.groups;
    geometry.boundingBox = original.boundingBox;
    geometry.boundingSphere = original.boundingSphere;
    geometry.drawRange = { ...original.drawRange };
    geometry.morphTargetsRelative = original.morphTargetsRelative;
    let hasLiveDeltas = false;
    for (const name of ["position", "normal", "color"] as const) {
      const targets = original.morphAttributes[name];
      if (targets?.length !== names.length) continue;
      const active = indices.map((index) => targets[index]!);
      geometry.morphAttributes[name] = active;
      if (original.morphTargetsRelative && !hasLiveDeltas) hasLiveDeltas = active.some(hasMorphDelta);
    }
    // A relative delta of zero leaves the vertex unchanged for every weight.
    // Keep the mesh's dictionary and weights so embedded clips still bind.
    if (original.morphTargetsRelative && !hasLiveDeltas) geometry.morphAttributes = {};
    layouts.set(original, geometry);
  }
  return {
    clips: streetClips,
    applyTo(actor: THREE.Object3D) {
      actor.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || !object.morphTargetInfluences) return;
        const geometry = layouts.get(object.geometry);
        if (!geometry) return;
        const weights = object.morphTargetInfluences;
        object.geometry = geometry;
        object.morphTargetDictionary = Object.fromEntries(indices.map((oldIndex, index) => [names[oldIndex]!, index]));
        object.morphTargetInfluences = indices.map((index) => weights[index]!);
      });
    },
  };
}
