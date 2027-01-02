// Run against standalone Vite on :5173 with Node 22+ and Chrome.
// Inspect actual rendered roofs and colliders at one infill site per city.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
const sites = [["dg", -19909.16, -26680.87, -1.81],
  ["fs", -70648.69, -34895.86, 0],
  ["gz", -59931.62, -46094.96, -3.97],
  ["hk", 6838.76, 12706.49, -0.58],
  ["hz", 83382.1, -49256.24, -1.3],
  ["jm", -94562.96, 8711.4, 1.47],
  ["mo", -39617.89, 45621.53, -0.15],
  ["sz", 9851.43, -18914.05, -1.73],
  ["zh", -67853.39, 38873.31, -1.26],
  ["zq", -129534.53, -72421.36, 0.96],
  ["zs", -43086.95, 2997.88, -3.66]];
const dir = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), "infill-audit-"));
console.log("Saving samples to", dir);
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

for (const [city,x,z,yaw] of sites) {
 if (process.env.ONLY && !process.env.ONLY.split(",").includes(city)) continue;
 const key = city;
 errors=[];
 await send('Page.navigate',{url:'http://localhost:5173/?world2Perf=1&v='+Date.now()+'#world2?region='+city+'&city='+city+'&debugX='+x+'&debugZ='+z});
 await sleep(1150);
 for(let n=0;n<70;n++){if(await ev(`(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.includes('跳过'))?.click();return !!window.__world2?.debugVehicle})()`))break;await sleep(500)}
 await sleep(7000);
 await ev('__world2.setYaw('+yaw+')');
 await sleep(8500);
 const samples=[];
 for (let retry=0;retry<4;retry++) {
   const sample=await ev(`(()=>{
     const g=__world2,r=g.perfReport();
     return {position:r.position, quality:r.quality, fps:r.scene.observedFps,
       walls:g.auditStreetWalls(), parcel:g.auditParcels(), yaw:g.cameraYaw()};
   })()`);
   const {walls,parcel,position}=sample;
   const ok=sample.quality==="supreme" && Math.hypot(position.x-x,position.z-z)<5 &&
     parcel.checked>0 && !parcel.missing.length && !parcel.roads.length && !parcel.trunksInside &&
     !walls.missing.length && !walls.roofMisses.length && !walls.unmapped.length && !walls.roadConflicts.length;
   samples.push({...sample,ok});
   if(ok || retry===3) break;
   await sleep(5000);
 }
 const passed=samples.at(-1).ok && !errors.length;
 console.log(key, samples.length, samples.at(-1).parcel.checked, passed ? "pass" : "review");
 if(!passed) process.exitCode=1;
 fs.writeFileSync(dir+'/'+key+'.json',JSON.stringify({site:[x,z,yaw],samples,errors}));
 const shot=await send('Page.captureScreenshot',{format:'jpeg',quality:87});
 fs.writeFileSync(dir+'/'+key+'.jpg',Buffer.from(shot.data,'base64'));
}
} finally {
 if(ws?.readyState===1){ws.send(JSON.stringify({id:0,method:'Browser.close'}));await sleep(600);ws.close();}
 if(chrome.exitCode===null)chrome.kill();
 await sleep(500);
 fs.rmSync(profile,{force:true,recursive:true,maxRetries:4});
}
