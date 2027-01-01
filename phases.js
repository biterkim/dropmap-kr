'use strict';
// Estimated metres, rounded only after applying all prior phase multipliers.
const Circles=(()=>{
  let initial=5820;
  const defaults=[.33,.55,.6,.6,.65,.65,.65,.65].map(k=>Math.round(initial*=k));
  function valid(values){
    return Array.isArray(values)&&values.length===8&&values.every((n,i)=>Number.isInteger(n)&&n>=1&&n<=6000&&(!i||n<values[i-1]));
  }
  function contain(c,parent){
    if(!parent)return c;
    const r=Math.min(c.r,parent.r),dx=c.x-parent.x,dy=c.y-parent.y;
    const k=Math.min(1,(parent.r-r)/(Math.hypot(dx,dy)||1));
    return {x:parent.x+dx*k,y:parent.y+dy*k,r};
  }
  // A fixed radius centres on the dragged box. Otherwise the first corner stays put and the box is square.
  function box(a,b,r){
    const end=b||a,dx=end.x-a.x,dy=end.y-a.y;
    if(r)return {x:a.x+dx/2,y:a.y+dy/2,r};
    const half=Math.max(Math.abs(dx),Math.abs(dy))/2;
    return {x:a.x+(dx<0?-half:half),y:a.y+(dy<0?-half:half),r:half};
  }
  function place(s,which,c){
    if(which==='next')return {...s,next:s.now?contain(c,s.now):null};
    return {...s,now:c,next:s.next?contain(s.next,c):null};
  }
  return {defaults,valid,contain,box,place};
})();
if(typeof module!=='undefined')module.exports=Circles;
let radii=Circles.defaults,travelMode='both';
// Seconds before each phase starts closing in a normal match on 8 x 8 km maps.
const phaseWaits=[240,80,80,80,80,60,40,30,30];
const fixedRadius=(s,tool)=>s.lock?radii[s.phase+(tool==='next'?1:0)]/8:0;
function fitPhase(s){
  if(!s.lock)return;
  if(s.now)s.now={...s.now,r:fixedRadius(s,'now')};
  if(s.phase===7)s.next=null;
  if(s.next&&s.now)s.next=Circles.contain({...s.next,r:fixedRadius(s,'next')},s.now);
}
function zoneForm(){
  const s=circleState();
  for(const [i,o] of [...$('phaseSelect').options].entries())o.textContent=(i+1)+'페이즈 · '+lenText(radii[i]);
  $('phaseSelect').value=s.phase;$('phaseSelect').disabled=!s.lock;
  $('lockPhase').checked=s.lock;
  $('phaseRow').hidden=$('routeStyle').hidden=$('travelClock').hidden=$('zoneReadout').hidden=browsing;
  $('advance').disabled=!s.lock||!s.next||s.phase>=7;
  $('zoneTools').querySelector('[data-tool=next]').disabled=!s.now||s.lock&&s.phase===7;
  $('moveCircles').disabled=!s.now;
  $('timeLeft').value=s.time??'';
  $('timeLeft').placeholder='예) '+phaseWaits[s.phase+1];
}
function zoneDrag(s,tool,a,b){
  const c=Circles.box(a,b,fixedRadius(s,tool));
  return Circles.place(s,tool,c);
}
function circleHit(p){
  // The handle in the middle always works. In move mode the whole inside does, too.
  const s=circleState();
  for(const which of ['next','now'])if(s[which]&&distance(p,screen(s[which]))<=16)return which;
  if(mode!=='move')return null;
  for(const which of ['next','now'])if(s[which]&&distance(p,screen(s[which]))<=s[which].r*view.side/SIZE+9)return which;
  return null;
}
const zoneHover=()=>zone&&!browsing&&mode==='draw'&&(zoneTool==='avoid'||['now','next'].includes(zoneTool)&&circleState().lock);
function dropCircle(g,p){
  const s=circleState(),next=shifted(g,p);
  rememberZone();Object.assign(s,next);hint();
  if(!browsing)refresh(chosen);
}
function shifted(g,p){
  const s=circleState(),a=s[g.circle],dx=(p.x-g.p.x)*SIZE/view.side,dy=(p.y-g.p.y)*SIZE/view.side;
  return Circles.place(s,g.circle,{...a,x:clamp(a.x+dx,0,1000),y:clamp(a.y+dy,0,1000)});
}
function phaseChanged(step=false){
  const s=circleState();
  rememberZone();
  if(step){
    s.phase++;s.now=s.next;s.next=null;s.time=null;
  }else{
    s.phase=Number($('phaseSelect').value);
    s.lock=$('lockPhase').checked;
  }
  fitPhase(s);cancel();changeMode('pan');refresh();
  if(!s.now)zoneCommand('now');
  else if(!s.next&&(!s.lock||s.phase<7))zoneCommand('next');
}
function editRadii(values){
  $('phaseError').hidden=true;
  $('radii').innerHTML=values.map((n,i)=>'<label><span>'+(i+1)+'페이즈</span><input type="number" aria-label="'+(i+1)+'페이즈 반경" min="1" max="6000" required inputmode="numeric" value="'+n+'"> m</label>').join('');
}
function setupPhases(){
  const saved=readSetting('radii',null);
  if(Circles.valid(saved))radii=saved;
  $('phaseSelect').innerHTML=radii.map((_,i)=>'<option value="'+i+'">'+(i+1)+'페이즈</option>').join('');
  $('phaseSelect').onchange=$('lockPhase').onchange=()=>phaseChanged();
  $('advance').onclick=()=>phaseChanged(true);
  $('moveCircles').onclick=()=>{
    if(browsing){browsing=false;refresh()}
    cancel();changeMode(mode==='move'?'pan':'move');
    if(mode==='move')hint('옮길 원을 끌어 주세요');
  };
  $('phaseSettings').onclick=()=>{editRadii(radii);$('phaseBox').showModal()};
  const apply=(values,text)=>{
    const message=$('phaseError');message.hidden=false;
    if(!Circles.valid(values)){message.textContent='반경은 1~6,000m 정수로, 다음 페이즈가 더 작아야 합니다.';return}
    try{writeSetting('radii',values,true)}catch(err){message.textContent=err.message;return}
    radii=values;
    for(const s of Object.values(zoneState))fitPhase(s);
    $('phaseBox').close();cancel();changeMode(zone||browsing?'pan':'draw');refresh(chosen);
    if(!circleState().now)zoneCommand('now');
    notify(text);
  };
  $('resetRadii').onclick=()=>apply([...Circles.defaults],'원 크기를 기본값으로 되돌렸습니다.');
  $('phaseForm').onsubmit=e=>{
    e.preventDefault();
    apply(Array.from($('radii').querySelectorAll('input'),n=>n.valueAsNumber),'페이즈별 반경을 저장했습니다.');
  };
  $('travelMode').onclick=e=>{
    const btn=e.target.closest('[data-v]');if(!btn)return;
    for(const b of $('travelMode').children)b.setAttribute('aria-pressed',b===btn);
    travelMode=btn.dataset.v;refresh(chosen);reveal(current());
  };
  $('strategy').onchange=()=>{refresh(chosen);reveal(current())};
  $('timeLeft').oninput=e=>{
    const s=circleState(),v=e.target.valueAsNumber;
    s.time=Number.isFinite(v)&&v>=0&&v<=1800?v:null;
    if(chosen)choose(chosen,true);
  };
  $('timeLeft').onchange=()=>{$('timeLeft').value=circleState().time??''};
}
