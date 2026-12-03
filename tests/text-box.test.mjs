import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wrapText,textLayout,resizeTextBox,paintText} from '../public/text-object.mjs';
import {hitObject,moveObject} from '../public/object-selection.mjs';
import {eraseCircle} from '../public/partial-erase.mjs';
import {paintMark} from '../public/marks.mjs';
const ctx={font:'24px',save(){},restore(){},measureText(s){return {width:[...s].length*10}},fillText(...args){this.draws.push(args)},draws:[]};
test('text wraps by word, keeps explicit breaks and splits very long words',()=>{
 const measure=s=>s.length;
 assert.deepEqual(wrapText('one two three\n\nfour',7,measure),['one two','three','','four']);
 assert.deepEqual(wrapText('abcdefgh',3,measure),['abc','def','gh']);
});
test('resizing a text box reflows it, maintains font and repositions left edge',()=>{
 const mark={kind:'text',text:'one two three',fontSize:24,color:'#174a87',align:'left',points:[{x:100,y:50},{x:250,y:87}],opacity:1,width:1};
 const narrow=resizeTextBox(ctx,mark,76);assert.equal(narrow.points[1].x,176);assert.equal(narrow.fontSize,24);assert.ok(narrow.points[1].y>mark.points[1].y);
 const wide=resizeTextBox(ctx,narrow,200);assert.ok(wide.points[1].y<narrow.points[1].y);
 const left=resizeTextBox(ctx,mark,76,{fromLeft:true});assert.equal(left.points[1].x,250);assert.equal(left.points[0].x,174);
 assert.ok(hitObject(narrow,{x:130,y:70},2));assert.equal(moveObject(narrow,10,20).points[0].x,110);
 assert.deepEqual(eraseCircle(narrow,{x:130,y:70},10),[narrow]);
 ctx.draws=[];paintMark(ctx,narrow);assert.deepEqual(ctx.draws.map(d=>d[0]),['one two','three']);
});
