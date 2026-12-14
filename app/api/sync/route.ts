import {env} from 'cloudflare:workers'

const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{
 'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'
}})
const fail=(status=400)=>response({error:status},status)
const valid=(s:unknown)=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s)
const box=(s:unknown,max:number)=>typeof s==='string' && s.length<=max && /^[A-Za-z0-9+/]{40,}={0,2}$/.test(s)
import {digest,reserve,admit,point,walkingPath} from '../../services'
import {InputError,readObject} from '../../request'
async function action(j:any,req:Request){
 const db=env.DB,now=Date.now()
 const {op,id,token,data}=j
 if(op==='route'){
   if(!point(j.start)||!point(j.finish)) return fail()
   const result=await walkingPath(j.start,j.finish,j.timed===true,req)
   return typeof result==='number'?fail(result):response(result)
 }
 if(!valid(id)||!valid(token))return fail()
 const hash=await digest(token)
 if(op==='create'){
   if(!valid(j.invite)||!box(data,2500))return fail()
   if(!await admit('create',req))return fail(429)
   if(!await reserve('create',900))return fail(429)
   await db.prepare('DELETE FROM rooms WHERE expires<=?').bind(now).run()
   const expires=now+7200000
   await db.prepare('INSERT INTO rooms(id,host,invite,dest,expires) VALUES (?,?,?,?,?)').bind(id,hash,await digest(j.invite),data,expires).run()
   return response({expires})
 }
 if(op==='join'){
   if(!valid(j.invite))return fail()
   const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0')
   const room=await db.prepare('UPDATE rooms SET guest=?,invite=NULL,code=? WHERE id=? AND invite=? AND guest IS NULL AND expires>? RETURNING dest,expires,code').bind(hash,code,id,await digest(j.invite),now).first()
   return room?response(room):fail(410)
 }
 const side=j.side
 if(side!=='a'&&side!=='b')return fail()
 const other=side==='a'?'b':'a',role=side==='a'?'host':'guest'
 const where=' WHERE id=? AND '+role+'=? AND expires>?'
 if(op==='end'){
   await db.prepare('DELETE FROM rooms WHERE id=? AND '+role+'=?').bind(id,hash).run()
   return response({ended:true})
 }
 if(op==='background'||op==='disable'){
   const allowed=await db.prepare('SELECT id FROM rooms'+where+' AND aok AND bok').bind(id,hash,now).first()
   if(!allowed)return fail(410)
   if(op==='disable'){
    await db.prepare('DELETE FROM feeds WHERE room=? AND side=?').bind(id,side).run()
   }else{
    if(!valid(j.key)||!box(j.wrapped,500)||!box(j.target,500))return fail()
    await db.prepare('INSERT OR REPLACE INTO feeds(hash,room,side,wrapped,target,created) VALUES (?,?,?,?,?,?)').bind(await digest(j.key),id,side,j.wrapped,j.target,now).run()
   }
   return response({ok:true})
 }
 if(op==='suggest'){
   if(side!=='a'||!box(data,48000))return fail()
   const saved=await db.prepare('UPDATE rooms SET proposal=?'+where+' AND aok AND bok AND a IS NOT NULL AND b IS NOT NULL AND proposal IS NULL RETURNING id').bind(data,id,hash,now).first()
   return saved?response({ok:true}):fail(409)
 }
 if(op==='accept'){
   const saved=await db.prepare('UPDATE rooms SET '+side+'accept=1'+where+' AND aok AND bok AND proposal IS NOT NULL RETURNING aaccept,baccept').bind(id,hash,now).first()
   return saved?response(saved):fail(409)
 }
 const fields='code,expires,aok,bok,aaccept,baccept,'+(j.planning===true?'CASE WHEN aok AND bok THEN proposal END AS proposal,':'')+'CASE WHEN aok AND bok THEN '+other+' END AS peer,'+other+'time AS updated'
 let row:any
 if(op==='read') row=await db.prepare('SELECT '+fields+' FROM rooms'+where).bind(id,hash,now).first()
 else if(op==='agree'){
   if(typeof j.code!=='string'||!/^\d{6}$/.test(j.code))return fail()
   row=await db.prepare('UPDATE rooms SET '+side+'ok=1'+where+' AND code=? AND guest IS NOT NULL RETURNING '+fields).bind(id,hash,now,j.code).first()
 }else if(op==='send'){
   if(!box(data,48000))return fail()
   row=await db.prepare('UPDATE rooms SET '+side+'=?,'+side+'time=?'+where+' AND aok=1 AND bok=1 RETURNING '+fields).bind(data,now,id,hash,now).first()
 }else return fail()
 if(!row)return fail(410)
 const feeds=row.aok&&row.bok?(await db.prepare('SELECT side,wrapped,latest,stamp FROM feeds WHERE room=?').bind(id).all()).results:[]
 return response({...row,feeds,age:row.updated===null?null:Math.max(0,now-row.updated)})
}
export async function POST(req:Request){
 if(req.headers.get('sec-fetch-site')==='cross-site'||req.headers.get('content-type')!=='application/json')return fail(403)
 try{
   return await action(await readObject(req,53000),req)
 } catch(e) {return fail(e instanceof InputError?e.status:502)}
}
