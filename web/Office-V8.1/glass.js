(function(root){
const R=[
 {id:'meeting',floor:1,x:40,y:738,w:272,h:178,gate:224,side:'n',label:'MEETING'},
 {id:'studio',floor:1,x:986,y:515,w:407,h:217,gate:1166,side:'s',label:'STUDIO'},
 {id:'focus',floor:2,x:1098,y:216,w:222,h:124,gate:1210,side:'s',label:'FOCUS'}
]
const W=32,T=4
for(let r of R){
 const {x,y,w,h,gate:c}=r,X=x+w,Y=y+h,base=r.side==='n'?y:Y,other=base===Y?y:Y
 r.base=base;r.walls=[[x-T,y,x+T,Y],[X-T,y,X+T,Y],[x,other-T,X,other+T],[x,base-T,c-W,base+T],[c+W,base-T,X,base+T]]
 r.portal=[[c,base-17],[c,base],[c,base+17]]
}
function init(){return Object.fromEntries(R.map(r=>[r.id,{p:0,wait:0,fade:1,rear:1}]))}
function tick(state,agents,seconds){
 let dt=Math.max(0,Math.min(.08,seconds))
 for(let r of R){
 const s=state[r.id],people=agents.filter(a=>a.floor===r.floor)
 const sensor=people.some(a=>Math.abs(a.x-r.gate)<=W+Math.max(12,(a.radius||5)+2)&&Math.abs(a.y-r.base)<=Math.max(13,(a.radius||5)+T+2))
 const request=people.some(a=>a.door===r.id&&Math.abs(a.x-r.gate)<52&&Math.abs(a.y-r.base)<45)
 s.wait=(sensor||request) ? .65:Math.max(0,s.wait-dt)
 s.p=Math.max(0,Math.min(1,s.p+dt*(s.wait>0?1/.46:-1/.6)))
 const fade=people.some(a=>a.x>=r.x-9&&a.x<=r.x+r.w+9&&a.y>r.y-48&&a.y<r.y+r.h+18)
 s.rear+=((people.some(a=>a.x>=r.x-10&&a.x<=r.x+r.w+10&&a.y>=r.y-50&&a.y<r.y)?.52:1)-s.rear)*(1-Math.exp(-dt*14))
 s.fade+=((fade ? .32:1)-s.fade)*(1-Math.exp(-dt*10))
 }}
function gap(s){return W*s.p*s.p*(3-2*s.p)}
function boxes(r,state){let c=r.gate,y=r.base,d=gap(state[r.id]);return d>=W?r.walls:[...r.walls,[c-W,y-T,c-d,y+T],[c+d,y-T,c+W,y+T]]}
function hit(a,b,box,rad){
 let lo=0,hi=1
 for(let axis=0;axis<2;axis++){
 let p=a[axis],v=b[axis]-p,L=box[axis]-rad,H=box[axis+2]+rad
 if(!v){if(p<L||p>H)return false;continue}
 let i=(L-p)/v,j=(H-p)/v
 lo=Math.max(lo,Math.min(i,j));hi=Math.min(hi,Math.max(i,j))
 if(lo>hi)return false
 }return true}
function canMove(state,floor,from,to,radius=5){
 if(![1,2].includes(floor)||![...from,...to,radius].every(Number.isFinite)||radius<0)return false
 return R.filter(r=>r.floor===floor).every(r=>!boxes(r,state).some(box=>hit(from,to,box,radius)))
}
function paint(g,imgs,state,layer){
 g.save();g.imageSmoothingEnabled=false
 for(let r of R){let s=state[r.id],d=gap(s)
 if(layer==='shadow'){g.drawImage(imgs[r.id+'-foot'],r.x-12,r.y-60);continue}
 const isDoorSide=(layer==='north')===(r.side==='n')
 g.globalAlpha=layer==='north'?s.rear:s.fade
 if(isDoorSide)for(let j of [-1,1]){g.drawImage(imgs['leaf'+j],r.gate+(j<0?-W:0)+j*d,r.base-47)}
 g.drawImage(imgs[r.id+'-'+layer],r.x-12,r.y-60)
 if(isDoorSide){g.fillStyle=s.p>.98?'#57edbe':'#ffcb75';g.fillRect(r.gate-2,r.base-46,5,2)}
 }
 g.restore()}
root.Glass81={rooms:R,init,tick,gap,boxes,canMove,paint}
})(globalThis)
