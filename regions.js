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
    ${s.nickname?'<button data-act="edit">수정</button>':''}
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
  refresh(id);if(id&&current())reveal(current(),true);syncPlaces();
  if(small())canvas.scrollIntoView({block:'center'});
}
// With `run` the dialog stays open until the action succeeds, so a wrong password can be corrected.
function confirmRegion(title,copy,label,{password='',run=null}={}){
  $('confirmTitle').textContent=title;$('confirmText').textContent=copy;
  const box=$('confirmBox'),go=$('confirmAction'),field=$('confirmPass'),error=$('confirmError');
  go.textContent=label;go.disabled=false;
  $('confirmPassField').hidden=!password;$('confirmPassField').firstElementChild.textContent=password;
  field.value='';error.hidden=true;
  box.showModal();
  if(password)field.focus();
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();go.click()}};
  return new Promise(resolve=>{
    // Browsers may deliver `close` late, so success answers straight away and `close` covers cancelling.
    box.onclose=()=>{field.value='';resolve(false)};
    go.onclick=async()=>{
      if(go.disabled)return;
      go.disabled=true;error.hidden=true;
      try{await run?.(field.value);resolve(true);box.close()}
      catch(err){error.textContent=err.message;error.hidden=false;if(password)field.select()}
      finally{go.disabled=false}
    };
  });
}
const passwordHint='비밀번호 (등록한 GitHub 계정이면 비워도 됩니다)';
const crowded=(dir,at,self)=>(community[dir]||[]).some(p=>p.id!==self&&distance(p,at)<5);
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
    }else if(action==='edit'&&s.nickname){
      openEditor(regionAt(s.point.x,s.point.y,regionRadius(s)*8),s);
      return;
    }else if(action==='delete'&&s.nickname){
      const ok=await confirmRegion('등록 지역 삭제',s.name+' 지역을 '+(s.local?'이 브라우저에서 삭제합니다. 되돌릴 수 없습니다.':'모든 사용자의 공개 목록에서 삭제합니다. 되돌릴 수 없습니다. '+githubNote),'삭제',{
        password:s.local?'':passwordHint,
        run:async password=>{
          if(s.local)return writeSetting('local-'+dir,localRows(dir).filter(r=>r.id!==key),true);
          await askGitHub({...address,action,password},s.name+' 삭제');
        }
      });
      if(!ok||!s.local)return;
      setExclusion(dir,id,true);notify('삭제했습니다.');
    }else if(action==='publish'&&s.local){
      await confirmRegion('전체 공개로 전환','‘'+s.name+'’ 위치와 등록자 닉네임 ‘'+s.nickname+'’이 공개되고 누구나 평가할 수 있습니다. '+lockNote+' '+githubNote,'전체 공개',{
        password:'수정·삭제 비밀번호 (선택, 4~32자)',
        run:async text=>{
          const values={...address,action:'create',name:s.name,nickname:s.nickname,x:s.point.x,y:s.point.y,capacity:s.capacity,password:checkPass(text)};
          delete values.id;
          if(s.radius)values.radius=s.radius;
          if(crowded(dir,values))throw new Error('40m 안에 공개 지역이 이미 있습니다.');
          await askGitHub(values,s.name+' 등록',{local:key});
        }
      });
      return;
    }else if(s.nickname&&['1','-1'].includes(action)){
      const votes=readSetting('my-votes',{}),vote=votes[id]===+action?0:+action;
      if(s.local){
        writeSetting('local-'+dir,localRows(dir).map(r=>r.id===key?{...r,up:Number(vote===1),down:Number(vote===-1)}:r),true);
      }else{
        await confirmRegion(vote?(vote===1?'추천':'비추천'):'평가 취소','‘'+s.name+'’ 지역의 평가를 보냅니다. GitHub 계정마다 한 표입니다. '+githubNote,'보내기',{
          run:()=>askGitHub({...address,action:'vote',vote},s.name+(vote?(vote===1?' 추천':' 비추천'):' 평가 취소'))
        });
        return;
      }
      writeSetting('my-votes',{...votes,[id]:vote});
    }
    if(dir===directory()){
      refresh(chosen);list.scrollTop=top;
    }
  }catch(err){notify(err.message)}
  finally{mutating=false;btn.disabled=false}
}
function setupRegions(){
  $('openExcluded').onclick=()=>openDirectory(browsing&&$('regionFilter').value==='excluded'?'all':'excluded');
  $('hideUsers').onchange=e=>{writeSetting('hide-user',e.target.checked);refresh();if(!browsing)reveal(current())};
  $('placeSearch').oninput=()=>{directoryPin=null;sizeView(true);refresh();if(sorted.length===1){directoryPin=chosen;reveal(current())}};
  $('regionFilter').onchange=()=>{
    $('placeSearch').value='';
    directoryPin=null;sizeView(true);refresh();
  };
  for(const id of ['browse','browseZone'])$(id).onclick=()=>openDirectory();
  window.addEventListener('storage',e=>{if(e.key?.startsWith('dropmap:')){refresh(chosen);showRequests()}});
}
