import * as THREE from "three";
import { surfaceCanvas } from "./surfaceKit";

export type WaterSurface = "sea" | "shoal" | "lake" | "bank" | "river";
const profiles = {
  sea:   { color: 0x0b5b8c, deep: 0x062f4f, light: 0x125a88, scale: 0.42, waves: 0.36, speed: 1.35, rough: 0.05, metal: 0.22 },
  shoal: { color: 0x22a6b3, deep: 0x106a7c, light: 0x288c99, scale: 0.76, waves: 0.42, speed: 1.25, rough: 0.08, metal: 0.14 },
  lake:  { color: 0x116e6b, deep: 0x093d3f, light: 0x145956, scale: 1.05, waves: 0.20, speed: 0.92, rough: 0.07, metal: 0.16 },
  bank:  { color: 0x1d827a, deep: 0x0f4d4a, light: 0x1c6560, scale: 1.32, waves: 0.18, speed: 0.85, rough: 0.11, metal: 0.12 },
  river: { color: 0x136a7e, deep: 0x0a3c4d, light: 0x175a6b, scale: 1.48, waves: 0.24, speed: 1.55, rough: 0.07, metal: 0.16 },
} as const;

export function makeWaterSurface(kind: WaterSurface): THREE.MeshPhysicalMaterial {
  const profile = profiles[kind];
  const material = new THREE.MeshPhysicalMaterial({
    color: profile.color,
    emissive: profile.light,
    emissiveIntensity: 0.22,
    roughness: profile.rough,
    metalness: profile.metal,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 0.95,
    side: THREE.DoubleSide,
    polygonOffset: true,
    // Match the mapped land-cover bias for inland surfaces. The geometry's
    // elevation decides whether the pond or the surrounding park is on top.
    polygonOffsetFactor: kind === "lake" || kind === "river" || kind === "bank" ? -1 : 1,
    polygonOffsetUnits: kind === "lake" || kind === "river" || kind === "bank" ? -1 : 2,
  });
  const time = { value: 0 };
  material.onBeforeRender = () => { time.value = performance.now() / 1000; };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = time;
    shader.uniforms.uWaterMap = { value: surfaceCanvas("water") };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vWaterXZ;\nvarying vec3 vWaterWorldPos;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec4 waterWp = modelMatrix * vec4(transformed, 1.0);
        vWaterXZ = waterWp.xz;
        vWaterWorldPos = waterWp.xyz;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vWaterXZ;\nvarying vec3 vWaterWorldPos;\nuniform float uWaterTime;\nuniform sampler2D uWaterMap;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float t = uWaterTime * ${profile.speed.toFixed(2)};
        vec2 uv1 = vWaterXZ * ${(profile.scale * 0.045).toFixed(4)} + vec2(t * 0.032, t * 0.018);
        vec2 uv2 = vWaterXZ * ${(profile.scale * 0.072).toFixed(4)} - vec2(t * 0.024, -t * 0.028);
        vec3 texA = texture2D(uWaterMap, uv1).rgb;
        vec3 texB = texture2D(uWaterMap, uv2).rgb;
        vec2 localWave = vWaterXZ * ${profile.scale.toFixed(2)};
        float w1 = sin(localWave.x * 0.92 + localWave.y * 0.35 - t * 1.35 + sin(localWave.y * 0.27 + t * 0.4));
        float w2 = sin(localWave.x * -0.44 + localWave.y * 1.18 - t * 1.08);
        float w3 = sin((localWave.x + localWave.y) * 1.85 + t * 1.75) * 0.5;
        float waveMix = (w1 * 0.5 + w2 * 0.35 + w3 * 0.15);
        // True Tidewater jewel-tone coastal water: deep sapphire bay -> rich emerald-teal shallows,
        // sharp shimmering caustic web, frothy white crests, and restrained sky Fresnel (never milky!).
        float causticRaw = (texA.b * 0.55 + texB.b * 0.45) + waveMix * 0.34;
        float caustic = smoothstep(0.46, 0.88, causticRaw);
        float foam = smoothstep(0.66, 0.96, w1 * 0.54 + w2 * 0.46 + (texA.r - 0.5) * 0.24);
        vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
        float fresnel = pow(1.0 - clamp(abs(viewDirW.y), 0.0, 1.0), 3.6);
        vec3 deepCol = vec3(${(((profile.deep >> 16) & 255) / 255).toFixed(3)}, ${(((profile.deep >> 8) & 255) / 255).toFixed(3)}, ${((profile.deep & 255) / 255).toFixed(3)});
        vec3 emeraldTeal = vec3(${kind === "shoal" ? "0.10, 0.64, 0.68" : "0.04, 0.48, 0.54"});
        vec3 causticGlow = vec3(0.24, 0.84, 0.88);
        vec3 skyReflect = vec3(0.28, 0.62, 0.86);
        float swellBand = 0.5 + 0.5 * sin(vWaterXZ.x * 0.024 + vWaterXZ.y * 0.019 + t * 0.55);
        vec3 baseWater = mix(deepCol, emeraldTeal, ${kind === "shoal" ? "0.52" : "0.40"} + swellBand * 0.28);
        // Shimmering seabed caustic light network
        baseWater = mix(baseWater, causticGlow, caustic * ${(profile.waves * 0.85).toFixed(3)});
        // Crisp Fresnel sky reflection + sunlit wave sparkle
        baseWater = mix(baseWater, skyReflect, fresnel * 0.42);
        float glint = pow(clamp(w1 * 0.5 + w3 * 0.5 + 0.5, 0.0, 1.0), 14.0) * (0.35 + fresnel * 0.65);
        baseWater += vec3(1.0, 0.96, 0.84) * glint * 0.46;
        diffuseColor.rgb = mix(baseWater, vec3(0.94, 0.98, 1.0), foam * ${(profile.waves * (kind === "shoal" ? 0.95 : 0.62)).toFixed(3)});
      `)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        float waveDetail = 1.0 - smoothstep(90.0, 420.0, length(vViewPosition));
        normal = normalize(normal + vec3(w1 * 0.65 + w3 * 0.35, w2 * 0.65 - w3 * 0.35, 0.0) * waveDetail * ${(profile.waves * 0.52).toFixed(3)});
      `);
  };
  material.customProgramCacheKey = () => `world2-water-v2-${kind}`;
  return material;
}
