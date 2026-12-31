import * as THREE from "three";
export function dispose(group: THREE.Object3D) {
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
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
    m.side = THREE.DoubleSide;
    if (m.name.startsWith("Lane_")) signals.push(o);
    if (m.name==="Porous asphalt") {
      m.map=texture("asphalt_diff",true);
      m.color.setScalar(0.85);
      m.normalMap=texture("asphalt_nor");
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

// Compress the bore's depth into the opening only when viewed from outside.
// Street meshes and seawater may otherwise cover the descending pavement.
// Keep foreground objects (cars, crash barriers) in front of the aperture.
export function portalDepth(model: THREE.Group, path: import("./roadTunnel").Bore) {
  const enabled = { value: true };
  const mouth = (i:number,j:number) => {
    const [x,z] = path.points[i]!, [bx,bz] = path.points[j]!;
    const l = Math.hypot(bx-x,bz-z);
    return new THREE.Vector4(x,z,(bx-x)/l,(bz-z)/l);
  };
  const last = path.points.length - 1;
  const openings = [mouth(0,1),mouth(last,last-1)];
  model.traverse(o=>{
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (m.name.startsWith("Portal ")) return;
    m.onBeforeCompile = shader=>{
      shader.uniforms.fromStreet = enabled;
      shader.uniforms.mapped = {value:path.spec.access==="mapped"};
      shader.uniforms.mouths = {value:openings};
      shader.uniforms.halfSpan = {value:path.width/2};
      shader.vertexShader = "varying vec3 boreWorld;\n"+shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nboreWorld = (modelMatrix * vec4(transformed,1.)).xyz;");
      shader.fragmentShader = `
        varying vec3 boreWorld;
        uniform bool fromStreet, mapped;
        uniform vec4 mouths[2];
        uniform float halfSpan;
        uniform mat4 projectionMatrix;
      `+shader.fragmentShader.replace("#include <opaque_fragment>",`
        #include <opaque_fragment>
        gl_FragDepth = gl_FragCoord.z;
        if (fromStreet) {
          // Short covered roads can protrude above terrain throughout their
          // length. Expose only the portal collars and their sight lines.
          bool show = !mapped;
          for (int i=0;i<2;i++) {
            vec4 mouth = mouths[i];
            float cam = dot(cameraPosition.xz-mouth.xy,mouth.zw);
            float pos = dot(boreWorld.xz-mouth.xy,mouth.zw);
            if (mapped && abs(pos)<3. && length(boreWorld.xz-mouth.xy)<halfSpan+3.) show=true;
            if (cam >= -0.05 || pos < 0.) continue;
            vec3 p = mix(cameraPosition,boreWorld,-cam/(pos-cam));
            float across = dot(p.xz-mouth.xy,vec2(-mouth.w,mouth.z));
            if (abs(across)>halfSpan || p.y<-.02 || p.y>5.2) continue;
            show = true;
            vec4 clip = projectionMatrix * viewMatrix * vec4(p,1.);
            float atOpening = clip.z / clip.w * .5 + .5;
            gl_FragDepth = mix(atOpening,gl_FragCoord.z,.08);
          }
          if (!show) discard;
        }
      `);
    };
  });
  return enabled;
}
