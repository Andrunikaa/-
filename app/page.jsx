"use client"
import {useEffect,useRef,useState} from 'react'
import {ShieldCheck,Search,Copy,Check,MapPin,LocateFixed,Link2,Flag,LockKeyhole,Footprints,Smartphone,X,Share2,UsersRound,Radio,ChevronDown,Square,Clock3,Navigation,Eye,MapPinned,CircleDot} from 'lucide-react'
import CityMap from './map'
import {gapText} from './middle'
import {controller,lengthText,minutes} from './walk'
const store='https://apps.apple.com/ru/app/overland-gps-tracker/id1292426766'
function CopyButton({value,label='Скопировать ссылку'}){
 const [status,set]=useState('')
 return <button className="primary" onClick={async()=>{try{await navigator.clipboard.writeText(value);set('Скопировано');setTimeout(()=>set(''),2200)}catch{window.prompt('Скопируйте вручную',value)}}}>{status?<Check/>:<Copy/>}{status||label}</button>
}
function Field({s,c,id}){
 const start=id==='start',value=s[id+'Text']||'',chosen=s[id]
 return <div className="field">
  <div className="row"><label htmlFor={id}>{start?'Откуда вы идёте':'Где встречаетесь'}</label><button className="text" onClick={()=>{c.update({picking:!s.picking||s.field!==id,field:id,results:null});window.scrollTo({top:0,behavior:'smooth'})}}><MapPin/>{s.picking&&s.field===id?'Отмена':'На карте'}</button></div>
  <form className={'input '+(chosen?'chosen':'')+' '+id} onSubmit={e=>{e.preventDefault();c.search(id)}}>
   {start?<CircleDot/>:<Flag/>}
   <input disabled={s.busy} autoComplete="off" maxLength="130" id={id} placeholder={start?'Ваш адрес':'Адрес или название места'} onFocus={()=>c.update({field:id,results:s.field===id?s.results:null,picking:false})} value={value} onChange={e=>c.edit(id,e.target.value)}/>
   {chosen?<button type="button" aria-label="Очистить" onClick={()=>c.edit(id,'')}><X/></button>:<button aria-label="Найти адрес" disabled={s.searching} type="submit"><Search/></button>}
  </form>
  {s.field===id&&s.searching&&<p>Ищем в Москве…</p>}
  {s.field===id&&s.results?.length>0&&<div className="results">{s.results.map((v,i)=><button key={i} onClick={()=>c.choose(id,v)}><MapPin/>{v.name}</button>)}<button onClick={()=>c.update({results:null})}>Закрыть</button></div>}
  {start&&<button className="text locate" disabled={s.locating} onClick={c.locate}><LocateFixed/>{s.locating?'Определяем позицию…':'Моё местоположение'}</button>}
 </div>
}
function Time({name,data,now,other=false}){
 const age=Math.max(0,Math.floor((now-data?.fix)/1000))
 const stale=age>60
 const r=data?.route
 const stamp=!data?'Ждём данные':data?.fix?(stale?'Устарело · ':'')+(age<10?'только что':age<60?age+' с назад':Math.floor(age/60)+' мин назад')+(data.bg?' · Фон':' · GPS'):data?.live?'Ищем GPS':'Выбранный старт'
 return <div className={'time '+(other?'other':'')}><div><span className="dot"/>{name}<strong>{minutes(r)}</strong></div><small>{stamp}{r&&' · '+lengthText(r.meters)}</small></div>
}
function SetupGuide(){
 return <ol className="setupSteps">
  <li>На <b>обоих iPhone</b> установите <a href={store} target="_blank" rel="noreferrer">Overland</a>. Разрешите геопозицию <b>«Всегда»</b>, точную позицию и мобильный интернет.</li>
  <li>Один создаёт встречу в Safari и отправляет ссылку второму. Каждый указывает свой старт. Сверьте код, дайте согласие. В режиме «Посередине» оба примите точку.</li>
  <li>Каждый на своём телефоне откройте <b>«Фоновый GPS на iPhone»</b>, нажмите <b>«Подготовить подключение»</b>, затем <b>«Настроить Overland»</b>.</li>
  <li>В Overland выберите <b>Standard</b> и <b>Only Latest</b> в активном профиле Settings. Выключите <b>Send only on Wi-Fi</b>. На экране Tracker поставьте интервал <b>15 секунд</b>, включите <b>Tracking Enabled</b> в Settings.</li>
  <li>Нажмите <b>Send Now</b>. Вернитесь в Safari и дождитесь свежей отметки <b>«Фон» у обоих</b>. Теперь блокируйте экран. Overland не выгружайте, вкладку сохраните. Для просмотра времени откройте её снова.</li>
  <li>После встречи нажмите <b>«Остановить встречу»</b>. Каждый выключите <b>Tracking Enabled</b> в Overland и удалите Server URL и Access Token.</li>
 </ol>
}
function Modal({s,c}){
 const ref=useRef(),terms=s.dialog==='terms',bg=s.dialog==='phone'
 const close=()=>c.update({dialog:null})
 useEffect(()=>{ref.current.showModal()},[])
 return <dialog ref={ref} onCancel={close}>
  <div className="row"><h2>{bg?'Настройка двух iPhone':terms?'Перед отправкой':'Конфиденциальность'}</h2><button className="close" aria-label="Закрыть" onClick={close}><X/></button></div>
  {bg?<>
   <p className="note">Повторите настройку на каждом телефоне. Подключение из шага 3 доступно после подтверждения встречи.</p>
   <SetupGuide/>
   <p className="note">iOS может задерживать GPS. Сайт не выключает отслеживание в Overland. Встреча закроется через два часа.</p>
   {s.phase==='active'&&<>
    {!s.bgLink?<button className="primary" disabled={s.busy} onClick={c.background}>Подготовить подключение</button>:<a className="primary" href={s.bgLink}><Smartphone/>Настроить Overland</a>}
    {s.warning&&<p className="warning">{s.warning}</p>}
   </>}
   <details className="setupDetails"><summary>Данные и ручная настройка</summary>
    <p>Overland отправляет координаты и служебные данные серверу встречи по HTTPS. Он рассчитывает путь и сохраняет последнюю позицию в зашифрованном виде. Подключение заменяет сервер в Overland. Используйте приложение без очереди старых записей, личный токен никому не передавайте.</p>
    {s.phase==='active'&&s.bgLink&&<><p>В Settings укажите Server URL и свой Access Token.</p><CopyButton value={location.origin+'/api/gps'} label="Адрес сервера"/><CopyButton value={s.bgLink.split('token=')[1]} label="Личный токен"/></>}
    <a href="https://overland.p3k.app/settings" target="_blank" rel="noreferrer">Настройки Overland</a>
   </details>
   <button className="secondary" onClick={close}>Понятно</button></>:<>
   <p>Браузер отправляет текст поиска напрямую в Photon. Сервис видит ваш IP. Сервер встречи передаёт координаты начала и конца пути в <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">OSRM / FOSSGIS</a>. Сервис сохраняет запросы в журнале. OpenStreetMap видит область карты и IP.</p>
   <p>Если вы выбрали место вручную, оно видно по приглашению. При автоматическом подборе оба старта используются для построения пути между ними после согласия обоих. Старт, маршрут, время и GPS станут общими только после согласия обоих. Сверьте код по звонку. Если не хотите раскрывать домашний адрес, выберите ориентир поблизости.</p>
   <p>Приглашение одноразовое. Доступ закроется через два часа или при остановке. Сервер хранит последнюю позицию в зашифрованном виде. Участник может сделать снимок экрана.</p>
   {terms?<><button className="primary" onClick={c.accept}>Продолжить</button><button className="secondary" onClick={close}>Отмена</button></>:<button className="primary" onClick={close}>Понятно</button>}
  </>}
 </dialog>
}
export default function Home(){
 const [s,set]=useState({phase:'form',field:'start',auto:true}),actions=useRef(null)
 useEffect(()=>{actions.current=controller(set);return ()=>actions.current.dispose()},[])
 const c=actions.current||{},planning=s.phase==='plan',form=s.phase==='form',pair=s.phase==='pair',active=s.phase==='active',guest=s.side==='b',waiting=s.phase==='wait'
 const info=()=>c.update({dialog:'privacy'}),phone=()=>c.update({dialog:'phone'})
 const formFields=form||pair&&guest&&!s.agreed
 const heading={plan:s.finish?'Как вам это место?':'Ищем середину',form:'Новая встреча',invite:'Вас пригласили',pair:s.agreed?'Ждём подтверждения':'Сверьте код',wait:'Пригласите друга',active:'Вы в пути',end:'Встреча закрыта'}
 const lines={plan:s.finish?'Посмотрите оба пути и убедитесь, что здесь удобно и безопасно встретиться.':s.progress,form:s.auto?'Укажите свой старт. Когда друг добавит свой, подберём место, до которого вам идти примерно поровну.':'Укажите свой старт и общую точку встречи. Друг добавит свой адрес по ссылке.',invite:'Откройте одноразовое приглашение, чтобы выбрать свой старт. Ваша позиция пока скрыта.',wait:s.auto?'Отправьте ссылку в личном чате. Подбор начнётся после согласия обоих. Ваш старт пока скрыт.':'Отправьте одноразовую ссылку в личном чате. По ней видно место встречи.',pair:s.agreed?'Ваш маршрут ещё скрыт. Оставьте вкладку открытой.':'Сравните цифры по звонку. Если они отличаются, завершите встречу.',end:s.message}
 return <main>
  <header><div className="brand"><img width="39" height="39" src="/favicon.svg" alt=""/>Навстречу</div><button className="safe" onClick={info}><ShieldCheck/>Безопасность</button></header>
  <CityMap s={s} c={c}/>
  <aside>
   <div className="content">
    <div className="eyebrow"><Footprints/> Пешком <i/> Москва</div>
    <h1>{heading[s.phase]}</h1>
    {form&&<div className="modes" role="group" aria-label="Как выбрать место встречи">
     <button aria-pressed={s.auto} disabled={s.busy} onClick={()=>c.mode(true)}><UsersRound/>Посередине</button>
     <button aria-pressed={!s.auto} disabled={s.busy} onClick={()=>c.mode(false)}><Flag/>Указать место</button>
    </div>}
    {lines[s.phase]&&<p className="lead">{lines[s.phase]}</p>}
    <button className="setupHelp" onClick={phone}><Smartphone/>Как настроить два iPhone · 6 шагов</button>
    {s.phase==='invite'&&<button className="primary" disabled={s.busy} onClick={c.join}><UsersRound/>Присоединиться</button>}
    {s.phase==='end'&&<>{s.bgLink&&<p className="warning">Выключите Tracking в Overland и удалите адрес сервера и токен.</p>}<a className="primary" href="/">Новая встреча</a></>}
    {waiting&&<><CopyButton value={s.link}/>{typeof navigator!=='undefined'&&navigator.share&&<button className="secondary" onClick={()=>navigator.share({url:s.link}).catch(()=>{})}><Share2/>Поделиться</button>}<p className="note">Не закрывайте вкладку. Ждём второго участника…</p></>}
    {pair&&<div className="code">{s.code.slice(0,3)} {s.code.slice(3)}</div>}
    {pair&&s.auto&&<p className="autoNote"><UsersRound/>Подберём место примерно на полпути</p>}
    {!form&&s.finish&&(s.finish.auto?<button className="target spot" onClick={()=>{c.update({zoomSpot:(s.zoomSpot||0)+1});window.scrollTo({top:0,behavior:'smooth'})}}><Flag/><span>{s.finish.name}<small>{s.finish.p.map(v=>v.toFixed(5)).join(', ')} · Приблизить</small></span><Search/></button>:<div className="target"><Flag/><span>{s.finish.name}</span></div>)}
    {formFields&&<div className="fields"><Field s={s} c={c} id="start"/>{form&&!s.auto&&<Field s={s} c={c} id="finish"/>}</div>}
    <div aria-live="polite">
     {s.warning&&<div className="warning">{s.warning}</div>}
     {s.offline&&<div className="warning">Нет связи. Показаны последние данные. Пробуем снова…</div>}
     {s.loading&&<p>Строим пеший маршрут…</p>}
     {!s.loading&&!s.route&&s.start&&s.finish&&!s.bgLink&&<button className="secondary" onClick={c.route}>Повторить расчёт</button>}
    </div>
    {(s.route||active)&&<div className="times"><Time name="Вы" data={s} now={s.now}/>{(active||planning)&&<Time name="Друг" other data={s.peer} now={s.now}/>}</div>}
    {form&&<><button className="primary" disabled={s.busy||s.loading} onClick={()=>{if(s.route||s.auto&&s.start)return c.create();const f=s.start?'finish':'start';if(!s[f]&&s[f+'Text'])c.search(f);else if(s.start&&s.finish)c.route();else{document.getElementById(f).focus();c.update({warning:'Введите адрес или нажмите на карту.'})}}}><Link2/>{s.busy?'Готовим ссылку…':s.auto?'Пригласить друга':'Создать встречу'}</button>
     <div className="hint"><LockKeyhole/><div>Оба маршрута и позиции видны только после взаимного согласия.</div></div></>}
    {pair&&!s.agreed&&<>
     <label className="agree"><input type="checkbox" checked={!!s.checked} onChange={e=>c.update({checked:e.target.checked})}/>Код совпадает. Разрешаю показать другому участнику мой старт, маршрут и время в пути.</label>
     {s.auto?<button className="primary" disabled={!s.checked||!s.start||s.busy} onClick={()=>c.agree(false)}><MapPinned/>Согласиться и найти место</button>:<>
     <button className="primary" disabled={!s.checked||!s.route||s.busy} onClick={()=>c.agree(true)}><Radio/>Согласиться и включить GPS</button>
     <button className="secondary" disabled={!s.checked||!s.route||s.busy} onClick={()=>c.agree(false)}>Только выбранный старт</button></>}
    </>}
    {planning&&s.retry&&<button className="secondary" onClick={c.calculate}>Повторить подбор</button>}
    {planning&&s.finish&&s.peer?.route&&<>
     <div className="balance"><Clock3/><span>Разница во времени — <b>{gapText(Math.abs(s.route.seconds-s.peer.route.seconds))}</b></span></div>
     {s.confirmed?<p className="summary">Вы приняли точку. Ждём ответа друга.</p>:<button className="primary" disabled={s.busy} onClick={c.confirm}><Check/>Встретиться здесь</button>}
     <p className="note">После подтверждения обоих можно включить GPS. Место останется прежним до конца встречи.</p>
    </>}
    {active&&<>
     {s.peer?.route&&s.route&&!(s.fix&&s.now-s.fix>60000)&&!(s.peer.fix&&s.now-s.peer.fix>60000)&&<p className="summary">Вместе у цели примерно через <b>{Math.max(1,Math.ceil(Math.max(s.route.seconds,s.peer.route.seconds)/60))} мин</b></p>}
     {!s.live&&!s.bgLink&&<button className="secondary" onClick={c.gps}><LocateFixed/>Включить GPS в браузере</button>}
     <button className="primary" onClick={phone}><Smartphone/>{s.bgLink?s.bg?'Фоновый GPS подключён':'Ждём Overland · Настройки':'Фоновый GPS на iPhone'}</button>
     <p className="note">{s.bgLink?'После встречи выключите Tracking в Overland.':'При блокировке экрана Safari приостанавливает GPS. Для фона подключите Overland.'}</p>
    </>}
    {(active||waiting||pair||planning)&&<><button className="stop" onClick={()=>c.end('Встреча завершена для обоих участников.')}><Square/>Остановить встречу</button><p className="note center">Осталось {Math.max(0,Math.ceil((s.expires-s.now)/60000))} мин до закрытия</p></>}
   </div>
   {form&&<footer><button onClick={phone}><Smartphone/>Как идти с выключенным экраном?<ChevronDown/></button></footer>}
  </aside>
  {s.dialog&&<Modal s={s} c={c}/>}
 </main>
}