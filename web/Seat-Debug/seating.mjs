// World space, 1672 x 941. Approach points are candidates, validate on live navmesh.
export const cushions = [
 ['gardenNW',762,246,'right',724,239],
 ['gardenNE',906,246,'left',944,239],
 ['gardenSW',759,292,'right',753,327],
 ['gardenSE',913,292,'left',919,327]
].map(([name,x,y,facing,u,v])=>({name,floor:2,hip:[x,y],facing,approach:[u,v],zone:'garden'}))

export function createSeating(slots=cushions){
 const seats=new Map(slots.map(s=>[s.name,s]))
 if(seats.size!==slots.length)throw Error('Duplicate seat ID')
 const claims=new Map()
 const confirmed=new WeakSet()
 function beginSit(c,a){if(!arrived(c,a))return false;confirmed.add(c);return true}
 function reserve(id,ranked,canReach){
   if(!id)return null
   for(const claim of claims.values())if(claim.id===id)return claim
   for(const name of ranked){
     const s=seats.get(name)
     if(!s||claims.has(name)||!s.approach||canReach(s)!==true)continue
     const claim=Object.freeze({id,name})
     claims.set(name,claim)
     return claim
   }
   return null
 }
 function release(c){if(c&&claims.get(c.name)===c)claims.delete(c.name)}
 function pose(c,agent){
   if(!c||claims.get(c.name)!==c||agent.id!==c.id||!agent.ready)return null
   const s=seats.get(c.name)
   if(!confirmed.has(c)||!arrived(c,agent)||s.floor!==agent.floor||agent.phase!=='seated')return null
   const key={left:'loungeSide',right:'loungeSide',front:'loungeFront',back:'recline'}[s.facing]
   return key?{key,x:s.hip[0],y:s.hip[1],flip:s.facing==='left'}:null
 }
 function arrived(c,a){
   if(!c||claims.get(c.name)!==c||c.id!==a.id||!a.ready)return false
   const s=seats.get(c.name)
   return a.floor===s.floor&&Math.hypot(a.x-s.approach[0],a.y-s.approach[1])<=2
 }
 return {reserve,release,pose,arrived,beginSit}
}
