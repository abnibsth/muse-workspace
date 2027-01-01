globalThis.OfficeV7={
 draw(g,m,pages,key,elapsed,x,y,scale=.5,flip=false){
 const clip=m.clips[key], n=clip.count, tick=Math.floor(Math.max(0,elapsed)*clip.fps/1000),i=clip.loop?tick%n:Math.min(n-1,tick),index=clip.start+(clip.reverse?n-1-i:i),local=index%m.framesPerPage
 g.save();g.imageSmoothingEnabled=false;g.translate(x,y);g.scale(flip?-scale:scale,scale)
 g.drawImage(pages[Math.floor(index/m.framesPerPage)],local%8*96,Math.floor(local/8)*144,96,144,-clip.anchor[0],-clip.anchor[1],96,144);g.restore()
 return !clip.loop&&tick>=n
 },
 screen(g,m,atlas,ms){
 const [x,y,w,h]=m.tv.rect,i=Math.floor(ms*.012)%48
 g.save();g.imageSmoothingEnabled=false;g.fillStyle='#111524';g.fillRect(x,y,w,h)
 if(atlas)g.drawImage(atlas,i%6*128,Math.floor(i/6)*54,128,54,x,y,w,h)
 g.restore()
 },
 demo(g,m,map,agents,tv,t){
 g.save();g.drawImage(map,0,0);g.translate(-1232,-80)
 this.screen(g,m,t>=750&&t<6500?tv:null,t)
 for(let j=0;j<2;j++){
 let [x,y]=m.seats[j].hip,u=t-j*600,k=u<750?'sitBack':u<5850?(j?'controller':'watchTV'):'standBack',ms=u<750?u:u<5850?u-750:u-5850
 let sit=Math.max(0,Math.min(1,u/750,(6600-u)/750))
 let u1=Math.min(1,sit*1.4),edge=1-u1*u1*(3-2*u1); x+=(j?40:-40)*edge; y+=13*edge
 g.fillStyle='rgba(31,15,46,.28)';g.beginPath();g.ellipse(x,y+15*(1-sit)+2,14,4,0,0,7);g.fill()
 this.draw(g,m,agents[j],k,ms,x,y,.5)
 }
 g.restore()
 }
}
