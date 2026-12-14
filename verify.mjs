import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {seal,openBox,remaining,searchPlaces} from './app/walk.js'
const origin=process.argv[2]||'http://127.0.0.1:8791'
const random=()=>randomBytes(32).toString('hex')
const id=random(),invite=random(),secret=random()
const a={id,side:'a',token:random()},b={id,side:'b',token:random()}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function sync(op,auth={},payload={},status=200){
 const r=await fetch(origin+'/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,...auth,...payload})})
 assert.equal(r.status,status,op+' received '+r.status+' expected '+status)
 return r.json()
}
const finish=[55.75957,37.61866],start=[55.7651,37.60694]
const data=await seal(secret,id+'dest',{name:'Большой театр',p:finish})
const found=await searchPlaces('Большой театр')
assert.ok(found.length)
console.log('Search OK')
await sync('create',a,{invite,data})
try{
 await sync('read',{...a,token:random()},{},410)
 const {code,dest}=await sync('join',b,{invite})
 assert.deepEqual((await openBox(secret,id+'dest',dest)).p,finish)
 await sync('join',{...b,token:random()},{invite},410)
 await sync('agree',a,{code})
 await sync('send',a,{data},410)
 assert.equal((await sync('read',b)).peer,null)
 await sync('agree',b,{code})
 console.log('Single invite, participant check and consent OK')
 let path=await sync('route',{},{start,finish})
 assert(path.meters>900&&path.seconds>500)
 assert(remaining(path,path.line[Math.floor(path.line.length/2)]).meters<path.meters)
 const sent=await seal(secret,id+'a',{p:start,route:path})
 await sync('send',a,{data:sent})
 const peer=(await sync('read',b)).peer
 assert.deepEqual((await openBox(secret,id+'a',peer)).p,start)
 console.log('Encrypted route and walking progress OK')
 for(const user of [a,b]){
  const key=random(),gpskey=createHash('sha256').update('gps:'+key).digest('hex')
  const prefix=id+user.side
  const wrapped=await seal(secret,prefix+'wrap',gpskey)
  const target=await seal(gpskey,prefix+'target',finish)
  await sync('background',user,{key,target,wrapped})
  const gps=async(stamp,token=key)=>fetch(origin+'/api/gps',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({locations:[{type:'Feature',geometry:{type:'Point',coordinates:user===a?[37.60694,55.7651]:[37.63871,55.75935]},properties:{timestamp:new Date(stamp).toISOString(),horizontal_accuracy:17}}]})})
  assert.equal((await gps(Date.now(),random())).status,403)
  assert.equal((await gps(Date.now()-500000)).status,200)
  assert.equal((await sync('read',user)).feeds.find(f=>f.side===user.side).latest,null)
  await wait(1600)
  const delivered=await gps(Date.now())
  assert.equal(delivered.status,200)
  const feed=(await sync('read',user===a?b:a)).feeds.find(f=>f.side===user.side)
  const val=await openBox(await openBox(secret,prefix+'wrap',feed.wrapped),prefix+'gps',feed.latest)
  assert(val.route?.meters>1000)
  console.log('Overland packet',user.side,Math.ceil(val.route.seconds/60),'min')
  if(user===b){
   await sync('end',b)
   assert.equal((await gps(Date.now())).status,403)
   await sync('read',a,{},410)
   console.log('Revocation on both devices OK')
  }
 }
}finally{await sync('end',a)}