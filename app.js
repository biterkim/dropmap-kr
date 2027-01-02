'use strict';
const $ = id=>document.getElementById(id);
const paths = {
  car:'<path d="M3 10 5.5 5.5a2 2 0 0 1 1.8-1h9.4a2 2 0 0 1 1.8 1L21 10M3 10h18l1 2v5H2v-5l1-2Zm1 7v2.5h2.5V17M18 17v2.5h2.5V17M5 13.5h2m10 0h2"/>',
  shuffle:'<path d="M3 5h3c5 0 7 14 12 14h3m-4-4 4 4-4 4M3 19h3c2 0 3-2 4-4m4-6c1.4-2.6 2.5-4 4-4h3m-4-4 4 4-4 4"/>',
  help:'<circle cx="12" cy="12" r="9.6"/><path d="M9.3 9a2.8 2.8 0 1 1 4 2.5c-1 .5-1.3 1.1-1.3 2.2M12 17h.01"/>',
  link:'<path d="M10 13.8a4.8 4.8 0 0 0 7 .1l3-3.1a4.9 4.9 0 0 0-7-7l-1.7 1.7M14 10.2a4.8 4.8 0 0 0-7-.1l-3 3.1a4.9 4.9 0 0 0 7 7l1.7-1.7"/>',
  pen:'<path d="m15 5 4 4M4 16l-1 5 5-1L21 7a1.6 1.6 0 0 0 0-2l-2-2a1.6 1.6 0 0 0-2 0Z"/>',
  hand:'<path d="M7 12V5a1.6 1.6 0 1 1 3.2 0v6-8a1.6 1.6 0 1 1 3.2 0v8-7a1.6 1.6 0 0 1 3.2 0v7-4.3a1.6 1.6 0 0 1 3.2 0v8.8a6.5 6.5 0 0 1-6.5 6.5c-3.3 0-5-1.2-6.8-3.5l-4-5.8a1.7 1.7 0 0 1 2.6-2.2L7 12Z"/>',
  move:'<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  undo:'<path d="M8 4 3 9l5 5M3 9h12a6 6 0 0 1 0 12h-3"/>',
  reset:'<path d="M3 12a9 9 0 1 0 2.4-6.1L3 8m0-6v6h6"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',minus:'<path d="M5 12h14"/>',
  fit:'<path d="M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5"/>',
  pin:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  sort:'<path d="M3 6h18M3 12h12M3 18h6"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  mouse:'<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  fire:'<path fill="currentColor" stroke="none" d="M12 1c.5 5-7 6-7 13.1a7.6 7.6 0 0 0 15.2 0c0-3.9-2.3-6.5-3.4-7.5 0 2.5-1.1 3.6-1.8 3.9 1-4.1-1.2-7.5-3-9.5Zm.5 20c-4 0-4.3-4.7-1-7.5 0 2 1.1 2.7 1.6 3.2.6-.8 1-1.5 1-2.3 2.9 3.6 1.4 6.6-1.6 6.6Z"/>',
  bars:'<path stroke-width="3.6" d="M4 19v-4m7 4V9"/><path opacity=".35" stroke-width="3.6" d="M18 19V4"/>',
  shield:'<path d="m12 2 8 3v6c0 6-8 11-8 11S4 17 4 11V5Z"/><path d="m9 12 2 2 4-5"/>',
  flag:'<path d="M5 22V3M5 4h13l-3.5 4.5L18 13H5"/>',
  target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
  direction:'<path d="m3 11 18-8-8 18-2-8Z"/>'
};
const svg = key=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true">${paths[key]}</svg>`;
const icon = key=>`<i data-icon="${key}">${svg(key)}</i>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=svg(el.dataset.icon));
const {SIZE,KM,MAX_KM,EXAMPLE,clamp,distance,recommend,encode,decode} = Planner;
const canvas = $('canvas'), list = $('list'), terrain = $('terrain');
const historyByMap = {};
const view = {w:0,h:0,side:0,ox:0,oy:0,min:0};
let map, route, example, sorted=[], chosen=null, mode='draw', band=true;
let pending=null, preview=null, hover=null, gesture=null, pinch=null, keyCursor=null;
let toastTimer,paintFrame,team=4,split='all',browsing=false,focusStop=null;
let zone=false,range=MAX_KM;
const carCount=()=>Math.min(team,Number($('carCount').value)||1);
const community={};
function nearbyPlaces(){
  if(!route)return [];
  return filterPlaces(recommend(maps[map].places,route,$('sort').value,extraRows(),range));
}
// GitHub Pages only serves files, so a small Cloudflare Worker stores the public regions.
const placesAPI=(location.hostname==='biterkim.github.io'?'https://dropmap.dropmap-kr.workers.dev':'')+'/api/places';
const vehicleMode=()=>$('carFirst').checked?(['vikendi','deston'].includes(map)&&$('allowChance').checked?'chance':'fixed'):'';
// Driving distance follows roads and bridges, so places cut off by water never match.
const driveLimit=()=>carCount()===1?1200:3000;
const vehiclePool=()=>vehicleMode()?Navigation.vehicles(map,Planner.pickups(vehicleSpawns[map],route,vehicleMode()==='chance',range),driveLimit()):null;
const listing=()=>browsing&&!placing();
const markersFor=plan=>plan.vehicles?[...plan.vehicles,...plan.stops]:plan.stops;
const MAX_ZOOM=12;
const colors=['#65deff','#ffcd4b','#ff8b9d','#7ce2a5'];
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const touches = new Map();
const current = ()=>sorted.find(r=>r.id===chosen);
const activeHistory = ()=>historyByMap[map];
const small = ()=>window.matchMedia('(max-width:860px)').matches;
const fmt = d=>d===0?'0.00':d<.005?'< 0.01':d.toFixed(2);
const screen = p=>({x:view.ox+p.x*view.side/SIZE, y:view.oy+p.y*view.side/SIZE});
const world = p=>({x:clamp((p.x-view.ox)*SIZE/view.side,0,SIZE), y:clamp((p.y-view.oy)*SIZE/view.side,0,SIZE)});
const local = e=>{const rect=canvas.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top}};
const inside = p=>p.x>=view.ox && p.x<=view.ox+view.side && p.y>=view.oy && p.y<=view.oy+view.side;
function notify(s) {
  clearTimeout(toastTimer);
  $('toast').textContent=s;
  $('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,2400);
}
function hint(s='') {
  $('hint').textContent=s;
  $('hint').hidden=!s;
}
function schedulePaint(){
  if(!paintFrame) paintFrame=requestAnimationFrame(()=>{paintFrame=0;paint()});
}
function constrain() {
  const {w,h,side}=view;
  view.ox = side<=w ? (w-side)/2 : clamp(view.ox,w-side,0);
  view.oy = side<=h ? (h-side)/2 : clamp(view.oy,h-side,0);
}
function sizeView(fit=false) {
  focusStop=null;
  const w=canvas.clientWidth,h=canvas.clientHeight,min=Math.min(w,h);
  const side=fit?min:Math.min(Math.max(w,h),min*(w>=h?1.25:1.075));
  Object.assign(view,{w,h,side,min,ox:(w-side)/2,oy:(h-side)/2});
  schedulePaint();
}
function zoomTo(side,anchor={x:view.w/2,y:view.h/2},origin=anchor) {
  const s=clamp(side,view.min,view.min*MAX_ZOOM), ratio=s/view.side;
  view.ox=anchor.x-(origin.x-view.ox)*ratio;
  view.oy=anchor.y-(origin.y-view.oy)*ratio;
  view.side=s;
  constrain();schedulePaint();
}
function reveal(plan,zoom=false) {
  if(!plan)return;
  const coords=markersFor(plan).map(p=>p.point);
  if(zone&&!browsing)for(const t of plan.stops[0].trips||[])coords.push(...t.way);
  for(const s of plan.vehicles||plan.stops)coords.push(...(s.trip?.way||[]));
  if(!zoom)for(const p of plan.landings||plan.stops)if(p.jump)coords.push(p.jump);
  const xs=coords.map(p=>p.x),ys=coords.map(p=>p.y);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const side=Math.min(zoom?(plan.stops.some(s=>s.roofs||s.farm)||plan.vehicle?7600:view.min*4):view.side,(view.w-110)*SIZE/Math.max(1,x1-x0),(view.h-180)*SIZE/Math.max(1,y1-y0));
  if(!zoom && coords.map(screen).every(p=>p.x>50 && p.y>90 && p.x<view.w-55 && p.y<view.h-85))return;
  zoomTo(side,{x:view.w/2,y:view.h/2},screen({x:(x0+x1)/2,y:(y0+y1)/2}));
}
const linePath=pts=>pts.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
// Direction marks at even screen distances along a polyline.
function wayArrows(pts,color,gap=92){
  let out='',left=gap/2,count=0;
  for(let i=1;i<pts.length&&count<40;i++){
    const a=pts[i-1],b=pts[i],len=distance(a,b);
    const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
    while(left<=len&&count<40){
      const t=left/len,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
      if(x>-20&&y>-20&&x<view.w+20&&y<view.h+20){
        const d='M-4 -5 3 0-4 5',at=`transform="translate(${x} ${y}) rotate(${angle})" stroke-linecap="round" stroke-linejoin="round" fill="none"`;
        out+=`<path d="${d}" ${at} stroke="#101620" stroke-width="6"/><path d="${d}" ${at} stroke="${color}" stroke-width="2.6"/>`;
        count++;
      }
      left+=gap;
    }
    left-=len;
  }
  return out;
}
function routeView(line, active, draft) {
  const [a,b] = line.map(screen), len=distance(a,b), angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
  const radius=view.side*range/KM;
  const flight=`M${a.x} ${a.y} L${b.x} ${b.y}`;
  const cap=(x,y)=>`<circle cx="${x}" cy="${y}" r="10" fill="#14161a" stroke="white" stroke-width="2.5"/><circle cx="${x}" cy="${y}" r="5.6" fill="var(--gold)"/>`;
  let out='';
  if(band && len>2) {
    const d=`M0 ${-radius}H${len}a${radius} ${radius} 0 0 1 0 ${radius*2}H0a${radius} ${radius} 0 0 1 0 -${radius*2}Z`;
    out+=`<g transform="translate(${a.x} ${a.y}) rotate(${angle})">
      <path d="${d}" stroke="#ffdc6b" stroke-width="1.7" stroke-opacity=".78" stroke-dasharray="9 8" fill="#ffd646" fill-opacity=".095"/>
      </g>`;
  }
  out+=`<path d="${flight}" stroke="#150e07a8" stroke-width="6"/><path d="${flight}" stroke="var(--gold)" stroke-width="3.5" ${draft?'stroke-dasharray="9 4"':''}/>`;
  if(len>90) {
    const scale=clamp(len/620,.68,1);
    out+=`<g transform="translate(${a.x} ${a.y}) rotate(${angle})" style="filter:drop-shadow(0 1px 3px #000b)">`;
    if(len>210) for(const t of [.29,.65,.86]) {
      out+=`<path d="M-5 -6 2 0-5 6" transform="translate(${len*t} 0) scale(${scale})" fill="none" stroke="var(--gold)" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.5"/>`;
    }
    out+=`<g transform="translate(${Math.min(len*.24,Math.max(len*.09,42))} 0) scale(${scale})">
      <path d="M26 0Q25-3.4 19-3.8L9-4 5-12H8V-15H4L2-20H5V-23H1L-1-28H-5L-3-4-16-3-21-11H-24L-23-2-26 0-23 2-24 11H-21L-16 3-3 4-5 28H-1L1 23H5V20H2L4 15H8V12H5L9 4 19 3.8Q25 3.4 26 0Z" fill="#fff" stroke="#11151a" stroke-width="1.2" stroke-linejoin="round"/>
      </g></g>`;
  }
  out+=cap(a.x,a.y)+(len>3?cap(b.x,b.y):'');
  if(active && !draft)for(const stop of active.landings||active.stops){
    if(!stop.jump || stop.km>range+1e-10)continue;
    const j=screen(stop.jump),p=screen(stop.point);
    const color=colors[stop.members[0]-1]||'var(--blue)';
    const d=`M${j.x} ${j.y} L${p.x} ${p.y}`;
    out+=`<path d="${d}" stroke="#0009" stroke-width="5"/>
      <path d="${d}" stroke="${color}" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"/>
      <circle cx="${j.x}" cy="${j.y}" r="5" fill="#101820" stroke="${color}" stroke-width="2.5"/>`;
  }
  if(active?.vehicles&&!draft)for(const car of active.vehicles){
    const a=screen(car.point),pts=(car.trip?.way||[car.point,car.farm.point]).map(screen);
    const d=linePath(pts),color=colors[car.member-1];
    out+=`<g fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${d}" stroke="#101620" stroke-width="7"/><path d="${d}" stroke="${color}" stroke-width="3.5"/></g>
      <circle cx="${a.x}" cy="${a.y}" r="8" fill="#151a20" stroke="${color}" stroke-width="2.5"/>`+wayArrows(pts,color);
  }
  return out;
}
function paint() {
  const {side,ox,oy,w,h}=view;
  Object.assign($('ground').style,{width:side+'px',height:side+'px',transform:`translate(${ox}px,${oy}px)`});
  $('plus').disabled=side>=view.min*MAX_ZOOM;
  $('minus').disabled=side<=view.min+.1;
  const km=[1,.5,.25,.1,.05,.025].find(k=>k*side/KM<148)||.025;
  $('scale').style.width=side*km/KM+'px';
  $('scale').firstElementChild.textContent=km===1?'1 km':km*1000+' m';
  const line=preview || (pending?[pending,pending]:route);
  const draft=!!(pending||preview);
  const active=placing()?null:current();
  const inList=listing();
  $('overlay').innerHTML=zone?zoneOverlay(active):line?routeView(line,inList?null:active,draft):'';
  directoryStatus();zoneWarning(active);
  if(keyCursor) {
    const p=screen(keyCursor);
    Object.assign($('cursor').style,{left:p.x+'px',top:p.y+'px'});
  }
  $('cursor').hidden=!keyCursor;
  const pins=$('markers');
  if(inList&&!draft){drawDirectory();return}
  if(draft || !active){
    pins.replaceChildren();
    if(placing())$('overlay').insertAdjacentHTML('beforeend',drawRegion());
    return;
  }
  const taken=[];
  const onscreen=new Set();
  const stops=markersFor(active);
  const center=screen({x:stops.reduce((sum,p)=>sum+p.point.x,0)/stops.length,y:stops.reduce((sum,p)=>sum+p.point.y,0)/stops.length});
  let leaders='';
  for(const s of stops){
    const p=screen(s.point);
    if(p.x<0||p.y<0||p.x>w||p.y>h)continue;
    const number=s.members[0]||0, clr=colors[number-1]||'var(--gold)';
    const width=s.farm?61:s.members.length>1?26*s.members.length+8:32;
    const detail=s.roofs && side>=2600;
    const open=focusStop===s.id || stops.length===1;
    const compact=detail && open && h<460;
    const theta=stops.length===1 || compact?-Math.PI/2:Math.atan2(p.y-center.y,p.x-center.x);
    let slot;
    search: for(const radius of (compact?[46,54,62,84]:detail?[62,84,106,128]:[25,42,61,83,108])){
      for(const turn of [0,1,-1,2,-2,3,-3,4]){
        const a=theta+turn*Math.PI/4;
        const x=clamp(p.x+Math.cos(a)*radius,width/2+5,w-width/2-5);
        const y=clamp(p.y+Math.sin(a)*radius,23,h-23);
        slot={x,y,width};
        if(taken.some(t=>Math.abs(t.x-x)<(t.width+width)/2+6 && Math.abs(t.y-y)<40))continue;
        if(stops.some(other=>distance(slot,screen(other.point))<19))continue;
        if(detail && s.roofs.some(([x,y])=>distance(slot,screen({x,y}))<width/2+12))continue;
        if(x<290 && y<78 || y>h-72 && x<365 || x>w-70 && y>h-180)continue;
        break search;
      }
    }
    taken.push(slot);onscreen.add(s.id);
    if(detail){
      const r=clamp(side/SIZE*1.12,4,13);
      for(const [x,y] of s.roofs){
        const roof=screen({x,y});
        leaders+=`<circle cx="${roof.x}" cy="${roof.y}" r="${r}" stroke="#051019ba" stroke-width="3.2" fill="none"/>
          <circle cx="${roof.x}" cy="${roof.y}" r="${r}" stroke="${clr}" stroke-width="1.6" fill="none"/>`;
      }
    }
    const d=`M${slot.x} ${slot.y} L${p.x} ${p.y}`;
    if(s.radius)leaders+=`<circle cx="${p.x}" cy="${p.y}" r="${s.radius/8*side/SIZE}" stroke="${clr}" stroke-width="1.8" stroke-dasharray="5 4" fill="${clr}" fill-opacity=".12"/>`;
    leaders+=`<path d="${d}" stroke="#10151b" stroke-width="4"/><path d="${d}" stroke="${clr}" stroke-width="2"/>
      <circle cx="${p.x}" cy="${p.y}" r="${detail?2.6:5}" fill="${clr}" stroke="#0a1018" stroke-width="1.5"/>`;
    let marker=$('pin'+s.id);
    if(!marker){
      marker=document.createElement('button');
      marker.id='pin'+s.id;marker.dataset.id=s.id;marker.className='teamPin';
      marker.onclick=()=>{
        const plan=current(),stop=plan && markersFor(plan).find(p=>p.id===marker.dataset.id);
        if(!stop)return;
        focusStop=focusStop===stop.id?null:stop.id;
        if(zone){
          if(focusStop)reveal(plan,true);else sizeView(true);
        }else if(stop.farm){
          reveal(focusStop?{stops:[stop,stop.farm]}:plan,true);
        }else if(stop.roofs){
          if(!focusStop && !plan.vehicle && plan.stops.length===1)sizeView(true);
          else reveal(focusStop?{stops:[stop]}:plan,true);
        }
        schedulePaint();
      };
      pins.append(marker);
    }
    marker.classList.toggle('carPin',!!s.farm);
    marker.setAttribute('aria-label',s.farm?s.member+'번 '+s.name+' 먼저 확보 후 '+s.farm.name+' 이동':s.members.length?s.members.join(', ')+'번 '+s.name:s.name);
    marker.setAttribute('aria-pressed',focusStop===s.id);
    marker.title=zone?(focusStop?'지도 전체 보기':'추천 경로 확대'):s.farm?'차량과 파밍지 확대':!s.roofs?s.name:focusStop!==s.id?'건물군 확대':stops.length>1?'팀 위치 보기':'지도 전체 보기';
    marker.style.setProperty('--clr',clr);
    marker.style.left=slot.x+'px';marker.style.top=slot.y+'px';
    const caption=zone?(s.custom?'직접 지정':s.nickname?esc(s.nickname):'기본 자리'):s.farm?`차량 확보 → ${esc(s.farm.name)} · ${Math.round(s.drive*1000)}m${roadText(s.trip)}`:
      `${s.roofs?'소도시 · ':''}${s.capacity}인 권장${s.nickname?' · '+esc(s.nickname):''}`;
    marker.innerHTML=(s.members.length?badges(s.members):icon('pin'))+(s.farm?icon('car'):'')+(open?`<span class="mapTag">${esc(s.name)}${s.km!=null?' · '+fmt(s.km)+'km':''}<small>${caption}</small></span>`:'');
    if(open){
      const label=marker.querySelector('.mapTag');
      label.style.transform='translateX('+(clamp(slot.x,100,w-100)-slot.x)+'px)';
      if(compact){
        // Dock the label clear of the selected roofs and the mobile toolbar.
        const top=p.y>h/2+40?66:h-66-label.offsetHeight;
        label.style.top=top-slot.y+marker.offsetHeight/2+'px';
        label.style.transform='translateX('+(w/2-slot.x)+'px)';
      }else if(slot.y>h-126 || (slot.y<p.y && slot.y>96))label.classList.add('above');
    }
    marker.style.zIndex=open?'4':'1';
  }
  for(const pin of [...pins.children])if(!onscreen.has(pin.dataset.id))pin.remove();
  $('overlay').insertAdjacentHTML('beforeend',leaders);
}
function badges(numbers){
  return numbers.map(n=>`<b class="member" style="--member:${colors[n-1]}">${n}</b>`).join('');
}
function risk(s){
  if(s.km==null && s.min==null)return '';
  if(s.km>range)return '<span class="out">범위 밖</span>';
  return `<span class="risk level-${s.risk}">${icon(['','shield','bars','fire'][s.risk])}위험 ${['','낮음','보통','높음'][s.risk]}</span>`;
}
function jump(s){
  const dir=['북','북동','동','남동','남','남서','서','북서'][Math.round(s.heading/45)%8];
  return Math.round(s.t*100)+'% 낙하 · '+(s.flightKm<.005?'바로 아래':Math.round(s.flightKm*1000)+'m · '+dir+' '+s.heading+'°');
}
const roadText=t=>t?' · 도로 '+t.paved+'%'+(t.bridges?' · 다리':''):'';
const carName=v=>v.name+(v.chance<100?' '+v.chance+'%':'');
function summary(plan){
  const {stops,vehicle:v,vehicles}=plan;
  const by=stops.find(p=>p.nickname)?.nickname;
  const separated=stops.length>1;
  const modeLine=separated?'짤파밍 · '+stops.map(p=>p.members.length).join('+')+'인 · 최대 '+Math.round(plan.spread*1000)+'m':
    (team===1?(stops[0].roofs?'소도시 · ':''):'한곳 파밍 · ')+stops[0].capacity+'인 권장';
  return `<span class="row"><span class="place"><b>${esc(plan.name)}</b><small>${modeLine}${by?' · '+esc(by):''}</small>
    ${v?`<span class="driverLine">${icon('car')}${vehicles.length>1?vehicles.length+'대 확보 · 각자 차량에 낙하':v.member+'번 '+carName(v)+' 확보 → '+Math.round(v.drive*1000)+'m 이동'+roadText(v.trip)}</span>`:''}</span>
    <span class="stats"><strong>${plan.max-plan.min>=.005?fmt(plan.min)+'–':''}${fmt(plan.max)} <span>km</span></strong>${risk(plan)}</span></span>`;
}
function assignment(plan){
  if(!plan.vehicle&&plan.stops.length===1)return '<span class="assignment soloLine"><span class="members">'+badges(plan.stops[0].members)+'</span>'+jump(plan.stops[0])+'</span>';
  return '<span class="assignment">'+(plan.landings||plan.stops).map(s=>{
    const farm=s.farm||s;
    const name=esc(plan.same?farm.name.slice(farm.group.length+1):farm.name);
    const title=s.farm?`<b class="drive">${carName(s)} → ${name} · ${Math.round(s.drive*1000)}m${s.trip?' · '+timeText(s.trip.seconds):''}</b>`:
      `<b>${name} <em>${s.capacity}인 권장</em></b>`;
    return `<span class="memberRow"><span class="members">${badges(s.members)}</span>
      <span class="memberPlace">${title}<small>${jump(s)}</small>${farm.nickname?'<small>등록 · '+esc(farm.nickname)+'</small>':''}</span>
      <span class="stats"><b>${fmt(s.km)} km</b>${risk(s)}</span></span>`;
  }).join('')+'</span>';
}
function choose(id,fromMap=false,focus=false){
  const plan=sorted.find(x=>x.id===id);
  if(!plan)return;
  chosen=id;focusStop=null;
  const old=list.querySelector('.selected');
  if(old){
    old.classList.remove('selected');old.setAttribute('aria-pressed','false');
    old.querySelector('.assignment')?.remove();
  }
  const card=$('card'+id);
  if(card){
    card.classList.add('selected');card.setAttribute('aria-pressed','true');
    if(!browsing)card.insertAdjacentHTML('beforeend',(zone?zoneAssignment(plan.stops[0]):assignment(plan)));
    if(!small()){
      const top=card.getBoundingClientRect().top-list.getBoundingClientRect().top;
      if(top<0 || top+card.offsetHeight>list.clientHeight)list.scrollTop+=top-4;
    }
  }
  if(!fromMap){
    reveal(plan,focus);
    if(small())canvas.scrollIntoView({block:'center'});
  }
  schedulePaint();
}
const gridOf=p=>String.fromCharCode(65+Math.min(7,Math.floor(p.x/125)))+' · '+String.fromCharCode(73+Math.min(7,Math.floor(p.y/125)));
function browseCard(plan){
  const s=plan.stops[0];
  if(zone)return `<span class="row"><span class="place"><b>${esc(s.name)}</b><small>${s.nickname?(s.local?'로컬':'전체 공개')+' · '+esc(s.nickname):'기본 자리'} · ${gridOf(s.point)}</small></span><span class="stats">${icon('pin')}</span></span>`;
  const crop=s.roofs?`<span class="roofPreview" aria-hidden="true" style="background-image:url(./assets/${map}.webp);background-position:calc(50% + ${(500-s.point.x)*1.7}px) calc(50% + ${(500-s.point.y)*1.7}px)"></span>`:'';
  return `<span class="row">${crop}<span class="place"><b>${esc(s.name)}</b>
    <small>${s.capacity}인 권장 · ${s.nickname?(s.local?'로컬 · ':'공개 · ')+esc(s.nickname):s.roofs?'소도시':'기본 지역'}</small></span>
    <span class="stats">${s.km!=null?'<strong>'+fmt(s.km)+' <span>km</span></strong>'+risk(s):icon('pin')}</span></span>`;
}
function drawList(){
  list.innerHTML=sorted.map((plan,i)=>`<div class="resultEntry"><button class="card" id="card${plan.id}" data-id="${plan.id}" aria-pressed="false">${browsing?browseCard(plan):zone?zoneCard(plan.stops[0],i):summary(plan,i)}</button>${browsing?regionButtons(plan.stops[0]):plan.id==='dest'?'<div class="regionButtons"><button data-cleardest>목적지 지우기</button></div>':''}</div>`).join('');
  list.scrollTop=0;
  choose(chosen,true);
}
list.addEventListener('click',e=>{
  const action=e.target.closest('[data-act]');if(action)return handleRegion(action);
  if(e.target.closest('[data-cleardest]'))return clearDestination();
  const card=e.target.closest('.card');
  if(!card)return;
  if(browsing)showRegion(card.dataset.id,true);else choose(card.dataset.id);
});
function refresh(id=null){
  updateDirectoryUI();
  const extra=extraRows();
  $('bandLabel').textContent=range+'km 범위';
  $('carCount').hidden=!$('carFirst').checked;
  $('carCount').value=String(carCount());
  for(const opt of $('carCount').options){opt.hidden=opt.disabled=+opt.value>team}
  const order=$('sort').value;
  const nearby=zone||browsing?[]:nearbyPlaces();
  $('routeOptions').hidden=browsing;
  $('chanceRow').hidden=browsing || !$('carFirst').checked || !['vikendi','deston'].includes(map);
  $('chanceRow').querySelector('span').textContent=map==='vikendi'?'70% 차량 허용 · 지도에 고정차 없음':'90% 차량도 허용 · 고정은 바이크만';
  if(browsing)sorted=regionList();
  else if(zone)zoneResults();
  else sorted=Planner.plans(nearby,team,split,order,null,id,vehiclePool(),carCount());
  $('shuffle').disabled=!sorted.length || !route;
  chosen=sorted.some(r=>r.id===id)?id:(sorted[0]?.id??null);
  focusStop=null;
  $('total').textContent=sorted.length;
  $('unit').textContent=browsing?'개 지역':'개 경로';
  $('sharedCount').textContent=extra.length?extra.length:'';
  $('sort').hidden=browsing||zone;
  $('zoneSort').hidden=browsing||!zone;
  $('regionFilter').hidden=!browsing;
  $('includeSpot').hidden=zone||!browsing||!route||!sorted.length||$('regionFilter').value==='excluded'||!!(skipCustom()&&current()?.stops[0].nickname);
  $('focusPlan').hidden=browsing||!sorted.length;
  $('split').disabled=team===1;
  for(const el of $('squad').children)el.setAttribute('aria-pressed',+el.dataset.size===team);
  for(const key of ['browse','allModes','split','together'])$(key).setAttribute('aria-pressed',key===(browsing?'browse':split==='all'?'allModes':split && team>1?'split':'together'));
  document.querySelector('h1').textContent=browsing?'지역 목록':zone?'자기장 플래너':'추천 낙하지';
  if(zone){
    zoneInterface();
    if(!browsing){
      if(sorted.length)drawList();
      schedulePaint();return;
    }
  }
  if(browsing){
    $('tip').innerHTML=$('regionFilter').value==='excluded'
      ?'지도의 <strong>빨간 영역</strong>을 누르고 제외 해제를 선택하면 다시 추천됩니다.'
      :'지도에 표시된 <strong>영역을 누르고</strong> 추천 제외를 선택하세요. 제외 설정은 이 브라우저에 저장됩니다.';
  }else if(vehicleMode()){
    $('tip').innerHTML='<strong>자동차 아이콘</strong>을 누르면 이동 구간이 확대됩니다. 점선은 낙하, 실선은 <strong>도로와 다리</strong>를 따라가는 예상 주행로입니다. 물에 막힌 곳은 추천하지 않습니다.';
  }else if(example){
    $('tip').innerHTML='<strong>예시 경로</strong>입니다. 지도에 직선을 그려보세요. '+(current()?.stops.some(s=>s.roofs)
      ?'지도에서 <strong>팀원 번호</strong>를 누르면 건물군이 확대됩니다.'
      :'번호는 팀원, 점선은 각자의 낙하 경로입니다.');
  }else{
    $('tip').innerHTML='교전 위험은 비행선에서 <strong>600m 이내 높음</strong>, 1.2km 이내 보통, 그보다 멀면 낮음으로 예상합니다.';
  }
  if(!zone)$('undo').disabled=!activeHistory().past.length && !pending;
  if(!zone)$('reset').disabled=!route && !pending;
  $('share').disabled=!route || browsing;
  $('sort').disabled=!route || !sorted.length;
  if(!sorted.length) {
    const noCar=!browsing && route && vehicleMode();
    const title=browsing?($('regionFilter').value==='excluded'&&!$('placeSearch').value?'제외한 지역이 없어요':'조건에 맞는 지역이 없어요'):!route?'비행 경로를 그려주세요':noCar?'차량을 먼저 확보할 경로가 없어요':'조건에 맞는 경로가 없어요';
    const copy=browsing?($('regionFilter').value==='excluded'&&!$('placeSearch').value?'지역 목록에서 지도 영역을 누르면 추천에서 뺄 수 있습니다.':'다른 분류를 선택하거나 검색어를 바꿔 보세요.'):!route?'시작점과 끝점을 누르거나 원하는 방향으로 드래그하세요.':
      noCar?(map==='vikendi'&&vehicleMode()==='fixed'?'비켄디 지도에는 70% 차량만 표시되어 있습니다. 위에서 확률 차량을 허용할 수 있어요.':carCount()+'대와 파밍지가 모두 '+range+'km 이내이고 육로로 이어져야 합니다. 차량 수나 반경을 바꿔보세요.'):
      '비행 경로나 파밍 방식을 변경해 보세요.';
    const action=browsing?($('regionFilter').value==='excluded'?'지역 목록 보기':'지역 등록'):noCar?'차량 없이 추천':route&&split!=='all'?'전체 보기':'예시 경로 보기';
    list.innerHTML=`<div class="empty">${icon('pin')}<h3>${title}</h3><p>${copy}</p><button class="show-example">${action}</button></div>`;
    list.querySelector('button').onclick=()=>{
      if(browsing)return $('regionFilter').value==='excluded'?openDirectory():beginRegistration();
      if(noCar){$('carFirst').checked=false;return switchPlans()}
      if(route&&split!=='all'){split='all';return switchPlans()}
      sizeView();commit(EXAMPLE,true);
    };
  }else drawList();
  schedulePaint();
}
function changeMode(next) {
  mode=next;
  $('placing').hidden=!placing();
  $('placingText').textContent=mode==='edit'?'원을 끌면 이동, 흰 점을 끌면 크기가 바뀝니다':'지도를 끌어 지역 크기를 정하세요';
  $('stopAdding').hidden=!!regionDraft;
  canvas.classList.toggle('adding',placing());
  canvas.style.cursor='';ghost=null;
  schedulePaint();
  canvas.classList.toggle('pan',mode==='pan'||mode==='move');
  canvas.classList.toggle('moving',mode==='move');
  $('moveCircles').setAttribute('aria-pressed',mode==='move');
  if(zone)for(const el of $('zoneTools').querySelectorAll('[data-tool]'))el.setAttribute('aria-pressed',mode==='draw'&&el.dataset.tool===zoneTool);
  for(const id of ['draw','pan']) $(id).setAttribute('aria-pressed',id===mode);
}
function cancel() {
  gesture=null;pending=null;preview=null;hover=null;sketch=null;ghost=null;pinch=null;keyCursor=null;
  canvas.classList.remove('panning');
  hint();schedulePaint();
  if(!zone){
    $('undo').disabled=!activeHistory().past.length;
    $('reset').disabled=!route;
  }else{
    const s=circleState();
    $('undo').disabled=!s.past.length;
    $('reset').disabled=!(s.me||s.dest||s.now||s.next||s.avoid.length);
  }
}
function commit(line,isExample=false) {
  const data=activeHistory();
  data.past.push({route,example,chosen});
  if(data.past.length>50)data.past.shift();
  example=isExample;route=line;browsing=false;
  cancel();changeMode('draw');refresh();
  if(line)reveal(current());
}
function undo() {
  if(zone)return undoZone();
  if(pending||preview){cancel();return}
  const last=activeHistory().past.pop();
  if(!last)return;
  route=last.route;example=last.example;browsing=false;changeMode('draw');
  cancel();refresh(last.chosen);
}
function loadMap(key,shared=null) {
  closeEditor(false);
  if(map&&!zone)Object.assign(activeHistory(),{route,example,chosen});
  map=key;
  const data=historyByMap[key]??={route:EXAMPLE,example:true,past:[],chosen:null};
  route=shared?shared.route:data.route;
  example=shared?false:data.example;
  browsing=false;
  if(shared){
    range=shared.range||MAX_KM;$('rangeKm').value=range;
    $('carCount').value=shared.count||1;
    $('sort').value=shared.order;team=shared.team;split=shared.split;
    $('carFirst').checked=!!shared.vehicle;$('allowChance').checked=shared.vehicle==='chance';
  }else $('allowChance').checked=false;
  $('syncNotice').hidden=true;$('regionFilter').value='all';$('placeSearch').value='';
  $('mapTitle').textContent=map.toUpperCase();
  document.title=maps[map].name+' · DropMap | '+(zone?'자기장':'낙하')+' 플래너';
  for(const el of $('tabs').children)el.setAttribute('aria-pressed',el.dataset.map===map);
  $('markers').replaceChildren();
  $('ground').classList.add('loading');
  terrain.alt=maps[map].name+' 8 × 8 km 지도';
  terrain.classList.toggle('snow',map==='vikendi');
  terrain.onload=()=>$('ground').classList.remove('loading');
  terrain.onerror=()=>{hint('지도를 불러오지 못했습니다. 다시 시도해 주세요.')};
  terrain.src='./assets/'+map+'.webp';
  if(terrain.complete && terrain.naturalWidth)terrain.onload();
  changeMode(zone?'pan':'draw');cancel();sizeView(zone||!example);refresh(zone?null:shared?shared.id:data.chosen);
  if(zone&&!circleState().now&&!circleState().next)zoneCommand('now');
  syncPlaces(key,shared?.id);
}

