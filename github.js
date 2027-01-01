'use strict';
// Public regions live in this repository. Reading is a plain file. Writing is an issue that
// GitHub Actions checks, because GitHub Pages cannot run code for visitors.
const REPO='biterkim/dropmap-kr';
const PLACES_FILE='https://raw.githubusercontent.com/'+REPO+'/refs/heads/data/places.json';
const PLACES_NOW='https://api.github.com/repos/'+REPO+'/contents/places.json?ref=data';
const NEW_ISSUE='https://github.com/'+REPO+'/issues/new';
// Anyone may encrypt with this key. Only the repository's DROPMAP_SECRET can decrypt.
const PLACES_KEY='BBWwP8LhrhJNDQ-8nq-hWESp_FDn7wdYUrXFUmJpI2yTs_SKA7RLs_It-d5QlIuBmt7HKdxJVzsFClgXFDVpHfM';
async function seal(text){
  const plain=new TextEncoder(),curve={name:'ECDH',namedCurve:'P-256'};
  const raw=Uint8Array.from(atob(PLACES_KEY.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const own=await crypto.subtle.generateKey(curve,false,['deriveBits']),point=new Uint8Array(await crypto.subtle.exportKey('raw',own.publicKey));
  const bits=await crypto.subtle.deriveBits({name:'ECDH',public:await crypto.subtle.importKey('raw',raw,curve,false,[])},own.privateKey,256);
  const key=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:point,info:plain.encode('dropmap')},
    await crypto.subtle.importKey('raw',bits,'HKDF',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const box=[...point,...iv,...new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain.encode(text)))];
  return btoa(String.fromCharCode(...box)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

const githubNote='버튼을 누르면 GitHub 탭이 열립니다. 로그인하고 초록색 Create 버튼을 누르면 1~2분 안에 반영됩니다. 요청한 GitHub 계정은 공개됩니다.';
const lockNote='수정하거나 삭제하려면 비밀번호가 필요합니다. 등록한 GitHub 계정과 운영자는 비밀번호 없이 할 수 있습니다.';
const DAY=86400000,MINUTE=60000;
// Requests the visitor still has to submit, or that GitHub is still working on.
const requests=()=>readSetting('requests',[]).filter(r=>Date.now()-r.at<2*DAY);
const expecting=()=>requests().some(r=>!r.error&&Date.now()-r.at<30*MINUTE);
let placesRev=-1,readAt=0,reading=false,wanted=null,watchTimer;
function showPlaces(data){
  // The plain file can be five minutes behind, so never go back to an older one.
  if(data.rev<placesRev)return;
  placesRev=data.rev;
  const groups={},dir=directory(),before=JSON.stringify(community[dir]||[]);
  for(const {votes={},pass,by,...p} of data.places){
    const given=Object.values(votes);
    (groups[directory(p.map,p.kind)]??=[]).push({...p,locked:!!pass,up:given.filter(v=>v===1).length,down:given.filter(v=>v===-1).length});
  }
  for(const type of ['drop','zone'])for(const key in maps){
    const name=directory(key,type),rows=community[name]=groups[name]||[];
    const active=new Set(rows.map(p=>'u'+p.id)),block=readSetting('excluded-'+name,[]),left=block.filter(id=>!id.startsWith('u')||active.has(id));
    if(left.length<block.length)writeSetting('excluded-'+name,left);
  }
  if(before!==JSON.stringify(community[dir])){
    const y=list.scrollTop;refresh(wanted||chosen);if(!wanted)list.scrollTop=y;
  }
  wanted=null;
  settleRequests(data.log);
}
async function readPlaces(fresh){
  const pull=async(url,headers={})=>{
    const res=await fetch(url,{headers,cache:'no-cache',signal:AbortSignal.timeout(12000)});
    if(!res.ok)throw new Error();
    return res.json();
  };
  // The API has no delay but allows only 60 reads an hour, so use it just after a request.
  if(fresh)try{return await pull(PLACES_NOW,{Accept:'application/vnd.github.raw+json'})}catch{}
  return pull(PLACES_FILE);
}
async function syncPlaces(requested){
  const fresh=expecting()||Date.now()<readSetting('fresh-until',0);
  if(requested!==undefined)wanted=placesRev<0?requested:null;
  // One file holds every map, so switching maps needs no new read.
  if(reading||placesRev>=0&&Date.now()-readAt<(expecting()?5000:MINUTE))return;
  reading=true;
  try{
    const data=await readPlaces(fresh);
    readAt=Date.now();$('syncNotice').hidden=true;showPlaces(data);
  }catch{
    if(placesRev<0){
      $('syncNotice').textContent='공개 지역을 불러오지 못했습니다. 로컬 지역은 계속 사용할 수 있습니다.';
      $('syncNotice').hidden=false;
    }
  }finally{reading=false}
}
function watchRequests(){
  clearTimeout(watchTimer);
  if(!expecting())return;
  const newest=Math.max(...requests().map(r=>r.at));
  watchTimer=setTimeout(async()=>{if(!document.hidden)await syncPlaces();watchRequests()},Date.now()-newest<4*MINUTE?15000:MINUTE);
}
function dropRequest(id){writeSetting('requests',requests().filter(r=>r.id!==id));showRequests()}
function showRequests(){
  const rows=requests();
  $('requests').hidden=!rows.length;
  $('requests').replaceChildren(...rows.map(r=>{
    const el=document.createElement('div'),button=(text,run)=>{const b=document.createElement('button');b.textContent=text;b.onclick=run;return b};
    el.innerHTML='<strong></strong><p></p><div></div>';el.classList.toggle('failed',!!r.error);
    el.children[0].textContent=r.label;
    el.children[1].textContent=r.error||'GitHub 탭에서 로그인하고 초록색 Create 버튼을 누르세요. 제출하면 1~2분 안에 반영됩니다.';
    if(!r.error){
      const a=document.createElement('a');a.href=r.url;a.target='_blank';a.rel='noopener';a.textContent='GitHub 열기';el.children[2].append(a);
    }else if(['create','update'].includes(r.values.action))el.children[2].append(button('다시 입력',()=>retryRequest(r)));
    el.children[2].append(button('닫기',()=>dropRequest(r.id)));
    return el;
  }));
}
function retryRequest(r){
  const v=r.values;
  if(zone!==(v.kind==='zone'))setPlanner(v.kind==='zone');
  if(map!==v.map)loadMap(v.map);
  const row=v.id&&community[r.dir]?.find(p=>p.id===v.id);
  if(v.id&&!row){notify('이미 삭제된 지역입니다.');return dropRequest(r.id)}
  openEditor(regionAt(v.x,v.y,v.radius),row?{...row,id:'u'+row.id}:null);
  setForm({name:v.name,nickname:v.nickname,seats:v.capacity});
  if(!row){$('scope').querySelector('[value=public]').checked=true;scopeChange()}
  fillRegion();dropRequest(r.id);
}
// Encrypts a request and opens it as a ready-made issue. The visitor submits it with a GitHub account.
async function askGitHub(values,label,extra={}){
  if(!globalThis.crypto?.subtle)throw new Error('이 브라우저에서는 공개 요청을 만들 수 없습니다.');
  const id=crypto.randomUUID(),at=Date.now(),{password,...open}=values;
  const text=await seal(JSON.stringify({...values,request:id,at}));
  const url=NEW_ISSUE+'?'+new URLSearchParams({title:'[DropMap] '+label,
    body:'DropMap에서 만든 요청입니다. 내용은 그대로 두고 초록색 버튼을 눌러 제출하세요. 1~2분 안에 자동으로 처리됩니다.\n\n```dropmap\n'+text+'\n```\n'});
  writeSetting('requests',[...requests(),{id,at,url,label,dir:directory(values.map,values.kind),values:open,...extra}],true);
  showRequests();watchRequests();
  window.open(url,'_blank','noopener');
  if(small())setTimeout(()=>$('requests').scrollIntoView({block:'center'}));
}
function settleRequests(log){
  for(const r of requests()){
    const done=!r.error&&log.find(l=>l.id===r.id);
    if(!done)continue;
    if(done.error){
      writeSetting('requests',requests().map(q=>q.id===r.id?{...q,error:done.error}:q));showRequests();notify(r.label+' · '+done.error);continue;
    }
    dropRequest(r.id);
    // A reload in the next minutes must not fall back to the slower copy.
    writeSetting('fresh-until',Date.now()+6*MINUTE);
    const {action,vote}=r.values,id='u'+done.place;
    let hidden=false;
    if(r.local){
      writeSetting('local-'+r.dir,localRows(r.dir).filter(p=>p.id!==r.local));
      hidden=readSetting('excluded-'+r.dir,[]).includes('l'+r.local);
      if(hidden){setExclusion(r.dir,'l'+r.local,true);setExclusion(r.dir,id,false)}
    }
    if(action==='vote')writeSetting('my-votes',{...readSetting('my-votes',{}),[id]:vote});
    if(r.dir===directory()&&!placing()){
      if(['create','update'].includes(action))openDirectory(hidden?'excluded':'shared',id);else refresh(chosen);
    }
    notify(r.label+' · 반영했습니다.');
  }
}
function setupRequests(){
  showRequests();watchRequests();
  window.addEventListener('focus',()=>syncPlaces());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncPlaces()});
  setInterval(()=>{if(!document.hidden)syncPlaces()},5*MINUTE);
}
