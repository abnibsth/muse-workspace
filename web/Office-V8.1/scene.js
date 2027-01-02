globalThis.walkDemo=function(img){
const G=Glass81,state=G.init(),a={x:355,y:717,floor:1,radius:6},path=[[224,717],[224,756],[121,756],[224,756],[224,717],[355,717]]
let i=0,phase=0,hold=0,dir=4,flip=true,moving=false,entries=0
function update(dt){
 const [x,y]=path[i],dist=Math.hypot(x-a.x,y-a.y)
 a.door=(i===1||i===4)?'meeting':null
 G.tick(state,[a],dt)
 moving=false
 if(hold>0){hold-=dt;return}
 if(dist<.01){if(i===1||i===4)entries++;if(i===2||i===5)hold=1.3;i=(i+1)%path.length;return}
 let k=Math.min(1,dt*74/dist),u=a.x+(x-a.x)*k,v=a.y+(y-a.y)*k
 dir=y===a.y?4:y>a.y?0:8;flip=dir===4&&x<a.x
 if(a.door&&G.gap(state.meeting)<29)return
 if(!G.canMove(state,1,[a.x,a.y],[u,v],a.radius))throw Error('blocked '+i)
 phase+=dt*8;moving=true;a.x=u;a.y=v
}
function paint(g,full=false){
 g.save();g.imageSmoothingEnabled=false
 if(!full){g.scale(2.5,2.5);g.translate(-6,-638)}
 g.drawImage(img.office,0,0)
 G.paint(g,img,state,'shadow')
 function actor(){
 g.fillStyle='#45213158';g.beginPath();g.ellipse(a.x,a.y,11,3,0,0,7);g.fill()
 g.save();g.translate(Math.round(a.x),Math.round(a.y));g.scale(flip?-.48:.48,.48)
 let f=moving?Math.floor(phase)%4:1
 g.drawImage(img.nina,f*96,dir/4*144,96,144,-48,-138,96,144);g.restore()}
 if(a.y<738)actor()
 G.paint(g,img,state,'north')
 if(a.y>=738)actor()
 G.paint(g,img,state,'south');g.restore()
}
return {update,paint,state,a,count:()=>entries}}
globalThis.sources81={office:'demo/office.png',nina:'demo/nina.png'}
for(let id of ['leaf-1','leaf1',...Glass81.rooms.flatMap(r=>['foot','north','south'].map(l=>r.id+'-'+l))])sources81[id]='layers/'+id+'.png'
