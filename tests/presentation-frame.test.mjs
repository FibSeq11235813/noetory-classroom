import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizeFrame,adjustFrame} from "../public/presentation-frame.mjs";
test("presentation frame stays inside the PDF page when moved",()=>{
  const frame={x:100,y:100,width:500,height:250};
  assert.deepEqual(adjustFrame(frame,"move",2000,-2000,700),{x:500,y:0,width:500,height:250});
  assert.equal(normalizeFrame(null,700),null);
  assert.equal(normalizeFrame({x:NaN,y:0,width:200,height:100},700),null);
});
test("each resize corner preserves its opposite corner and a usable minimum size",()=>{
  const frame={x:100,y:100,width:500,height:250};
  assert.deepEqual(adjustFrame(frame,"nw",50,40,700),{x:150,y:140,width:450,height:210});
  assert.deepEqual(adjustFrame(frame,"se",2000,2000,700),{x:100,y:100,width:900,height:600});
  const smallest=adjustFrame(frame,"nw",2000,2000,700);
  assert.equal(smallest.x+smallest.width,600);assert.equal(smallest.y+smallest.height,350);
  assert.equal(smallest.width,40);assert.equal(smallest.height,40);
});

import {visiblePageFrame} from '../public/presentation-frame.mjs';
test('follow view uses the exact intersection of the teacher viewport and PDF page',()=>{
  assert.deepEqual(visiblePageFrame({left:16,top:16,width:1000,height:700},{left:0,top:0,width:1200,height:900},700),{x:0,y:0,width:1000,height:700});
  assert.deepEqual(visiblePageFrame({left:-400,top:-200,width:2000,height:1400},{left:0,top:0,width:800,height:600},700),{x:200,y:100,width:400,height:300});
  assert.deepEqual(visiblePageFrame({left:-900,top:-500,width:1000,height:700},{left:0,top:0,width:600,height:600},700),{x:900,y:500,width:100,height:200});
  assert.equal(visiblePageFrame({left:0,top:0,width:1000,height:700},{left:1100,top:0,width:600,height:500},700),null);
});
test('high zoom preserves tiny follow regions without weakening manual frame bounds',()=>{
  assert.deepEqual(visiblePageFrame({left:-5000,top:-2000,width:100000,height:70000},{left:0,top:0,width:800,height:500},700),{x:50,y:20,width:8,height:5});
  assert.equal(normalizeFrame({x:50,y:20,width:8,height:5},700).width,40);
});

import {preferredSlideFrame,frameForPage} from '../public/presentation-frame.mjs';
test('saved default frame replaces the initial template and scales vertically for other PDF sizes',()=>{
  const saved={crop:{x:20,y:10,width:500,height:240},height:500};
  assert.deepEqual(preferredSlideFrame(saved,1728,864),saved.crop);
  assert.deepEqual(preferredSlideFrame(saved,1000,750),{x:20,y:15,width:500,height:360});
  assert.deepEqual(frameForPage({crop:{x:0,y:0,width:700,height:300},height:500},500),{x:0,y:0,width:700,height:300});
});
test('compact screenshot-based starting frame and explicit full-page preference are distinct',()=>{
  assert.deepEqual(preferredSlideFrame(null,1728,864),{x:65,y:4,width:305,height:158});
  assert.equal(preferredSlideFrame(null,612,792),null);
  assert.equal(preferredSlideFrame({crop:null,height:500},1728,864),null);
  assert.deepEqual(preferredSlideFrame({crop:{x:NaN,y:0,width:400,height:200},height:500},1728,864),{x:65,y:4,width:305,height:158});
});

import {readFileSync} from 'node:fs';
import {standardSlideFrame} from '../public/presentation-frame.mjs';
test('student native PDF, compatibility preview and submission viewer import the same frame helper',()=>{
  const source=readFileSync(new URL('../public/classroom.mjs',import.meta.url),'utf8');
  assert.match(source,/import\s*\{[^}]*\bstandardSlideFrame\b[^}]*\}\s*from\s*"\.\/presentation-frame\.mjs(?:\?[^"]*)?"/);
  assert.equal((source.match(/standardSlideFrame\(/g)||[]).length,3);
  assert.deepEqual(standardSlideFrame(1728,864),{x:65,y:4,width:305,height:158});
  assert.equal(standardSlideFrame(612,792),null);
});
test("resetting the clean-screen frame uses the saved default directly",()=>{
  const html=readFileSync(new URL("../public/index.html",import.meta.url),"utf8");
  const source=readFileSync(new URL("../public/classroom.mjs",import.meta.url),"utf8");
  const board=readFileSync(new URL("../public/whiteboard.mjs",import.meta.url),"utf8");
  assert.doesNotMatch(html,/frameDefaultsDialog/);
  assert.match(source,/onFrameDefaults:applyFrameDefault/);
  assert.match(source,/applyDefaultFrame\(preferredSlideFrame\(store.get\(framePreferenceKey\)/);
  assert.match(board,/Reset to default clean-screen frame/);
});
