'use strict';
// Browser data stays separate from the shared directory, including per-map exclusions.
const memory={};
function readSetting(key,fallback){
  try{return JSON.parse(localStorage.getItem('dropmap:'+key))??fallback}catch{return memory[key]??fallback}
}
function writeSetting(key,value,required=false){
  try{localStorage.setItem('dropmap:'+key,JSON.stringify(value))}
  catch{
    if(required)throw new Error('브라우저 저장 공간을 확인해 주세요.');
    memory[key]=value;
  }
}
const kind=()=>zone?'zone':'drop';
const directory=(key=map,type=kind())=>type+'-'+key;
const localRows=(key=directory())=>readSetting('local-'+key,[]);
const extraRows=()=>[...localRows(),...(community[directory()]||[])];
const excluded=()=>readSetting('excluded-'+directory(),[]);
const skipCustom=()=>readSetting('hide-user',false);
function filterPlaces(points){
  const gone=new Set(excluded()),hide=skipCustom();
  return points.filter(s=>!gone.has(s.id)&&!(hide&&s.nickname));
}
function setExclusion(key,id,remove){
  const updated=new Set(readSetting('excluded-'+key,[]));
  if(remove)updated.delete(id);else updated.add(id);
  writeSetting('excluded-'+key,[...updated]);
}
function regionList(){
  const term=$('placeSearch').value.trim().toLowerCase(),f=$('regionFilter').value;
  const block=new Set(excluded());
  const base=zone?zoneCatalog():Planner.catalog(maps[map].places,extraRows(),route);
  return base.filter(s=>{
    if(block.has(s.id)!==(f==='excluded'))return false;
    if(term&&!(s.name+' '+(s.en||'')+' '+(s.nickname||'')).toLowerCase().includes(term))return false;
    if(f==='shared')return s.nickname&&!s.local;
    if(f==='local')return s.local;
    if(f==='compound')return s.roofs;
    return f==='all'||f==='excluded'||s.capacity===+f;
  }).sort((a,b)=>Number(!!b.nickname)-Number(!!a.nickname) || (a.nickname?Number(b.id.slice(1))-Number(a.id.slice(1)):(a.km??0)-(b.km??0)))
    .map(s=>({id:s.id,stops:[{...s,members:[]}]}));
}
function regionButtons(s){
  const block=excluded().includes(s.id);
  const mine=readSetting('my-votes',{})[s.id]||0;
  const vote=(dir,label,n)=>`<button data-act="${dir}" title="${label}" aria-label="${esc(label)} ${n}" aria-pressed="${mine===dir}">${label} ${n}</button>`;
  return `<div class="regionButtons" data-region="${s.id}">
    ${s.nickname?vote(1,'추천',s.up||0)+vote(-1,'비추천',s.down||0):''}
    <button data-act="toggle">${block?'제외 해제':'추천 제외'}</button>
    ${s.local?'<button data-act="publish">전체 공개</button>':''}
    ${s.nickname?'<button data-act="delete">삭제</button>':''}
  </div>`;
}
function updateDirectoryUI(){
  $('hideUsers').checked=skipCustom();
  $('openExcluded').textContent='제외 지역 '+excluded().length;
  $('openExcluded').setAttribute('aria-pressed',browsing&&$('regionFilter').value==='excluded');
  $('placeSearch').hidden=!browsing;
  $('placeSearch').placeholder=$('regionFilter').value==='excluded'?'제외한 지역 검색':'지역명 또는 등록자 검색';
  $('regionFilter').hidden=!browsing;
  for(const opt of $('regionFilter').options)opt.hidden=zone&&['1','2','3','4','compound'].includes(opt.value);
  $('rangeSetting').hidden=browsing||zone;
  $('bannerText').hidden=!browsing&&!zone;
  if(browsing)$('bannerText').textContent=zone?'자기장 · 자리 관리':'낙하 · 파밍지 관리';
  $('dropControls').hidden=zone;
  $('zoneControls').hidden=!zone;
}
function openDirectory(filter='all',id=null){
  cancel();changeMode('pan');browsing=true;directoryPin=id;sizeView(true);
  $('regionFilter').value=filter;$('placeSearch').value='';
  refresh(id);if(id&&current())reveal(current(),true);syncPlaces(map);
  if(small())canvas.scrollIntoView({block:'center'});
}
const generations=new Map();
// The public server says what it can store. An older one would drop sizes and passwords without a word.
let serverFeatures=[];
const supports=name=>serverFeatures.includes(name);
async function syncPlaces(key,requested=null){
  const type=kind(),dir=directory(key,type);
  if(location.protocol==='file:'){
    $('syncNotice').hidden=false;$('syncNotice').textContent='로컬 저장만 가능합니다. 공개 지역은 웹사이트에서 확인하세요.';return;
  }
  const gen=(generations.get(dir)||0)+1;
  generations.set(dir,gen);
  try{
    let after=0,more=true;
    const rows=[];
    while(more){
      const response=await fetch(placesAPI+'?map='+key+'&kind='+type+'&after='+after,{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw new Error();
      const data=await response.json();
      rows.push(...data.places);serverFeatures=data.features||[];
      after=rows.at(-1)?.id||0;more=data.more;
    }
    if(generations.get(dir)!==gen)return;
    const changed=JSON.stringify(community[dir]||[])!==JSON.stringify(rows);
    community[dir]=rows;
    if(dir!==directory())return;
    $('syncNotice').hidden=true;
    if(changed){
      const active=new Set(rows.map(p=>'u'+p.id));
      writeSetting('excluded-'+dir,excluded().filter(id=>!id.startsWith('u')||active.has(id)));
      const y=list.scrollTop;refresh(requested||chosen);if(!requested)list.scrollTop=y;
    }
  }catch{
    if(dir===directory()&&generations.get(dir)===gen){
      $('syncNotice').textContent='공개 지역을 불러오지 못했습니다. 로컬 지역은 계속 사용할 수 있습니다.';
      $('syncNotice').hidden=false;
    }
  }
}
async function sendPlace(values){
  if(location.protocol==='file:')throw new Error('공개 기능은 웹사이트에서 사용할 수 있습니다.');
  let res,data;
  try{
    res=await fetch(placesAPI,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values),signal:AbortSignal.timeout(15000)});
    data=await res.json();
  }catch{throw new Error('서버에 연결하지 못했습니다. 지역 목록을 확인해 주세요.')}
  if(!res.ok)throw new Error(data.error||'요청을 처리하지 못했습니다.');
  return data;
}
const lockNote='삭제하려면 비밀번호가 필요합니다. 비워 두면 운영자만 삭제할 수 있고, 잊은 비밀번호는 찾을 수 없습니다.';
function checkPass(text){
  if(text&&(text.length<4||text.length>32))throw new Error('삭제 비밀번호는 4~32자로 입력하세요.');
  return text;
}
const SIZE_MIN=10,SIZE_MAX=400,SIZE_START=80;
const spotSize=()=>clamp(Math.round(+$('spotSize').dataset.metres||SIZE_START),SIZE_MIN,SIZE_MAX);
// The preview always covers 8000 m in 1200 px, so the circle is drawn to scale on the map.
function showSize(metres=spotSize(),typing=false){
  const n=clamp(Math.round(metres),SIZE_MIN,SIZE_MAX),ring=$('sizePreview').firstElementChild,width=1200;
  $('spotSize').dataset.metres=$('spotSize').value=n;
  if(!typing)$('spotMetres').value=n;
  ring.style.width=ring.style.height=2*n*width/8000+'px';
  if(picked){
    const box=$('sizePreview');
    box.style.backgroundImage='url(./assets/'+map+'.webp)';
    box.style.backgroundPosition='calc(50% + '+(500-picked.x)*width/1000+'px) calc(50% + '+(500-picked.y)*width/1000+'px)';
  }
  schedulePaint();
}
function scopeChange(){
  const personal=document.querySelector('input[name=scope]:checked').value==='local';
  const lock=supports('password');
  $('lockField').hidden=personal||!lock;
  $('spotPass').disabled=personal||!lock;
  $('consent').textContent=personal?'이 브라우저에만 저장됩니다. 지역 목록에서 나중에 전체 공개로 바꿀 수 있습니다.':
    '지역과 닉네임이 모두에게 공개되고 누구나 평가할 수 있습니다. '+(lock?lockNote:'공개 서버가 아직 업데이트되지 않아 지역 크기와 삭제 비밀번호는 저장되지 않으며, 누구나 삭제할 수 있습니다.');
  $('submitPlace').textContent=personal?'개인 로컬로 등록':'전체 공개로 등록';
}
async function saveRegion(e){
  e.preventDefault();
  if(saving||!picked)return;
  const dir=directory(),fd=new FormData(e.target),personal=fd.get('scope')==='local';
  const values={...picked,map,kind:kind(),name:$('spotName').value.trim(),nickname:$('nickname').value.trim(),capacity:zone?1:Number(fd.get('seats')),radius:spotSize()};
  saving=true;$('submitPlace').disabled=true;$('pickAgain').disabled=true;$('formError').hidden=true;
  try{
    if(![values.name,values.nickname].every(s=>/^[\p{L}\p{N}_.()\- ]+$/u.test(s)&&/[\p{L}\p{N}]/u.test(s)))throw new Error('지역명과 닉네임에 글자나 숫자를 입력하세요. 특수문자는 _ . ( ) - 만 허용됩니다.');
    let id;
    if(personal){
      const rows=localRows(dir);
      if(rows.some(p=>distance(p,values)<5))throw new Error('40m 안에 로컬 등록지가 이미 있습니다.');
      const row={...values,local:true,id:Date.now(),up:0,down:0};
      writeSetting('local-'+dir,[...rows,row],true);id='l'+row.id;
    }else{
      const password=supports('password')?checkPass($('spotPass').value):'';
      const {place}=await sendPlace(password?{...values,password}:values);
      (community[dir]??=[]).push(place);id='u'+place.id;
    }
    if(dir!==directory())return;
    $('spotName').value=$('spotPass').value='';showSize(SIZE_START);$('scope').querySelector('[value=local]').checked=true;
    scopeChange();$('addBox').close();
    openDirectory(personal?'local':'shared',id);reveal(current(),true);
    notify(personal?'이 브라우저에 저장했습니다.':'지역을 전체 공개로 등록했습니다.');
  }catch(err){$('formError').textContent=err.message;$('formError').hidden=false}
  finally{saving=false;$('submitPlace').disabled=false;$('pickAgain').disabled=false}
}
// With `run` the dialog stays open until the action succeeds, so a wrong password can be corrected.
function confirmRegion(title,copy,label,{password='',run=null}={}){
  $('confirmTitle').textContent=title;$('confirmText').textContent=copy;
  const box=$('confirmBox'),go=$('confirmAction'),field=$('confirmPass'),error=$('confirmError');
  go.textContent=label;go.disabled=false;
  $('confirmPassField').hidden=!password;$('confirmPassField').firstElementChild.textContent=password;
  field.value='';error.hidden=true;
  box.returnValue='';box.showModal();
  if(password)field.focus();
  go.onclick=async()=>{
    if(go.disabled)return;
    go.disabled=true;error.hidden=true;
    try{await run?.(field.value);box.close('yes')}
    catch(err){error.textContent=err.message;error.hidden=false;if(password)field.select()}
    finally{go.disabled=false}
  };
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();go.click()}};
  return new Promise(resolve=>box.addEventListener('close',()=>{field.value='';resolve(box.returnValue==='yes')},{once:true}));
}
let mutating=false;
async function handleRegion(btn){
  if(mutating)return;
  const action=btn.dataset.act,id=btn.closest('[data-region]').dataset.region;
  const s=sorted.find(t=>t.id===id)?.stops[0];
  if(!s)return;
  const dir=directory(),top=list.scrollTop;
  const key=Number(id.slice(1)),address={map,kind:kind(),id:key};
  mutating=true;btn.disabled=true;
  try{
    if(action==='toggle'){
      const restore=excluded().includes(id);
      if(directoryPin===id)directoryPin=null;
      setExclusion(dir,id,restore);notify(restore?'추천 제외를 해제했습니다.':'이 지역을 추천에서 제외했습니다.');
    }else if(action==='delete'&&s.nickname){
      const scope=s.local?'이 브라우저에서':'모든 사용자의 공개 목록에서';
      const lock=!s.local&&supports('password');
      const ok=await confirmRegion('등록 지역 삭제',s.name+' 지역을 '+scope+' 삭제합니다. 되돌릴 수 없습니다.'+(lock&&!s.locked?' 비밀번호 없이 등록된 지역이라 운영자만 삭제할 수 있습니다.':''),'삭제',{
        password:lock?(s.locked?'삭제 비밀번호':'운영자 비밀번호'):'',
        run:async password=>{
          if(s.local)return writeSetting('local-'+dir,localRows(dir).filter(r=>r.id!==key),true);
          if(lock&&!password)throw new Error('비밀번호를 입력하세요.');
          await sendPlace(lock?{...address,action,password}:{...address,action});
          community[dir]=(community[dir]||[]).filter(p=>p.id!==key);
        }
      });
      if(!ok)return;
      setExclusion(dir,id,true);notify('삭제했습니다.');
    }else if(action==='publish'&&s.local){
      const lock=supports('password');let place;
      const ok=await confirmRegion('전체 공개로 전환','‘'+s.name+'’ 위치와 등록자 닉네임 ‘'+s.nickname+'’이 공개되고 누구나 평가할 수 있습니다. '+(lock?lockNote:'공개 서버가 아직 업데이트되지 않아 누구나 삭제할 수 있습니다.'),'전체 공개',{
        password:lock?'삭제 비밀번호 (선택, 4~32자)':'',
        run:async text=>{
          const password=checkPass(text),values={map:address.map,kind:address.kind,x:s.point.x,y:s.point.y,capacity:s.capacity,name:s.name,nickname:s.nickname};
          if(s.radius)values.radius=s.radius;
          if(password)values.password=password;
          ({place}=await sendPlace(values));
        }
      });
      if(!ok)return;
      (community[dir]??=[]).push(place);
      writeSetting('local-'+dir,localRows(dir).filter(r=>r.id!==key),true);
      const hidden=readSetting('excluded-'+dir,[]).includes(id);
      if(hidden){setExclusion(dir,id,true);setExclusion(dir,'u'+place.id,false)}
      if(dir===directory())openDirectory(hidden?'excluded':'shared','u'+place.id);
      notify('전체 공개로 전환했습니다.');return;
    }else if(s.nickname&&['1','-1'].includes(action)){
      const votes=readSetting('my-votes',{}),vote=votes[id]===+action?0:+action;
      if(s.local){
        writeSetting('local-'+dir,localRows(dir).map(r=>r.id===key?{...r,up:Number(vote===1),down:Number(vote===-1)}:r),true);
      }else{
        const voter=readSetting('voter',null)||crypto.randomUUID();
        writeSetting('voter',voter,true);
        const {rating}=await sendPlace({...address,action:'vote',voter,vote});
        const row=community[dir]?.find(p=>p.id===key);if(row)Object.assign(row,rating);
      }
      writeSetting('my-votes',{...votes,[id]:vote});
    }
    if(dir===directory()){
      refresh(chosen);list.scrollTop=top;
      if(action!=='toggle'&&!s.local)syncPlaces(map);
    }
  }catch(err){notify(err.message)}
  finally{mutating=false;btn.disabled=false}
}
function setupRegions(){
  $('scope').onchange=scopeChange;scopeChange();
  $('spotForm').onsubmit=saveRegion;
  $('spotSize').oninput=e=>showSize(e.target.valueAsNumber);
  $('spotMetres').oninput=e=>{const n=e.target.valueAsNumber;if(n>=SIZE_MIN&&n<=SIZE_MAX)showSize(n,true)};
  $('spotMetres').onchange=()=>showSize();
  // Dragging on the preview sets the edge of the circle.
  $('sizePreview').onpointerdown=$('sizePreview').onpointermove=e=>{
    if(!e.buttons)return;
    if(e.type==='pointerdown')e.currentTarget.setPointerCapture(e.pointerId);
    const r=e.currentTarget.getBoundingClientRect();
    showSize(Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)*8000/1200);
  };
  $('openExcluded').onclick=()=>openDirectory(browsing&&$('regionFilter').value==='excluded'?'all':'excluded');
  $('hideUsers').onchange=e=>{writeSetting('hide-user',e.target.checked);refresh();if(!browsing)reveal(current())};
  $('placeSearch').oninput=()=>{directoryPin=null;sizeView(true);refresh();if(sorted.length===1){directoryPin=chosen;reveal(current())}};
  $('regionFilter').onchange=()=>{
    $('placeSearch').value='';
    directoryPin=null;sizeView(true);refresh();
  };
  for(const id of ['browse','browseZone'])$(id).onclick=()=>openDirectory();
  window.addEventListener('storage',e=>{if(e.key?.startsWith('dropmap:'))refresh(chosen)});
}
