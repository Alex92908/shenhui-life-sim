// Run against standalone Vite on :5173 with Node 22+ and Chrome.
// Test the real arrival and walk-out, using the dev skip for the ride only.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const routes = {
  hk: ['海洋公園', '金鐘'], mo: ['蓮花', '橫琴'], sz: ['国贸', '罗湖'],
  gz: ['五山', '天河客运站'], fs: ['千灯湖', '金融高新区'], dg: ['东莞火车站', '茶山'],
  hz: ['云山', '西湖东'], jm: ['新会', '江门东'], zh: ['前山', '珠海'],
  zq: ['四会', '大旺'], zs: ['中山', '南朗'],
};
const dir = process.env.OUT || 'reports/world2/driving/tunnels/access/routes';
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
 await send('Emulation.setDeviceMetricsOverride', {width:1200,height:780,deviceScaleFactor:1,mobile:false});
 await send('Page.addScriptToEvaluateOnNewDocument', {
   source: "localStorage.setItem('world2_graphics_quality','supreme')"
 });
 const key = down => send('Input.dispatchKeyEvent', {
   type: down ? 'keyDown' : 'keyUp', key:'w', code:'KeyW', windowsVirtualKeyCode:87,
 });
 async function capture(file) {
   const pic = await send('Page.captureScreenshot',{format:'jpeg',quality:88});
   fs.writeFileSync(path.join(dir,file+'.jpg'),Buffer.from(pic.data,'base64'));
 }
 for (const [city,names] of Object.entries(routes)) {
   if (process.env.ONLY && !process.env.ONLY.split(',').includes(city)) continue;
   const resource = city === 'sz' ? 'shenzhen-metro-access' : 'transit/'+city+'-rail';
   const pack = JSON.parse(gunzipSync(fs.readFileSync('client/public/world2/cities/'+resource+'.json.gz')));
   const stops = names.map(name => {
     const {x,z} = pack.stations[name];
     return {name,x,z};
   });
   const result = {city,names,passed:false};
   errors = [];
   try {
     const {x,z} = stops[0];
     await send('Page.navigate',{url:'http://localhost:5173/?world2Perf=1&v='+Date.now()+
       '#world2?region='+city+'&city='+city+'&debugX='+x+'&debugZ='+z});
     await sleep(1800);
     for(let n=0;n<60;n++){
       if(await evaluate(`(() => {
         [...document.querySelectorAll('button')].find(b=>b.textContent.includes('跳过'))?.click();
         return !!window.__world2?.startRailTest;
       })()`)) break;
       await sleep(500);
     }
     await sleep(8500);
     assert.ok(await evaluate('__world2.startRailTest('+JSON.stringify(stops)+')'), 'ride refused');
     await sleep(3000);
     await evaluate('__world2.endRailTest()');
     await sleep(1600);
     await capture(city+'-platform');
     assert.ok(await evaluate('__world2.perfReport().position.y > 2000'), 'no station arrival');
     await evaluate(`(() => {
       const trace = window.exitTrace = [];
       function sample(){
         const g = __world2, p = g.perfReport().position, c = g.debugCamera;
         trace.push([p.x,p.y,p.z,c.position.y,Math.asin(c.matrixWorld.elements[9])*180/Math.PI,g.debugActor().group.position.y]);
         if (trace.length < 5000) requestAnimationFrame(sample);
       }
       sample();
     })()`);
     await key(true);
     try {
       for(let n=0;n<100;n++){
         await sleep(180);
         if(await evaluate('__world2.perfReport().position.y < 1000')) break;
       }
     } finally { await key(false); }
     await sleep(1500);
     await capture(city+'-street');
     const frames = await evaluate('window.exitTrace');
     result.frames = frames.length;
     result.firstStreetFrame = frames.findIndex(f=>f[1]<1000);
     result.maxPitch = Math.max(...frames.map(f=>Math.abs(f[4])));
     result.maxCameraOffset = Math.max(...frames.map(f=>Math.abs(f[1]-f[3])));
     result.start = frames[0];
     result.finish = frames.at(-1);
     result.nearby = await evaluate(`(() => {
       const g = __world2, p = g.perfReport().position;
       return g.debugScene.getObjectByName("world2-metro-entrances").children.map(n=>
         [n.name, Math.hypot(n.position.x-p.x,n.position.z-p.z), n.userData.flight || null]
       ).sort((a,b)=>a[1]-b[1]).slice(0,3)
     })()`);
     result.errors = errors.slice();
     assert.ok(result.firstStreetFrame > 0, 'exit blocked');
     const first = frames[result.firstStreetFrame];
     result.first = first;
     result.fall = first[1] - result.finish[1];
     assert.ok(result.nearby.some(([name,d])=>name.includes(names[1]) && d<7), 'wrong street');
     assert.ok(result.maxPitch < 45 && result.maxCameraOffset < 5, 'camera jump');
     assert.ok(Math.abs(first[1] - first[5] - .9)<.1 && Math.abs(result.fall)<.3, 'drop at exit');
     assert.equal(errors.length,0,'browser errors');
     result.passed=true;
   } catch (err) {
     result.issue=String(err);
     process.exitCode=1;
   }
   fs.writeFileSync(path.join(dir,city+'.json'),JSON.stringify(result,null,2)+'\n');
   console.log(city,names.join(' → '),result.passed?'pass':result.issue,result.nearby?.[0]);
 }
} finally {
 if(ws?.readyState===1){ws.send(JSON.stringify({id:0,method:'Browser.close'}));await sleep(600);ws.close();}
 if(chrome.exitCode===null)chrome.kill();
 await sleep(500);
 fs.rmSync(profile,{force:true,recursive:true,maxRetries:4});
}
