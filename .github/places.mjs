// Turns DropMap requests into public regions. The page encrypts a request and the visitor submits it
// as an issue. This script runs in GitHub Actions, checks it and saves places.json on the data branch.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

export const PREFIX='[DropMap]';
const maps=new Set(['erangel','miramar','taego','vikendi','rondo','deston']),kinds=new Set(['drop','zone']);
const HOUR=3600000,DAY=24*HOUR,GUESSES=10,DAILY=30,MAX_PLACES=3000;
const bytes=text=>new Uint8Array(Buffer.from(text,'base64url'));

// The page seals each request for this key pair, so the issue shows nothing but ciphertext.
export async function unseal(text,jwk){
  const box=bytes(text),point=box.slice(0,65),curve={name:'ECDH',namedCurve:'P-256'};
  const own=await crypto.subtle.importKey('jwk',jwk,curve,false,['deriveBits']);
  const other=await crypto.subtle.importKey('raw',point,curve,false,[]);
  const shared=await crypto.subtle.importKey('raw',await crypto.subtle.deriveBits({name:'ECDH',public:other},own,256),'HKDF',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:point,info:new TextEncoder().encode('dropmap')},shared,{name:'AES-GCM',length:256},false,['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:box.slice(65,77)},key,box.slice(77)));
}
// places.json is public. Keyed digests keep passwords and account links unreadable without the secret.
const digest=(secret,...parts)=>createHmac('sha256',secret.pepper).update(JSON.stringify(parts)).digest('base64url');
const same=(a,b)=>{const [x,y]=[a,b].map(s=>Buffer.from(s));return x.length===y.length&&timingSafeEqual(x,y)};
const lock=(secret,password,salt=randomBytes(12).toString('base64url'))=>salt+':'+digest(secret,'pass',salt,password.normalize('NFC'));
const opens=(secret,password,stored)=>!!stored&&same(lock(secret,password,stored.split(':')[0]),stored);

function clean(v,max){
  if(typeof v!=='string')return '';
  const s=v.normalize('NFC').trim().replace(/ +/g,' ');
  return s.length<=max&&/^[\p{L}\p{N}_.()\- ]+$/u.test(s)&&/[\p{L}\p{N}]/u.test(s)?s:'';
}
function details({name,nickname,x,y,capacity,radius}){
  const values={name:clean(name,24),nickname:clean(nickname,16),x,y,capacity};
  if(!values.name||!values.nickname)return '이름과 닉네임은 글자, 숫자, 공백, 밑줄, 마침표, 괄호, 하이픈을 쓸 수 있습니다.';
  if(![x,y].every(n=>Number.isFinite(n)&&n>=0&&n<=1000)||![1,2,3,4].includes(capacity))return '위치와 권장 인원을 확인해 주세요.';
  if(radius===undefined)return values;
  if(!Number.isInteger(radius)||radius<10||radius>1000)return '지역 크기는 반경 10~1000m로 입력해 주세요.';
  return {...values,radius};
}
function apply(data,input,{user,owner,secret,by,now}){
  const {action,map,kind,id,password=''}=input,recent=data.log.filter(l=>l.by===by);
  if(!maps.has(map)||!kinds.has(kind)||typeof password!=='string'||password.length>32)return {error:'요청 내용을 확인해 주세요.'};
  const crowded=(at,self)=>data.places.some(p=>p!==self&&p.map===map&&p.kind===kind&&(p.x-at.x)**2+(p.y-at.y)**2<25);
  const near={error:'40m 안에 다른 공개 지역이 이미 있습니다.'};
  if(action==='create'){
    const values=details(input);
    if(typeof values==='string')return {error:values};
    if(password&&password.length<4)return {error:'비밀번호는 4~32자로 입력해 주세요.'};
    if(crowded(values))return near;
    if(data.places.length>=MAX_PLACES)return {error:'공개 지역이 가득 찼습니다.'};
    if(!owner&&recent.filter(l=>l.did==='create'&&now-l.at<DAY).length>=DAILY)return {error:`하루에 ${DAILY}곳까지 공개할 수 있습니다.`};
    const place={id:data.next++,map,kind,...values};
    place.by=digest(secret,'by',place.id,user);
    if(password)place.pass=lock(secret,password);
    data.places.push(place);
    return {did:action,place:place.id};
  }
  const place=data.places.find(p=>p.id===id&&p.map===map&&p.kind===kind);
  if(!place)return {error:'삭제됐거나 찾을 수 없는 지역입니다.'};
  if(action==='vote'){
    if(![-1,0,1].includes(input.vote))return {error:'평가를 확인해 주세요.'};
    const voter=digest(secret,'vote',id,user).slice(0,16),votes={...place.votes};
    if(input.vote)votes[voter]=input.vote;else delete votes[voter];
    place.votes=votes;
    return {did:action,place:id};
  }
  if(!['update','delete'].includes(action))return {error:'요청 내용을 확인해 주세요.'};
  // The repository owner and the account that registered the place need no password.
  if(!owner&&!(place.by&&same(place.by,digest(secret,'by',id,user)))){
    if(!password)return {error:'비밀번호가 필요합니다.'};
    if(recent.filter(l=>l.bad&&now-l.at<HOUR).length>=GUESSES)return {error:'비밀번호를 여러 번 틀렸습니다. 한 시간 뒤에 다시 시도해 주세요.'};
    if(!same(digest(secret,'try',password),digest(secret,'try',secret.master))&&!opens(secret,password,place.pass))return {error:'비밀번호가 맞지 않습니다.',bad:true};
  }
  if(action==='delete')data.places.splice(data.places.indexOf(place),1);
  else{
    const values=details(input);
    if(typeof values==='string')return {error:values};
    if(crowded(values,place))return near;
    Object.assign(place,values);
  }
  return {did:action,place:id};
}
// Changes `data` in place and returns what happened. The log answers the page and stops replayed requests.
export async function handle(data,{text,user,owner=false,secret,now=Date.now()}){
  let input;
  try{input=JSON.parse(await unseal(text,secret.key))}catch{}
  if(typeof input?.request!=='string'||!/^[\w-]{16,40}$/.test(input.request)||!Number.isFinite(input.at))return {error:'요청을 읽을 수 없습니다. 사이트에서 다시 만들어 주세요.'};
  const done=data.log.find(l=>l.id===input.request);
  if(done)return done;
  const by=digest(secret,'log',user).slice(0,16);
  const result=Math.abs(now-input.at)>DAY?{error:'하루가 지난 요청입니다. 기기 시계를 확인하고 다시 시도해 주세요.'}:apply(data,input,{user,owner,secret,by,now});
  const entry={id:input.request,at:now,by,...result};
  data.log=[...data.log.filter(l=>now-l.at<2*DAY),entry];
  return entry;
}

const said={create:'등록했습니다.',update:'수정했습니다.',delete:'삭제했습니다.',vote:'평가를 반영했습니다.'};
export async function run({env,api,event={},secret}){
  const body=issue=>issue.body?.match(/```dropmap\s+([\w-]+)\s+```/)?.[1]||'';
  const ours=issue=>!issue.pull_request&&issue.state==='open'&&issue.title.startsWith(PREFIX);
  const found=new Map();
  // Read every open request, so one whose own run was cancelled is still handled.
  for(const issue of [...await api('GET','/issues?state=open&sort=created&direction=asc&per_page=100'),...(event.issue?[event.issue]:[])])if(ours(issue))found.set(issue.number,issue);
  const queue=[...found.values()].sort((a,b)=>a.number-b.number);
  if(!queue.length)return [];
  const person={name:env.GITHUB_REPOSITORY_OWNER,email:env.GITHUB_REPOSITORY_OWNER_ID+'+'+env.GITHUB_REPOSITORY_OWNER+'@users.noreply.github.com'};
  let results;
  for(let attempt=1;;attempt++){
    const file=await api('GET','/contents/places.json?ref=data'),before=Buffer.from(file.content,'base64').toString('utf8'),data=JSON.parse(before);
    results=[];
    for(const issue of queue)results.push([issue,await handle(data,{text:body(issue),user:issue.user?.id||0,owner:String(issue.user?.id)===env.GITHUB_REPOSITORY_OWNER_ID,secret})]);
    data.rev++;
    try{
      await api('PUT','/contents/places.json',{branch:'data',sha:file.sha,message:'Update public regions',author:person,committer:person,content:Buffer.from(JSON.stringify(data,null,1)+'\n').toString('base64')});
      break;
    }catch(err){if(attempt===3||![409,422].includes(err.status))throw err}
  }
  for(const [issue,{error,did}] of results){
    await api('POST',`/issues/${issue.number}/comments`,{body:error?'처리하지 못했습니다. '+error:said[did]+' 사이트에는 늦어도 5분 안에 보입니다.'});
    await api('PATCH','/issues/'+issue.number,{state:'closed',state_reason:error?'not_planned':'completed'});
  }
  return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const env=process.env,secret=JSON.parse(env.DROPMAP_SECRET);
  // A secret from another key pair could not read anything, so say that plainly.
  const page=readFileSync('github.js','utf8').match(/PLACES_KEY='([\w-]+)'/)[1],{x,y}=secret.key;
  if(Buffer.concat([Buffer.of(4),bytes(x),bytes(y)]).toString('base64url')!==page||!secret.pepper||!secret.master)throw new Error('DROPMAP_SECRET does not match PLACES_KEY in github.js.');
  const api=async(method,path,data)=>{
    const res=await fetch(env.GITHUB_API_URL+'/repos/'+env.GITHUB_REPOSITORY+path,{method,body:data&&JSON.stringify(data),headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
    if(!res.ok)throw Object.assign(new Error(method+' '+path.split('?')[0]+' returned '+res.status),{status:res.status});
    return res.json();
  };
  const results=await run({env,api,event:JSON.parse(readFileSync(env.GITHUB_EVENT_PATH,'utf8')),secret});
  console.log('Handled '+results.length+' requests.');
}
