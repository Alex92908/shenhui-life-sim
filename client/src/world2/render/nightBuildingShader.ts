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
uniform vec2 uArchGrid;
varying vec3 vArchWorldPos;
varying vec3 vArchWorldNormal;

float archHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

`;

// Baked Draco UVs can start part-way through a window. Align rows to the
// floor and select a complete room per bay, using identical UVs for all PBR
// channels. Derivatives come from the unwrapped surface, never the random cell.
const ROOM_UV = /* glsl */ `
vec2 room = vec2(vMapUv.x * uArchGrid.x, vArchWorldPos.y * uArchRows);
vec2 roomDx = dFdx(room) / uArchGrid;
vec2 roomDy = dFdy(room) / uArchGrid;
float wallId = floor(dot(vArchWorldPos.xz, vArchWorldNormal.xz) * 0.25 + 0.5);
float roomSeed = archHash21(floor(room) + vec2(wallId, 3.71));
vec2 atlasCell = floor(vec2(roomSeed, fract(roomSeed * 13.731)) * uArchGrid);
vec2 roomUV = (atlasCell + fract(room)) / uArchGrid;
`;

const ARCH_NIGHT_FRAG_MAIN = /* glsl */ `
#include <emissivemap_fragment>
{
  float wall = 1.0 - smoothstep(0.45, 0.72, abs(vArchWorldNormal.y));
  float h = vArchWorldPos.y;
  if (wall > 0.01 && h >= 0.0) {
    #ifndef ARCH_ROOMS
      vec2 room = vec2(dot(vArchWorldPos.xz, vec2(-vArchWorldNormal.z, vArchWorldNormal.x)) / 3.6, h / 3.5);
      float roomSeed = archHash21(floor(room));
    #endif
    float glass = (1.0 - smoothstep(0.18, 0.36, roughnessFactor)) * wall;
    float base = 1.0 - smoothstep(0.0, 1.7, h);
    diffuseColor.rgb *= 1.0 - 0.25 * base * wall;
    if (glass > 0.001) {
      // Roller shades, reflected daylight and occupied rooms share the glass
      // mask. Door geometry is supplied exclusively by the street layer.
      float shade = smoothstep(0.58, 0.94, roomSeed);
      float blind = smoothstep(0.96 - 0.82 * shade, 0.99 - 0.82 * shade, fract(room.y));
      vec3 pane = diffuseColor.rgb * mix(0.65, 1.03, roomSeed);
      pane = mix(pane, vec3(0.27, 0.285, 0.295), blind * 0.72);
      float grazing = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      pane += vec3(0.068, 0.092, 0.123) * grazing * grazing * (1.0 - uArchNight);
      diffuseColor.rgb = mix(diffuseColor.rgb, pane, glass);
      if (uArchNight > 0.01) {
        float lit = step(uArchMappedFrontage == 2.0 ? 0.42 : 0.67, fract(roomSeed * 7.91));
        vec3 warmth = mix(vec3(1.0,0.70,0.42), vec3(0.82,0.91,1.0), roomSeed);
        totalEmissiveRadiance += warmth * (0.18 + pane) * (lit * uArchNight * uArchIntensity * glass);
      }
    }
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
  grid?: [number, number],
): void {
  if (material.userData.__archNightInjected) return;
  material.userData.__archNightInjected = true;
  const prevCompile = material.onBeforeCompile;

  material.customProgramCacheKey = () => `arch-room-v1-${grid ? "tile" : "native"}`;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(material, shader, renderer);
    shader.uniforms.uArchNight = nightUniform;
    shader.uniforms.uArchIntensity = { value: intensity };
    shader.uniforms.uArchMappedFrontage = { value: mappedFrontage === "entry" ? 1 : mappedFrontage === "shop" ? 2 : 0 };
    if (grid && material.map && material.normalMap && material.roughnessMap) {
      shader.uniforms.uArchGrid = { value: new THREE.Vector2(...grid) };
      shader.uniforms.uArchRows = { value: material.map.repeat.y * grid[1] / 20 };
      shader.fragmentShader = "#define ARCH_ROOMS\nuniform float uArchRows;\n" + shader.fragmentShader
        .replace("#include <map_fragment>", ROOM_UV + THREE.ShaderChunk.map_fragment.replace(
          "texture2D( map, vMapUv )", "textureGrad(map, roomUV, roomDx, roomDy)"))
        .replace("#include <roughnessmap_fragment>", THREE.ShaderChunk.roughnessmap_fragment.replace(
          "texture2D( roughnessMap, vRoughnessMapUv )", "textureGrad(roughnessMap, roomUV, roomDx, roomDy)"))
        .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replaceAll(
          "texture2D( normalMap, vNormalMapUv )", "textureGrad(normalMap, roomUV, roomDx, roomDy)"));
    }

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${ARCH_NIGHT_VERT_DECL}`)
      .replace("#include <project_vertex>", `${ARCH_NIGHT_VERT_MAIN}\n#include <project_vertex>`);

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${ARCH_NIGHT_FRAG_DECL}`)
      .replace("#include <emissivemap_fragment>", ARCH_NIGHT_FRAG_MAIN);
  };
  material.needsUpdate = true;
}
