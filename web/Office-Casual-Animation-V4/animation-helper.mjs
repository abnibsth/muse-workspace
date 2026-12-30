// Pure helper — integrate into the existing scene/tick system rather than opening a new render loop.
export class ClipPlayer {
  constructor(clips, initial='idle_down') {
    this.clips=clips;
    this.setClip(initial,true);
  }
  setClip(name, restart=false){
    if(!this.clips[name])throw new Error('Unknown clip: '+name);
    if(name===this.name&&!restart)return false;
    this.name=name;this.elapsed=0;return true;
  }
  tick(deltaMs){
    if(!Number.isFinite(deltaMs)||deltaMs<0)return this.current();
    this.elapsed+=Math.min(100,deltaMs);
    return this.current();
  }
  current(){
    const c=this.clips[this.name],length=c.frames.length;
    const raw=Math.floor(this.elapsed*c.fps/1000);
    const i=c.loop?raw%length:Math.min(length-1,raw);
    return {name:this.name,frame:c.frames[i],flipX:!!c.flipX,done:!c.loop&&raw>=length};
  }
}
export function movementDirection(dx,dy,previous='down'){
  if(Math.abs(dx)+Math.abs(dy)<0.0001)return previous;
  // Path segments are preferably cardinal. Keep previous direction for a perfect diagonal.
  if(Math.abs(Math.abs(dx)-Math.abs(dy))<0.001)return previous;
  return Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down');
}
export function advanceAlongPath(position, waypoints, index, deltaMs, speed=95){
  // World coordinates, speed in native map pixels per second.
  // Do not use CSS translateY to fake a step. Anchor stays on ground.
  let {x,y}=position;let left=Math.max(0,Math.min(100,deltaMs))*speed/1000;
  let i=index,lastDirection=null;
  while(i<waypoints.length&&left>0){
    const p=waypoints[i],dx=p.x-x,dy=p.y-y,d=Math.hypot(dx,dy);
    if(d<0.0001){i++;continue}
    const step=Math.min(d,left);
    lastDirection={dx,dy};x+=dx*step/d;y+=dy*step/d;left-=step;
    if(step>=d-0.0001){x=p.x;y=p.y;i++}
  }
  return {x,y,index:i,arrived:i>=waypoints.length,lastDirection};
}
