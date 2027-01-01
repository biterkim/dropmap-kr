'use strict';
const zoneState={};
const newZone=()=>({now:null,next:null,me:null,avoid:[],past:[]});
const circleState=()=>zoneState[map]??=newZone();
let zoneTool='now';
const zoneLabels={now:'현재 원',next:'다음 원',me:'내 위치',avoid:'적 위치'};
function zoneCatalog(){
  const base=zonePlaces[map].map(([name,x,y,id])=>({id:'z'+id,name,point:{x,y}}));
  return [...base,...Planner.catalog([],extraRows())];
}
function zoneCommand(tool,scroll=false){
  cancel();changeMode('draw');zoneTool=tool;
  if(browsing){browsing=false;refresh()}
  for(const el of $('zoneTools').querySelectorAll('[data-tool]'))el.setAttribute('aria-pressed',el.dataset.tool===tool);
  if(scroll&&small())canvas.scrollIntoView({block:'center'});
  const tips={now:'현재 원의 중심에서 가장자리까지 드래그하세요',next:'다음 원의 중심에서 가장자리까지 드래그하세요',me:'지도에 내 위치를 찍으세요',avoid:'적 위치를 찍거나 드래그해 제외 반경을 정하세요'};
  hint(tips[tool]);
  schedulePaint();
}
function rememberZone(){
  const s=circleState();
  s.past.push({now:s.now,next:s.next,me:s.me,avoid:s.avoid});
  if(s.past.length>40)s.past.shift();
}
function zoneGesture(a,b){
  const s=circleState(),r=b?distance(a,b):0;
  if((zoneTool==='now'||zoneTool==='next')&&r<1){
    pending=a;preview=null;$('undo').disabled=$('reset').disabled=false;
    hint('원 가장자리를 한 번 더 누르세요');schedulePaint();return;
  }
  if(zoneTool==='avoid'&&s.avoid.length>=24){notify('적 위치는 맵마다 24곳까지 표시합니다.');return}
  rememberZone();
  if(zoneTool==='me')s.me=a;
  else if(zoneTool==='avoid')s.avoid=[...s.avoid,{...a,r:r>1?r:25}];
  else s[zoneTool]={...a,r};
  const tool=zoneTool;
  cancel();browsing=false;
  refresh();
  if(tool==='now'&&!s.next)zoneCommand('next');
  else if(tool!=='avoid'&&!s.me)zoneCommand('me');
  else if(tool==='avoid')changeMode('draw');
  else changeMode('pan');
}
function undoZone(){
  if(pending){cancel();return}
  const s=circleState(),last=s.past.pop();
  if(last)Object.assign(s,last);
  cancel();changeMode('pan');refresh();
}
function clearZone(enemiesOnly){
  const s=circleState();
  if(enemiesOnly){
    // Remove enemies from the undo history, too, without losing past circles.
    s.avoid=[];s.past=s.past.filter(v=>!v.avoid.length);
  }else Object.assign(s,newZone());
  cancel();browsing=false;refresh();
  if(enemiesOnly){changeMode('pan');notify('적 위치를 모두 지웠습니다.')}
  else{sizeView(true);zoneCommand('now')}
}
function zoneCard(s,i){
  const label=s.nickname?(s.local?'로컬':'공개')+' · '+esc(s.nickname):'기본 자리';
  return `<span class="row"><span class="num">${i+1}</span><span class="place"><b>${esc(s.name)}</b>
    <small>${label} · 중심 ${lenText(s.center)}</small></span>
    <span class="stats"><strong>${s.near==null?'—':lenText(s.near)}</strong><small>내 위치에서</small></span></span>`;
}
const lenText=n=>n>=1000?(n/1000).toFixed(2)+'km':Math.round(n)+'m';
function zoneAssignment(s){
  if(!s.way.length)return '<span class="assignment">내 위치를 찍으면 이동 경로가 표시됩니다.</span>';
  const turns=s.way.length-2;
  return `<span class="assignment zoneRoute">${icon('direction')} ${turns?'우회 경유지 '+turns+'개':'직선 이동'} · ${lenText(s.travel)}</span>`;
}
function zoneResults(id){
  const s=circleState(),target=s.next||s.now;
  const order=$('zoneSort').value;
  sorted=Safety.recommend(filterPlaces(zoneCatalog()),s,order).map(p=>({id:p.id,stops:[{...p,members:[]}]}));
  if(order==='random'&&sorted.length>1&&sorted[0].id===chosen&&!id)sorted.push(sorted.shift());
}
function zoneInterface(){
  const s=circleState(),target=s.next||s.now;
  $('undo').disabled=!s.past.length&&!pending;
  $('reset').disabled=!target&&!s.me&&!s.avoid.length&&!pending;
  $('clearEnemies').disabled=!s.avoid.length;
  $('resultZone').setAttribute('aria-pressed',!browsing);
  $('browseZone').setAttribute('aria-pressed',browsing);
  $('zoneShuffle').disabled=!target;
  $('zoneReadout').innerHTML=['now','next','me','avoid'].map(k=>{
    const value=k==='me'?s.me?'설정됨':'미설정':k==='avoid'?s.avoid.length+'곳':s[k]?lenText(s[k].r*8):'미설정';
    return `<button data-tool="${k}" class="${k}" aria-label="${zoneLabels[k]} 설정">${zoneLabels[k]}<b>${value}</b></button>`;
  }).join('');
  if(browsing)return;
  $('unit').textContent='개 자리';
  $('bannerText').textContent=target?(s.next?'다음 원':'현재 원')+' 반경 '+lenText(target.r*8)+' · 적 위치 '+s.avoid.length+'곳':'현재 원과 다음 원을 그려 보세요.';
  $('tip').innerHTML='적 위치를 찍으면 <strong>반경 200m</strong>를 피합니다. 드래그로 크기를 조절하세요. 경로는 도로와 지형을 반영하지 않습니다.';
  if(sorted.length)return;
  const trapped=s.me&&s.avoid.some(c=>Safety.inCircle(s.me,c));
  const noBase=zonePlaces[map].length===0&&!extraRows().length;
  const title=trapped?'내 위치가 제외 구역 안에 있어요':!target?'자기장을 그려 주세요':noBase?'아직 등록된 자리가 없어요':'추천할 수 있는 자리가 없어요';
  const message=trapped?'내 위치를 다시 찍거나 적 위치를 지워 주세요.':!target?'원의 중심에서 경계까지 끌어 주세요. 같은 방법으로 다음 원을 그릴 수 있습니다.':noBase?'이 맵은 사용자 등록 자리로 시작합니다.':'원 안에 후보가 없거나 경로가 차단됐습니다. 원, 제외 설정 또는 적 위치를 확인하세요.';
  list.innerHTML=`<div class="empty">${icon('target')}<h3>${title}</h3><p>${message}</p><button class="show-example">${trapped?'내 위치 설정':!target?'현재 원 그리기':'자리 등록'}</button></div>`;
  list.querySelector('button').onclick=()=>trapped?zoneCommand('me',true):!target?zoneCommand('now',true):beginRegistration();
}
function zoneOverlay(active){
  const state=circleState(),s={...state},scale=view.side/SIZE;
  if(preview&&['now','next','avoid'].includes(zoneTool)){
    const [a,b]=preview,c={...a,r:distance(a,b)};
    if(zoneTool==='avoid')s.avoid=[...s.avoid,c];else s[zoneTool]=c;
  }
  const drawCircle=(c,stroke,fill,dash='')=>{
    const {x,y}=screen(c);
    return `<circle cx="${x}" cy="${y}" r="${c.r*scale}" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-dasharray="${dash}"/><path d="M${x-5} ${y}h10M${x} ${y-5}v10" stroke="${stroke}" stroke-width="2"/>`;
  };
  const dot=(p,color,r,content='')=>{
    const {x,y}=screen(p);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#111821" stroke-width="2"/><text x="${x}" y="${y+4}" fill="#10151a" font-size="12" font-weight="800" text-anchor="middle">${content}</text>`;
  };
  let out='';
  if(s.now){
    const p=screen(s.now),r=s.now.r*scale;
    out+=`<mask id="zoneOutside"><rect width="100%" height="100%" fill="white"/><circle cx="${p.x}" cy="${p.y}" r="${r}" fill="black"/></mask><rect width="100%" height="100%" fill="#296cc865" mask="url(#zoneOutside)"/>`;
    out+=drawCircle(s.now,'#74caff','none');
  }
  if(s.next)out+=drawCircle(s.next,'#fff','#ffffff0f','9 4');
  for(const c of s.avoid)out+=drawCircle(c,'#ff626c','#fa33424a')+dot(c,'#ff7680',8,'×');
  if(!browsing&&!preview&&active){
    const dest=active.stops[0],way=dest.way||[];
    for(const p of sorted.slice(0,14))if(p!==active)out+=dot(p.stops[0].point,'#fff9',3.7);
    if(way.length>1){
      const points=way.map(screen).map(p=>[p.x,p.y].join(',')).join(' ');
      out+=`<polyline points="${points}" fill="none" stroke="#06131dc9" stroke-width="6"/><polyline points="${points}" fill="none" stroke="#ffe166" stroke-width="3.5" stroke-dasharray="8 4"/>`;
      // Keep close turns visible as points until there is room for their numbers.
      const pixels=way.map(screen);
      way.slice(1,-1).forEach((p,i)=>{
        const room=pixels.every((q,j)=>j===i+1||distance(pixels[i+1],q)>19)
          &&s.avoid.every(c=>distance(pixels[i+1],screen(c))>18);
        out+=room?dot(p,'#ffe166',9,i+1):dot(p,'#ffe166',3.3);
      });
    }
  }
  if(s.me)out+=dot(s.me,'#60e2b2',12,'나');
  if(pending)out+=dot(pending,'white',5);
  return out;
}
function setPlanner(next){
  if(zone===next)return;
  if(!zone)Object.assign(activeHistory(),{route,example,chosen:browsing?null:chosen});
  zone=next;chosen=null;browsing=false;cancel();
  document.body.classList.toggle('inZone',zone);
  $('zoneTab').setAttribute('aria-pressed',zone);
  $('dropTab').setAttribute('aria-pressed',!zone);
  for(const id of ['draw','flightLegend','share'])$(id).hidden=zone;
  $('zoneTools').hidden=!zone;
  $('focusText').textContent=zone?'경로 확대':'팀 위치';
  $('focusPlan').title=zone?'추천 경로 확대':'팀원 위치 확대';
  document.querySelector('aside').setAttribute('aria-label',zone?'자기장 자리 목록':'추천 낙하지 목록');
  $('reset').title=zone?'모든 원과 위치 초기화':'경로 초기화';
  $('reset').setAttribute('aria-label',$('reset').title);
  document.querySelector('.stage').setAttribute('aria-label',zone?'자기장과 위치 설정':'비행 경로 설정');
  $('regionFilter').value='all';$('placeSearch').value='';
  $('syncNotice').hidden=true;
  sizeView(zone||!example);changeMode(zone?'pan':'draw');
  document.title=maps[map].name+' · DropMap | '+(zone?'자기장':'낙하')+' 플래너';
  refresh(zone?null:activeHistory().chosen);syncPlaces(map);
  if(zone&&!circleState().now&&!circleState().next)zoneCommand('now');
}
function setupZones(){
  $('zoneTab').onclick=()=>setPlanner(true);
  $('dropTab').onclick=()=>setPlanner(false);
  $('zoneTools').onclick=e=>{const t=e.target.closest('[data-tool]');if(t)zoneCommand(t.dataset.tool)};
  $('zoneReadout').onclick=e=>{const t=e.target.closest('[data-tool]');if(t)zoneCommand(t.dataset.tool,true)};
  $('clearEnemies').onclick=()=>clearZone(true);
  $('resultZone').onclick=()=>{browsing=false;cancel();changeMode('pan');refresh();reveal(current())};
  $('zoneSort').onchange=()=>{refresh();reveal(current())};
  $('zoneShuffle').onclick=()=>{
    browsing=false;cancel();changeMode('pan');$('zoneSort').value='random';refresh();
    if(current()){reveal(current());if(small())canvas.scrollIntoView({block:'center'})}
  };
}
