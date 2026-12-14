// Offline security regression tests. Run with Node.js 24: node scripts/test-security.mjs
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=process.argv[2]||fileURLToPath(new URL('../',import.meta.url))
const sql=new DatabaseSync(':memory:')
for(const name of ['0000_meet.sql','0001_gps.sql','0002_middle.sql'])sql.exec(readFileSync(root+'/drizzle/'+name,'utf8'))
globalThis.securityTestEnv={DB:{prepare(q){const stmt=sql.prepare(q);let values=[];return {bind(...v){values=v;return this},async first(){return stmt.get(...values)||null},async all(){return {results:stmt.all(...values)}},async run(){return stmt.run(...values)}}}}}
registerHooks({resolve(s,c,next){if(s==='cloudflare:workers')return {url:'data:text/javascript,export const env=globalThis.securityTestEnv',shortCircuit:true};if(s.endsWith('/services')||s.endsWith('/request'))s+='.ts';if(s.endsWith('/walk'))s+='.js';return next(s,c)}})
const {POST:sync}=await import(pathToFileURL(root+'/app/api/sync/route.ts').href)
const {POST:gps}=await import(pathToFileURL(root+'/app/api/gps/route.ts').href)
const {seal,openBox}=await import(pathToFileURL(root+'/app/walk.js').href)
const {digest}=await import(pathToFileURL(root+'/app/services.ts').href)
const realNow=Date.now;let clock=realNow(),calls=0
Date.now=()=>clock
globalThis.fetch=async()=>{calls++;return Response.json({routes:[{geometry:{coordinates:[[37.6,55.7],[37.61,55.71]]},distance:100,duration:90,legs:[{annotation:{duration:[90]}}]}],waypoints:[{distance:0},{distance:0,name:'test'}]})}
const hex=n=>n.toString(16).padStart(64,'0'),ip='192.0.2.1',headers={'Content-Type':'application/json','CF-Connecting-IP':ip}
const req=(data,extra={})=>new Request('http://localhost/api/sync',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)})
const route={op:'route',start:[55.7,37.6],finish:[55.71,37.61]}
function stream(bytes,chunk=10000){let consumed=0,cancelled=false;return {get consumed(){return consumed},get cancelled(){return cancelled},body:new ReadableStream({pull(c){if(consumed>=bytes){c.close();return}const n=Math.min(chunk,bytes-consumed);consumed+=n;c.enqueue(new Uint8Array(n).fill(32))},cancel(){cancelled=true}},{highWaterMark:0})}}
function streamed(path,source,extra={}){return new Request('http://localhost/api/'+path,{method:'POST',headers:{...headers,...extra},body:source.body,duplex:'half'})}
const cases=[];const test=(name,fn)=>cases.push([name,fn]);
async function pair(){const id=hex(1),a={id,token:hex(2),side:'a'},b={id,token:hex(3),side:'b'},secret=hex(4),invite=hex(5);const data=await seal(secret,id+'dest',{p:route.finish});assert.equal((await sync(req({op:'create',...a,invite,data}))).status,200);const joined=await sync(req({op:'join',...b,invite}));assert.equal(joined.status,200);const j=await joined.json();assert.deepEqual(await openBox(secret,id+'dest',j.dest),{p:route.finish});assert.equal((await sync(req({op:'send',...a,data}))).status,410);for(const u of [a,b])assert.equal((await sync(req({op:'agree',...u,code:j.code}))).status,200);return {a,b,secret,data}}
async function feed(){const p=await pair(),token=hex(6),key=await digest('gps:'+token),prefix=p.a.id+'a';const target=await seal(key,prefix+'target',route.finish),wrapped=await seal(p.secret,prefix+'wrap',key);assert.equal((await sync(req({op:'background',...p.a,key:token,target,wrapped}))).status,200);return {...p,token,key,prefix}}
const gpsReq=(body,token)=>new Request('http://localhost/api/gps',{method:'POST',headers:{...headers,Authorization:'Bearer '+token},body:JSON.stringify(body)})
const packet=()=>({locations:[{geometry:{type:'Point',coordinates:[37.6,55.7]},properties:{timestamp:new Date(clock).toISOString(),horizontal_accuracy:17}}]})
test('concurrent same-IP previews and five midpoint calls tolerate browser retries',async()=>{
 const started=clock;let attempts=2
 const previews=await Promise.all([sync(req(route)),sync(req(route))])
 assert.deepEqual(previews.map(r=>r.status).sort(),[200,429])
 const retry=async()=>{
  for(let remaining=3;remaining>=0;remaining--){
   attempts++
   const r=await sync(req(route))
   if(r.status!==429){assert.equal(r.status,200);return}
   assert.ok(remaining,'normal browser retry budget exhausted')
   clock+=1500
  }
 }
 clock+=1500
 await retry()
 for(let i=0;i<5;i++)await retry()
 console.log('Same-IP normal flow: '+attempts+' attempts, '+(clock-started)+'ms, 7 successful routes')
})
test('route abuse loses access while independent client can use free provider slot',async()=>{let denied=false;for(let i=0;i<32;i++){const r=await sync(req(route,{'X-Forwarded-For':'198.51.100.'+i}));if(r.status===429){const honest=await sync(req(route,{'CF-Connecting-IP':'192.0.2.2'}));assert.equal(honest.status,200);denied=true;break}assert.equal(r.status,200);assert.equal((await sync(req(route,{'CF-Connecting-IP':'198.51.100.'+i}))).status,429);clock+=1251}assert.ok(denied,'single client must exhaust quota')})
test('same-IP two phones can preview and perform five midpoint route calls',async()=>{for(let i=0;i<7;i++){assert.equal((await sync(req({...route,timed:i===2}))).status,200);clock+=1251}})
test('create abuse capped without blocking another client',async()=>{for(let i=0;i<2;i++){assert.equal((await sync(req({op:'create',id:hex(20+i),token:hex(30+i),invite:hex(40+i),data:'A'.repeat(40)}))).status,200);clock+=901}assert.equal((await sync(req({op:'create',id:hex(22),token:hex(32),invite:hex(42),data:'A'.repeat(40)}))).status,429);assert.equal((await sync(req({op:'create',id:hex(23),token:hex(33),invite:hex(43),data:'A'.repeat(40)},{'CF-Connecting-IP':'192.0.2.2'}))).status,200)})
test('sync oversized stream cancels before tail; lying length also bounded',async()=>{for(const extra of [{},{'Content-Length':'10'}]){const source=stream(1000000);assert.equal((await sync(streamed('sync',source,extra))).status,413);assert.ok(source.cancelled);assert.ok(source.consumed<=63000)}})
test('sync exact byte cap accepted, UTF8 byte overflow rejected, invalid JSON controlled',async()=>{const json=JSON.stringify(route);assert.equal((await sync(new Request('http://localhost/api/sync',{method:'POST',headers,body:json+' '.repeat(53000-Buffer.byteLength(json))}))).status,200);clock+=1251;assert.equal((await sync(new Request('http://localhost/api/sync',{method:'POST',headers,body:json+' '.repeat(53001-Buffer.byteLength(json))}))).status,413);assert.equal((await sync(req({op:'route',padding:'я'.repeat(27000)}))).status,413);for(const body of ['null','[]','{','3'])assert.equal((await sync(new Request('http://localhost/api/sync',{method:'POST',headers,body}))).status,400);assert.equal((await sync(new Request('http://localhost/api/sync',{method:'POST',headers,body:new Uint8Array([0xff])}))).status,400)})
test('GPS absent and unknown bearer rejected without reading body',async()=>{for(const [token,status]of [['bad',401],[hex(99),403]]){const source=stream(1000000);assert.equal((await gps(streamed('gps',source,{Authorization:'Bearer '+token}))).status,status);assert.equal(source.consumed,0)}})
test('authorized GPS oversized stream cancels and exact cap remains accepted',async()=>{const f=await feed(),source=stream(1000000);assert.equal((await gps(streamed('gps',source,{Authorization:'Bearer '+f.token}))).status,413);assert.ok(source.cancelled);assert.ok(source.consumed<=510000);const json=JSON.stringify(packet());assert.equal((await gps(new Request('http://localhost/api/gps',{method:'POST',headers:{...headers,Authorization:'Bearer '+f.token},body:json+' '.repeat(500000-Buffer.byteLength(json))}))).status,200);const row=sql.prepare('SELECT latest FROM feeds').get();assert.deepEqual((await openBox(f.key,f.prefix+'gps',row.latest)).p,route.start);for(const body of [null,3,[]])assert.equal((await gps(gpsReq(body,f.token))).status,400)})
test('mutual encrypted exchange, one-time invite, feed, stop and TTL remain enforced',async()=>{const f=await feed();assert.equal((await sync(req({op:'join',...f.b,invite:hex(5)}))).status,410);const state={p:route.start,route:{line:[route.start,route.finish],meters:100,seconds:90}};const encrypted=await seal(f.secret,f.a.id+'a',state);assert.equal((await sync(req({op:'send',...f.a,data:encrypted}))).status,200);const response=await (await sync(req({op:'read',...f.b}))).json();assert.deepEqual(await openBox(f.secret,f.a.id+'a',response.peer),state);assert.equal((await gps(gpsReq(packet(),f.token))).status,200);assert.equal((await sync(req({op:'end',...f.b}))).status,200);assert.equal((await gps(gpsReq(packet(),f.token))).status,403);assert.equal((await sync(req({op:'read',...f.a}))).status,410);sql.exec('DELETE FROM slots');clock+=1000;const expired=await feed();clock+=7200001;assert.equal((await sync(req({op:'read',...expired.a}))).status,410);assert.equal((await gps(gpsReq(packet(),expired.token))).status,403)})
test('GPS provider recalculation shares client admission with preview',async()=>{const f=await feed();let denied=false;for(let i=0;i<32;i++){const r=await sync(req(route));if(r.status===429){denied=true;break}clock+=1251}assert.ok(denied);const before=calls;assert.equal((await gps(gpsReq(packet(),f.token))).status,200);assert.equal(calls,before);const row=sql.prepare('SELECT latest FROM feeds').get();assert.equal((await openBox(f.key,f.prefix+'gps',row.latest)).route,null)})
test('admission storage is bounded and expired buckets reclaimed',async()=>{for(let i=0;i<2100;i++)await sync(req(route,{'CF-Connecting-IP':'2001:db8::'+i.toString(16)}));assert.ok(sql.prepare("SELECT count(*) AS n FROM slots WHERE name LIKE 'admission:%'").get().n<=2048);clock+=120001;assert.equal((await sync(req(route,{'CF-Connecting-IP':'192.0.2.254'}))).status,200);assert.ok(sql.prepare("SELECT count(*) AS n FROM slots WHERE name LIKE 'admission:%'").get().n<=1)})
let failures=0;try{for(const [name,fn]of cases){sql.exec('DELETE FROM feeds;DELETE FROM rooms;DELETE FROM slots');clock+=180000;try{await fn();console.log('PASS '+name)}catch(e){failures++;console.error('FAIL '+name+'\n'+e.stack)}}}finally{Date.now=realNow;sql.close()}
if(failures)process.exitCode=1
