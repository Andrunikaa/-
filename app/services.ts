import {env} from 'cloudflare:workers'
export const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('')
export async function reserve(name:string,ms:number) {
 const now=Date.now()
 return !!await env.DB.prepare('INSERT INTO slots VALUES (?,?) ON CONFLICT(name) DO UPDATE SET until_ms=excluded.until_ms WHERE until_ms<=? RETURNING name').bind(name,now+ms,now).first()
}
// Cloudflare supplies this header at the public Worker boundary. Never use XFF.
// Unknown clients share a bucket (also the conservative local-dev fallback).
export async function admit(op:'route'|'create',req:Request){
 const address=req.headers.get('cf-connecting-ip')||'unknown'
 const client=address.length<=45&&/^[0-9a-f:.]+$/i.test(address)?address:'unknown'
 const name='admission:'+op+':'+await digest(client),now=Date.now()
 const interval=op==='route'?3750:30000,burst=op==='route'?8:2
 await env.DB.prepare("DELETE FROM slots WHERE name LIKE 'admission:%' AND until_ms<=?").bind(now).run()
 // GCRA burst allowance, atomic across isolates; no schema migration is needed.
 return !!await env.DB.prepare(`INSERT INTO slots(name,until_ms)
 SELECT ?,? WHERE (SELECT COUNT(*) FROM slots WHERE name LIKE 'admission:%')<2048
 OR EXISTS(SELECT 1 FROM slots WHERE name=?)
 ON CONFLICT(name) DO UPDATE SET until_ms=MAX(slots.until_ms,?)+?
 WHERE slots.until_ms<=? RETURNING name`).bind(name,now+interval,name,now,interval,now+(burst-1)*interval).first()
}
export function point(p:unknown) {
 return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=55.1&&p[0]<=56.1&&p[1]>=36.8&&p[1]<=38.2
}
export async function provider(url:string){
 const r=await fetch(url,{headers:{'User-Agent':'NavstrechuMSK/1.0 (+https://navstrechu-msk-dvoe-7mk.humorouscake6.chatgpt.site/)','Accept':'application/json'},signal:AbortSignal.timeout(10500),redirect:'manual'})
 if(!r.ok) throw Error()
 return await r.json() as any
}
export async function walkingPath(start:number[],finish:number[],timed:boolean,req:Request){
 const j={start,finish}
   if(!await admit('route',req)) return 429
   if(!await reserve('osrm',1250)) return 429
   const coords=[j.start,j.finish].map(([y,x])=>x.toFixed(5)+','+y.toFixed(5)).join(';')
   const result=await provider('https://routing.openstreetmap.de/routed-foot/route/v1/driving/'+coords+'?overview=full&steps=false&geometries=geojson'+(timed?'&annotations=duration':''))
   const path=result.routes?.[0]
   if(!path || result.waypoints.some((w:any)=>w.distance>130))return 422
   const durations=path.legs?.[0]?.annotation?.duration
   if(timed&&(!Array.isArray(durations)||durations.length!==path.geometry.coordinates.length-1))return 422
   return {street:result.waypoints[1]?.name?.slice(0,100)||'',durations,line:path.geometry.coordinates.map(([x,y]:number[])=>[y,x]),seconds:path.duration,meters:path.distance}

}
