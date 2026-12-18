import * as THREE from "three";

/**
 * Tidewater-inspired world-space anti-tiling lush grass & meadow shader.
 * Breaks up repeating 256px OSM ground-cover tiles with multi-octave world-space
 * meadow patches (sunlit chartreuse / deep emerald / warm clover-soil edges)
 * and subtle micro-blade shading — zero extra draw calls, zero texture memory!
 */
export function attachTidewaterGrassShader(
  material: THREE.MeshStandardMaterial,
  variant: "meadow" | "forest" | "scrub" = "meadow",
): void {
  const key = `world2-tidewater-grass-v4-${variant}`;
  // Deep, rich photographic coastal lawn: zero pastel washout, zero glossy sheen.
  material.roughness = 0.98;
  material.metalness = 0.0;
  material.envMapIntensity = 0.05;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGrassXZ;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec4 grassWp = modelMatrix * vec4(transformed, 1.0);
        vGrassXZ = grassWp.xz;
      `);
    // Rich linear-space deep emerald & sunlit olive turf (calibrated for AgX + Sun 3.2)
    const sunlitCol = variant === "forest" ? "vec3(0.06, 0.14, 0.03)" : variant === "scrub" ? "vec3(0.11, 0.19, 0.04)" : "vec3(0.11, 0.23, 0.04)";
    const deepCol = variant === "forest" ? "vec3(0.025, 0.075, 0.015)" : variant === "scrub" ? "vec3(0.05, 0.11, 0.02)" : "vec3(0.045, 0.125, 0.02)";
    const warmCol = variant === "forest" ? "vec3(0.09, 0.11, 0.03)" : "vec3(0.17, 0.21, 0.045)";
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vGrassXZ;
        float twHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float twNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(twHash(i), twHash(i + vec2(1.0, 0.0)), f.x),
            mix(twHash(i + vec2(0.0, 1.0)), twHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
      `)
      .replace("#include <map_fragment>", `#include <map_fragment>
        // Multi-scale world-space FBM macro variation + crisp micro grass-blade contrast
        float macroA = twNoise(vGrassXZ * 0.028);
        float macroB = twNoise(vGrassXZ * 0.082 + vec2(17.3, 9.1));
        float midPatch = twNoise(vGrassXZ * 0.32 - vec2(4.7, 13.2));
        float bladeA = twNoise(vGrassXZ * 5.2);
        float bladeB = twNoise(vGrassXZ * 15.0 + vec2(3.1, 7.7));
        float meadowMix = clamp(macroA * 0.50 + macroB * 0.30 + midPatch * 0.20, 0.0, 1.0);
        vec3 baseGrass = mix(${deepCol}, ${sunlitCol}, smoothstep(0.18, 0.82, meadowMix));
        float warmPatch = smoothstep(0.56, 0.88, macroB * 0.6 + midPatch * 0.4);
        baseGrass = mix(baseGrass, ${warmCol}, warmPatch * 0.34);
        float bladeDetail = 0.72 + bladeA * 0.26 + bladeB * 0.24;
        // Modulate real sampled grass texture with deep linear-space turf color so it never washes out
        vec3 texTint = mix(vec3(1.0), diffuseColor.rgb * 1.35, 0.45);
        #ifdef USE_MAP
          float leafLuma = dot(texture2D(map, vMapUv).rgb, vec3(.2126,.7152,.0722));
          texTint *= clamp(.48 + leafLuma * 5.2, .52, 1.85);
        #endif
        diffuseColor.rgb = baseGrass * bladeDetail * texTint;
      `);
  };
  material.customProgramCacheKey = () => key;
}
