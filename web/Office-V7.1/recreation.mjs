// World coordinates for office-landscape.png, 1672 x 941. Floor 1 only.
export const arcade = Object.freeze({id:'recreation-arcade',floor:1,feet:[1527,835],entry:[1606,824],facing:'up',clip:'arcade',scale:.51})
// Coordinates local to (1162,691). Rectangles are closed floor footprints.
const solid=[
 [92,106,252,130], // display shelf
 [339,105,395,139], // cabinet
 [45,109,80,140],[410,84,449,117], // planters
 [76,140,201,218], // foosball + handles
 [239,140,324,183],[253,123,315,145], // orange
 [298,153,351,198], // table
 [341,178,424,213],[350,161,419,182],[365,149,406,164] // green
]
export const footprints=solid.map(([a,b,c,d])=>[a+1162,b+691,c+1162,d+691])
export function blocked(floor,x,y,r=4){
 if(floor!==1)return false
 return footprints.some(([l,t,h,b])=>x>=l-r&&x<=h+r&&y>=t-r&&y<=b+r)
}
export function safeSegment(floor,a,b,r=4,other=()=>false){
 const steps=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])))
 for(let i=0;i<=steps;i++){
 const x=a[0]+(b[0]-a[0])*i/steps,y=a[1]+(b[1]-a[1])*i/steps
 if(blocked(floor,x,y,r)||other(floor,x,y,r))return false
 }
 return true
}
// Only traverse after reaching entry via the real navmesh. Reject if too narrow.
export function approach(r=4,other=()=>false){
 const path=[arcade.entry,[1576,824],[1563,835],[1545,835],arcade.feet].map(p=>p.slice())
 return path.every((p,i)=>!i||safeSegment(1,path[i-1],p,r,other))?path:null
}
export function arcadePose({floor,x,y,owner,agentId,ready,pages,manifest,activity}){
 if(activity!=='arcade'||floor!==1||!ready||!agentId||owner!==agentId||!Number.isFinite(x)||!Number.isFinite(y)||Math.hypot(x-1527,y-835)>1)return null
 const c=manifest?.clips?.arcade
 if(!c||c.anchor?.[1]!==138||!manifest.framesPerPage)return null
 for(let i=c.start;i<c.start+c.count;i++){
 const p=pages?.[Math.floor(i/manifest.framesPerPage)]
 if(!p||p.complete===false||!(p.width>0&&p.height>0))return null
 }
 return {key:'arcade',x:1527,y:835,scale:arcade.scale,flip:false}
}
