'use strict';
let directoryPin=null;
function showRegion(id,focus=false){
  const selected=sorted.find(p=>p.id===id);
  if(!selected)return;
  directoryPin=id;
  choose(id,!focus,focus);
  if(focus&&small())canvas.scrollIntoView({block:'center'});
}
// Radius in map units. Small towns use the extent of their own roofs.
const regionRadius=s=>s.radius?s.radius/8:zone?7:s.roofs?Math.max(6,...s.roofs.map(([x,y])=>distance(s.point,{x,y})+3)):s.capacity>=3?20:10;
function tapRegion(p){
  let pick=null,score=Infinity;
  for(const row of sorted){
    const s=row.stops[0],d=distance(screen(s.point),p);
    if(d<=Math.max(22,regionRadius(s)*view.side/SIZE)&&d<score){pick=s.id;score=d}
  }
  if(pick)showRegion(pick);
  else if(directoryPin){directoryPin=null;schedulePaint()}
}
function drawDirectory(){
  const excludedView=$('regionFilter').value==='excluded';
  const panel=$('regionPop'),holder=$('markers'),seen=new Set();
  let outline='',pin=null;
  const scale=view.side/SIZE;
  for(const row of sorted){
    const s=row.stops[0],p=screen(s.point),selected=s.id===directoryPin;
    if(p.x< -25||p.x>view.w+25||p.y< -25||p.y>view.h+25)continue;
    if(selected)pin={s,p};
    let el=$('site'+s.id);seen.add('site'+s.id);
    if(!el){
      el=document.createElement('button');
      el.type='button';el.id='site'+s.id;el.dataset.site=s.id;
      holder.append(el);
    }
    const label=s.name+' · '+(s.nickname?s.nickname+' · ':'')+(excludedView?'제외 해제':'추천 제외');
    el.title=label;el.setAttribute('aria-label',label);el.setAttribute('aria-pressed',selected);
    el.className='sitePin '+(excludedView?'blocked':s.nickname?'community':!zone&&!s.roofs?'city':'cluster');
    el.style.left=p.x+'px';el.style.top=p.y+'px';
    const color=excludedView?'#ff6068':s.nickname?'#68f2b2':zone?'#6ae4ff':'#ffd459';
    const radius=Math.max(selected?12:7,regionRadius(s)*scale);
    outline+='<circle cx="'+p.x+'" cy="'+p.y+'" r="'+radius+'" stroke="'+color+'" stroke-width="'+(selected?2.4:1.1)+'" fill="'+color+'" fill-opacity=".18"/>';
    if(s.roofs&&scale>1.3)for(const [x,y] of s.roofs){
      const q=screen({x,y});
      outline+='<circle cx="'+q.x+'" cy="'+q.y+'" r="'+Math.max(3.5,scale*1.5)+'" fill="'+color+'44" stroke="'+color+'" stroke-width="1.5"/>';
    }
  }
  for(const btn of [...holder.children])if(!seen.has(btn.id))btn.remove();
  $('overlay').insertAdjacentHTML('beforeend',outline);
  panel.hidden=!pin;
  if(!pin)return;
  const {s,p}=pin;
  const near=sorted.filter(t=>distance(screen(t.stops[0].point),p)<=18).map(t=>t.id);
  const key=[s.id,excludedView,s.name,s.nickname,s.capacity,s.radius,...near].join('-');
  if(key!==panel.dataset.key){
    panel.dataset.key=key;panel.dataset.region=s.id;
    panel.innerHTML='<div><strong>'+esc(s.name)+'</strong><button aria-label="지역 닫기" data-dismiss>×</button></div>'+
      '<small>'+(s.nickname?(s.local?'로컬':'공개')+' · '+esc(s.nickname):zone?'기본 자리':s.roofs?'건물군 '+s.roofs.length+'동':'기본 지역')+
      (zone?'':' · '+s.capacity+'인 권장')+(s.radius?' · 반경 '+s.radius+'m':'')+'</small><div>'+
      '<button class="pinAction '+(excludedView?'restore':'')+'" data-act="toggle">'+(excludedView?'제외 해제':'추천 제외')+'</button>'+
      (s.nickname?'<button data-act="edit">수정</button>':'')+'<button data-closer>확대</button>'+
      (near.length>1?'<button title="붙어 있는 다른 지역 선택" data-cycle="'+near[(near.indexOf(s.id)+1)%near.length]+'">다음</button>':'')+'</div>';
  }
  const top=p.y<panel.offsetHeight+88?p.y+22:p.y-panel.offsetHeight-22;
  panel.style.left=clamp(p.x-panel.offsetWidth/2,7,view.w-panel.offsetWidth-7)+'px';
  panel.style.top=clamp(top,8,view.h-panel.offsetHeight-7)+'px';
}
function directoryStatus(){
  const on=listing();
  const exclude=$('regionFilter').value==='excluded';
  canvas.classList.toggle('directory',on);
  $('pinKey').hidden=!on;
  if(!on){$('regionPop').hidden=true;directoryPin=null;return}
  $('pinKey').classList.toggle('excluded',exclude);
  $('pinKey').textContent=exclude?'제외 지역 '+sorted.length+'곳 · 눌러서 해제':'지역 '+sorted.length+'곳 · 눌러서 제외';
}
function setupMapList(){
  $('markers').addEventListener('click',e=>{
    const site=e.target.closest('[data-site]');
    if(site&&e.detail===0)showRegion(site.dataset.site);
  });
  $('regionPop').onclick=e=>{
    const btn=e.target.closest('button');if(!btn)return;
    if(btn.dataset.act)handleRegion(btn);
    else if(btn.dataset.cycle)showRegion(btn.dataset.cycle);
    else if(btn.hasAttribute('data-closer'))showRegion(directoryPin,true);
    else{directoryPin=null;schedulePaint()}
  };
}
