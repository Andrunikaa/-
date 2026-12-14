"use client"
import {useEffect,useRef,useState} from 'react'
import {Plus,Minus,Maximize,MapPin,Eye,Check,Navigation,Footprints} from 'lucide-react'
import {minutes} from './walk'
let leaflet
function load(){
 return leaflet??=new Promise((resolve,reject)=>{
  const js=document.createElement('script')
  js.src='/leaflet.js';js.onload=()=>resolve(window.L);js.onerror=reject;document.head.appendChild(js)
 })
}
function text(t){const el=document.createElement('span');el.textContent=t;return el.innerHTML}
const person='<svg width="20" height="20" viewBox="0 0 24 24" fill="white"><circle cx="12" cy="7" r="4"/><path d="M4 20a8 7 0 0116 0Z"/></svg>'
const flag='<svg width="24" height="24" viewBox="0 0 24 24" fill="white"><path d="M5 3q3-2 7 0t7 0v11q-3 2-7 0t-6 0v7H4V3z"/></svg>'
export default function CityMap({s,c}){
 const ref=useRef(),obj=useRef(),latest=useRef(),[ready,readySet]=useState(false),[demo,demoSet]=useState(),[balanced,setBalanced]=useState(),[failed,fail]=useState(false)
 latest.current={s,c}
 const example=s.phase==='form'&&!s.finish&&!s.start&&!s.picking
 useEffect(()=>{
  let dead=false,observer
  fetch('/balanced.json').then(r=>r.json()).then(setBalanced).catch(()=>{})
  fetch('/demo.json').then(r=>r.json()).then(demoSet).catch(()=>{})
  load().then(L=>{
   if(dead)return
   const map=L.map(ref.current,{zoomControl:false,attributionControl:false,zoomSnap:.25,zoomDelta:1,maxZoom:19,minZoom:9,maxBounds:[[54.8,36.3],[56.5,38.8]]}).setView([55.758,37.619],14)
   obj.current={map,L,group:L.layerGroup().addTo(map)}
   const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxNativeZoom:19,maxZoom:19,updateWhenIdle:true}).addTo(map)
   let loaded=false
   tiles.on('tileload',()=>{loaded=true;fail(false)})
   tiles.on('tileerror',()=>{if(!loaded)fail(true)})
   map.on('click',e=>{
    const {s,c}=latest.current
    if(!['form','pair'].includes(s.phase)||s.agreed||s.busy||s.phase==='pair'&&s.side==='a')return
    const p=[e.latlng.lat,e.latlng.lng].map(n=>+n.toFixed(5))
    c.choose(s.field,{p,name:p.join(', ')})
   })
   observer=new ResizeObserver(()=>map.invalidateSize());observer.observe(ref.current)
   readySet(true)
  }).catch(()=>fail(true))
  return ()=>{dead=true;observer?.disconnect();obj.current?.map.remove()}
 },[])
 useEffect(()=>{
  if(!ready||!obj.current)return
  const {map,L,group}=obj.current
  group.clearLayers()
  const finish=example?(s.auto?balanced?.finish:{p:[55.75957,37.61866],name:'Большой театр'}):s.finish
  const exampleRoutes=s.auto?(balanced?[balanced.routes.a,balanced.routes.b]:[]):demo||[]
  const entries=example?exampleRoutes.map(route=>({p:route.line[0],route})):[{p:s.start?.p,route:s.route,fix:s.fix},s.peer]
  const points=[]
  function marker(p,html,z){
   points.push(p)
   L.marker(p,{interactive:false,zIndexOffset:z,icon:L.divIcon({className:'anchor',iconSize:[0,0],html})}).addTo(group)
  }
  entries.forEach((v,i)=>{
   if(!v?.p)return
   const color=i?'#ef662e':'#334fe6'
   const r=v.route,stale=v.fix&&Date.now()-v.fix>60000
   if(r){
    points.push(...r.line)
    L.polyline(r.line,{color:'white',weight:10,opacity:.94,interactive:false}).addTo(group)
    L.polyline(r.line,{color,weight:6,opacity:stale?.55:1,interactive:false}).addTo(group)
   }
   marker(v.p,'<div class="walker" style="--clr:'+color+'">'+person+'<span>'+(i?'Друг':'Вы')+(r?' · '+minutes(r):'')+'</span></div>',10+i)
  })
  if(finish)marker(finish.p,'<div class="destination">'+flag+'<span>'+text(finish.name.split(',')[0].replace(/^улица /i,''))+'</span></div>',7)
  const key=s.fit+'-'+example+'-'+s.auto+'-'+exampleRoutes.length
  if(points.length&&obj.current.key!==key){
   obj.current.key=key
   if(points.length===1)map.setView(points[0],15,{animate:false})
   else {
    let w=map.getSize().x,h=map.getSize().y
    map.fitBounds(points,{paddingTopLeft:[Math.min(89,w*.23),Math.min(116,h*.38)],paddingBottomRight:[Math.min(108,w*.25),Math.min(88,h*.24)],maxZoom:17,animate:false})
   }
  }
  if(s.zoomSpot&&finish&&obj.current.zoomSpot!==s.zoomSpot){
   obj.current.zoomSpot=s.zoomSpot
   map.setView(finish.p,18,{animate:false})
  }
 },[ready,s.fit,s.auto,s.zoomSpot,balanced,demo,s.start,s.finish,s.route,s.peer,example,s.now&&Math.floor(s.now/15000)])
 return <section className={'map '+(s.picking?'picking':'')} aria-label="Пешеходная карта Москвы">
  <div ref={ref} id="city"/>
  <div className="maplabel">{example?<><Eye/>{s.auto?'Пример · поровну':'Пример встречи'}</>:s.picking?<><MapPin/>Нажмите на карту</>:<><Footprints/>Пешком · Москва</>}</div>
  {failed&&<div className="maperror">Не удалось загрузить карту. Проверьте соединение.</div>}
  <div className="controls">
   <button aria-label="Приблизить" onClick={()=>obj.current?.map.zoomIn()}><Plus/></button>
   <button aria-label="Отдалить" onClick={()=>obj.current?.map.zoomOut()}><Minus/></button>
   <button aria-label="Показать весь путь" onClick={()=>c.recenter()}><Maximize/></button>
  </div>
  <div className="credits">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · OSRM / FOSSGIS · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Исправить карту</a></div>
 </section>
}