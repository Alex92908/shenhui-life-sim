import * as THREE from "three";

/**
 * Shared uniform controlling night architectural lighting across all Pro Blocks
 * and bespoke 1:1 landmarks in O(1) time (zero scene.traverse() on timers,
 * zero extra draw calls, zero UV-stretched window textures).
 */
export interface NightWindowUniform {
  value: number;
}

const ARCH_NIGHT_VERT_DECL = /* glsl */ `
varying vec3 vArchWorldPos;
varying vec3 vArchWorldNormal;
`;

const ARCH_NIGHT_VERT_MAIN = /* glsl */ `
vec4 archWp = modelMatrix * vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  archWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#endif
vArchWorldPos = archWp.xyz;
mat3 archNMat = mat3(modelMatrix);
#ifdef USE_INSTANCING
  archNMat = archNMat * mat3(instanceMatrix);
#endif
vArchWorldNormal = normalize(archNMat * objectNormal);
`;

const ARCH_NIGHT_FRAG_DECL = /* glsl */ `
uniform float uArchNight;
uniform float uArchIntensity;
uniform float uArchMappedFrontage;
varying vec3 vArchWorldPos;
varying vec3 vArchWorldNormal;

float archHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Evaluates crisp, coherent real-world architectural office/residential windows
// along a single horizontal wall coordinate u (meters) and world height y (meters).
vec3 evalArchWallWindows(float u, float y, vec2 bldgId, float bldgSeed) {
  // Ground-floor commercial lobby / storefront (y < 4.8m)
  if (y < 4.8) {
    // Residential and office ground floors have sparse entry lighting.
    // Commercial wall materials can support a longer illuminated frontage.
    if (uArchMappedFrontage == 1.0) {
      float door = abs(fract(u / 9.0) - 0.5);
      float aperture = (1.0 - smoothstep(0.085, 0.12, door)) * (1.0 - smoothstep(2.65, 3.0, y));
      return vec3(0.78, 0.66, 0.51) * (aperture * 0.33);
    }
    float fy = clamp(y / 4.8, 0.0, 1.0);
    float bay = floor(u / 3.6);
    float fx = fract(u / 3.6);
    float winY = smoothstep(0.08, 0.16, fy) * (1.0 - smoothstep(0.84, 0.92, fy));
    float winX = smoothstep(0.05, 0.13, fx) * (1.0 - smoothstep(0.87, 0.95, fx));
    float lit = step(0.35, archHash21(vec2(bay, bldgSeed * 71.0)));
    float depthGrad = mix(0.55, 0.95, fy);
    vec3 shopCol = mix(vec3(0.95, 0.82, 0.62), vec3(0.92, 0.88, 0.80), archHash21(vec2(bay + 3.0, bldgSeed * 19.0)));
    return shopCol * (winX * winY * lit * depthGrad * 0.78);
  }

  // Standard 3.6m floor-to-floor architectural rhythm
  float floorH = 3.6;
  float floorIdx = floor(y / floorH);
  float fy = fract(y / floorH);

  // Dark refuge / mechanical floor every 16 floors on tall towers
  if (floorIdx > 6.0 && mod(floorIdx, 16.0) > 14.5) {
    return vec3(0.0);
  }

  // Solid dark spandrel floor slab (bottom 26% + top 10% of each floor)
  float winY = smoothstep(0.24, 0.30, fy) * (1.0 - smoothstep(0.88, 0.93, fy));
  if (winY < 0.005) return vec3(0.0);

  // 2.2m window bays with crisp dark aluminum vertical mullions
  float bayW = 2.2;
  float bayIdx = floor(u / bayW);
  float fx = fract(u / bayW);
  float winX = smoothstep(0.06, 0.11, fx) * (1.0 - smoothstep(0.89, 0.94, fx));
  if (winX < 0.005) return vec3(0.0);

  // Coherent office-suite grouping (3-5 bays per suite so floors look real, not TV static)
  float suiteIdx = floor(bayIdx / 4.0);
  float floorOcc = archHash21(bldgId + vec2(floorIdx * 0.73, 13.7));
  float suiteRand = archHash21(bldgId + vec2(suiteIdx * 1.31 + floorIdx * 0.17, floorIdx * 2.13));
  float bayRand = archHash21(vec2(bayIdx * 1.19 + bldgSeed * 37.0, floorIdx * 3.11));

  // Realistic skyline sparsity (~26% average lit ratio, grouped by floor & suite)
  float threshold = floorOcc > 0.74 ? 0.34 : (floorOcc > 0.42 ? 0.70 : 0.91);
  float isLit = step(threshold, suiteRand);
  // Subtle per-bay blind/curtain variation within a lit suite
  if (isLit > 0.5 && bayRand < 0.16) isLit = 0.25;
  if (isLit < 0.01) return vec3(0.0);

  // Fake interior depth: ceiling fluorescent/LED brighter at top, dimmer toward sill
  float interiorGrad = mix(0.48, 1.18, smoothstep(0.26, 0.88, fy));
  float subtleDivider = 0.88 + 0.12 * sin(fx * 12.566 + suiteRand * 6.28);

  // Soft, eye-friendly architectural color temperatures (no harsh glare)
  float tempMix = clamp(bldgSeed * 0.65 + suiteRand * 0.45, 0.0, 1.0);
  vec3 coolOffice = vec3(0.76, 0.85, 0.94);
  vec3 neutralWhite = vec3(0.95, 0.87, 0.72);
  vec3 warmRes = vec3(0.94, 0.75, 0.50);
  vec3 col = tempMix < 0.5
    ? mix(coolOffice, neutralWhite, tempMix * 2.0)
    : mix(neutralWhite, warmRes, (tempMix - 0.5) * 2.0);

  // Gentle per-suite brightness diversity
  float luma = mix(0.48, 0.92, bayRand);
  return col * (winX * winY * isLit * interiorGrad * subtleDivider * luma);
}
`;

