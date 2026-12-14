import {env} from 'cloudflare:workers'
import {inside,remaining,compact,seal,openBox} from '../../walk'
import {digest,walkingPath} from '../../services'
const ok=()=>Response.json({result:'ok'},{headers:{'Cache-Control':'no-store'}})
export async function POST(req:Request){
 const token=req.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/i)?.[1]
 if(!token||Number(req.headers.get('content-length'))>500000)return new Response(null,{status:401})
 const raw=await req.text()
 if(raw.length>500000)return new Response(null,{status:413})
 const hash=await digest(token),now=Date.now(),db=env.DB
 const f:any=await db.prepare('SELECT feeds.*,rooms.expires FROM feeds JOIN rooms ON rooms.id=feeds.room WHERE hash=? AND rooms.expires>? AND aok AND bok').bind(hash,now).first()
 if(!f)return new Response(null,{status:403})
 let body:any
 try{body=JSON.parse(raw)}catch{return new Response(null,{status:400})}
 let fix=0,p:number[]=[],accuracy=0
 const list=Array.isArray(body.locations)?body.locations:[]
 for(const v of [...list,body.current]){
  if(v?.geometry?.type!=='Point'||!Array.isArray(v.geometry.coordinates))continue
  const t=Date.parse(v.properties?.timestamp),a=Number(v.properties?.horizontal_accuracy)
  const pt=v.geometry.coordinates.slice(0,2).reverse()
  if(!inside(pt)||!(a>=0&&a<=100)||!(t>Math.max(f.stamp,now-120000,f.created-1000,fix)&&t<now+10000))continue
  fix=t;p=pt;accuracy=Math.round(a)
 }
 if(!fix||now-f.stamp<4500)return ok()
 const key=await digest('gps:'+token),prefix=f.room+f.side
 const finish=await openBox(key,prefix+'target',f.target)
 let route=null
 if(f.latest){
  const prev=await openBox(key,prefix+'gps',f.latest)
  if(prev.route)route=remaining(prev.route,p)
 }
 if(!route){
  try{const result=await walkingPath(p,finish);route=typeof result==="number"?null:result}catch{}
 }
 const latest=await seal(key,prefix+'gps',{p,fix,live:true,accuracy,route:compact(route),bg:true})
 await db.prepare('UPDATE feeds SET latest=?,stamp=? WHERE hash=? AND stamp<? AND EXISTS (SELECT 1 FROM rooms WHERE id=feeds.room AND expires>?)').bind(latest,fix,hash,fix,Date.now()).run()
 return ok()
}