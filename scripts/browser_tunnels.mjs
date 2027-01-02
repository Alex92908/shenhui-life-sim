// Start the standalone Vite dev server first. Node 22+ and Chromium.
// OUT=... ONLY=1,2 RETRY=1 node scripts/browser_tunnels.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
const dir=process.env.OUT||(process.env.NPC==='1'?'reports/world2/driving/tunnels/traffic':'reports/world2/driving/tunnels/chrome');
fs.mkdirSync(dir,{recursive:true});
const npc=process.env.NPC==='1';
const rows=npc?[
  {region:"gz",id:429447771,approachId:429447775,exitId:429447770},
  {region:"gz",id:429447772,approachId:429447769,exitId:429447773},
  {region:"hz",id:662187528,approachId:129483124,exitId:662187529},
  {region:"sz",id:1341278815,approachId:940329434,exitId:1341278816},
  {
    "region": "fs",
    "id": 1102755870,
    "approachId": 1102755869,
    "exitId": 1102755864
  },
  {
    "region": "mo",
    "id": 679365019,
    "approachId": 783088125,
    "exitId": 384707138
  },
  {
    "region": "hk",
    "id": 151226286,
    "approachId": 722487310,
    "exitId": 151226285
  },
  {
    "region": "gz",
    "id": 1026006179,
    "approachId": 1026006178,
    "exitId": 990875766
  },
  {
    "region": "zs",
    "id": 188993632,
    "approachId": 1299456297,
    "exitId": 188993644
  },
  {
    "region": "zh",
    "id": 402806815,
    "approachId": 1473275450,
    "exitId": 1473275451
  },
  {
    "region": "zq",
    "id": 732575667,
    "approachId": 1074727553,
    "exitId": 732575668
  },
  {
    "region": "dg",
    "id": 1305234992,
    "approachId": 1305234990,
    "exitId": 1305234991
  },
  {
    "region": "sz",
    "id": 1085956973,
    "approachId": 1502791267,
    "exitId": 1085956970
  },
  {
    "region": "jm",
    "id": 623771132,
    "approachId": 1346593225,
    "exitId": 181047690
  },
  {
    "region": "hz",
    "id": 1056667368,
    "approachId": 1056667367,
    "exitId": 1056667366
  }
]:JSON.parse(execFileSync('python3',['-c',`
import json,csv
print(json.dumps([dict(id=int(r['ids'].split('|')[0]),region=r['region'],look=int(r['look']),leaveLook=int(r['leaveLook']),turn=r['approach']=='connected',speed={40:40/3.6,14:4,10:2.75}[int(r['speedKmh'])]) for r in csv.DictReader(open('reports/world2/driving/tunnels/drives.csv')) if r['region']!='outside']))
`]));
const only=process.env.ONLY?.split(',').map(Number);
const todo=rows.filter(r=>{
 if(only&&!only.includes(r.id))return false;
 if(npc)return true;
 const file=dir+'/'+r.id+'.json';
 return !fs.existsSync(file)||!fs.existsSync(dir+'/'+r.id+'.jpg')||(process.env.RETRY&&JSON.parse(fs.readFileSync(file)).result!=='pass');
});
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
 let count=0;
 for(const r of todo){
   if(count%200===0||!(await evaluate('!!window.driveRoute'))){
    await send('Page.navigate',{url:'http://localhost:5173/tunnel-check.html?v='+Date.now()});
    await sleep(450);
    for(let i=0;i<130&&!(await evaluate('!!window.driveRoute'));i++)await sleep(100);
    if(!await evaluate('!!window.driveRoute'))throw Error((await evaluate('document.body.innerText')).slice(0,250));
   }
   errors=[];
   const {jpeg,...record}=await evaluate((npc?'window.driveNpc(':'window.driveRoute(')+JSON.stringify(r)+')');
   if(npc&&record.result!=='pass')process.exitCode=1;
   if(!jpeg||errors.length)throw Error('browser render failed '+r.id);
   fs.writeFileSync(dir+'/'+r.id+'.jpg',Buffer.from(jpeg,'base64'));
   fs.writeFileSync(dir+'/'+r.id+'.json',JSON.stringify({...record,controls:r}));
   count++;
   if(count%25===0||record.result!=='pass'||count<4||count===todo.length)console.log(count,todo.length,r.id,record.result,new Date().toISOString());
 }
}finally{
 if(ws?.readyState===1){ws.send(JSON.stringify({id:0,method:'Browser.close'}));await sleep(600);ws.close();}
 if(chrome.exitCode===null)chrome.kill();
 await sleep(500);
 fs.rmSync(profile,{force:true,recursive:true,maxRetries:4});
}
