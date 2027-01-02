const {createCanvas,loadImage}=require('@napi-rs/canvas'),fs=require('fs')
require('./glass.js');require('./scene.js')
;(async()=>{let img={}
for(let [k,v]of Object.entries(sources81))img[k]=await loadImage(v)
let d=walkDemo(img),c=createCanvas(960,750),g=c.getContext('2d')
let full=createCanvas(1672,941);d.paint(full.getContext('2d'),true);fs.writeFileSync('/mnt/data/Glass-Office.png',full.toBuffer('image/png'))
for(let i=0;i<360;i++){
for(let j=0;j<2;j++)d.update(1/60)
d.paint(g)
if(i===110)fs.writeFileSync('/tmp/p.png',c.toBuffer('image/png'))
if(!process.stdout.write(c.data()))await new Promise(ok=>process.stdout.once('drain',ok))}
if(d.count()<2)throw Error('crossing')})()
