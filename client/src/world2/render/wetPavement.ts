import type { MeshStandardMaterial } from "three";

type Pavement = {
  dryRoughness: number;
  dryColor: MeshStandardMaterial["color"];
  dryEnvironment: number;
  wetRoughness: number;
  darkening: number;
};

const pavements = new Map<MeshStandardMaterial, Pavement>();
let wetness = 0;

function applyWetness(material: MeshStandardMaterial, pavement: Pavement): void {
  material.color.copy(pavement.dryColor).multiplyScalar(1 - wetness * pavement.darkening);
  material.roughness = pavement.dryRoughness + (pavement.wetRoughness - pavement.dryRoughness) * wetness;
  material.envMapIntensity = pavement.dryEnvironment * (1 + 0.42 * wetness);
}

/** Wet reflections stay on the paved geometry and share its depth, normal and roughness maps. */
export function registerWetPavement(material: MeshStandardMaterial, porous: boolean): void {
  const pavement: Pavement = {
    dryRoughness: material.roughness,
    dryColor: material.color.clone(),
    dryEnvironment: material.envMapIntensity,
    wetRoughness: porous ? 0.58 : 0.28,
    darkening: porous ? 0.11 : 0.21,
  };
  pavements.set(material, pavement);
  material.addEventListener("dispose", () => pavements.delete(material));
  applyWetness(material, pavement);
}

export function setPavementWetness(amount: number): void {
  const next = Math.max(0, Math.min(1, amount / 1.25));
  if (next === wetness) return;
  wetness = next;
  for (const [material, pavement] of pavements) applyWetness(material, pavement);
}
