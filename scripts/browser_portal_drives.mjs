// Run against standalone Vite on :5173 with Node 22+ and Chrome.
// Real game scene, E to mount, controlled starting pose, then keyboard driving.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
const dir = process.env.OUT || '/tmp/bore-live';
fs.mkdirSync(dir, {recursive: true});
const sleep=t=>new Promise(r=>setTimeout(r,t));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'world2-qa-'));
const chrome=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
 '--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--disable-background-timer-throttling','--disable-renderer-backgrounding','about:blank'],{stdio:'ignore'});
let ws;
try{
 const dev=profile+'/DevToolsActivePort';
 for(let i=0;i<100&&!fs.existsSync(dev);i++)await sleep(100);
 const port=fs.readFileSync(dev,'utf8').split('\n')[0];
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise(r=>ws.onopen=r);
 let seq=0, pending=new Map(),errors=[];
 ws.onmessage=e=>{
  const msg=JSON.parse(e.data);
  if(msg.method==='Runtime.exceptionThrown'||(msg.method==='Runtime.consoleAPICalled'&&msg.params.type==='error')){
   const text=JSON.stringify(msg.params).slice(0,350);
   errors.push(text);console.error(text);
  }
  pending.get(msg.id)?.(msg);
 };
 const send=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++seq;
   const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'));},60000);
   pending.set(id,m=>{pending.delete(id);clearTimeout(timer);m.error?reject(Error(m.error.message)):resolve(m.result)});
   ws.send(JSON.stringify({id,method,params}));
 });
 async function evaluate(expression){
  const v=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description||v.exceptionDetails.text);
  return v.result.value;
 }
 await send('Runtime.enable');
 await send('Page.enable');
 await send('Page.bringToFront');
 await send('Emulation.setFocusEmulationEnabled', {enabled: true});
 await send('Emulation.setDeviceMetricsOverride', {width:1260,height:720,deviceScaleFactor:1,mobile:false});
 await send('Page.addScriptToEvaluateOnNewDocument', {
   source: "localStorage.setItem('world2_graphics_quality','supreme')"
 });

