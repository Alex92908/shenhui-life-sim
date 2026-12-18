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

// Evaluates realistic room/suite night illumination along horizontal coordinate u
// and world height y. Masked strictly by PBR glass roughness in the fragment shader
// so concrete walls, spandrels, mullions, and AC louvers NEVER glow.
vec3 evalArchWallWindows(float u, float y, vec2 bldgId, float bldgSeed) {
  // Ground-floor lobby / commercial glazing (y < 4.5m): only illuminates actual glass panes
  if (y < 4.5) {
    float bay = floor(u / 4.2);
    float litProb = uArchMappedFrontage == 2.0 ? 0.30 : 0.62;
    float lit = step(litProb, archHash21(vec2(bay + 1.7, bldgSeed * 71.0)));
    if (lit < 0.01) return vec3(0.0);
    float fy = clamp(y / 4.5, 0.0, 1.0);
    float depthGrad = mix(0.62, 1.05, fy);
    vec3 lobbyCol = mix(vec3(1.0, 0.80, 0.48), vec3(0.96, 0.88, 0.72), archHash21(vec2(bay + 3.0, bldgSeed * 19.0)));
    return lobbyCol * (lit * depthGrad * 0.95);
  }

  // Standard floor & suite occupancy rhythm (no hardcoded fake grid borders that clash with PBR mullions)
  float floorH = 3.5;
  float floorIdx = floor(y / floorH);
  float fy = fract(y / floorH);

  // Dark refuge / mechanical floor every 16 floors on tall towers
  if (floorIdx > 6.0 && mod(floorIdx, 16.0) > 14.5) {
    return vec3(0.0);
  }

  // Coherent apartment / office-suite grouping (rooms 3.8m wide, suites 2-3 rooms)
  float bayIdx = floor(u / 3.8);
  float suiteIdx = floor(bayIdx / 2.0);
  float floorOcc = archHash21(bldgId + vec2(floorIdx * 0.73, 13.7));
  float suiteRand = archHash21(bldgId + vec2(suiteIdx * 1.31 + floorIdx * 0.17, floorIdx * 2.13));
  float bayRand = archHash21(vec2(bayIdx * 1.19 + bldgSeed * 37.0, floorIdx * 3.11));

  // Realistic urban night occupancy (~28% average lit ratio)
  float threshold = floorOcc > 0.72 ? 0.36 : (floorOcc > 0.40 ? 0.68 : 0.88);
  float isLit = step(threshold, suiteRand);
  if (isLit > 0.5 && bayRand < 0.22) isLit = 0.0;
  if (isLit < 0.01) return vec3(0.0);

  // Subtle interior ceiling-to-floor light falloff inside each lit room
  float interiorGrad = mix(0.60, 1.18, smoothstep(0.10, 0.88, fy));

  // Rich, photographic GBA night color temperatures: warm tungsten homes + crisp office white
  float tempMix = clamp(bldgSeed * 0.55 + suiteRand * 0.50, 0.0, 1.0);
  vec3 coolOffice = vec3(0.76, 0.88, 1.0);
  vec3 warmWhite = vec3(1.0, 0.90, 0.70);
  vec3 warmAmber = vec3(1.0, 0.74, 0.38);
  vec3 col = tempMix < 0.38
    ? mix(coolOffice, warmWhite, tempMix / 0.38)
    : mix(warmWhite, warmAmber, (tempMix - 0.38) / 0.62);

  float luma = mix(0.58, 1.12, bayRand);
  return col * (isLit * interiorGrad * luma);
}
`;

const ARCH_NIGHT_FRAG_MAIN = /* glsl */ `
#include <emissivemap_fragment>
if (uArchNight > 0.01) {
  vec3 wn = normalize(vArchWorldNormal);
  // Mask out roofs and downward soffits strictly
  float wallMask = 1.0 - smoothstep(0.42, 0.70, abs(wn.y));
  if (wallMask > 0.01 && vArchWorldPos.y > 0.2) {
    // Deep, clean night architectural contrast so unlit concrete/aluminum stays crisp cool slate (never muddy brown)
    diffuseColor.rgb *= mix(1.0, 0.32, uArchNight * wallMask);

    // Pixel-exact PBR glass mask from roughnessMap: ONLY low-roughness window glass panes (<0.36) can emit light;
    // matte concrete walls, mullions, spandrels, and AC louvers (>0.50) remain 100% solid & unlit!
    float glassMask = smoothstep(0.48, 0.24, roughnessFactor);

    vec2 bldgId = floor(vArchWorldPos.xz / 28.0);
    float bldgSeed = archHash21(bldgId + vec2(4.7, 9.2));

    // Seamless triplanar horizontal blend (works on box towers AND curved cylinders)
    float wx = pow(abs(wn.x), 4.0);
    float wz = pow(abs(wn.z), 4.0);
    float wSum = max(wx + wz, 0.0001);
    vec3 winZ = evalArchWallWindows(vArchWorldPos.x, vArchWorldPos.y, bldgId, bldgSeed);
    vec3 winX = evalArchWallWindows(vArchWorldPos.z, vArchWorldPos.y, bldgId, bldgSeed);
    vec3 winGlow = ((winZ * wz + winX * wx) / wSum) * glassMask;

    // Soft-knee filmic rolloff so lit windows glow richly without clipping
    vec3 softGlow = winGlow / (vec3(1.0) + winGlow * 0.42);

    // Gentle skyline architectural crown wash on tall skyscrapers only (>48m)
    float crownBand = smoothstep(48.0, 104.0, vArchWorldPos.y) * 0.06;
    vec3 crownCol = mix(vec3(0.46, 0.70, 0.96), vec3(0.96, 0.78, 0.48), bldgSeed) * crownBand;

    totalEmissiveRadiance += (softGlow * 1.15 + crownCol) * (uArchNight * uArchIntensity * wallMask);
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
  material.customProgramCacheKey = () => `arch-night-win-v3-${intensity.toFixed(2)}-${mappedFrontage ?? "default"}`;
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
