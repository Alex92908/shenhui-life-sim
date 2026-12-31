// Start the standalone Vite dev server first. Node 22+ and Chromium.
// OUT=... ONLY=1,2 RETRY=1 node scripts/browser_tunnels.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
const dir=process.env.OUT||'reports/world2/driving/tunnels/chrome';
fs.mkdirSync(dir,{recursive:true});
const rows=JSON.parse(execFileSync('python3',['-c',`
import json,csv
print(json.dumps([dict(id=int(r['ids'].split('|')[0]),region=r['region'],look=int(r['look']),leaveLook=int(r['leaveLook']),turn=r['approach']=='connected',speed={40:40/3.6,14:4,10:2.75}[int(r['speedKmh'])]) for r in csv.DictReader(open('reports/world2/driving/tunnels/drives.csv')) if r['region']!='outside']))
`]));
const only=process.env.ONLY?.split(',').map(Number);
const todo=rows.filter(r=>{
 if(only&&!only.includes(r.id))return false;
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
   const {jpeg,...record}=await evaluate('window.driveRoute('+JSON.stringify(r)+')');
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
