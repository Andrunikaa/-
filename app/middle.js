// OSRM coordinates are [lat, lon] after conversion in services.ts.
export function pointAtTime(line,durations,target) {
 if(line.length===1&&target===0)return line[0]
 if(line.length<2||durations.length!==line.length-1||durations.some(x=>!Number.isFinite(x)||x<0))throw Error('Invalid timed path')
 let elapsed=0
 for(let i=0;i<durations.length;i++){
  const dt=durations[i]
  if(dt>0&&elapsed+dt>=target){
   const t=Math.max(0,Math.min(1,(target-elapsed)/dt))
   return line[i].map((x,k)=>+(x+t*(line[i+1][k]-x)).toFixed(6))
  }
  elapsed+=dt
 }
 return line.at(-1)
}
export const timeGap=routes=>Math.abs(routes.a.seconds-routes.b.seconds)
export function gapText(seconds){
 const t=Math.round(seconds)
 return t<60?'меньше минуты':Math.floor(t/60)+' мин'+(t%60?' '+t%60+' с':'')
}
function simplify(r){
 const step=Math.ceil(r.line.length/500)
 return {seconds:r.seconds,meters:r.meters,line:r.line.filter((_,i)=>!(i%step)||i===r.line.length-1)}
}
export async function suggest(a,b,request,progress=()=>{}){
 progress('Ищем пеший путь между стартами…')
 const path=await request(a,b,true)
 const total=path.durations.reduce((sum,d)=>sum+d,0)
 let at=total/2,best
 // Independently verify the approaches. One correction handles asymmetric costs.
 for(let round=0;round<2;round++){
  const p=pointAtTime(path.line,path.durations,at)
  progress(round?'Уточняем точку встречи…':'Проверяем ваш путь до середины…')
  let left,right
  try{
   left=await request(a,p,false)
   progress(round?'Сравниваем варианты…':'Проверяем путь друга…')
   right=await request(b,p,false)
  }catch(error){
   if(best)return best
   throw error
  }
  const routes={a:simplify(left),b:simplify(right)}
  const candidate={finish:{name:left.street||right.street||'Точка на маршруте',p,auto:true},routes}
  if(!best||timeGap(routes)<timeGap(best.routes))best=candidate
  if(timeGap(routes)<=45||total<60)break
  at=Math.min(total*.95,Math.max(total*.05,at+(right.seconds-left.seconds)/2))
 }
 return best
}