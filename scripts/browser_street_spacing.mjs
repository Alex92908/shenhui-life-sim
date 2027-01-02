// Run against standalone Vite on :5173 with Node 22+ and Chrome.
// Sample fresh street spawns, including repeat visits along Shahe West Road.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
const sites = [["sz", 287,-200,0],["sz",145,-1330,0],["sz",-1730,-8400,0],["sz",285,-200,0],["sz",285,-200,0],["hk",6838.76,12706.49,-.58],["mo",-39617.89,45621.53,-.15]];
let n=0;
const dir = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), "street-spacing-"));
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
 const key = city+(++n);
 errors=[];
 await send('Page.navigate',{url:'http://localhost:5173/?world2Perf=1&v='+Date.now()+'#world2?region='+city+'&city='+city+'&debugX='+x+'&debugZ='+z});
 await sleep(1150);
 for(let n=0;n<70;n++){if(await ev(`(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.includes('跳过'))?.click();return !!window.__world2?.debugVehicle})()`))break;await sleep(500)}
 await ev('__world2.setYaw('+yaw+')');
 const rec=await ev(`new Promise(resolve=>{let begin=performance.now(),min=Infinity,count=0,peak=0,fail=0;

 const loop=()=>{
  const g=__world2,{walkers,poles}=g.auditStreetSpacing();
  peak=Math.max(peak,walkers.length);count++;
  for(let i=0;i<walkers.length;i++)for(let j=0;j<i;j++){
    let gap=Math.hypot(walkers[i][0]-walkers[j][0],walkers[i][1]-walkers[j][1]);
    min=Math.min(gap,min);if(gap<.87-1e-6)fail++;
  }
  if(performance.now()-begin<16500 || (peak<2 && performance.now()-begin<36000))requestAnimationFrame(loop);
  else resolve({min,peak,count,poles,fail,position:g.perfReport().position});
 };loop()})`);
 if(rec.peak<2 || rec.fail || errors.length) process.exitCode=1;
 console.log(key,rec.count,rec.min,rec.peak,rec.poles.length,rec.fail);
 fs.writeFileSync(dir+'/'+key+'.json',JSON.stringify({...rec,errors}));
 const shot=await send('Page.captureScreenshot',{format:'jpeg',quality:87});
 fs.writeFileSync(dir+'/'+key+'.jpg',Buffer.from(shot.data,'base64'));
}
} finally {
 if(ws?.readyState===1){ws.send(JSON.stringify({id:0,method:'Browser.close'}));await sleep(600);ws.close();}
 if(chrome.exitCode===null)chrome.kill();
 await sleep(500);
 fs.rmSync(profile,{force:true,recursive:true,maxRetries:4});
}
