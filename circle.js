'use strict';
const zoneState={};
const newZone=()=>({now:null,next:null,me:null,avoid:[],past:[],phase:0,lock:true,time:null});
const circleState=()=>zoneState[map]??=newZone();
let zoneTool='now';
const zoneLabels={now:'현재 원',next:'다음 원',me:'내 위치',avoid:'적 위치'};
function zoneCatalog(){
  const base=zonePlaces[map].map(([name,x,y,id])=>({id:'z'+id,name,point:{x,y}}));
  return [...base,...Planner.catalog([],extraRows())];
}
function zoneCommand(tool,scroll=false){
  const s=circleState();
  if(tool==='next'&&(!s.now||s.phase===7&&s.lock)){notify(!s.now?'먼저 현재 원을 그려 주세요.':'8페이즈가 마지막 원입니다.');return}
  cancel();zoneTool=tool;changeMode('draw');
  if(browsing){browsing=false;refresh()}
  for(const el of $('zoneTools').querySelectorAll('[data-tool]'))el.setAttribute('aria-pressed',el.dataset.tool===tool);
  if(scroll&&small())canvas.scrollIntoView({block:'center'});
  hint(zoneTips(tool));
  schedulePaint();
}
function zoneTips(tool){
  const msg=circleState().lock?'지도에 찍거나 사각형을 끌어 배치하세요':'사각형의 대각선을 드래그하세요';
  return {now:'현재 원 · '+msg,next:'다음 원 · '+msg,me:'지도에 내 위치를 찍으세요',avoid:'빈 곳은 추가 · 빨간 구역은 눌러서 삭제'}[tool];
}
function rememberZone(){
  const s=circleState();
  s.past.push({now:s.now,next:s.next,me:s.me,avoid:s.avoid,lock:s.lock,phase:s.phase,time:s.time});
  if(s.past.length>40)s.past.shift();
}
// Index of the avoid circle under a point. The nearest centre wins where circles overlap.
function enemyAt(p,slack=0){
  const {avoid}=circleState();let pick=-1,far=Infinity;
  avoid.forEach((c,i)=>{const d=distance(p,c);if(d<=(slack||c.r)&&d<far){pick=i;far=d}});
  return pick;
}
function removeEnemy(i){
  const s=circleState();
  rememberZone();s.avoid=s.avoid.filter((_,n)=>n!==i);
  const keep=mode;cancel();refresh(chosen);changeMode(keep);
  if(keep==='draw')hint(zoneTips('avoid'));
  notify('제외 구역을 지웠습니다. 실행 취소로 되돌릴 수 있습니다.');
}
// Outside the avoid tool only the × badge deletes, so panning over a zone is safe.
function tapEnemy(p){
  const i=enemyAt(world(p),15*SIZE/view.side);
  if(i>=0)removeEnemy(i);
}
function zoneGesture(a,b){
  const s=circleState(),r=b?distance(a,b):0;
  if((zoneTool==='now'||zoneTool==='next')&&!s.lock&&r<1){
    pending=a;preview=null;$('undo').disabled=$('reset').disabled=false;
    hint('사각형 반대쪽 모서리를 누르세요');schedulePaint();return;
  }
  if(zoneTool==='avoid'&&r<1){
    const i=enemyAt(a);
    if(i>=0)return removeEnemy(i);
  }
  if(zoneTool==='avoid'&&s.avoid.length>=24){notify('적 위치는 맵마다 24곳까지 표시합니다.');return}
  if(zoneTool==='next'&&(!s.now||s.lock&&s.phase===7))return;
  rememberZone();
  if(zoneTool==='me')s.me=a;
  else if(zoneTool==='avoid')s.avoid=[...s.avoid,{...a,r:r>1?r:25}];
  else {
    const next=zoneDrag(s,zoneTool,a,b);
    if(zoneTool==='next'){
      const intended=Circles.box(a,b,fixedRadius(s,'next'));
      if(distance(intended,next.next)>.01||intended.r>next.next.r)notify('다음 원을 현재 원 안으로 맞췄습니다.');
    }
    Object.assign(s,next);
  }
  const tool=zoneTool;
  cancel();browsing=false;
  refresh();
  if(tool==='now'&&!s.next&&(!s.lock||s.phase<7))zoneCommand('next');
  else if(tool!=='avoid'&&!s.me)zoneCommand('me');
  else if(tool==='avoid')changeMode('draw');
  else changeMode('pan');
}
function undoZone(){
  if(pending){cancel();return}
  const s=circleState(),last=s.past.pop();
  if(last){Object.assign(s,last);fitPhase(s)}
  cancel();changeMode('pan');refresh();
}
function clearZone(enemiesOnly){
  const s=circleState();
  if(enemiesOnly){
    // Remove enemies from the undo history, too, without losing past circles.
    s.avoid=[];s.past=s.past.filter(v=>!v.avoid.length);
  }else Object.assign(s,newZone(),{phase:s.phase,lock:s.lock});
  cancel();browsing=false;refresh();
  if(enemiesOnly){changeMode('pan');notify('적 위치를 모두 지웠습니다.')}
  else{sizeView(true);zoneCommand('now')}
}
function zoneCard(s,i){
  const label=s.nickname?(s.local?'로컬':'공개')+' · '+esc(s.nickname):'기본 자리';
  return `<span class="row"><span class="num">${i+1}</span><span class="place"><b>${esc(s.name)}</b>
    <small>${label} · 중심 ${lenText(s.center)}</small></span>
    <span class="stats"><strong>${s.near==null?'—':lenText(s.near)}</strong><small>이동 거리</small></span></span>`;
}
const lenText=n=>n>=1000?(n/1000).toFixed(2)+'km':Math.round(n)+'m';
function timeText(n){
  return (n>=60?Math.floor(n/60)+'분 ':'')+(n%60)+'초';
}
function zoneAssignment(s){
  if(!s.way.length)return '<span class="assignment">내 위치를 찍으면 이동 경로가 표시됩니다.</span>';
  const state=circleState();
  return '<span class="assignment routeRows">'+s.trips.map(t=>{
    const walk=t.mode==='walk',late=state.time!=null&&t.seconds>state.time;
    const outside=t.leaves?(Safety.inCircle(state.me,state.now)?'현재 원 이탈':'현재 원 밖에서 출발')+' '+lenText(t.outside):'';
    const reexit=state.next&&t.way.some((p,i)=>i>0&&Safety.inCircle(t.way[i-1],state.next)&&!Safety.inCircle(p,state.next));
    const alerts=[outside,reexit?'다음 원 재이탈':'',late?'수축 시작 전 도착 어려움':''].filter(Boolean);
    const spare=state.time!=null&&!late?' · 수축 전 '+timeText(state.time-t.seconds)+' 여유':'';
    return '<span class="trip '+t.mode+'"><span><b>'+(walk?'도보':'차량')+'</b> '+lenText(t.travel)+' · 약 '+timeText(t.seconds)+'</span>'+
      '<small>도로 '+t.paved+'%'+(t.bridges?' · 다리 '+t.bridges+'회':'')+spare+'</small></span>'+
      (alerts.length?'<span class="riskNote">⚠ '+(walk?'도보':'차량')+' · '+alerts.join(' / ')+'</span>':'');
  }).join('')+'</span>';
}
function zoneResults(id){
  const s=circleState(),target=s.next||s.now;
  if(!target){sorted=[];return}
  const order=$('zoneSort').value;
  const eligible=filterPlaces(zoneCatalog()).filter(s=>Navigation.anchor(map,s.point));
  const options=Navigation.zoneRoutes(map,s,travelMode,$('strategy').value);
  sorted=Safety.recommend(eligible,s,order,options).map(p=>({id:p.id,stops:[{...p,members:[]}]}));
  if(order==='random'&&sorted.length>1&&sorted[0].id===chosen&&!id)sorted.push(sorted.shift());
}
function zoneInterface(){
  zoneForm();
  const s=circleState(),target=s.next||s.now;
  $('undo').disabled=!s.past.length&&!pending;
  $('reset').disabled=!target&&!s.me&&!s.avoid.length&&!pending;
  $('clearEnemies').disabled=!s.avoid.length;
  $('resultZone').setAttribute('aria-pressed',!browsing);
  $('browseZone').setAttribute('aria-pressed',browsing);
  $('zoneShuffle').disabled=!target;
  $('zoneReadout').innerHTML=['now','next','me','avoid'].map(k=>{
    const value=k==='me'?s.me?'설정됨':'미설정':k==='avoid'?s.avoid.length+'곳':s[k]?lenText(s[k].r*8):s.lock?(k==='next'&&s.phase===7?'종료':lenText(fixedRadius(s,k)*8)):'직접 그리기';
    return `<button ${k==='next'&&(!s.now||s.lock&&s.phase===7)?'disabled':''} data-tool="${k}" class="${k} ${s[k]&&k!=='avoid'?'set':''}" aria-label="${zoneLabels[k]} 설정">${zoneLabels[k]}<b>${value}</b></button>`;
  }).join('');
  if(browsing)return;
  $('unit').textContent='개 자리';
  $('bannerText').textContent=target?(s.next?'다음 원':'현재 원')+' 반경 '+lenText(target.r*8)+' · 적 위치 '+s.avoid.length+'곳':'현재 원과 다음 원을 그려 보세요.';
  $('tip').innerHTML='<strong>차량 실선 · 도보 점선</strong>은 도로와 다리를 따라간 예상 경로입니다. <strong>빨간 구간</strong>은 현재 원 밖입니다.';
  if(sorted.length)return;
  const water=s.me&&!Navigation.anchor(map,s.me);
  const trapped=s.me&&s.avoid.some(c=>Safety.inCircle(s.me,c));
  const noBase=zonePlaces[map].length===0&&!extraRows().length;
  const title=water?'내 위치가 수역에 있어요':trapped?'내 위치가 제외 구역 안에 있어요':!target?'자기장을 그려 주세요':noBase?'아직 등록된 자리가 없어요':'추천할 수 있는 자리가 없어요';
  const message=water?'육지나 다리 위를 선택하세요. 수영과 보트는 지원하지 않습니다.':trapped?'내 위치를 다시 찍거나 적 위치를 지워 주세요.':!target?'지도를 대각선으로 끌어 현재 원을 놓으세요. 크기 고정을 끄면 직접 크기를 정할 수 있습니다.':noBase?'이 맵은 사용자 등록 자리로 시작합니다.':'원 안에 후보가 없거나 육로가 막혔습니다. 원과 적 위치, 제외 설정을 확인하세요.';
  list.innerHTML=`<div class="empty">${icon('target')}<h3>${title}</h3><p>${message}</p><button class="show-example">${trapped||water?'내 위치 설정':!target?'현재 원 그리기':'자리 등록'}</button></div>`;
  list.querySelector('button').onclick=()=>trapped||water?zoneCommand('me',true):!target?zoneCommand('now',true):beginRegistration();
}
function zoneOverlay(active){
  const state=circleState(),s={...state},scale=view.side/SIZE;
  const adjusting=gesture?.action==='circle'&&gesture.moved;
  let box=null;
  if(adjusting){
    Object.assign(s,shifted(gesture,gesture.last));
    box=s[gesture.circle];
  }else if((preview||hover)&&['now','next','avoid'].includes(zoneTool)){
    const [a,b]=preview||[hover,hover],r=distance(a,b);
    if(zoneTool==='avoid'){
      const over=r<1?enemyAt(a):-1;
      if(over>=0)s.avoid=s.avoid.map((c,i)=>i===over?{...c,hot:true}:c);
      else s.avoid=[...s.avoid,{...a,r:r>1?r:25}];
    }
    else{
      Object.assign(s,zoneDrag(s,zoneTool,a,b));
      box=s[zoneTool];
    }
  }
  const drawCircle=(c,stroke,fill,dash='')=>{
    const {x,y}=screen(c);
    return `<circle cx="${x}" cy="${y}" r="${c.r*scale}" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-dasharray="${dash}"/><path d="M${x-5} ${y}h10M${x} ${y-5}v10" stroke="${stroke}" stroke-width="2"/>`;
  };
  const dot=(p,color,r,content='')=>{
    const {x,y}=screen(p);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#111821" stroke-width="2"/><text x="${x}" y="${y+4}" fill="#10151a" font-size="12" font-weight="800" text-anchor="middle">${content}</text>`;
  };
  const grip=(c,color,r)=>{
    const {x,y}=screen(c);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#101822e6" stroke="${color}" stroke-width="2"/><path transform="translate(${x} ${y}) scale(${r/13})" d="M-7 0H7M0 -7V7M-7 0l3-2.6M-7 0l3 2.6M7 0l-3-2.6M7 0l-3 2.6M0-7l-2.6 3M0-7l2.6 3M0 7l-2.6-3M0 7l2.6-3" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>`;
  };
  let out='';
  if(s.now){
    const p=screen(s.now),r=s.now.r*scale;
    out+=`<mask id="zoneOutside"><rect width="100%" height="100%" fill="white"/><circle cx="${p.x}" cy="${p.y}" r="${r}" fill="black"/></mask><rect width="100%" height="100%" fill="#296cc865" mask="url(#zoneOutside)"/>`;
    out+=drawCircle(s.now,'#74caff','none');
  }
  if(s.next)out+=drawCircle(s.next,'#fff','#ffffff0f','9 4');
  if(box){
    const p=screen(box),r=box.r*scale;
    out+='<rect x="'+(p.x-r)+'" y="'+(p.y-r)+'" width="'+2*r+'" height="'+2*r+'" fill="#77e7ff0a" stroke="#83dcff" stroke-width="1.5" stroke-dasharray="5 3"/>';
    for(const dx of [-r,r])for(const dy of [-r,r])out+='<rect x="'+(p.x+dx-3)+'" y="'+(p.y+dy-3)+'" width="6" height="6" fill="#bfeaff"/>';
    const label='반경 '+lenText(box.r*8);
    out+='<text x="'+p.x+'" y="'+Math.max(25,p.y-r-9)+'" stroke="#0d1120" stroke-width="4" paint-order="stroke" fill="white" text-anchor="middle" font-size="14" font-weight="700">'+label+'</text>';
  }
  if((mode==='move'||mode==='pan')&&!browsing){
    const big=mode==='move'?13:10;
    if(s.now)out+=grip(s.now,'#80ceff',big);
    if(s.next)out+=grip(s.next,'white',big);
  }
  for(const c of s.avoid)out+=drawCircle(c,c.hot?'white':'#ff626c',c.hot?'#ff334280':'#fa33424a')+dot(c,c.hot?'white':'#ff7680',c.hot?12:10,'×');
  if(!browsing&&!preview&&!adjusting&&!(hover&&zoneTool!=='avoid')&&active){
    const dest=active.stops[0],trips=dest.trips||[];
    for(const p of sorted.slice(0,14))if(p!==active)out+=dot(p.stops[0].point,'#fff9',3.7);
    for(const t of trips){
      const pts=t.way.map(screen),line=pts.map(p=>p.x+','+p.y).join(' '),walk=t.mode==='walk';
      const color=walk?'#58ffca':'#ffda4f',width=walk?3:trips.length>1?7:4;
      const pattern=walk?'9 5':'';
      out+='<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="'+pattern+'">'+
        '<polyline points="'+line+'" stroke="#101416cf" stroke-width="'+(width+3)+'"/>'+
        '<polyline points="'+line+'" stroke="'+color+'" stroke-width="'+width+'"/>'+
        (t.leaves?'<polyline points="'+line+'" stroke="#ff5a62" stroke-width="'+width+'" mask="url(#zoneOutside)"/>':'')+'</g>'+(walk?'':wayArrows(pts,color,120));
    }
    const occupied=[screen(s.me||dest.point),screen(dest.point),...s.avoid.map(screen)];
    for(const t of trips){
      const color=t.mode==='walk'?'#58ffca':'#ffda4f';
      let n=0;
      for(let i=1;i<t.way.length-1;i++){
        const p=t.way[i],pt=screen(p);
        const room=occupied.every(q=>distance(q,pt)>37);
        if(room){
          out+=dot(p,color,9,++n);occupied.push(pt);
        }else if(view.side>2300&&trips.length===1)out+=dot(p,color,2.6);
      }
    }
  }
  if(s.me)out+=dot(s.me,'#60e2b2',12,'나');
  if(pending)out+=dot(pending,'white',5);
  return out;
}
function zoneWarning(active){
  const box=$('zoneWarn'),trips=zone&&!browsing&&!preview&&!gesture?.moved&&active?.stops[0].trips||[];
  const out=trips.filter(t=>t.leaves);
  box.hidden=!out.length;
  if(!out.length)return;
  const inside=Safety.inCircle(circleState().me,circleState().now);
  box.textContent='⚠ '+(inside?'자기장 밖을 지나는 경로':'자기장 밖에서 출발')+' · '+out.map(t=>(t.mode==='walk'?'도보 ':'차량 ')+lenText(t.outside)).join(' · ');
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
  $('moveCircles').hidden=!zone;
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
