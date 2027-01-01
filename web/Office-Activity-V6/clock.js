function officeV5Frame(clip,elapsedMs){
 const span=clip.durationsMs.reduce((sum,v)=>sum+v,0)
 let t=Math.max(0,elapsedMs)
 if(clip.loop)t%=span
 for(let i=0;i<clip.frames.length;i++){
   if(t<clip.durationsMs[i])return clip.frames[i]
   t-=clip.durationsMs[i]
 }
 return clip.frames[clip.frames.length-1]
}
if(typeof module!=='undefined')module.exports=officeV5Frame
