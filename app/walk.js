import {suggest} from './middle.js'
export const inside=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=55.1&&p[0]<=56.1&&p[1]>=36.8&&p[1]<=38.2
export const distance=(a,b)=>Math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*62600)
export const minutes=r=>!r?'—':r.meters<=25?'На месте':Math.max(1,Math.ceil(r.seconds/60))+' мин'
export const lengthText=n=>n<1000?Math.round(n)+' м':(n/1000).toFixed(1).replace('.',',')+' км'
export function remaining(path,p){
 const {line,meters,seconds}=path
 if(line.length<2)return null
 let min=Infinity,after=0,total=0,k=0
 for(let i=line.length-1;i>0;i--){
  const a=line[i-1],b=line[i],dx=(b[0]-a[0])*111195,dy=(b[1]-a[1])*62600,d=Math.hypot(dx,dy)
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*111195*dx+(p[1]-a[1])*62600*dy)/(d*d||1)))
  const gap=distance(p,[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])])
  if(gap<min){min=gap;after=total+(1-t)*d+gap;k=i}
  total+=d
 }
 if(min>45||!total)return null
 return {line:[p,...line.slice(k)],meters:meters*after/total,seconds:seconds*after/total}
}
export function compact(r){
 if(!r)return null
 const step=Math.ceil(r.line.length/800)
 return {...r,line:r.line.filter((_,i)=>!(i%step)||i===r.line.length-1)}
}
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
const keyFor=hex=>crypto.subtle.importKey('raw',new Uint8Array(hex.match(/../g).map(x=>parseInt(x,16))),'AES-GCM',false,['encrypt','decrypt'])
export async function seal(secret,keyName,value){
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(keyName)},await keyFor(secret),new TextEncoder().encode(JSON.stringify(value)))
 return btoa(String.fromCharCode(...iv,...new Uint8Array(bytes)))
}
export async function openBox(secret,keyName,value){
 const raw=Uint8Array.from(atob(value),x=>x.charCodeAt(0))
 const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12),additionalData:new TextEncoder().encode(keyName)},await keyFor(secret),raw.slice(12))
 return JSON.parse(new TextDecoder().decode(result))
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function api(payload,retry=0){
 const r=await fetch('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(14500)})
 if(r.status===429&&retry){await wait(1500);return api(payload,retry-1)}
 if(!r.ok)throw Object.assign(Error(),{status:r.status})
 return r.json()
}
let lastSearch=0
export async function searchPlaces(query){
 const q=/москв|moscow/i.test(query)?query:'Москва '+query
 if(Date.now()-lastSearch<1200)throw Object.assign(Error(),{status:429})
 lastSearch=Date.now()
 const url='https://photon.komoot.io/api/?bbox=36.8,55.1,38.2,56.1&lat=55.755&lon=37.62&limit=8&q='+encodeURIComponent(q)
 const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(10500)})
 if(!response.ok)throw Object.assign(Error(),{status:response.status})
 const result=await response.json()
 return result.features.map(f=>{
  const p=f.properties
  const label=[p.name,[p.street,p.housenumber].filter(Boolean).join(' '),p.district||p.city].filter(Boolean)
  return {name:[...new Set(label)].join(', ').slice(0,160),p:f.geometry.coordinates.slice().reverse()}
 }).filter((v,i,all)=>inside(v.p)&&v.name&&all.findIndex(w=>w.name===v.name)===i)
}
export function controller(render){
 let s={phase:'form',auto:true,field:'start',start:null,finish:null,fit:0,now:Date.now(),side:'a'}
 let auth,secret,invite,watch,polling=false,dirty=false,revision=0,base,stopped=false,pending,searchRev=0,lastAttempt=0
 const update=patch=>{if(!stopped){Object.assign(s,patch);render({...s})}}
 const recenter=()=>update({fit:s.fit+1})
 const err=e=>e.status===429?'Сервис занят. Повторите через несколько секунд.':'Нет ответа от сервиса. Проверьте интернет и повторите.'
 function ask(fn){
  if(s.accepted)return fn()
  pending=fn;update({dialog:'terms'})
 }
 function accept(){update({dialog:null,accepted:true});let fn=pending;pending=null;fn?.()}
 function mode(auto){
  if(auth||s.busy||auto===s.auto)return
  ++revision;++searchRev;base=null
  update({auto,finish:null,finishText:'',field:auto||!s.start?'start':'finish',picking:false,warning:'',loading:false,searching:false,results:null,route:null,fit:s.fit+1})
 }
 function edit(field,name){
  if(s.busy||auth&&s.side==='a'||s.agreed)return
  if(field==='finish'&&auth)return
  ++revision;++searchRev;base=null
  update({[field]:null,[field+'Text']:name,field,results:null,route:null,warning:'',loading:false,searching:false})
 }
 async function search(field){
  const q=s[field+'Text']?.trim()
  if(!q||q.length<2)return update({warning:'Введите улицу и дом или название места.'})
  const n=++searchRev
  update({searching:true,field,results:null,warning:''})
  try{
   const results=await searchPlaces(q)
   if(n===searchRev&&s.field===field)update({results,warning:results.length?'':'Ничего не нашли. Выберите точку на карте.'})
  }catch(e){if(n===searchRev)update({warning:err(e)+' Можно выбрать точку на карте.'})}
  finally{if(n===searchRev)update({searching:false})}
 }
 function choose(field,v){
  if(!inside(v.p))return update({warning:'Выберите место в Москве или рядом с городом.'})
  if(s.busy||s.agreed||auth&&s.side==='a'||(s.auto||auth)&&field==='finish')return
  edit(field,v.name)
  update({[field]:v,picking:false,field:!s.auto&&field==='start'&&!s.finish?'finish':'start',fit:s.fit+1})
  if(s.start&&s.finish)ask(route)
 }
 async function route(){
  if(!s.start||!s.finish||stopped)return
  const n=++revision,start=s.start.p,finish=s.finish.p
  lastAttempt=Date.now()
  update({loading:true,warning:''})
  try{
   let path=distance(start,finish)<20?{line:[start,finish],meters:0,seconds:0}:await api({op:'route',start,finish},2)
   if(n!==revision||stopped)return
   base=path
   update({route:remaining(path,s.start.p)||path,fit:s.fit+(s.live?0:1)})
   dirty=true
  }catch(e){if(n===revision){base=null;update({route:null,warning:e.status===422?'Нет пешего пути. Выберите точку ближе к улице.':err(e)+' Маршрут пока недоступен.'});dirty=true}}
  finally{if(n===revision)update({loading:false})}
 }
 function gpsError(e){
  const warning=e.code===1?'Геолокация запрещена. Откройте настройки сайта или используйте выбранную точку.':'Не удалось точно определить позицию. Подойдите к окну или выйдите на улицу.'
  if(s.live&&e.code===1){stopGPS();update({live:false});dirty=true}
  update({locating:false,warning})
 }
 function position(pos){
  if(stopped||!s.live||document.hidden)return
  const {latitude,longitude,accuracy}=pos.coords,p=[latitude,longitude]
  if(!inside(p)||accuracy>100){update({warning:inside(p)?'Низкая точность GPS. Ждём более точную позицию.':'GPS вне Москвы. Обновление приостановлено.'});return}
  if(s.fix&&pos.timestamp<=s.fix)return
  const current=base&&remaining(base,p)
  update({start:{name:'Моя позиция',p},fix:pos.timestamp,accuracy:Math.round(accuracy),route:current,warning:'',fit:s.fit+(!s.fix?1:0)})
  dirty=true
  if(!current&&!s.loading&&Date.now()-lastAttempt>12000)route()
 }
 const options={enableHighAccuracy:true,maximumAge:3000,timeout:14000}
 function locate(){
  if(!navigator.geolocation)return gpsError({code:1})
  update({locating:true})
  const n=revision
  navigator.geolocation.getCurrentPosition(pos=>{
   if(stopped)return
   update({locating:false})
   if(n!==revision||s.phase==='active')return
   if(pos.coords.accuracy>100)return gpsError({})
   choose('start',{name:'Моя позиция',p:[pos.coords.latitude,pos.coords.longitude]})
  },gpsError,options)
 }
 function stopGPS(){if(watch!=null)navigator.geolocation.clearWatch(watch);watch=null}
 function gps(){
  if(!navigator.geolocation)return gpsError({code:1})
  stopGPS();update({live:true,warning:'',fix:null})
  watch=navigator.geolocation.watchPosition(position,gpsError,options)
 }
 async function create(){
  if(s.busy||!s.start||!s.auto&&(!s.route||!s.finish))return
  const dest=s.finish
  update({busy:true,warning:''})
  try{
   const id=random(),token=random()
   secret=random();invite=random()
   const data=await seal(secret,id+'dest',s.auto?{auto:true}:dest)
   const {expires}=await api({op:'create',id,token,invite,data},1)
   auth={id,token,side:'a'}
   update({busy:false,phase:'wait',expires,link:location.origin+'/#meet='+id+'.'+invite+'.'+secret,results:null,finish:dest})
  }catch(e){update({busy:false,warning:err(e)})}
 }
 async function join(){
  if(s.busy)return
  update({busy:true,warning:''})
  try{
   const id=s.invitation,token=random()
   const {dest,expires,code}=await api({op:'join',id,token,invite})
   auth={id,token,side:'b'}
   const requested=await openBox(secret,id+'dest',dest)
   const auto=requested.auto===true,finish=auto?null:requested
   if(!auto&&(!inside(finish.p)||typeof finish.name!=='string'))throw Error()
   update({phase:'pair',auto,side:'b',code,expires,finish,finishText:finish?.name,busy:false,fit:s.fit+1})
  }catch(e){if(auth||e.status===410)end('Ссылка использована, повреждена или устарела. Попросите новое приглашение.');else update({busy:false,warning:err(e)})}
 }
 async function agree(live){
  if(s.busy||!s.start||!s.auto&&!s.route||!s.checked)return
  update({busy:true,warning:'',wantGPS:live})
  try{
   const r=await api({...auth,op:'agree',code:s.code})
   if(stopped)return
   update({agreed:true,busy:false})
   apply(r)
  }catch(e){if(e.status===410)end();else update({busy:false,warning:err(e)})}
 }
 async function background(){
  if(s.busy||!auth)return
  update({busy:true,warning:''})
  try{
   const token=random(),prefix=auth.id+auth.side
   const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('gps:'+token))),n=>n.toString(16).padStart(2,'0')).join('')
   const target=await seal(key,prefix+'target',s.finish.p)
   const wrapped=await seal(secret,prefix+'wrap',key)
   await api({...auth,op:'background',key:token,wrapped,target})
   if(stopped)return
   const bgLink='overland://setup?url='+encodeURIComponent(location.origin+'/api/gps')+'&token='+token
   stopGPS()
   update({bgLink,live:false,fix:null,busy:false})
   try{sessionStorage.setItem('nav.session',JSON.stringify({auth,secret,expires:s.expires,finish:s.finish,start:s.start,bgLink}))}catch{}
  }catch(e){update({busy:false,warning:err(e)})}
 }
 let calculating=false
 async function calculate(){
  if(stopped||calculating||s.phase!=='plan'||s.side!=='a'||!s.peer||s.finish)return
  calculating=true
  update({warning:'',retry:false})
  try{
   const request=async(start,finish,timed)=>{
    if(stopped||s.phase!=='plan')throw Error()
    return api({op:'route',start,finish,timed},3)
   }
   const result=await suggest(s.start.p,s.peer.p,request,progress=>update({progress}))
   if(stopped)return
   if(!inside(result.finish.p)||Object.values(result.routes).some(r=>!r.line.every(inside)||distance(r.line.at(-1),result.finish.p)>30))throw Object.assign(Error(),{status:422})
   const data=await seal(secret,auth.id+'proposal',result)
   if(stopped)return
   await api({...auth,op:'suggest',data})
   showProposal(result)
  }catch(e){
   if(!stopped&&!s.finish)update({retry:true,warning:e.status===422?'Не удалось подобрать общую точку на пешеходных дорожках. Попробуйте старты ближе к улице.':err(e),progress:''})
  }finally{calculating=false}
 }
 function showProposal(plan){
  if(stopped||s.phase!=='plan'||s.finish)return
  const {finish,routes}=plan
  if(!inside(finish.p)||typeof finish.name!=='string'||[routes.a,routes.b].some(r=>!r.line?.length||!r.line.every(inside)||!Number.isFinite(r.seconds)||!Number.isFinite(r.meters)))throw Error()
  base=routes[s.side]
  const other=routes[s.side==='a'?'b':'a']
  update({finish,route:base,peer:{p:s.peer?.p||other.line[0],route:other},fit:s.fit+1,progress:'',warning:'',retry:false})
 }
 function startWalk(){
  if(stopped||s.phase==='active')return
  update({phase:'active',fit:s.fit+1,busy:false,warning:''})
  dirty=true
  if(s.wantGPS)gps()
 }
 async function confirm(){
  if(s.busy||!s.finish||s.phase!=='plan')return
  update({busy:true,warning:''})
  try{
   const r=await api({...auth,op:'accept'})
   if(stopped)return
   update({confirmed:true,busy:false})
   if(r.aaccept&&r.baccept)startWalk()
  }catch(e){update({busy:false,warning:err(e)})}
 }
 function apply(r){
  if(stopped)return
  if(r.code&&s.phase==='wait')update({phase:'pair',link:null,code:r.code})
  if(s.agreed&&r.aok&&r.bok&&s.phase==='pair'){
   if(!s.auto)return startWalk()
   dirty=true
   update({phase:'plan',progress:'Ждём обе стартовые точки…',warning:'',picking:false})
  }
 }
 async function poll(){
  if(!auth||polling||stopped||document.hidden)return
  polling=true
  let send=(s.phase==='active'||s.phase==='plan')&&dirty
  try{
   let payload={...auth,op:'read'}
   if(send){
    dirty=false
    const data=await seal(secret,auth.id+auth.side,{p:s.start.p,route:compact(s.route),fix:s.live?s.fix:null,live:!!s.live,accuracy:s.accuracy})
    if(stopped)return
    payload={...auth,op:'send',data}
   }
   const r=await api({...payload,planning:s.phase==='plan'&&!s.finish})
   if(stopped)return
   apply(r)
   update({offline:false,lastSync:Date.now()})
   if(s.phase==='plan'){
    if(r.peer&&!s.peer){
     const peer=await openBox(secret,auth.id+(auth.side==='a'?'b':'a'),r.peer)
     if(!inside(peer.p)||stopped)throw Error()
     update({peer:{p:peer.p},peerTime:r.updated,fit:s.fit+1,progress:'Подбираем точку по времени ходьбы…'})
    }
    if(!s.finish&&r.proposal)showProposal(await openBox(secret,auth.id+'proposal',r.proposal))
    if(!s.finish&&s.peer&&s.side==='a'&&!dirty&&!s.retry)void calculate()
    if(s.finish&&r.aaccept&&r.baccept)startWalk()
    return
   }
   if(r.feeds&&s.phase==='active'){
    for(const f of r.feeds){
     const mine=f.side===s.side
     if(!f.latest||f.stamp<=(mine?s.fix:s.peer?.fix))continue
     const prefix=auth.id+f.side
     const key=await openBox(secret,prefix+'wrap',f.wrapped)
     const point=await openBox(key,prefix+'gps',f.latest)
     if(!inside(point.p)||stopped)continue
     if(mine)update({start:{p:point.p,name:'Моя позиция'},route:point.route,fix:point.fix,accuracy:point.accuracy,bg:true,fit:s.fit+(!s.fix?1:0)})
     else update({peer:point,fit:s.fit+(!s.peer?.bg?1:0)})
    }
   }
   if(!s.peer?.bg&&r.peer&&s.phase==='active'&&r.updated!==s.peerTime){
    const peer=await openBox(secret,auth.id+(auth.side==='a'?'b':'a'),r.peer)
    if(!inside(peer.p)||peer.route&&(!Array.isArray(peer.route.line)||!peer.route.line.every(inside)||!Number.isFinite(peer.route.seconds)||!Number.isFinite(peer.route.meters)))throw Error()
    update({peer,peerTime:r.updated,fit:s.fit+(!s.peer?1:0)})
   }
  }catch(e){
   if(send)dirty=true
   if(e.status===410)end('Встреча завершена или время вышло.')
   else update({offline:true})
  }finally{polling=false}
 }
 function end(message='Обмен остановлен.'){
  if(stopped)return
  try{sessionStorage.removeItem('nav.session')}catch{}
  stopGPS();clearInterval(timer);clearInterval(clock);stopped=true
  render({phase:'end',message,bgLink:!!s.bgLink,fit:0})
  if(auth){
   const body=JSON.stringify({...auth,op:'end'})
   fetch('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:true}).then(r=>{if(!r.ok)throw Error()}).catch(()=>render({phase:'end',message:'GPS остановлен. Сервер не подтвердил удаление. Доступ закроется по истечении двух часов с начала встречи.'}))
  }
  auth=null;secret=null;invite=null;s={};base=null;pending=null
 }
 const timer=setInterval(poll,3500)
 const clock=setInterval(()=>{
  if(s.expires&&s.expires<=Date.now())return end('Два часа истекли. Встреча завершена.')
  if(s.phase==='active'||s.expires)update({now:Date.now()})
  if(s.live&&s.fix&&!document.hidden&&!s.loading&&!s.route&&Date.now()-lastAttempt>25000&&Date.now()-s.fix<60000)route()
  if(s.live&&!document.hidden&&Date.now()-(s.fix||0)>20000&&Date.now()-(s.recheck||0)>20000){
   s.recheck=Date.now();navigator.geolocation.getCurrentPosition(position,gpsError,options)
  }
 },1000)
 const visible=()=>{if(!document.hidden){poll();if(s.live)navigator.geolocation.getCurrentPosition(position,gpsError,options)}}
 const leaving=()=>{if(auth&&!s.bgLink)end()}
 document.addEventListener('visibilitychange',visible)
 window.addEventListener('pagehide',leaving)
 let saved
 try{saved=JSON.parse(sessionStorage.getItem('nav.session'))}catch{}
 if(saved&&saved.expires>Date.now()&&saved.bgLink&&!location.hash){
   auth=saved.auth;secret=saved.secret
   update({side:auth.side,phase:'active',agreed:true,expires:saved.expires,bgLink:saved.bgLink,finish:saved.finish,start:saved.start,fit:1})
   poll()
 }else if(location.hash.startsWith('#meet=')){
  const parts=location.hash.slice(6).split('.')
  if(parts.length===3&&parts.every(x=>/^[a-f0-9]{64}$/.test(x))){
   invite=parts[1];secret=parts[2];update({phase:'invite',invitation:parts[0],side:'b'})
  }else update({phase:'end',message:'Приглашение повреждено.'})
 }else update({})
 return {update,mode,calculate,confirm,background,edit,search:f=>ask(()=>search(f)),choose,route:()=>ask(route),locate:()=>ask(locate),create:()=>ask(create),join:()=>{history.replaceState(null,'','/');join()},agree:live=>ask(()=>agree(live)),accept,recenter,gps,end,dispose:()=>{clearInterval(timer);clearInterval(clock);stopGPS();stopped=true;document.removeEventListener('visibilitychange',visible);window.removeEventListener('pagehide',leaving)}}
}