const ARCH_NIGHT_FRAG_MAIN = /* glsl */ `
#include <emissivemap_fragment>
if (uArchMappedFrontage > 0.0 && vArchWorldPos.y < 4.0) {
  float streetWall = 1.0 - smoothstep(0.2, 0.5, abs(normalize(vArchWorldNormal).y));
  float stoneBase = 1.0 - smoothstep(0.32, 0.52, vArchWorldPos.y);
  float lintel = smoothstep(3.02, 3.08, vArchWorldPos.y) * (1.0 - smoothstep(3.25, 3.38, vArchWorldPos.y));
  diffuseColor.rgb *= 1.0 - streetWall * max(0.23 * stoneBase, 0.10 * lintel);
}
if (uArchNight > 0.01) {
  vec3 wn = normalize(vArchWorldNormal);
  // Mask out roofs and downward soffits strictly
  float wallMask = 1.0 - smoothstep(0.42, 0.70, abs(wn.y));
  if (wallMask > 0.01 && vArchWorldPos.y > 0.2) {
    // GTA 6 Vice City / Shenzhen Bay rich HDR night contrast + warm streetlamp uplight bounce on lower floors
    diffuseColor.rgb *= mix(1.0, 0.44, uArchNight * wallMask);

    vec2 bldgId = floor(vArchWorldPos.xz / 32.0);
    float bldgSeed = archHash21(bldgId + vec2(4.7, 9.2));

    // Seamless triplanar horizontal blend (works on box towers AND curved cylinders)
    float wx = pow(abs(wn.x), 4.0);
    float wz = pow(abs(wn.z), 4.0);
    float wSum = max(wx + wz, 0.0001);
    vec3 winZ = evalArchWallWindows(vArchWorldPos.x, vArchWorldPos.y, bldgId, bldgSeed);
    vec3 winX = evalArchWallWindows(vArchWorldPos.z, vArchWorldPos.y, bldgId, bldgSeed);
    vec3 winGlow = (winZ * wz + winX * wx) / wSum;

    // Soft-knee filmic rolloff so lit windows glow warmly without ever blowing out / glaring
    vec3 softGlow = winGlow / (vec3(1.0) + winGlow * 0.55);

    // Subtle warm golden sodium-vapor street bounce washing the bottom 16m of facades
    float streetBounce = smoothstep(16.0, 0.0, vArchWorldPos.y) * 0.14;
    vec3 bounceCol = vec3(0.96, 0.74, 0.46) * streetBounce;

    // Gentle skyline architectural crown wash on tall skyscrapers
    float crownBand = smoothstep(45.0, 98.0, vArchWorldPos.y) * 0.08;
    vec3 crownCol = mix(vec3(0.50, 0.72, 0.92), vec3(0.94, 0.78, 0.52), bldgSeed) * crownBand;

    totalEmissiveRadiance += (softGlow * 0.92 + bounceCol + crownCol) * (uArchNight * uArchIntensity * wallMask);
  }
}
`;

/**
 * Injects the world-space architectural night-window shader into a Three.js
 * MeshStandardMaterial / MeshPhysicalMaterial. Safe to call repeatedly (idempotent).
 */
export function attachWorldSpaceNightWindows(
  material: THREE.MeshStandardMaterial,
  nightUniform: NightWindowUniform,
  intensity = 1.05,
  mappedFrontage?: "entry" | "shop",
): void {
  if (material.userData.__archNightInjected) return;
  material.userData.__archNightInjected = true;
  const prevCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => `arch-night-win-v2-${intensity.toFixed(2)}-${mappedFrontage ?? "default"}`;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(material, shader, renderer);
    shader.uniforms.uArchNight = nightUniform;
    shader.uniforms.uArchIntensity = { value: intensity };
    shader.uniforms.uArchMappedFrontage = { value: mappedFrontage === "entry" ? 1 : mappedFrontage === "shop" ? 2 : 0 };

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${ARCH_NIGHT_VERT_DECL}`)
      .replace("#include <project_vertex>", `${ARCH_NIGHT_VERT_MAIN}\n#include <project_vertex>`);

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${ARCH_NIGHT_FRAG_DECL}`)
      .replace("#include <emissivemap_fragment>", ARCH_NIGHT_FRAG_MAIN);
  };
  material.needsUpdate = true;
}
