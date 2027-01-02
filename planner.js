const Planner = (() => {
  const SIZE = 1000;
  const KM = 8;
  const MAX_KM = 2;
  const EXAMPLE = [{x:65,y:202},{x:934,y:667}];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const distance = (a,b) => Math.hypot(b.x-a.x,b.y-a.y);
  function projection([a,b],p) {
    const vx = b.x - a.x, vy = b.y - a.y;
    const length2 = vx*vx + vy*vy;
    const t = length2 ? clamp(((p.x-a.x)*vx + (p.y-a.y)*vy)/length2, 0, 1) : 0;
    const jump = {x:a.x+t*vx, y:a.y+t*vy};
    const km = distance(jump,p)*KM/SIZE;
    const heading = (Math.round(Math.atan2(p.x-jump.x,jump.y-p.y)*180/Math.PI)+360)%360;
    return {jump,t,km,heading};
  }
  // Keep perpendicular distance for eligibility and risk. Jump on the inbound 700 m arc.
  function descent(route,p){
    const base=projection(route,p);
    const [a,b]=route, length=distance(a,b), radius=700/8;
    let t=base.t;
    if(base.km<.7 && length){
      const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
      const along=(p.x-a.x)*ux+(p.y-a.y)*uy;
      const cross=(p.x-a.x)*uy-(p.y-a.y)*ux;
      t=clamp((along-Math.sqrt(Math.max(0,radius**2-cross**2)))/length,0,1);
    }
    const jump={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
    const heading=(Math.round(Math.atan2(p.x-jump.x,jump.y-p.y)*180/Math.PI)+360)%360;
    return {jump,t,heading,km:base.km,flightKm:distance(jump,p)*KM/SIZE};
  }
  const MAX_SPREAD=1.2;
  const riskFor = km=>km<=.6?3:km<=1.2?2:1;
  function catalog(places,extra=[],route=null) {
    const all=places.map(([name,en,x,y,capacity,priority,group,roofs,stableId],id)=>({
      name,en,point:{x,y},capacity,priority,group,roofs,id:String(stableId??id)
    }));
    for(const row of extra)
      all.push({...row,point:{x:row.x,y:row.y},priority:3,id:(row.local?'l':'u')+row.id});
    if(route)for(const item of all){
      Object.assign(item,descent(route,item.point));
      item.risk=riskFor(item.km);
    }
    return all;
  }
  function recommend(places, route, order='priority',extra=[],range=MAX_KM) {
    if (!route || distance(...route)<1) return [];
    return catalog(places,extra,route).filter(r=>r.km<=range+1e-10).sort((a,b)=>{
      if(order==='priority'&&a.priority!==b.priority)return b.priority-a.priority;
      if(order==='quiet')return b.km-a.km;
      return a.km-b.km;
    });
  }
  function makePlan(items,team){
    const stops=items.slice().sort((a,b)=>a.t-b.t||a.id.localeCompare(b.id)).map(p=>({...p,members:[]}));
    let n=1,spread=0;
    for(const p of stops){
      p.members.push(n++);
      for(const other of stops)spread=Math.max(spread,distance(p.point,other.point)*KM/SIZE);
    }
    // The recommended size is a maximum. Everyone left over joins the place with the most room.
    while(n<=team){
      const open=stops.filter(p=>p.members.length<p.capacity);
      if(!open.length)break;
      const filled=p=>(p.members.length+1)/p.capacity;
      open.reduce((a,b)=>filled(b)<filled(a)?b:a).members.push(n++);
    }
    const min=Math.min(...stops.map(s=>s.km)),max=Math.max(...stops.map(s=>s.km));
    const main=stops.find(s=>s.nickname) || stops.find(s=>!s.group) || stops[0];
    const groups=[...new Set(stops.map(s=>s.group).filter(Boolean))];
    const same=groups.length===1 && stops.every(s=>s.group);
    const name=stops.length===1?main.name:!main.group?main.name+' 주변':
      same?main.group+' 외곽':groups.slice(0,2).join(' · ')+' 일대';
    const slack=stops.reduce((n,s)=>n+s.capacity,0)-team;
    // Spare room costs little at one shared place and nothing when the team spreads out.
    const score=(team-stops.length)*5 + (stops.length===1?slack*.1:0) + Math.abs((max+min)/2-1.1)*.6
      + spread*2 + (max-min)*.3 - (main.nickname?.45:0) - (stops.length===1?main.priority*.16:0);
    return {id:stops.map(p=>p.id).sort().join('.'), name,stops,spread,min,max,score,risk:riskFor(min),same};
  }
  const MAX_DRIVE=1.2;
  const kmBetween=(p,q)=>distance(p.point,q.point)*KM/SIZE;
  function pickups(spawns,route,allowChance=false,range=MAX_KM){
    if(!route||distance(...route)<1)return [];
    return spawns.flatMap(([name,x,y,chance],index)=>{
      if(chance<100&&!allowChance)return [];
      const point={x,y},flight=descent(route,point);
      if(flight.km>range+1e-10)return [];
      return [{id:'v'+index,name,point,chance,...flight,risk:riskFor(flight.km)}];
    });
  }
  // Each car is considered once. A bit is set when that member has a vehicle.
  function viaVehicle(plan,cars,order,count){
    if(!cars)return plan;
    const seats=plan.stops.flatMap(farm=>farm.members.map(member=>({member,farm})));
    if(count>seats.length||cars.length<count)return null;
    const states=Array(1<<seats.length).fill(null);
    states[0]={cost:0,picks:[]};
    for(const car of cars){
      const candidates=[];
      for(let i=0;i<seats.length;i++){
        const {farm,member}=seats[i],direct=kmBetween(car,farm),limit=count===1?MAX_DRIVE:3;
        if(direct>limit+1e-9)continue;
        const trip=car.trip?.(farm.point);
        if(car.trip&&!trip)continue;
        const drive=trip?trip.travel/1000:direct;
        if(drive>limit+1e-9)continue;
        if(count===1&&seats.some(s=>s.member!==member&&kmBetween(car,s.farm)>MAX_SPREAD+1e-9))continue;
        const delta=order==='quiet'?farm.km-car.km:order==='distance'?car.km-farm.km:car.km*.18;
        candidates.push({bit:1<<i,member,farm,drive,trip,cost:(car.chance<100?20:0)+drive+drive*drive*.25+(trip?.seconds||0)*.004+delta});
      }
      if(!candidates.length)continue;
      for(let mask=states.length-1;mask>=0;mask--){
        const previous=states[mask];
        if(!previous||previous.picks.length===count)continue;
        for(const c of candidates){
          if(mask&c.bit)continue;
          const next=mask|c.bit,cost=previous.cost+c.cost;
          if(!states[next]||states[next].cost>cost){
            states[next]={cost,picks:[...previous.picks,{car,...c}]};
          }
        }
      }
    }
    const best=states.filter(s=>s&&s.picks.length===count).sort((a,b)=>a.cost-b.cost)[0];
    if(!best)return null;
    const vehicles=best.picks.map(({car,member,farm,drive,trip})=>({...car,member,members:[member],farm,drive,trip})).sort((a,b)=>a.member-b.member);
    const drivers=new Set(vehicles.map(v=>v.member));
    const direct=plan.stops.map(s=>({...s,members:s.members.filter(n=>!drivers.has(n))})).filter(s=>s.members.length);
    const landings=[...vehicles,...direct];
    const initialSpread=Math.max(...landings.flatMap(s=>landings.map(other=>kmBetween(s,other))));
    const min=Math.min(...landings.map(p=>p.km)),max=Math.max(...landings.map(p=>p.km));
    const score=plan.score+best.cost*1.5/count+initialSpread*.32;
    return {...plan,vehicle:vehicles[0],vehicles,landings,initialSpread,min,max,risk:riskFor(min),score};
  }
  function randomPlan(routes,selected,rng=Math.random){
    if(routes.length<2)return routes[0]||null;
    const others=routes.filter(r=>r.id!==selected);
    return others[Math.floor(rng()*others.length)];
  }
  const compare=(order)=>(a,b)=>order==='distance'?a.max-b.max:order==='quiet'?b.min-a.min:a.score-b.score;
  function plans(available,team,split,order='priority',include=null,requested=null,cars=null,count=1){
    if(split==='all' && team>1){
      const spread=plans(available,team,true,order,include,requested,cars,count);
      const together=plans(available,team,false,order,include,requested,cars,count);
      // Scores measure different things in the two modes. Alternate their best options.
      if(order==='priority'){
        const result=[];
        for(let i=0;i<Math.max(spread.length,together.length);i++){
          if(spread[i])result.push(spread[i]);
          if(together[i])result.push(together[i]);
        }
        return result;
      }
      return [...spread,...together].sort(compare(order));
    }
    if(cars&&(!Number.isInteger(count)||count<1||count>team||cars.length<count))return [];
    const cache=new Map();
    function evaluate(items){
      const key=items.map(s=>s.id).sort().join('.');
      if(!cache.has(key))cache.set(key,viaVehicle(makePlan(items,team),cars,order,count));
      return cache.get(key);
    }
    const combos=new Map();
    const pool=split&&team>1?available:available.filter(p=>p.capacity>=team);
    const add=items=>{
      const plan=evaluate(items);if(plan)combos.set(plan.id,plan);
    };
    if(!split || team===1){
      for(const p of pool)if(!include || p.id===include)add([p]);
    }else{
      // Search local combinations only. Every pair needs to be within 1.2 km.
      const near=(a,b)=>distance(a.point,b.point)*KM/SIZE;
      const limit=MAX_SPREAD+1e-9;
      const anchors=include?pool.filter(p=>p.id===include):pool;
      for(const anchor of anchors){
        const neighbors=pool.filter(p=>p!==anchor&&near(p,anchor)<=limit)
          .sort((a,b)=>near(anchor,a)-near(anchor,b)).slice(0,12);
        let best;
        function visit(group,start,seats) {
          if(group.length>1 && seats>=team){
            const candidate=evaluate(group);
            if(candidate && (!best || candidate.score<best.score))best=candidate;
          }
          if(group.length>=team)return;
          for(let i=start;i<neighbors.length;i++){
            const p=neighbors[i];
            if(group.every(other=>near(other,p)<=limit && near(other,p)>=.04))visit([...group,p],i+1,seats+p.capacity);
          }
        }
        visit([anchor],0,anchor.capacity);
        if(best)combos.set(best.id,best);
      }
    }
    if(requested && !combos.has(requested)){
      const ids=requested.split('.');
      const stops=ids.map(id=>pool.find(p=>p.id===id));
      if(new Set(ids).size===ids.length && stops.length<=team && stops.every(Boolean)
          && ((team>1 && split)?stops.length>=2:stops.length===1)
          && stops.reduce((sum,p)=>sum+p.capacity,0)>=team
          && makePlan(stops,team).spread<=MAX_SPREAD+1e-9)add(stops);
    }
    const sorted=[...combos.values()].sort(compare(order));
    if(team===1||!split)return sorted;
    const show=[];
    for(const p of sorted){
      if(p.id===requested || !show.some(other=>p.stops.filter(s=>other.stops.some(k=>k.id===s.id)).length>=Math.min(other.stops.length,p.stops.length)*.7))show.push(p);
    }
    return show;
  }
  function encode(map,route,order,id,team=1,split=false,vehicle='',count=1,range=MAX_KM) {
    const q=new URLSearchParams({map,order,team,split:split==='all'?'all':split?'1':'0'});
    if(vehicle)q.set('car',vehicle);
    if(vehicle&&count>1)q.set('count',count);
    if(range!==MAX_KM)q.set('range',range);
    if(route)q.set('path',route.flatMap(p=>[p.x,p.y]).map(n=>+n.toFixed(4)).join(','));
    if(id!=null&&!String(id).includes('l'))q.set('pin',id);
    return '#'+q.toString();
  }
  function decode(hash, library) {
    const q = new URLSearchParams(hash.replace(/^#/,''));
    const map = q.get('map'), order = q.get('order');
    if (!map || !Object.hasOwn(library,map)) return null;
    const values = q.get('path')?.split(',');
    let route = null;
    if (values) {
      if (values.length!==4 || values.some(n=>!n.trim() || !(+n>=0 && +n<=SIZE))) return null;
      const [x,y,u,v] = values.map(Number);
      route = [{x,y},{x:u,y:v}];
      if (distance(...route)<1) return null;
    }
    return {map,route,order:['quiet','distance'].includes(order)?order:'priority',
      team:[1,2,3,4].includes(+q.get('team'))?+q.get('team'):1,split:q.get('split')==='all'?'all':q.get('split')==='1',
      ...(['fixed','chance'].includes(q.get('car'))?{vehicle:q.get('car')}:{}),
      ...(+q.get('range')>=.1&&+q.get('range')<=12?{range:+q.get('range')}:{}),
      ...([2,3,4].includes(+q.get('count'))&&+q.get('count')<=+q.get('team')?{count:+q.get('count')}:{}),
      id:/^u?\d{1,12}(\.u?\d{1,12}){0,3}$/.test(q.get('pin'))?q.get('pin'):null};
  }
  return {SIZE,KM,MAX_KM,EXAMPLE,clamp,distance,projection,descent,recommend,encode,decode,plans,riskFor,catalog,MAX_SPREAD,pickups,randomPlan,MAX_DRIVE};
})();
if (typeof module !== 'undefined') module.exports = Planner;
