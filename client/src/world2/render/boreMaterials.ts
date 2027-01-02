import * as THREE from "three";
export function dispose(group: THREE.Object3D, releaseShared = false) {
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.userData.sharedHeadwall && !releaseShared) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
  });
}

export function prepareBore(model: THREE.Group, textures: THREE.Texture[], redraw?: () => void) {
  const signals: THREE.Mesh[] = [];
  const loader = new THREE.TextureLoader();
  const texture = (name:string,color=false) => {
    const reused = textures.find(t=>t.name===name);
    if (reused) return reused;
    const t = loader.load("./textures/polyhaven/"+name+".jpg",()=>{ redraw?.(); });
    t.name=name;
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    if (color) t.colorSpace=THREE.SRGBColorSpace;
    t.anisotropy=4;
    textures.push(t);
    return t;
  };
  model.traverse(o=>{
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (o.userData.sharedHeadwall) return;
    if (m.name === "Portal precast" || m.name === "Portal coping") {
      m.normalMap = texture("concrete_nor");
      m.normalScale.setScalar(.34);
      m.roughnessMap = texture("concrete_rough");
    }
    if (m.name.startsWith("Portal ") && m.name !== "Portal concrete" && m.name !== "Portal fascia") return;
    m.side = THREE.DoubleSide;
    if (m.name.startsWith("Lane_")) signals.push(o);
    if (m.name==="Porous asphalt") {
      m.map=texture("asphalt_diff",true);
      m.color.setScalar(0.85);
      m.normalMap=texture("asphalt_nor");
      m.normalScale.setScalar(.22);
      m.roughnessMap=texture("asphalt_rough");
    }
    if (m.name==="Glazed ivory panels") {
      m.normalMap=texture("concrete_nor");
      m.normalScale.setScalar(0.09);
    }
  });
  for (const o of signals) o.visible = (o.material as THREE.Material).name === "Lane_Open";
  return signals;
}

// On the street show only the collar. The interior is drawn through a
// depth-tested opening with normal perspective and the same traffic meshes.
export function portalCollar(model: THREE.Group, path: import("./roadTunnel").Bore) {
  const enabled = {value:true};
  const a=path.points[0]!, b=path.points.at(-1)!;
  const ends=new THREE.Vector4(a[0],a[1],b[0],b[1]);
  model.traverse(o=>{
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (m.name.startsWith("Portal ")) return;
    const asphalt = m.name==="Porous asphalt";
    m.customProgramCacheKey = () => asphalt ? "bore-asphalt" : "bore-lining";
    m.onBeforeCompile = shader=>{
      if (asphalt) shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
        vec3 pavementBase = diffuseColor.rgb;
        #include <map_fragment>
        diffuseColor.rgb = mix(pavementBase * 0.23, diffuseColor.rgb, 0.62);
      `);
      shader.uniforms.fromStreet = enabled;
      shader.uniforms.ends = {value:ends};
      shader.uniforms.collarRadius = {value:Math.hypot(path.width/2,3)};
      shader.vertexShader = "varying vec3 boreWorld;\n"+shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nboreWorld = (modelMatrix * vec4(transformed,1.)).xyz;");
      shader.fragmentShader = `
        varying vec3 boreWorld;
        uniform bool fromStreet;
        uniform vec4 ends;
        uniform float collarRadius;
      `+shader.fragmentShader.replace("#include <clipping_planes_fragment>",`
        #include <clipping_planes_fragment>
        if (fromStreet && min(distance(boreWorld.xz,ends.xy),distance(boreWorld.xz,ends.zw)) > collarRadius) discard;
      `);
    };
  });
  return enabled;
}
