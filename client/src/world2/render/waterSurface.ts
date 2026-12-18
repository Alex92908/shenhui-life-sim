import * as THREE from "three";
import { surfaceCanvas } from "./surfaceKit";

export type WaterSurface = "sea" | "shoal" | "lake" | "bank" | "river";
const profiles = {
  sea:   { color: 0x0e547a, deep: 0x072b45, light: 0x155d86, scale: 0.36, waves: 0.30, speed: 1.25, rough: 0.04, metal: 0.24 },
  shoal: { color: 0x136a84, deep: 0x0a3e56, light: 0x196e87, scale: 0.58, waves: 0.34, speed: 1.18, rough: 0.06, metal: 0.20 },
  lake:  { color: 0x116e6b, deep: 0x093d3f, light: 0x145956, scale: 1.05, waves: 0.20, speed: 0.92, rough: 0.06, metal: 0.18 },
  bank:  { color: 0x167874, deep: 0x0d4947, light: 0x1a635e, scale: 1.25, waves: 0.18, speed: 0.85, rough: 0.09, metal: 0.14 },
  river: { color: 0x136a7e, deep: 0x0a3c4d, light: 0x175a6b, scale: 1.38, waves: 0.24, speed: 1.55, rough: 0.06, metal: 0.18 },
} as const;

export function makeWaterSurface(kind: WaterSurface): THREE.MeshPhysicalMaterial {
  const profile = profiles[kind];
  const material = new THREE.MeshPhysicalMaterial({
    color: profile.color,
    emissive: profile.light,
    emissiveIntensity: 0.04,
    roughness: profile.rough + 0.06,
    metalness: profile.metal,
    envMapIntensity: 1.08,
    clearcoat: 0.72,
    clearcoatRoughness: 0.04,
    reflectivity: 0.88,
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
        // Non-aligned rotated UV octaves eliminate repetitive wave tiling across Victoria Harbour
        mat2 rot1 = mat2(0.866, -0.5, 0.5, 0.866);
        mat2 rot2 = mat2(0.643, 0.766, -0.766, 0.643);
        vec2 uv1 = (rot1 * vWaterXZ) * ${(profile.scale * 0.036).toFixed(4)} + vec2(t * 0.026, t * 0.015);
        vec2 uv2 = (rot2 * vWaterXZ) * ${(profile.scale * 0.061).toFixed(4)} - vec2(t * 0.019, -t * 0.023);
        vec2 uv3 = vWaterXZ * ${(profile.scale * 0.014).toFixed(4)} + vec2(-t * 0.008, t * 0.011);
        vec3 texA = texture2D(uWaterMap, uv1).rgb;
        vec3 texB = texture2D(uWaterMap, uv2).rgb;
        vec3 texC = texture2D(uWaterMap, uv3).rgb;
        vec2 localWave = vWaterXZ * ${profile.scale.toFixed(2)};
        float w1 = sin(localWave.x * 0.85 + localWave.y * 0.37 - t * 1.25 + sin(localWave.y * 0.23 + t * 0.35));
        float w2 = sin(localWave.x * -0.47 + localWave.y * 1.12 - t * 1.02);
        float w3 = sin((localWave.x * 0.7 + localWave.y * 1.3) * 1.65 + t * 1.65) * 0.45;
        float waveMix = (w1 * 0.48 + w2 * 0.34 + w3 * 0.18);
        float rangeM = length(vViewPosition);
        float fine = 1.0 - smoothstep(32., 220., rangeM);
        vec2 chop = vec2(sin(localWave.y * 9. + w1 * 1.8 + t * 2.0),
                         cos(localWave.x * 6.5 + localWave.y * 5.5 - t * 1.8));
        vec2 ripple = vec2(w1 + w3, w2 - w3) * .24 + fine * chop * .18
                    + (texA.rg - texB.gr) * 1.45 + (texC.rg - 0.5) * 0.65;
        vec3 waveNormal = normalize(vec3(ripple.x * ${profile.waves}, 1., ripple.y * ${profile.waves}));
        vec3 eye = normalize(cameraPosition - vWaterWorldPos);
        float fresnel = pow(1. - clamp(abs(dot(eye, waveNormal)), 0., 1.), 3.6);
        vec3 deep = vec3(${new THREE.Color(profile.deep).toArray().map(n => n.toFixed(5)).join(",")});
        float crest = smoothstep(.62, .96, waveMix + .14 * chop.x);
        float swellBand = (texC.b - 0.5) * 0.16;
        diffuseColor.rgb = mix(deep, diffuseColor.rgb, clamp(.56 + waveMix * .22 + swellBand, 0.15, 0.95))
                         + vec3(.16, .24, .31) * fresnel
                         + vec3(.14, .19, .21) * crest * ${kind === "shoal" ? "0.42" : "0.18"};
      `)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        normal = normalize(mat3(viewMatrix) * waveNormal) * (eye.y < 0. ? -1. : 1.);
      `);
  };
  material.customProgramCacheKey = () => `world2-water-v4-${kind}`;
  return material;
}
