import * as THREE from "three";
import type { StationAccess } from "../data/metroAccess";
import { loadRailAsset, instantiateRailAsset } from "./railAssets";

export type StreetFlight = "plaza" | "down" | "up" | "garage";
export function flightStyle(entry: StationAccess): StreetFlight | null {
  if (!entry.mapped || entry.grade === "surface") return null;
  if (entry.id === "ug2637745618" && entry.station === "坪洲" && entry.ref === "A") return "plaza";
  return entry.grade === "elevated" ? "up" : "down";
}
export function entranceLocal(entry: {x:number;z:number;yaw:number}, x:number, z:number) {
  const s = Math.sin(entry.yaw), c = Math.cos(entry.yaw);
  return { across: (x-entry.x)*c - (z-entry.z)*s, front: (x-entry.x)*s + (z-entry.z)*c };
}

// Each stair has its own projection, while the geometry and compiled shader are shared.
// Below pavement, only fragments whose sightline crosses the open stairwell are visible.
// Compress those fragments just ahead of the pavement without overwriting nearer objects.
export async function streetFlight(style: StreetFlight, group: THREE.Group, color: string) {
  const template = await loadRailAsset(style);
  if (!template || !group.parent) return null;
  const asset = instantiateRailAsset(template,color);
  const outside = {value:true};
  const depthMaterials = new Map<THREE.Material,THREE.Material>();
  if (style !== "up") {
    const halfWidth = style === "plaza" ? 5 : 3;
    const opening = new THREE.Vector4(halfWidth,style === "garage" ? 22 : 9.5,
      Math.sin(group.rotation.y),Math.cos(group.rotation.y));
    function projected(source: THREE.Material) {
      const known = depthMaterials.get(source);
      if (known) return known;
      const m = source.clone();
      m.onBeforeCompile = shader => {
        shader.uniforms.streetView = outside;
        shader.uniforms.streetOrigin = {value: group.position};
        shader.uniforms.opening = {value:opening};
        shader.vertexShader = "varying vec3 stairWorld;\n"+shader.vertexShader.replace(
          "#include <project_vertex>", "#include <project_vertex>\nstairWorld = (modelMatrix * vec4(transformed,1.)).xyz;");
        shader.fragmentShader = `
          varying vec3 stairWorld;
          uniform vec3 streetOrigin;
          uniform vec4 opening;
          uniform bool streetView;
          uniform mat4 projectionMatrix;
        `+shader.fragmentShader.replace("#include <opaque_fragment>",`
          #include <opaque_fragment>
          gl_FragDepth = gl_FragCoord.z;
          float pavement = streetOrigin.y + 0.095;
          if(streetView && stairWorld.y < pavement && cameraPosition.y > pavement) {
            float t = (cameraPosition.y-pavement)/(cameraPosition.y-stairWorld.y);
            vec3 lip = mix(cameraPosition,stairWorld,t);
            vec2 delta = lip.xz-streetOrigin.xz;
            float back = -dot(delta,opening.zw);
            if(back < -0.18 || back > opening.y || abs(dot(delta,vec2(opening.w,-opening.z))) > opening.x+0.08) discard;
            vec4 clip = projectionMatrix*viewMatrix*vec4(lip,1.);
            gl_FragDepth = mix(clip.z/clip.w*.5+.5,gl_FragCoord.z,.009);
          }
        `);
      };
      depthMaterials.set(source,m);
      return m;
    }
    asset.object.traverse(node=>{
      if (node instanceof THREE.Mesh) node.material = Array.isArray(node.material)
        ? node.material.map(projected) : projected(node.material);
    });
  }
  group.add(asset.object);
  return {object:asset.object, outside, dispose() {
    asset.dispose();
    for(const m of depthMaterials.values()) m.dispose();
  }};
}
