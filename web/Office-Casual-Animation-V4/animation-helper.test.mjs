import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ClipPlayer,movementDirection,advanceAlongPath} from './animation-helper.mjs';
const clips={idle_down:{frames:[1],fps:1,loop:false},walk_right:{frames:[4,5,6,7],fps:8,loop:true},sit_down:{frames:[12,13,14],fps:5,loop:false}};
test('same clip data refresh does not restart animation',()=>{const p=new ClipPlayer(clips,'walk_right');p.tick(100);p.tick(100);assert.equal(p.current().frame,5);assert.equal(p.setClip('walk_right'),false);assert.equal(p.current().frame,5)});
test('a walk loop and nonloop sitting transition behave differently',()=>{const p=new ClipPlayer(clips,'walk_right');for(let i=0;i<5;i++)p.tick(100);assert.equal(p.current().frame,4);p.setClip('sit_down');for(let i=0;i<6;i++)p.tick(100);assert.equal(p.current().frame,14);assert.equal(p.current().done,true)});
test('path position moves continuously and respects frame rate',()=>{let p={x:0,y:0,index:0};const target=[{x:100,y:0}];for(let i=0;i<60;i++)p=advanceAlongPath(p,target,p.index,1000/60,95);assert.ok(Math.abs(p.x-95)<.001);assert.equal(p.arrived,false);p=advanceAlongPath(p,target,p.index,100,95);assert.equal(p.x,100);assert.equal(p.arrived,true)});
test('direction follows actual movement',()=>{assert.equal(movementDirection(-10,0),'left');assert.equal(movementDirection(0,-5),'up');assert.equal(movementDirection(0,0,'right'),'right')});
