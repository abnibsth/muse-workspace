// Development only. Load before renderer initialization. Remove with stopSeatTrace().
(()=>{
globalThis.stopSeatTrace?.()
const proto=CanvasRenderingContext2D.prototype,original=proto.drawImage,seen=new Set()
function draw(...a){
 const result=original.apply(this,a)
 if(a.length!==9||a[3]!==96||a[4]!==144||seen.size>=150)return result
 const [img,x,y,,,dx,dy,w,h]=a
 const cols=(img.naturalWidth||img.width)/96
 const index=y/144*cols+x/96
 const family=cols===8&&(img.naturalHeight||img.height)===4032?['coffee','read','phone','relax','yawn','game','pet'][Math.floor(index/32)]:'other'
 const file=(img.currentSrc||img.src||'bitmap').split('?')[0].split('/').pop()
 const id=[file,family,Math.floor(dx/12),Math.floor(dy/12)].join('|')
 if(!seen.has(id)){
 seen.add(id)
 const m=this.getTransform()
 console.debug('[seat-trace]',{file,family,index,dx,dy,w,h,transform:[m.a,m.b,m.c,m.d,m.e,m.f]},new Error().stack)
 }
 return result
}
proto.drawImage=draw
globalThis.stopSeatTrace=()=>{if(proto.drawImage===draw)proto.drawImage=original}
})()
