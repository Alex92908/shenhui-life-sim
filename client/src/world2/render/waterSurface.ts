import * as THREE from "three";
import { surfaceCanvas } from "./surfaceKit";

export type WaterSurface = "sea" | "shoal" | "lake" | "bank" | "river";
const profiles = {
  sea: { color: 0x467d94, light: 0x193b52, scale: 0.48, waves: 0.14 },
  shoal: { color: 0x6c9e9b, light: 0x24514c, scale: 0.81, waves: 0.19 },
  lake: { color: 0x577e76, light: 0x1b3d34, scale: 1.15, waves: 0.055 },
  bank: { color: 0x789489, light: 0x2b4a3b, scale: 1.39, waves: 0.046 },
  river: { color: 0x58858a, light: 0x23454b, scale: 1.68, waves: 0.077 },
} as const;

export function makeWaterSurface(kind: WaterSurface): THREE.MeshStandardMaterial {
  const profile = profiles[kind];
  const material = new THREE.MeshStandardMaterial({
    color: profile.color, emissive: profile.light, emissiveIntensity: 0.21,
    roughness: kind === "shoal" || kind === "bank" ? 0.59 : 0.36, metalness: 0.043,
    side: THREE.DoubleSide,
  });
  const time = { value: 0 };
  material.onBeforeRender = () => { time.value = performance.now() / 1000; };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = time;
    shader.uniforms.uWaterMap = { value: surfaceCanvas("water") };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vWaterXZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vWaterXZ;\nuniform float uWaterTime;\nuniform sampler2D uWaterMap;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 localWave = vWaterXZ * ${profile.scale.toFixed(2)};
        diffuseColor.rgb *= texture2D(uWaterMap, vWaterXZ / 18.0).rgb;
        float timeWave = uWaterTime;
        float crest = sin(localWave.x * 0.87 + localWave.y * 0.33 - timeWave * 1.14 + sin(localWave.y * 0.23));
        float crossWave = sin(localWave.x * -0.37 + localWave.y * 1.12 - timeWave * 0.86);
        float shimmer = smoothstep(0.53, 0.96, crest * 0.64 + crossWave * 0.36);
        diffuseColor.rgb *= 0.965 + (crest + crossWave) * ${(profile.waves * 0.18).toFixed(3)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.79, 0.77), shimmer * ${(profile.waves * 0.46).toFixed(3)});
      `)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        float waveDetail = 1.0 - smoothstep(65.0, 340.0, length(vViewPosition));
        normal = normalize(normal + vec3(crest, crossWave, 0.0) * waveDetail * ${(profile.waves * 0.38).toFixed(3)});
      `);
  };
  material.customProgramCacheKey = () => `world2-water-${kind}`;
  return material;
}
