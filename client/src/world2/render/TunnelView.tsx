import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { SliceUndergroundFeature } from "../cityData";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { roadTunnel, sharedSaiVan } from "./roadTunnel";

type Control = { position: number; closed: boolean };
import { dispose, prepareBore } from "./boreMaterials";
export function TunnelView({features}: {features: SliceUndergroundFeature[]}) {
  const [selected, select] = useState<number>();
  const profiles = useMemo(() => {
    const shared = sharedSaiVan(features);
    return features.map(f => {
      const single = roadTunnel(f);
      if (single?.spec.access !== "private") return single;
      return shared && { ...shared, spec: single.spec };
    }).filter(t => t !== null);
  }, [features]);
  const profile = profiles.find(t=>t.spec.osmId === selected);
  const feature = features.find(f => f.osmId === profile?.spec.osmId);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState("");
  const [control, set] = useState<Control>({position: 1,closed: true});
  const draw = useRef<((state:Control)=>void) | undefined>(undefined);
  const latest = useRef(control);
  useEffect(() => { latest.current = control; draw.current?.(control); },[control]);
  useEffect(() => {
    if (!feature || !canvas.current) return;

    if (!profile) return;
    let cancelled = false;
    const el = canvas.current;
    const {points,heights,spec} = profile;
    const [ox,oz] = points[0]!;
    const path = new THREE.CurvePath<THREE.Vector3>();
    const stations = points.map(([x,z],i) => new THREE.Vector3(x-ox,heights[i]!,z-oz));
    if (spec.osmId === 929778933) stations.reverse();
    for (let i=1;i<stations.length;i++) path.add(new THREE.LineCurve3(stations[i-1]!,stations[i]!));
    const renderer = new THREE.WebGLRenderer({canvas:el,antialias:true});
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xb7cee0);
    scene.fog = new THREE.FogExp2(0x8395a8,0.0028);
    const camera = new THREE.PerspectiveCamera(74,1,.08,1400);
    scene.add(new THREE.HemisphereLight(0xfffaf3,0xbecada,1.7));
    const headlight = new THREE.PointLight(0xfff0ce,40,22);
    scene.add(headlight);
    const textures: THREE.Texture[] = [];
    setStatus("正在加载隧道内景…");
    createGLTFLoader().loadAsync("./models/world/tunnels/"+(spec.access==="private" ? 929778930 : spec.osmId)+".glb?v=5").then(({scene:model})=>{
      if (cancelled) { dispose(model); return; }
      const signals = prepareBore(model,textures,()=>{ if(!cancelled) draw.current?.(latest.current); });
      scene.add(model);
      draw.current = ({position,closed})=>{
        for(const o of signals) o.visible = (o.material as THREE.Material).name === (closed?"Lane_Closed":"Lane_Open");
        const s = Math.min(position, path.getLength()-1);
        const eye = path.getPoint(s/path.getLength());
        const target = path.getPoint(Math.min(1,(s+9)/path.getLength()));
        const dir = target.clone().sub(eye).normalize();
        const shift = new THREE.Vector3(-dir.z,0,dir.x).multiplyScalar(spec.access==="private" ? -2.1 : spec.lanes%2 ? 0 : 1.7);
        camera.position.copy(eye).add(shift);
        camera.position.y+=1.35;
        target.add(shift); target.y+=1.32;
        camera.lookAt(target);
        headlight.position.copy(camera.position).addScaledVector(dir,5);
        const width = Math.max(1,el.clientWidth), height = Math.max(1,el.clientHeight);
        if(el.width!==width || el.height!==height) renderer.setSize(width,height,false);
        camera.aspect=width/height;
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
      };
      draw.current(latest.current);
      setStatus("");
    }).catch(()=>{ if(!cancelled) setStatus("隧道内景加载失败"); });
    const observer = new ResizeObserver(()=>draw.current?.(latest.current));
    observer.observe(el);
    return ()=>{
      cancelled=true; observer.disconnect(); draw.current=undefined;
      dispose(scene); textures.forEach(t=>t.dispose()); renderer.dispose();
    };
  },[feature,profile]);
  if (!features.length) return null;
  const max = profile ? Math.floor(profile.total)-1 : 1;
  const buttonStyle = {background:"#233243",color:"white",padding:"6px 10px",border:"1px solid #607389",borderRadius:8};
  return <div style={{position:"absolute",top:68,left:"50%",transform:"translateX(-50%)",zIndex:95,background:"#101b2bef",borderRadius:14,padding:12,color:"white",maxWidth:"94vw",fontSize:14}}
    onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
    <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
      <strong>隧道内景预览</strong>
      {profiles.map(t=>{
        return <button type="button" style={profile===t ? {...buttonStyle,background:"#15635b"} : buttonStyle} key={t.spec.osmId} aria-pressed={profile===t} onClick={()=>{select(t.spec.osmId); set({position:1,closed:true});}}>
          {t.spec.access==="permit"?"觀景山":"西灣大橋下層"} · {t.spec.entry?"往大桥":"离桥"}</button>;
      })}
      {feature && <button type="button" style={buttonStyle} onClick={()=>select(undefined)}>关闭内景</button>}
    </div>
    {feature && <>
      <canvas ref={canvas} style={{width:"min(76vw,1080px)",height:"min(58vh,580px)",display:"block",margin:"10px 0"}}/>
      {status}
      <div style={{display:"flex",gap:12,alignItems:"center"}}>
        <span>距入口 {control.position} 米</span>
        <input style={{flex:1}} aria-label="隧道内位置" type="range" min={1} max={max} value={control.position}
          onChange={e=>set({...control,position:Number(e.target.value)})}/>
        <button type="button" style={buttonStyle} onClick={()=>set({...control,closed:!control.closed})}>
          {control.closed?"模拟开放":"模拟封闭"}</button>
      </div>
      <small>模拟信号 · 地图中心线 · 坡度、断面与灯具布置为估算</small>
    </>}
  </div>;
}
