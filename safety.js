'use strict';
// All points and radii are in normalized map units (8 metres).
const Safety=(()=>{
  const dist=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y);
  const inCircle=(p,c)=>dist(p,c)<=c.r+1e-8;
  function segmentDistance(a,b,p){
    const x=b.x-a.x,y=b.y-a.y;
    const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)));
    return Math.hypot(a.x+t*x-p.x,a.y+t*y-p.y);
  }
  const clear=(a,b,avoid)=>avoid.every(c=>segmentDistance(a,b,c)>c.r+1e-7);
  // Build a visibility graph once per search. Circumscribed rings leave a margin at each chord.
  function routing(start,avoid){
    if(!start)return ()=>[];
    if(avoid.some(c=>inCircle(start,c)))return ()=>null;
    const nodes=[start],pieces=avoid.length<10?20:12;
    for(const c of avoid){
      const r=(c.r+.5)/Math.cos(Math.PI/pieces);
      for(let i=0;i<pieces;i++){
        const angle=Math.PI*2*i/pieces;
        const p={x:c.x+r*Math.cos(angle),y:c.y+r*Math.sin(angle)};
        if(p.x<0||p.x>1000||p.y<0||p.y>1000||avoid.some(d=>inCircle(p,d)))continue;
        nodes.push(p);
      }
    }
    const cost=nodes.map(()=>Infinity),used=new Set(),prev=[];
    cost[0]=0;
    for(;;){
      let at=-1;
      for(let i=0;i<nodes.length;i++)if(!used.has(i)&&cost[i]<(at<0?Infinity:cost[at]))at=i;
      if(at<0)break;
      used.add(at);
      for(let j=1;j<nodes.length;j++){
        if(used.has(j))continue;
        const len=cost[at]+dist(nodes[at],nodes[j]);
        if(len<cost[j]&&clear(nodes[at],nodes[j],avoid)){cost[j]=len;prev[j]=at}
      }
    }
    return dest=>{
      if(clear(start,dest,avoid))return [start,dest];
      let end=-1,best=Infinity;
      for(const i of used){
        const len=cost[i]+dist(nodes[i],dest);
        if(len<best&&clear(nodes[i],dest,avoid)){end=i;best=len}
      }
      if(end<0)return null;
      const result=[dest];
      for(let i=end;i!=null;i=prev[i])result.unshift(nodes[i]);
      return result;
    };
  }
  function recommend(points,state,order,routeOptions=null){
    const {now,next,me,avoid}=state,target=next||now;
    if(!target)return [];
    const path=routeOptions?null:routing(me,avoid),results=[];
    for(const s of points){
      if(!inCircle(s.point,target)|| (now&&next&&!inCircle(s.point,now)) || avoid.some(c=>inCircle(s.point,c)))continue;
      const trips=routeOptions?routeOptions(s.point):[];
      const way=routeOptions?(me?trips[0]?.way:[]):path(s.point);
      if(!way)continue;
      // Straight lines mislead across water, so prefer the shortest route when one is known.
      const center=dist(s.point,target)*8,near=!me?null:trips.length?Math.min(...trips.map(t=>t.travel)):dist(s.point,me)*8;
      const travel=way.slice(1).reduce((n,q,i)=>n+dist(q,way[i])*8,0);
      results.push({...s,center,near,travel,way,trips});
    }
    if(order==='random'){
      for(let i=results.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [results[i],results[j]]=[results[j],results[i]];
      }
    }else results.sort((a,b)=>order==='near'&&me?a.near-b.near:a.center-b.center);
    return results;
  }
  return {recommend,segmentDistance,clear,inCircle,routing};
})();
if(typeof module!=='undefined')module.exports=Safety;
