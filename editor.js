'use strict';
// Registers and edits regions in the side panel while their circle stays adjustable on the map.
// Sizes are radii in metres. One map unit is 8 m.
const SIZE_MIN=10,SIZE_MAX=1000,SIZE_START=80;
let regionDraft=null,sketch=null,ghost=null,saving=false,viewBefore=null;
const placing=()=>mode==='register'||mode==='edit';
const metresOf=n=>clamp(Math.round(n),SIZE_MIN,SIZE_MAX);
const regionAt=(x,y,metres=SIZE_START)=>({x:+clamp(x,0,SIZE).toFixed(2),y:+clamp(y,0,SIZE).toFixed(2),metres:metresOf(metres)});
// Drawn like the zone circles: the first corner stays put and the box is square.
function regionBox(a,b){
  const metres=metresOf(Circles.box(a,b).r*8),r=metres/8;
  return regionAt(a.x+(b.x<a.x?-r:r),a.y+(b.y<a.y?-r:r),metres);
}
const regionPixels=metres=>metres/8*view.side/SIZE;
// What a press grabs: the ring resizes, the inside moves, anywhere else belongs to the map.
function regionPart(p,touch){
  const away=distance(p,screen(regionDraft)),r=regionPixels(regionDraft.metres),slack=touch?24:13;
  if(away<Math.max(r-slack,r*.55))return 'move';
  return away<=r+slack?'size':null;
}
function shapeRegion(g,p){
  const from=g.region,scale=SIZE/view.side,c=screen(from);
  Object.assign(regionDraft,g.part==='move'?regionAt(from.x+(p.x-g.p.x)*scale,from.y+(p.y-g.p.y)*scale,from.metres):
    {metres:metresOf(from.metres+(distance(p,c)-distance(g.p,c))*scale*8)});
  fillRegion();
}
function regionCursor(p){
  const part=p&&mode==='edit'?regionPart(p):null,c=regionDraft&&screen(regionDraft);
  const turn=part==='size'?Math.round(Math.atan2(p.y-c.y,p.x-c.x)/(Math.PI/4)+8)%4:0;
  canvas.style.cursor=part==='move'?'move':part==='size'?['ew','nwse','ns','nesw'][turn]+'-resize':mode==='edit'?'grab':'';
}
function drawRegion(){
  const region=sketch||(mode==='edit'?regionDraft:ghost);
  if(!region)return '';
  const {x,y}=screen(region),r=regionPixels(region.metres),faint=region===ghost,color='#68f2b2';
  let out=`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" fill-opacity="${faint?.1:.2}" stroke="#07140fb0" stroke-width="5"/>
    <circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="2.4" stroke-dasharray="${faint?'5 4':''}"/>`;
  if(sketch)out+=`<rect x="${x-r}" y="${y-r}" width="${2*r}" height="${2*r}" fill="none" stroke="${color}" stroke-width="1.2" stroke-dasharray="5 4"/>`;
  if(faint)return out;
  out+=`<path d="M${x-7} ${y}h14M${x} ${y-7}v14" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`;
  if(!sketch)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])
    out+=`<circle cx="${x+dx*r}" cy="${y+dy*r}" r="7" fill="#fff" stroke="#0c241a" stroke-width="2"/>`;
  const name=$('spotName').value.trim()||'새 지역',seats=document.querySelector('input[name=seats]:checked').value;
  const top=y-r<74?Math.min(view.h-34,y+r+32):y-r-32;
  return out+`<g text-anchor="middle" fill="#fff" stroke="#0b1016" stroke-width="4.5" stroke-linejoin="round" paint-order="stroke" font-weight="750">
    <text x="${x}" y="${top}" font-size="16">${esc(name)}</text>
    <text x="${x}" y="${top+19}" font-size="13.5" fill="#a8ffd6">${zone?'':seats+'인 · '}반경 ${region.metres}m${region.metres===SIZE_MAX?' (최대)':''}</text></g>`;
}
function fillRegion(typing=false){
  if(!regionDraft)return;
  $('mapPosition').textContent=maps[map].name+' / '+gridOf(regionDraft)+' 구역';
  if(!typing)$('spotMetres').value=regionDraft.metres;
  schedulePaint();
}
// Bring the circle to a size that is easy to grab, unless it already is.
function frameRegion(){
  const {x,y,metres}=regionDraft,p=screen(regionDraft),r=regionPixels(metres),room=Math.min(view.w,view.h);
  if(r>=38&&r<=room*.36&&p.x-r>20&&p.y-r>70&&p.x+r<view.w-20&&p.y+r<view.h-20)return;
  zoomTo(room*.2*SIZE*8/metres,{x:view.w/2,y:view.h/2},screen({x,y}));
}
function placeRegion(region){
  if(!regionDraft)return openEditor(region);
  Object.assign(regionDraft,region);
  changeMode('edit');fillRegion();frameRegion();
}
const formValues=()=>({name:$('spotName').value,nickname:$('nickname').value,seats:document.querySelector('input[name=seats]:checked').value});
function setForm({name,nickname,seats}){
  $('spotName').value=name;$('nickname').value=nickname;
  document.querySelector('input[name=seats][value="'+seats+'"]').checked=true;
}
// `row` is an existing region. Without it the panel registers a new one.
function openEditor(region,row=null,password=''){
  viewBefore??={...view};
  cancel();
  regionDraft={...region,row,password,first:{...region},mine:regionDraft?.mine||formValues()};
  if(row)setForm({name:row.name,nickname:row.nickname,seats:row.capacity});
  $('addTitle').textContent=row?'지역 수정':zone?'자기장 자리 등록':'낙하 지역 등록';
  $('spotName').placeholder=zone?'예) 북쪽 바위 능선':'예) 포친키 남쪽 빨간집';
  $('capacity').closest('fieldset').hidden=zone;
  $('scope').closest('fieldset').hidden=!!row;
  $('resetDraft').hidden=!row;
  $('formError').hidden=true;
  scopeChange();
  document.querySelector('aside').classList.add('editing');$('editor').hidden=false;$('editor').scrollTop=0;
  changeMode('edit');fillRegion();frameRegion();
  if(small())canvas.scrollIntoView({block:'start'});else $('spotName').focus();
}
function closeEditor(restore=true){
  if(!regionDraft&&!placing())return;
  if(regionDraft?.row)setForm(regionDraft.mine);
  const old=viewBefore;
  regionDraft=sketch=ghost=viewBefore=null;
  document.querySelector('aside').classList.remove('editing');$('editor').hidden=true;
  cancel();changeMode(zone||browsing?'pan':'draw');
  if(!restore)return;
  // On phones the map is shorter while editing, so the old position no longer fits there.
  if(old&&old.w===canvas.clientWidth&&old.h===canvas.clientHeight){Object.assign(view,old);schedulePaint()}
  else sizeView(zone||browsing||!example);
}
function beginRegistration(){
  closeEditor();viewBefore={...view};
  cancel();changeMode('register');
  if(small())canvas.scrollIntoView({block:'center'});
}
const lockNote='수정하거나 삭제하려면 비밀번호가 필요합니다. 비워 두면 운영자만 할 수 있고, 잊은 비밀번호는 찾을 수 없습니다.';
function checkPass(text){
  if(text&&(text.length<4||text.length>32))throw new Error('비밀번호는 4~32자로 입력하세요.');
  return text;
}
function scopeChange(){
  const row=regionDraft?.row,lock=supports('password');
  const personal=row?!!row.local:document.querySelector('input[name=scope]:checked').value==='local';
  $('lockField').hidden=$('spotPass').disabled=!!row||personal||!lock;
  $('consent').textContent=row?(personal?'이 브라우저에 저장된 지역입니다.':'저장하면 모든 사용자의 지도에 바로 반영됩니다.'):
    personal?'이 브라우저에만 저장됩니다. 지역 목록에서 나중에 전체 공개로 바꿀 수 있습니다.':
    '지역과 닉네임이 모두에게 공개되고 누구나 평가할 수 있습니다. '+(lock?lockNote:'공개 서버가 아직 업데이트되지 않아 지역 크기와 비밀번호는 저장되지 않으며, 누구나 삭제할 수 있습니다.');
  $('submitPlace').textContent=row?'수정 저장':personal?'개인 로컬로 등록':'전체 공개로 등록';
}
async function saveRegion(e){
  e.preventDefault();
  if(saving||!regionDraft)return;
  const {row,password:key,x,y,metres}=regionDraft,dir=directory(),form=formValues();
  const personal=row?!!row.local:document.querySelector('input[name=scope]:checked').value==='local';
  const values={x,y,map,kind:kind(),name:form.name.trim(),nickname:form.nickname.trim(),capacity:zone?1:Number(form.seats),radius:metres};
  const number=row&&Number(row.id.slice(1));
  saving=true;$('submitPlace').disabled=true;$('formError').hidden=true;
  try{
    if(![values.name,values.nickname].every(s=>/^[\p{L}\p{N}_.()\- ]+$/u.test(s)&&/[\p{L}\p{N}]/u.test(s)))throw new Error('지역명과 닉네임에 글자나 숫자를 입력하세요. 특수문자는 _ . ( ) - 만 허용됩니다.');
    let id=row?.id;
    if(personal){
      const rows=localRows(dir);
      if(rows.some(p=>p.id!==number&&distance(p,values)<5))throw new Error('40m 안에 로컬 등록지가 이미 있습니다.');
      if(row){
        if(!rows.some(p=>p.id===number))throw new Error('이미 삭제된 지역입니다.');
        writeSetting('local-'+dir,rows.map(p=>p.id===number?{...p,...values}:p),true);
      }else{
        const fresh={...values,local:true,id:Date.now(),up:0,down:0};
        writeSetting('local-'+dir,[...rows,fresh],true);id='l'+fresh.id;
      }
    }else if(row){
      const {place}=await sendPlace({...values,action:'update',id:number,password:key});
      community[dir]=(community[dir]||[]).map(p=>p.id===number?{...p,...place}:p);
    }else{
      const password=supports('password')?checkPass($('spotPass').value):'';
      const {place}=await sendPlace(password?{...values,password}:values);
      (community[dir]??=[]).push(place);id='u'+place.id;
    }
    // The person may have switched maps while the server was working.
    if(dir!==directory()||!regionDraft)return;
    if(!row){$('spotName').value=$('spotPass').value='';$('scope').querySelector('[value=local]').checked=true}
    closeEditor();
    if(row)refresh(id);else openDirectory(personal?'local':'shared',id);
    directoryPin=id;reveal(current(),true);
    notify(row?'수정한 내용을 저장했습니다.':personal?'이 브라우저에 저장했습니다.':'지역을 전체 공개로 등록했습니다.');
  }catch(err){$('formError').textContent=err.message;$('formError').hidden=false;$('formError').scrollIntoView({block:'nearest'})}
  finally{saving=false;$('submitPlace').disabled=false}
}
function setupEditor(){
  $('register').onclick=beginRegistration;
  $('stopAdding').onclick=$('closeEditor').onclick=()=>closeEditor();
  $('redraw').onclick=()=>{changeMode('register');if(small())canvas.scrollIntoView({block:'start'})};
  $('resetDraft').onclick=()=>{
    const {row,first}=regionDraft;
    setForm({name:row.name,nickname:row.nickname,seats:row.capacity});placeRegion(first);
  };
  $('scope').onchange=scopeChange;scopeChange();
  $('spotForm').onsubmit=saveRegion;
  $('spotForm').oninput=e=>{
    const n=e.target.valueAsNumber;
    if(e.target===$('spotMetres')&&n>=SIZE_MIN&&n<=SIZE_MAX)regionDraft.metres=metresOf(n);
    fillRegion(true);
  };
  $('spotMetres').onchange=()=>fillRegion();
  for(const btn of $('sizeRow').querySelectorAll('[data-step]'))btn.onclick=()=>{
    regionDraft.metres=metresOf(regionDraft.metres+Number(btn.dataset.step));fillRegion();
  };
}
