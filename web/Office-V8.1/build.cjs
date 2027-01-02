const {createCanvas}=require('@napi-rs/canvas'),fs=require('fs')
require('./glass.js')
let g
const ink='#452e37',metal='#394052'
function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
function box(x,y,w,h,c){rect(x,y,w,h,ink);rect(x+1,y+1,w-2,h-2,c)}
function save(id){fs.writeFileSync('layers/'+id+'.png',g.canvas.toBuffer('image/png'))}
function wood(x,y,w){box(x,y,w,7,'#ad6646');rect(x+1,y+1,w-2,2,'#ffce90');rect(x+2,y+3,w-4,1,'#e99b68')}
function post(x,y){box(x-4,y-49,9,50,metal);rect(x-2,y-47,2,44,'#9b9191');box(x-5,y-8,11,10,'#995948');rect(x-4,y-7,9,2,'#f6c088');wood(x-5,y-51,11)}
function pane(x,y,w){
 const q=g.createLinearGradient(0,y-43,0,y);q.addColorStop(0,'#83bcc272');q.addColorStop(.6,'#c8f3f43c');q.addColorStop(1,'#56809983')
 rect(x,y-43,w,42,q)
 g.save();g.beginPath();g.rect(x,y-43,w,43);g.clip()
 for(let j=0;j<w;j+=52)for(let i=0;i<41;i++){let xx=x+j+28-Math.floor(i*.56);rect(xx,y-43+i,5,1,'#fffef24c');rect(xx+8,y-43+i,2,1,'#ffffff60')}
 for(let j=1;j<w;j+=8)rect(x+j,y-20,5,2,'#ffffffb0')
 rect(x,y-17,w,1,'#ffffff91');g.restore()
}
function facade(x,y,w){
 pane(x,y,w)
 let n=Math.ceil(w/76);for(let k=1;k<n;k++){let u=x+Math.round(k*w/n);rect(u-1,y-44,3,41,metal);rect(u,y-44,1,41,'#b3b5b3')}
 wood(x,y-49,w);box(x,y-5,w,6,metal);rect(x+1,y-4,w-2,1,'#a7b5ba')
 post(x,y);post(x+w,y)
}
function plant(x,y){
 box(x-11,y-12,23,13,'#a06449');rect(x-10,y-11,21,3,'#f0b16d')
 for(let i=0;i<13;i++){let u=x+(i*13%19)-10,v=y-15-(i*7%12)
 box(u-2,v-3,7,8,'#547633');rect(u-1,v-2,5,3,i%2?'#95bf45':'#bdd452');rect(u,v+1,3,2,'#699f35')}
}
for(let j of [-1,1]){g=createCanvas(32,48).getContext('2d');pane(0,47,32);for(let x of [0,29])rect(x,3,3,44,metal);rect(0,44,32,3,metal);box(j===1?4:24,21,4,14,'#ffcc89');save('leaf'+j)}
for(let r of Glass81.rooms){
let {x,y,w,h,gate,base,id}=r,X=x+w,Y=y+h
for(let layer of ['foot','north','south']){
g=createCanvas(w+24,h+76).getContext('2d');g.translate(12-x,60-y)
if(layer==='foot'){
 for(let [a,b,c,d]of r.walls){rect(a+3,b+4,c-a,d-b,'#52293325');rect(a,b+3,c-a,d-b,'#55283a2a')}
 rect(gate-32,base-4,64,9,'#744a39');rect(gate-32,base-3,64,6,'#e2b478');rect(gate-32,base,64,1,'#85503e')
}else{
let z=layer==='north'?y:Y
if(layer==='south')for(let u of [x,X]){
 box(u-4,y-48,9,h+45,'#6a929b');rect(u-2,y-44,3,h+38,'#b5dce2');rect(u-4,y-44,2,h-1,metal)
 for(let i=y+Math.round(h/2);i<Y-5;i+=h){post(u,i)}
 box(u-4,y-47,9,h,'#bf835d');rect(u-3,y-46,2,h-3,'#fbd099')
}
if(z===base){
 facade(x,z,gate-32-x);facade(gate+32,z,X-gate-32)
 wood(gate-37,z-50,74);box(gate-8,z-48,16,6,metal)
 let a=x+Math.round((gate-32-x)*.5)
 box(a-30,z-40,60,16,'#453638');rect(a-28,z-39,56,1,'#c28c64');g.fillStyle='#ffe6b2';g.textAlign='center';g.font='bold 9px sans-serif';g.fillText(r.label,a,z-28)
}else facade(x,z,w)
if(layer==='south'){plant(x+14,Y+3);plant(X-14,Y+3)}
}
save(id+'-'+layer)
}}
fs.writeFileSync('rooms.json',JSON.stringify(Glass81.rooms,null,2))