const midpoint = (a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
function start(p){
  pending=p;preview=null;
  $('undo').disabled=false;$('reset').disabled=false;
  hint('끝점을 선택하세요');schedulePaint();
}
function finish(a,b) {
  if(distance(a,b)<1 || distance(screen(a),screen(b))<6){
    start(a);hint('시작점에서 조금 더 떨어진 곳을 선택하세요');return;
  }
  commit([a,b]);
}
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  if(e.target.closest('.teamPin') || e.button>2)return;
  const p=local(e);
  keyCursor=null;hover=null;
  canvas.setPointerCapture(e.pointerId);
  touches.set(e.pointerId,p);
  if(touches.size>=2) {
    cancel();
    const [a,b]=[...touches.values()];
    pinch={dist:Math.max(1,distance(a,b)),pt:midpoint(a,b)};
    return;
  }
  const endpoint=!zone && !pending && route ? route.findIndex(point=>distance(screen(point),p)<(e.pointerType==='touch'?25:16)):-1;
  const circle=zone&&!browsing&&e.button===0&&!e.shiftKey&&(mode==='pan'||mode==='move')?circleHit(p):null;
  const touch=e.pointerType==='touch',part=mode==='edit'&&e.button===0&&!e.shiftKey?regionPart(p,touch):null;
  const action=circle?'circle':part?'region':(mode==='edit'||mode==='pan'||mode==='move'||e.button!==0||e.shiftKey)?'pan':mode==='register'?'place':endpoint!==-1?'adjust':'draw';
  gesture={id:e.pointerId, p, action,endpoint,circle,part,region:{...regionDraft},last:p,button:e.button,ox:view.ox,oy:view.oy,moved:false};
  if(action==='pan'||action==='circle')canvas.classList.add('panning');
  else if(!inside(p) && endpoint===-1 && !part){gesture=null;notify('지도 안에서 시작점을 선택하세요');}
});
canvas.addEventListener('pointermove',e=>{
  const p=local(e);
  if(touches.has(e.pointerId))touches.set(e.pointerId,p);
  if(pinch && touches.size>=2){
    const [a,b]=[...touches.values()], d=Math.max(1,distance(a,b)), m=midpoint(a,b);
    zoomTo(view.side*d/pinch.dist,m,pinch.pt);
    pinch={dist:d,pt:m};return;
  }
  if(!gesture){
    if(pending && e.pointerType!=='touch'){
      preview=[pending,world(p)];schedulePaint();
    }else if(e.pointerType!=='touch'&&placing()){
      ghost=mode==='register'&&inside(p)?regionAt(world(p).x,world(p).y):null;
      regionCursor(p);schedulePaint();
    }else if(e.pointerType!=='touch'&&zoneHover()){
      hover=inside(p)?world(p):null;schedulePaint();
    }
    return;
  }
  if(gesture.id!==e.pointerId)return;
  const g=gesture;
  if(!g.moved && distance(g.p,p)<5)return;
  g.moved=true;
  if(g.action==='place')sketch=regionBox(world(g.p),world(p));
  else if(g.action==='region')shapeRegion(g,p);
  else if(g.action==='pan'){
    view.ox=g.ox+p.x-g.p.x;view.oy=g.oy+p.y-g.p.y;constrain();
  } else if(g.action==='circle'){
    g.last=p;
  } else if(g.action==='adjust'){
    preview=route.map((pt,i)=>i===g.endpoint?world(p):pt);
  } else preview=[pending||world(g.p),world(p)];
  schedulePaint();
});
function release(e,aborted) {
  touches.delete(e.pointerId);
  if(pinch){if(touches.size<2)pinch=null;return}
  if(!gesture || gesture.id!==e.pointerId)return;
  const g=gesture,p=local(e);
  gesture=null;canvas.classList.remove('panning');
  if(aborted){
    if(g.action==='region'&&regionDraft){Object.assign(regionDraft,{x:g.region.x,y:g.region.y,metres:g.region.metres});fillRegion()}
    cancel();return;
  }
  if(g.action==='region')return;
  if(g.action==='circle'){
    if(g.moved)dropCircle(g,p);else schedulePaint();
    return;
  }
  if(g.action==='pan'){
    if(!g.moved&&g.button===0){
      // A tap beside the circle brings it there.
      if(mode==='edit'){if(inside(p))placeRegion(regionAt(world(p).x,world(p).y,regionDraft.metres))}
      else if(listing())tapRegion(p);else if(zone)tapEnemy(p)}
    return;
  }
  if(g.action==='place'){
    const drawn=sketch,at=world(p);
    sketch=null;
    if(drawn)placeRegion(drawn);else if(inside(p))placeRegion(regionAt(at.x,at.y,regionDraft?.metres));
    return;
  }
  if(zone){zoneGesture(pending||world(g.p),pending||g.moved?world(p):null);return}
  if(g.action==='adjust'){
    preview=null;
    const next=route.map((pt,i)=>i===g.endpoint?world(p):pt);
    if(g.moved && distance(...next.map(screen))>=6)commit(next);
    else schedulePaint();
    return;
  }
  if(pending)finish(pending,world(p));
  else if(g.moved || distance(g.p,p)>=6)finish(world(g.p),world(p));
  else start(world(g.p));
}
canvas.addEventListener('pointerup',e=>release(e,false));
canvas.addEventListener('pointercancel',e=>release(e,true));
canvas.addEventListener('pointerleave',()=>{if(hover||ghost){hover=ghost=null;schedulePaint()}});
canvas.addEventListener('lostpointercapture',e=>{if(touches.has(e.pointerId))release(e,true)});
canvas.addEventListener('wheel',e=>{
  if(gesture || !e.deltaY)return;
  e.preventDefault();
  zoomTo(view.side*Math.exp(-clamp(e.deltaY,-160,160)*.0018),local(e));
},{passive:false});
for(const [key,m] of Object.entries(maps)){
  const tab=document.createElement('button');
  tab.textContent=m.name;tab.dataset.map=key;
  tab.onclick=()=>{if(map!==key)loadMap(key)};
  $('tabs').append(tab);
}
$('draw').onclick=()=>{
  if(browsing){browsing=false;refresh(activeHistory().chosen)}
  cancel();changeMode('draw');sizeView(true);hint('지도를 드래그하거나 두 지점을 클릭하세요');
};
$('pan').onclick=()=>{cancel();changeMode('pan')};
$('undo').onclick=undo;
$('reset').onclick=()=>{if(zone)return clearZone(false);commit(null);sizeView(true)};
$('plus').onclick=()=>zoomTo(view.side*1.25);
$('minus').onclick=()=>zoomTo(view.side/1.25);
$('fit').onclick=()=>sizeView(true);
$('showBand').onclick=()=>{$('showBand').setAttribute('aria-checked',band=!band);schedulePaint()};
$('sort').onchange=()=>{refresh();reveal(current())};
$('help').onclick=()=>$('guide').showModal();
$('share').onclick=()=>{
  const u=new URL(location.href);
  $('shareText').textContent=current()?.stops.some(s=>s.local)?
    '개인 로컬 위치는 링크에 포함되지 않습니다. 같은 맵과 비행 경로, 설정으로 다시 추천합니다.':
    '맵과 비행 경로, 설정을 공유합니다. 선택한 지역이 삭제됐거나 상대가 제외했다면 다른 경로를 추천합니다.';
  u.hash=encode(map,route,$('sort').value,chosen,team,split,vehicleMode(),carCount(),range);
  $('address').value=u.href;
  $('shareBox').showModal();
};
$('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText($('address').value);
  }catch{
    $('address').focus();$('address').select();
    if(!document.execCommand('copy')){$('copy').textContent='선택된 링크를 직접 복사해 주세요';return}
  }
  $('shareBox').close();notify('경로 링크를 복사했습니다');
};
$('address').onclick=()=>$('address').select();
document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
document.querySelectorAll('dialog').forEach(dialog=>dialog.onclick=e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)dialog.close();
});
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]') || e.target.closest('select,input'))return;
  if(e.key==='Escape'){
    if(placing())return closeEditor();
    directoryPin=null;cancel();changeMode(zone||browsing?'pan':'draw');return;
  }
  if(placing()&&(e.ctrlKey||e.metaKey||e.code==='KeyD'||e.code==='KeyM'))return;
  if(e.ctrlKey||e.metaKey){
    if(e.code==='KeyZ'){e.preventDefault();undo()}
    return;
  }
  if(e.code==='KeyD'){if(zone)zoneCommand('now');else $('draw').click()}
  if(e.code==='KeyM')$('pan').click();
  if(e.key==='+'||e.key==='=')$('plus').click();
  if(e.key==='-')$('minus').click();
  if(e.key==='0')$('fit').click();
  if(e.target!==canvas)return;
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(delta) {
    e.preventDefault();
    if(mode==='edit'){
      const step=e.shiftKey?.25:1;
      placeRegion(regionAt(regionDraft.x+step*delta[0],regionDraft.y+step*delta[1],regionDraft.metres));return;
    }
    const amount=e.shiftKey?2:15;
    keyCursor=keyCursor||world({x:view.w/2,y:view.h/2});
    keyCursor={x:clamp(keyCursor.x+amount*delta[0],0,SIZE),y:clamp(keyCursor.y+amount*delta[1],0,SIZE)};
    const p=screen(keyCursor);
    if(p.x<10 || p.y<10 || p.x>view.w-10||p.y>view.h-10)zoomTo(view.side,undefined,p);
    if(pending)preview=[pending,keyCursor];
    schedulePaint();
  }
  if(e.key==='Enter' && keyCursor){
    e.preventDefault();
    if(mode==='register')placeRegion(regionAt(keyCursor.x,keyCursor.y));else if(listing())tapRegion(screen(keyCursor));else if(zone)zoneGesture(pending||keyCursor,pending?keyCursor:null);else if(pending)finish(pending,keyCursor);else start(keyCursor);
  }
});
function switchPlans(){
  cancel();changeMode('draw');browsing=false;refresh();reveal(current());
}
$('squad').onclick=e=>{
  const button=e.target.closest('[data-size]');
  if(!button)return;
  team=+button.dataset.size;if(team===1&&split===true)split='all';switchPlans();
};
$('allModes').onclick=()=>{split='all';switchPlans()};
$('carFirst').onchange=()=>{$('allowChance').checked=false;switchPlans()};
$('allowChance').onchange=switchPlans;
$('shuffle').onclick=()=>{
  const routePick=Planner.randomPlan(sorted,chosen);
  if(!routePick)return;
  cancel();changeMode('draw');
  if(sorted.length===1)notify('현재 조건에 맞는 경로가 하나뿐입니다.');
  else notify('랜덤 추천 · '+routePick.name);
  sizeView(true);choose(routePick.id);
  if(small())list.prepend($('card'+routePick.id).parentElement);
};
$('split').onclick=()=>{split=true;switchPlans()};
$('together').onclick=()=>{split=false;switchPlans()};
$('carCount').onchange=switchPlans;
$('rangeKm').oninput=e=>{
  const n=e.target.valueAsNumber;
  if(n>=.1&&n<=12){range=n;refresh();reveal(current())}
};
$('rangeKm').onchange=e=>{
  const n=e.target.valueAsNumber;
  if(!(n>=.1&&n<=12))notify('범위는 0.1~12km로 입력하세요.');
  e.target.value=String(range);
};
$('includeSpot').onclick=()=>{
  const spot=current()?.stops[0];
  if(!spot || !route)return;
  if(spot.km>range+1e-10){notify('비행 경로에서 '+range+'km 밖에 있는 지역입니다.');return}
  const nearby=nearbyPlaces();
  const spreadFirst=split===true||spot.capacity<=2||spot.capacity<team,cars=vehiclePool();
  let useSplit,match;
  for(useSplit of team===1?[false]:[spreadFirst,!spreadFirst]){
    match=Planner.plans(nearby,team,useSplit,$('sort').value,spot.id,null,cars,carCount())[0];
    if(match)break;
  }
  if(!match){notify(vehicleMode()?'이 지역에서 차량 확보가 가능한 조합이 없습니다.':'이 지역과 함께 내릴 수 있는 조합이 없습니다.');return}
  split=useSplit;browsing=false;cancel();changeMode('draw');
  sizeView(true);refresh(match.id);choose(match.id);
};
$('focusPlan').onclick=()=>{focusStop=null;reveal(current(),true);if(small())canvas.scrollIntoView({block:'center'})};
window.addEventListener('focus',()=>syncPlaces(map));
setInterval(()=>{if(!document.hidden)syncPlaces(map)},60000);

function landing(){
  const shared=decode(location.hash,maps);
  if(zone)setPlanner(false);
  loadMap(shared?.map||'erangel',shared);
}
setupRegions();setupEditor();setupZones();setupPhases();setupMapList();
landing();
window.addEventListener('hashchange',landing);
new ResizeObserver(()=>{
  const w=canvas.clientWidth,h=canvas.clientHeight,min=Math.min(w,h);
  if(!min || (view.w===w && view.h===h))return;
  if(!view.min || view.side<=view.min*1.25)return sizeView(!example);
  const center=world({x:view.w/2,y:view.h/2});
  const side=min*clamp(view.side/view.min,1,MAX_ZOOM);
  Object.assign(view,{w,h,min,side,ox:w/2-center.x*side/SIZE,oy:h/2-center.y*side/SIZE});
  constrain();schedulePaint();
}).observe(canvas);
