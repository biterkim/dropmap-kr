'use strict';
// Each map cell is 15.625 m wide. 0 water, 1 open, 2 road, 3 bridge, 4 rough.
const Navigation=(()=>{
 const input=typeof module!=='undefined'?require('./grids.js'):terrainGrids;
 const N=512,S=1000/N,L=N*N,HALF=S/Math.SQRT2;
 const cost={walk:[0,11,10,10,14],car:[0,19,8,8,34]};
 const speed={walk:[0,5.8,6,6,4.6],car:[0,10,22,20,5.5]};
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const cell=v=>Math.min(N-1,Math.max(0,Math.floor(v/S)));
 const index=p=>cell(p.y)*N+cell(p.x);
 const point=i=>({x:(i%N+.5)*S,y:((i>>9)+.5)*S});
 const inBounds=p=>p.x>=0&&p.y>=0&&p.x<=1000&&p.y<=1000;
 const library=new Map();
 function grid(key){
   if(!library.has(key)){
     const a=new Uint8Array(L),raw=atob(input[key]);let at=0;
     for(let i=0;i<raw.length;i++){const b=raw.charCodeAt(i),n=(b&31)+1;a.fill(b>>5,at,at+n);at+=n}
     if(at!==L)throw Error('지형 데이터 오류');
     library.set(key,a);
   }
   return library.get(key);
 }
 // Map labels can sit on water next to the place they name. Use the closest dry cell within reach.
 function anchor(key,p,cells=8){
   if(!inBounds(p))return null;
   const a=grid(key);
   if(a[index(p)])return p;
   const cx=cell(p.x),cy=cell(p.y);let best=null,far=Infinity;
   for(let y=Math.max(0,cy-cells);y<=Math.min(N-1,cy+cells);y++)for(let x=Math.max(0,cx-cells);x<=Math.min(N-1,cx+cells);x++){
     const i=y*N+x;if(!a[i])continue;
     const q=point(i),d=distance(p,q);
     if(d<far&&d<=cells*S){far=d;best=q}
   }
   return best;
 }
 const terrainCost=new Map();
 function baseCost(key,mode){
   const id=key+mode;
   if(!terrainCost.has(id)){
     const a=grid(key),w=new Uint16Array(L),weights=cost[mode];
     for(let i=0;i<L;i++)w[i]=weights[a[i]];
     terrainCost.set(id,w);
   }
   return terrainCost.get(id);
 }
 function away(a,b,c){
   const dx=b.x-a.x,dy=b.y-a.y;
   const t=Math.max(0,Math.min(1,((c.x-a.x)*dx+(c.y-a.y)*dy)/(dx*dx+dy*dy||1)));
   return Math.hypot(a.x+dx*t-c.x,a.y+dy*t-c.y);
 }
 // Visit every grid cell touched by a segment, including both sides of diagonal corners.
 function visible(a,b,land,avoid=[],roadsOnly=false){
   if(!inBounds(a)||!inBounds(b)||avoid.some(c=>away(a,b,c)<=c.r+1e-7))return false;
   let x=cell(a.x),y=cell(a.y),tx=cell(b.x),ty=cell(b.y);
   const sx=Math.sign(tx-x),sy=Math.sign(ty-y);
   const dx=sx?S/Math.abs(b.x-a.x):Infinity,dy=sy?S/Math.abs(b.y-a.y):Infinity;
   let fx=sx?Math.abs((x+(sx>0?1:0))*S-a.x)*dx/S:Infinity;
   let fy=sy?Math.abs((y+(sy>0?1:0))*S-a.y)*dy/S:Infinity;
   const ok=i=>roadsOnly?(land[i]===2||land[i]===3):!!land[i];
   for(;;){
     if(!ok(y*N+x))return false;
     if(x===tx&&y===ty)return true;
     if(x===tx){y+=sy;continue}
     if(y===ty){x+=sx;continue}
     if(Math.abs(fx-fy)<1e-9){
       if(!ok((y+sy)*N+x)||!ok(y*N+x+sx))return false;
       x+=sx;y+=sy;fx+=dx;fy+=dy;
     }else if(fx<fy){x+=sx;fx+=dx}else{y+=sy;fy+=dy}
   }
 }
 function reduce(raw,land,avoid){
   const way=[raw[0]];
   for(let i=0;i<raw.length-1;){
     let end=i+1,onlyRoad=true;
     for(let j=i+2;j<raw.length&&j<=i+22;j++){
       const z=land[index(raw[j-1])];if(z!==2&&z!==3)onlyRoad=false;
       let valid=true;
       for(let t=i+1;t<j;t++)if(away(raw[i],raw[j],raw[t])>S*.92){valid=false;break}
       if(!valid)break;
       if(visible(raw[i],raw[j],land,avoid,onlyRoad))end=j;
     }
     way.push(raw[end]);i=end;
   }
   return way;
 }
 function search(key,from,mode,{avoid=[],now=null,strategy='fast',goal=null,limit=Infinity}={}){
   const a=grid(key),start=anchor(key,from);
   if(!start||avoid.some(c=>distance(c,start)<=c.r))return ()=>null;
   const src=index(start),base=baseCost(key,mode);
   const w=avoid.length||strategy!=='fast'?base.slice():base;
   for(const c of avoid){
     const r=c.r+HALF,lo=cell(c.x-r),hi=cell(c.x+r),bottom=cell(c.y+r);
     for(let y=cell(c.y-r);y<=bottom;y++)for(let x=lo;x<=hi;x++){
       if(((x+.5)*S-c.x)**2+((y+.5)*S-c.y)**2<=r*r)w[y*N+x]=0;
     }
   }
   if(!w[src])return ()=>null;
   const flank=goal&&strategy==='flank'?{x:(goal.x+start.x)/2,y:(goal.y+start.y)/2,r:Math.min(120,distance(goal,start)*.31)}:null;
   if(strategy==='inside'&&now||flank)for(let i=0;i<L;i++)if(w[i]){
     const x=(i%N+.5)*S,y=((i>>9)+.5)*S;
     if(strategy==='inside'&&now&&(x-now.x)**2+(y-now.y)**2>now.r**2)w[i]*=12;
     if(flank&&(x-flank.x)**2+(y-flank.y)**2<flank.r**2)w[i]*=6;
   }
   // Integer bucket queue. One shortest path tree covers all eligible destinations.
   // Both arrays store value + 1 so that zero means unvisited.
   const best=new Int32Array(L),prev=new Int32Array(L),buckets=[];
   best[src]=1;buckets[0]=[src];
   const max=Number.isFinite(limit)?Math.ceil(limit/(S*8)*35):Infinity;
   // A path of at most `limit` metres cannot leave this square around its start.
   const reach=Number.isFinite(limit)?Math.ceil(limit/(S*8))+1:N,sx=src%N,sy=src>>9;
   const dirs=[1,-1,N,-N,1+N,-1+N,1-N,-1-N];
   for(let d=0;d<buckets.length&&d<=max;d++){
     const bucket=buckets[d];if(!bucket)continue;
     for(let k=0;k<bucket.length;k++){
       const i=bucket[k];if(best[i]!==d+1)continue;
       const x=i%N;
       if(Math.abs(x-sx)>reach||Math.abs((i>>9)-sy)>reach)continue;
       for(let h=0;h<8;h++){
         const j=i+dirs[h];
         if(!w[j]||best[j]&&best[j]<=d+1||((x===0||x===N-1)&&Math.abs(x-j%N)>1))continue;
         if(h>=4&&(!w[i+(h%2?-1:1)]||!w[i+(h<6?N:-N)]))continue;
         const step=((w[i]+w[j])*(h>=4?181:128)+128)>>8,nd=d+step;
         if(best[j]&&nd+1>=best[j]||nd>max)continue;
         best[j]=nd+1;prev[j]=i+1;(buckets[nd]??=[]).push(j);
       }
     }
     buckets[d]=null;
   }
   return target=>{
     const dest=anchor(key,target);
     if(!dest||avoid.some(c=>distance(c,dest)<=c.r))return null;
     const idx=index(dest);
     if(!w[idx]||idx!==src&&!prev[idx])return null;
     const path=[];
     for(let i=idx;i!==-1;i=prev[i]-1)path.push(point(i));
     path.reverse();
     if(path.length===1){path[0]=start;path.push(dest)}
     else{
       if(visible(start,path[1],a,avoid))path[0]=start;else path.unshift(start);
       if(visible(path.at(-2),dest,a,avoid))path[path.length-1]=dest;else path.push(dest);
     }
     const way=reduce(path,a,avoid);
     let travel=0,seconds=0,paved=0,bridges=0,sinceBridge=Infinity,outside=0;
     for(let i=1;i<way.length;i++){
       const p=way[i-1],q=way[i],m=distance(p,q)*8;
       const n=Math.max(1,Math.ceil(m/5)),unit=m/n;
       for(let j=0;j<n;j++){
         const t=(j+.5)/n,x=p.x+t*(q.x-p.x),y=p.y+t*(q.y-p.y),v=a[cell(y)*N+cell(x)];
         if(!v)return null;
         travel+=unit;seconds+=unit/speed[mode][v];
         if(v===2||v===3)paved+=unit;
         // Road cells show through a bridge deck. Short gaps are still the same bridge.
         if(v===3){if(sinceBridge>80)bridges++;sinceBridge=0}else sinceBridge+=unit;
         if(now&&(x-now.x)**2+(y-now.y)**2>now.r**2)outside+=unit;
       }
     }
     const leaves=!!now&&way.some(p=>distance(p,now)>now.r+1e-6);
     return {way,travel,seconds:Math.ceil(seconds),paved:travel?Math.round(100*paved/travel):0,bridges,mode,leaves,outside};
   };
 }
 let loaded='',cache=new Map();
 function vehicles(key,cars,limit){
   if(loaded!==key){cache.clear();loaded=key}
   return cars.map(car=>{
     const id=car.id+'-'+limit;
     if(!cache.has(id))cache.set(id,new Map());
     const pairs=cache.get(id);let tree=null;
     return {...car,trip(dest){
       const name=dest.x+','+dest.y;
       if(!pairs.has(name)){
         tree??=search(key,car.point,'car',{limit});
         pairs.set(name,tree(dest));
       }
       return pairs.get(name);
     }};
   });
 }
 let tag='',lastTrees=[];
 function zoneRoutes(key,state,mode,strategy){
   const {me,now,next,avoid}=state;
   if(!me)return ()=>[];
   const key2=JSON.stringify([key,me,now,next,avoid,mode,strategy]);
   if(tag!==key2){
     const modes=mode==='both'?['car','walk']:[mode];
     lastTrees=modes.map(m=>search(key,me,m,{now,avoid,strategy,goal:next||now}));tag=key2;
   }
   return p=>lastTrees.map(tree=>tree(p)).filter(Boolean);
 }
 return {search,grid,index,point,anchor,visible,vehicles,zoneRoutes};
})();
if(typeof module!=='undefined')module.exports=Navigation;
