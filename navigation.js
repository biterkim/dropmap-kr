'use strict';
// Each map cell is 15.625 m wide. 0 water, 1 open, 2 road, 3 bridge, 4 rough.
const Navigation=(()=>{
 const input=typeof module!=='undefined'?require('./grids.js'):terrainGrids;
 const N=512,S=1000/N,L=N*N,HALF=S/Math.SQRT2;
 const cost={walk:[0,11,10,10,14],car:[0,19,8,8,34],flat:[0,10,10,10,10]};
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
 // Pull a path tight like a string: join the farthest points that see each other, then slide each corner.
 function tighten(raw,land,avoid){
   const sees=(i,j)=>visible(raw[i],raw[j],land,avoid),last=raw.length-1;
   const size=ids=>ids.reduce((n,i,k)=>k?n+distance(raw[ids[k-1]],raw[i]):0,0);
   const ahead=[0],back=[last];
   while(ahead.at(-1)<last){const i=ahead.at(-1);let j=last;while(j>i+1&&!sees(i,j))j--;ahead.push(j)}
   while(back[0]>0){const i=back[0];let j=0;while(j<i-1&&!sees(j,i))j++;back.unshift(j)}
   const ids=size(ahead)<=size(back)?ahead:back;
   for(let pass=0;pass<3;pass++)for(let k=1;k<ids.length-1;k++){
     const a=ids[k-1],c=ids[k+1],sum=i=>distance(raw[a],raw[i])+distance(raw[i],raw[c]);
     let best=ids[k],short=sum(best)-1e-9;
     for(let i=a+1;i<c;i++){const n=sum(i);if(n<short&&sees(a,i)&&sees(i,c)){best=i;short=n}}
     ids[k]=best;
   }
   return ids.map(i=>raw[i]);
 }
 // Any-angle search (Theta*): a cell may hang off any earlier corner it can see, so lines are not
 // bound to eight directions. Returns the corners before each cell.
 function corners(w,land,start,avoid){
   const src=index(start),from=new Int32Array(L).fill(-1),best=new Float64Array(L).fill(Infinity),queue=[[src]];
   const at=i=>i===src?start:point(i);
   best[src]=0;from[src]=src;
   for(let d=0;d<queue.length;d++){
     const level=queue[d];if(!level)continue;
     for(let k=0;k<level.length;k++){
       const i=level[k];if(Math.floor(best[i])!==d)continue;
       const x=i%N,y=i>>9,corner=from[i],p=at(corner),q=at(i);
       for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
         const u=x+dx,v=y+dy,j=v*N+u;
         if(!dx&&!dy||u<0||v<0||u>=N||v>=N||!w[j])continue;
         const t=at(j),direct=best[corner]+distance(p,t);
         if(direct>=best[j]-1e-9)continue;
         let cost=direct,parent=corner;
         if(!visible(p,t,land,avoid)){
           cost=best[i]+distance(q,t);parent=i;
           if(cost>=best[j]-1e-9||!visible(q,t,land,avoid))continue;
         }
         best[j]=cost;from[j]=parent;(queue[Math.floor(cost)]??=[]).push(j);
       }
     }
     queue[d]=null;
   }
   return i=>{
     if(from[i]<0)return null;
     const way=[at(i)];
     while(i!==src){i=from[i];way.unshift(at(i))}
     return way;
   };
 }
 const length=way=>way.reduce((n,p,i)=>i?n+distance(way[i-1],p):0,0);
 const within=(p,c)=>(p.x-c.x)**2+(p.y-c.y)**2<=c.r**2;
 /* What each strategy minimises:
    road    terrain cost with roads first. The drop planner uses it.
    fast    metres, whatever the terrain.
    inside  metres outside the next circle, then terrain cost.
    flank   metres away from the rim of the current circle, and the straight corridor to the goal.
    With `sealed` nothing outside the current circle is passable. Otherwise it is a costly last resort. */
 function search(key,from,mode,{avoid=[],now=null,next=null,strategy='road',goal=null,block=5,limit=Infinity,sealed=false}={}){
   const a=grid(key),start=anchor(key,from);
   if(!start||avoid.some(c=>distance(c,start)<=c.r)||sealed&&!within(start,now))return ()=>null;
   const src=index(start),base=baseCost(key,strategy==='fast'?'flat':mode);
   const w=strategy==='road'&&!avoid.length&&!now?base:Int32Array.from(base);
   const sx=src%N,sy=src>>9;
   // A path of at most `limit` metres cannot leave this square around its start.
   const reach=Number.isFinite(limit)?Math.ceil(limit/(S*8))+1:N;
   if(strategy!=='road'){
     const core=strategy==='inside'?next||now:null;
     const lane=strategy==='flank'&&goal?{x:(goal.x+start.x)/2,y:(goal.y+start.y)/2,r:distance(goal,start)*.45}:null;
     const left=Math.max(0,sx-reach-1),right=Math.min(N-1,sx+reach+1),low=Math.min(N-1,sy+reach+1);
     for(let y=Math.max(0,sy-reach-1);y<=low;y++)for(let x=left,i=y*N+x;x<=right;x++,i++)if(w[i]){
       const p={x:(x+.5)*S,y:(y+.5)*S};
       // Flat costs here count metres alone: first outside the current circle, then outside the next.
       if(now&&!within(p,now)){w[i]=sealed&&i!==src?0:strategy==='fast'?120:6000;continue}
       if(core&&!within(p,core))w[i]=500;
       if(strategy==='flank'){
         const depth=now?Math.max(0,.93-distance(p,now)/now.r):0;
         w[i]=Math.round(w[i]*(1+16*depth)*(lane&&within(p,lane)?block:1));
       }
     }
   }
   for(const c of avoid){
     const r=c.r+HALF,lo=cell(c.x-r),hi=cell(c.x+r),bottom=cell(c.y+r);
     for(let y=cell(c.y-r);y<=bottom;y++)for(let x=lo;x<=hi;x++){
       if(((x+.5)*S-c.x)**2+((y+.5)*S-c.y)**2<=r*r&&y*N+x!==src)w[y*N+x]=0;
     }
   }
   // Dial's algorithm with a ring of buckets. One shortest path tree covers all eligible destinations.
   // Both arrays store value + 1 so that zero means unvisited.
   let top=0;for(let i=0;i<L;i++)if(w[i]>top)top=w[i];
   const ring=Math.ceil(top*362/256)+2,buckets=Array.from({length:ring},()=>[]);
   const best=new Int32Array(L),prev=new Int32Array(L);
   best[src]=1;buckets[0].push(src);let queued=1;
   const max=strategy==='road'&&Number.isFinite(limit)?Math.ceil(limit/(S*8)*35):Infinity;
   const dirs=[1,-1,N,-N,1+N,-1+N,1-N,-1-N];
   for(let d=0;queued&&d<=max;d++){
     const bucket=buckets[d%ring];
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
         best[j]=nd+1;prev[j]=i+1;buckets[nd%ring].push(j);queued++;
       }
     }
     queued-=bucket.length;bucket.length=0;
   }
   const reached=i=>!!w[i]&&(i===src||!!prev[i]);
   let freeWay=null;
   return (target,travelMode=mode)=>{
     const dest=anchor(key,target);
     if(!dest||avoid.some(c=>distance(c,dest)<=c.r)||sealed&&!within(dest,now))return null;
     let idx=index(dest);
     // The middle of a cell on a circle's edge can lie on the wrong side. Any neighbour in sight will do.
     if(!reached(idx)){
       idx=dirs.map(d=>idx+d).filter(i=>i>=0&&i<L&&reached(i)&&visible(point(i),dest,a,avoid)).sort((i,j)=>best[i]-best[j])[0];
       if(idx===undefined)return null;
     }
     const path=[];
     for(let i=idx;i!==-1;i=prev[i]-1)path.push(point(i));
     path.reverse();
     if(path.length===1){path[0]=start;path.push(dest)}
     else{
       if(visible(start,path[1],a,avoid))path[0]=start;else path.unshift(start);
       if(visible(path.at(-2),dest,a,avoid))path[path.length-1]=dest;else path.push(dest);
     }
     // Where only metres count the line is pulled tight. Circles are convex, so doing that one
     // stretch at a time never adds distance outside them.
     const side=p=>now&&!within(p,now)?2:strategy==='fast'||strategy==='inside'&&(next||now)&&!within(p,next||now)?1:0;
     const way=[path[0]];
     for(let i=0;i<path.length-1;){
       const flat=side(path[i+1]);let j=i+1;
       while(j<path.length-1&&side(path[j+1])===flat)j++;
       const raw=path.slice(i,j+1);let part=(flat?tighten:reduce)(raw,a,avoid);
       if(!flat&&strategy==='inside'){
         // The grid bends open ground into eight directions. Go straight where that is no slower.
         const line=tighten(raw,a,avoid),time=w=>measure(a,w,travelMode)?.seconds??Infinity;
         if(time(line)<=time(part))part=line;
       }
       way.push(...part.slice(1));i=j;
     }
     if(strategy==='fast'&&(sealed||!now)&&way.length>2){
       const other=(freeWay??=corners(w,a,start,avoid))(idx);
       if(other){
         if(other.length>1&&visible(other.at(-2),dest,a,avoid))other[other.length-1]=dest;else other.push(dest);
         const line=tighten(other,a,avoid);
         if(length(line)<length(way))return measure(a,line,travelMode,now,next,sealed);
       }
     }
     return measure(a,way,travelMode,now,next,sealed);
   };
 }
 function measure(a,way,mode,now,next,sealed){
   let travel=0,seconds=0,paved=0,bridges=0,sinceBridge=Infinity,outside=0,inNext=0;
   for(let i=1;i<way.length;i++){
     const p=way[i-1],q=way[i],m=distance(p,q)*8;
     const n=Math.max(1,Math.ceil(m/5)),unit=m/n;
     for(let j=0;j<n;j++){
       const t=(j+.5)/n,spot={x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y)},v=a[index(spot)];
       if(!v)return null;
       travel+=unit;seconds+=unit/speed[mode][v];
       if(v===2||v===3)paved+=unit;
       // Road cells show through a bridge deck. Short gaps are still the same bridge.
       if(v===3){if(sinceBridge>80)bridges++;sinceBridge=0}else sinceBridge+=unit;
       if(now&&!sealed&&!within(spot,now))outside+=unit;
       if(next&&within(spot,next))inNext+=unit;
     }
   }
   const leaves=!!now&&!sealed&&way.some(p=>distance(p,now)>now.r+1e-6);
   return {way,travel,seconds:Math.ceil(seconds),paved:travel?Math.round(100*paved/travel):0,bridges,mode,leaves,outside,inNext};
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
 // Routes that stay in the current circle always come first. `leaves` marks the ones that cannot.
 const recent=new Map();
 function zoneRoutes(key,state,mode,strategy,goal=state.next||state.now){
   const {me,now,next,avoid}=state;
   if(!me)return ()=>[];
   const modes=mode==='both'?['car','walk']:[mode];
   const tree=(m,sealed)=>{
     // The shortest line on the ground is the same for both, so they share one tree.
     const kind=strategy==='fast'?'flat':m;
     const id=JSON.stringify([key,me,now,next,avoid,kind,strategy,sealed,strategy==='flank'?goal:0]);
     if(!recent.has(id)){
       if(recent.size>=8)recent.delete(recent.keys().next().value);
       recent.set(id,search(key,me,m,{now,next,avoid,strategy,goal,sealed}));
     }
     return recent.get(id);
   };
   return p=>modes.map(m=>{
     const sealed=!!now&&!!tree(m,true)(p,m),trip=tree(m,sealed)(p,m);
     if(!trip||strategy!=='flank')return trip;
     // Close to the goal the rim is no help. Then swing wide of the straight line to it instead.
     const gap=distance(me,p)*8;
     if(gap<60||trip.travel>gap*1.4)return trip;
     const wide=tree(m,sealed).wide??=new Map(),at=p.x+','+p.y;
     if(!wide.has(at))wide.set(at,search(key,me,m,{now,next,avoid,strategy,goal:p,block:40,limit:gap*1.8+150,sealed})(p));
     const swing=wide.get(at);
     return swing&&swing.travel>trip.travel&&swing.outside<=trip.outside+1?swing:trip;
   }).filter(Boolean);
 }
 return {search,grid,index,point,anchor,visible,vehicles,zoneRoutes};
})();
if(typeof module!=='undefined')module.exports=Navigation;
