import assert from 'node:assert/strict'
import {blocked,approach,arcadePose,safeSegment} from './recreation.mjs'
assert(blocked(1,1333,818));assert(!blocked(2,1333,818));assert(!safeSegment(1,[1320,780],[1320,830]))
assert(approach());assert(!approach(6));assert(!approach(4,()=>true))
const sample={activity:'arcade',floor:1,ready:true,agentId:'a',owner:'a',x:1527,y:835,pages:[null,{width:768,height:3600}],manifest:{framesPerPage:200,clips:{arcade:{start:224,count:32,anchor:[48,138]}}}}
assert.equal(arcadePose(sample).key,'arcade')
for(let bad of [{owner:'b'},{activity:'game'},{floor:2},{ready:false},{x:1500},{pages:[]},{y:NaN}])assert.equal(arcadePose({...sample,...bad}),null)
console.log('14 checks OK')
