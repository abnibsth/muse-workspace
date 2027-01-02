import {createSeating,cushions} from './seating.mjs'
import assert from 'node:assert/strict'
const names=cushions.map(s=>s.name),s=createSeating()
assert.equal(s.reserve('a',names,()=>false),null)
const cs=names.map((_,i)=>s.reserve('id'+i,names,()=>true))
assert.equal(new Set(cs.map(c=>c.name)).size,4)
assert.equal(s.reserve('extra',names,()=>true),null)
for(const [i,c] of cs.entries()){
 const a={id:c.id,floor:2,ready:true,phase:'walk',x:836,y:323}
 assert(!s.arrived(c,a));assert(!s.pose(c,a))
 ;[a.x,a.y]=cushions[i].approach
 assert(!s.pose(c,{...a,phase:"seated"}));assert(s.beginSit(c,a))
 assert(s.arrived(c,a));a.phase='seated'
 let p=s.pose(c,a);assert.deepEqual([p.x,p.y],cushions[i].hip)
 assert(!s.pose(c,{...a,x:a.x+20}))
 assert(!s.pose(c,{...a,floor:1}));assert(!s.pose(c,{...a,ready:false}))
 s.release(c);assert(!s.pose(c,a))
}
console.log('OK')
