import assert from 'node:assert/strict'
import {controller} from './app/walk.js'
import {pointAtTime,timeGap,suggest} from './app/middle.js'
import {setTimeout as wait} from 'node:timers/promises'

assert.deepEqual(pointAtTime([[55,37],[55,38],[55,39]],[20,80],50),[55,38.375])
assert.deepEqual(pointAtTime([[55,37],[55,37]],[0],0),[55,37])
const test=await suggest([55,37],[55,38],async (a,b,timed)=>timed?{line:[a,b],durations:[600]}:{line:[a,b],seconds:Math.abs(b[1]-a[1])*600+(a[1]===37?90:0),meters:100})
assert.ok(timeGap(test.routes)<0.001)
const origin=process.argv[2]||'http://127.0.0.1:8791'
const nativeFetch=globalThis.fetch
globalThis.fetch=(path,options)=>nativeFetch(new URL(path,origin),options)
globalThis.location={origin,hash:''}
globalThis.document=globalThis.window={addEventListener(){},removeEventListener(){},hidden:false}
globalThis.history={replaceState(){}}
let a,b,guest
const host=controller(value=>{a=value})
async function until(test,label){
 const start=Date.now()
 while(!test()){
  if(a.warning||b?.warning||Date.now()-start>45000)throw Error([label,a.phase,b?.phase,a.warning,b?.warning,a.progress,b?.progress].join(' '))
  await wait(200)
 }
}
try{
 host.mode(false)
 assert.equal(a.auto,false)
 host.mode(true)
 host.choose('start',{name:'Пушкинская',p:[55.7651,37.60694]})
 host.create()
 assert.equal(a.dialog,'terms')
 await host.accept()
 await until(()=>a.link,'invite')
 location.hash=new URL(a.link).hash
 guest=controller(value=>{b=value})
 guest.join()
 await until(()=>a.code&&b.code,'join')
 assert.equal(a.code,b.code)
 assert.equal(b.finish,null)
 assert.ok(b.auto&&!b.peer&&!a.peer)
 guest.choose('start',{name:'Лубянка',p:[55.75935,37.63871]})
 host.update({checked:true})
 await host.agree(false)
 assert.equal(a.phase,'pair')
 assert.ok(!a.finish&&!b.finish&&!a.peer&&!b.peer)
 guest.update({checked:true})
 guest.agree(false)
 assert.equal(b.dialog,'terms')
 await guest.accept()
 await until(()=>a.finish&&b.finish,'suggestion')
 assert.deepEqual(a.finish,b.finish)
 assert.equal(a.phase,'plan')
 assert.equal(b.phase,'plan')
 assert.deepEqual(a.route,b.peer.route)
 assert.deepEqual(b.route,a.peer.route)
 const difference=Math.abs(a.route.seconds-b.route.seconds)
 console.log(a.finish.name,a.route.seconds,b.route.seconds,'gap',difference.toFixed(1))
 assert.ok(difference<=60)
 await guest.confirm()
 assert.equal(b.phase,'plan')
 assert.equal(a.phase,'plan')
 await host.confirm()
 await until(()=>a.phase==='active'&&b.phase==='active','confirmation')
 assert.deepEqual(a.finish,b.finish)
 assert.ok(!a.live&&!b.live)
 host.end()
 await until(()=>b.phase==='end','stop')
 console.log('Both clients received and approved the same point. Stop OK.')
}finally{host.end();guest?.end()}