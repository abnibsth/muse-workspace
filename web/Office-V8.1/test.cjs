require('./glass.js')
require('./scene.js')
const G=Glass81,ok=require('node:assert/strict')
for(const r of G.rooms){
 const s=G.init(),[a,b,c]=r.portal
 const move=(u,v,radius=6)=>G.canMove(s,r.floor,u,v,radius)
 ok(!move(a,c))
 const mid=[r.x+r.w/2,r.y+r.h/2]
 for(const outside of [[r.x-40,mid[1]],[r.x+r.w+40,mid[1]],[r.x+24,r.y-40],[r.x+24,r.y+r.h+40]])ok(!move(mid,outside))
 const p={x:a[0],y:a[1],door:r.id,floor:r.floor,radius:6}
 G.tick(s,[p],.08);ok(!move(a,c))
 for(let i=0;i<40;i++)G.tick(s,[p],1/60)
 ok(move(a,c)&&move(c,a)&&!move(a,c,33))
 for(let i=0;i<180;i++)G.tick(s,[{...p,door:null,y:b[1]}],1/60)
 ok(move(a,c))
 for(let i=0;i<120;i++)G.tick(s,[],1/60)
 ok(!move(a,c))
 console.log(r.id,'OK')
}
for(let hz of [30,60,120]){
 let d=walkDemo({})
 for(let i=0;i<60*hz;i++){
 let y=d.a.y;d.update(1/hz)
 if((y<738)!==(d.a.y<738))ok(d.a.x===224&&G.gap(d.state.meeting)>=29)
 }
 ok(d.count()>=2);console.log(hz,d.count())
}