const ev=evaluate;
const routes2=JSON.parse(fs.readFileSync('client/src/world2/data/driveTunnels.json'));
// RAMPS=1 follows the mapped open approach and each branch of 盐港东.
const ramps=process.env.RAMPS==='1';
function rampPoints(id) {
 const roads=JSON.parse(gunzipSync(fs.readFileSync('client/public/world2/cities/full/tiles/16_-3.json.gz'))).roads;
 const ids=id===243658839?[700447497,id]:id===582211224?[940329438,id]:[940329438,id,940329435];
 const points=[];
 for(const way of ids){
   const r=roads.find(t=>t.osmId===way);
   if(r.oneway!==1 || (points.length && points.at(-1).join()!==r.points[0].join()))throw Error('disconnected way '+way);
   points.push(...r.points.slice(points.length?1:0));
 }
 return points;
}
for(const [city,id] of ramps?[['sz',243658839],['sz',582211224],['sz',1341282723]]:[['gz',429447771],['gz',429447772],['sz',1341278815],['hz',662187528],['sz',377693669],['sz',724737811],['sz',724737814]]){
 if(process.env.ONLY && !process.env.ONLY.split(',').includes(String(id)))continue;
 const points=ramps?rampPoints(id):routes2.find(t=>t.ids[0]===id).points;
 const extend=([x,z],[u,v])=>{
   const length=Math.hypot(x-u,z-v);
   const d=id===377693669||id===724737811 ? 29 : 12;
   return [x+d*(x-u)/length,z+d*(z-v)/length];
 };
 const [x,z]=extend(...points);
 const angle=Math.atan2(points[0][1]-z,points[0][0]-x),start=[x,z,angle,.08];
 const pts=[[x,z],points[0]];
 for(let j=1;j<points.length;j++){
  let [a,b]=points[j-1],[c,d]=points[j],n=Math.ceil(Math.hypot(c-a,d-b)/4);
  for(let k=1;k<=n;k++)pts.push([a+(c-a)*k/n,b+(d-b)*k/n]);
 }
 pts.push(extend(...points.slice(-2).reverse()));
 const lane=id===1341278815?1.7:0;
 const raw=pts.slice();
 for(let j=0;j<pts.length;j++){
  const [a,b]=raw[Math.max(0,j-1)],[c,d]=raw[Math.min(j+1,pts.length-1)];
  const f=lane/Math.hypot(c-a,d-b);
  pts[j]=[pts[j][0]-(d-b)*f,pts[j][1]+(c-a)*f];
 }
 start[0]=pts[0][0];start[1]=pts[0][1];
 console.log(city,id);
 await send('Page.navigate',{url:'http://localhost:5173/?world2Perf=1&v='+Date.now()+'#world2?region='+city+'&city='+city+'&debugX='+x+'&debugZ='+z});
await sleep(1500)
for(let n=0;n<55;n++){if(await ev(`(()=>{[...document.querySelectorAll("button")].find(b=>b.textContent.includes("跳过"))?.click();return !!window.__world2?.debugVehicle})()`))break;await sleep(500)}
await sleep(12500)
console.log(await ev('document.body.innerText.slice(0,110)'))
let key=async(k,down)=>send('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',key:k,code:'Key'+k.toUpperCase(),windowsVirtualKeyCode:k.toUpperCase().charCodeAt(0)})
await ev(`(()=>{let g=__world2,v=g.debugVehicle,p=g.perfReport().position;v.body.place(p.x,p.z+1.8,0,g.debugScene2.groundHeightAt(p.x,p.z+1.8))})()`)
await sleep(500);await key('e',true);await key('e',false);await sleep(1000)
for(let n=0;n<4 && !await ev('__world2.debugVehicle.driving');n++){
 await ev(`(()=>{let g=__world2,v=g.debugVehicle,p=g.perfReport().position;v.body.place(p.x-1.6,p.z,Math.PI,g.debugScene2.groundHeightAt(p.x+1.6,p.z))})()`);
 await sleep(300);await key('e',true);await sleep(60);await key('e',false);await sleep(1200);
}
if(!await ev('__world2.debugVehicle.driving'))throw Error('E failed to mount '+id)
console.log('start',await ev(`(()=>{let v=__world2.debugVehicle;__world2.setYaw(${-Math.PI/2-angle});v.body.place(${start});let pts=${JSON.stringify(pts)},j=0,ks={},v0=0;let input=(k,on)=>{if(ks[k]===on)return;ks[k]=on;window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{key:k,code:'Key'+k.toUpperCase(),bubbles:true}))};window.stopa=()=>{cancelAnimationFrame(window.fx);for(let k of ['a','d','w','s']) input(k,false)};window.tracea=[];let f=()=>{let p=v.body.position(),h=v.body.heading(),l=pts.length;let dist=i=>Math.hypot(pts[i][0]-p.x,pts[i][1]-p.z);while(j<l-2&&dist(j+1)<dist(j))j++;let target=pts[Math.min(l-1,j+2)],da=Math.atan2(target[1]-p.z,target[0]-p.x)-h,d=Math.atan2(Math.sin(da),Math.cos(da));let finish=j>=l-2&&dist(l-1)<4;input('w',!finish&&v.body.speedKmh()<32);input('a',!finish&&d<-.017);input('d',!finish&&d>.017);window.statusa=[j,l,...[p.x,p.y,p.z,v.body.speedKmh(),h].map(a=>+a.toFixed(2)),__world2.debugTunnel(),document.body.innerText.match(/([0-9]+) FPS/)?.[0],finish];if(finish||performance.now()-v0>180){tracea.push(statusa);v0=performance.now()}if(!finish)window.fx=requestAnimationFrame(f)};setTimeout(f,3500);return pts.length})()`))
let last=-1,stuck=0;let shot=async name=>{let r=await send('Page.captureScreenshot',{format:'jpeg',quality:83});fs.writeFileSync(dir+'/'+id+name+'.jpg',Buffer.from(r.data,'base64'))}

await sleep(1900);await shot('-entry');
let lastShot=-1;
for(let i=0;i<350+pts.length*5;i++){
 await sleep(146);
 let a=await ev('window.statusa'); if(!a)continue;
 const cars=ramps?[]:await ev('(__world2.debugTunnelTraffic('+id+')?.children??[]).filter(o=>o.visible).map(o=>[o.name,...o.position.toArray().map(x=>+x.toFixed(1))])');
 console.log(JSON.stringify([a,cars]));
 if(ramps ? a[0]-lastShot>=Math.floor(pts.length/7) : lastShot<0 && a[7] || a[7] && a[0]-lastShot>=Math.max(3,Math.floor(pts.length/7)) || a[7] && a[0]>=pts.length-6 && lastShot!==a[0]){lastShot=a[0];await shot('-'+lastShot)}
 if(last===a[0])stuck++;else stuck=0;last=a[0];if(stuck>38||a.at(-1))break
}
await ev('window.stopa?.()');
const trace=await ev('window.tracea')??[];
fs.writeFileSync(dir+'/'+id+'.trace.json',JSON.stringify(trace));
await shot('-end');
if(!trace.at(-1)?.at(-1) || trace.at(-1)[7] || (ramps ? !trace.some(row=>row[3]>5) : !trace.some(row=>row[7]===id)) || errors.length)process.exitCode=1;
}

} finally {
 if(ws?.readyState===1){ws.send(JSON.stringify({id:0,method:'Browser.close'}));await sleep(600);ws.close();}
 if(chrome.exitCode===null)chrome.kill();
 await sleep(500);
 fs.rmSync(profile,{force:true,recursive:true,maxRetries:4});
}
