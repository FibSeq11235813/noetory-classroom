import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
test('focus exit uses the existing slide footer and graph navigation, with no additional HTML row',()=>{
  assert.doesNotMatch(file('index.html'),/id="restoreWorkspace"/);
  assert.match(file('classroom.mjs'),/querySelector\("\.board-footer"\)/);
  assert.match(file('classroom.mjs'),/querySelector\("\.graph-navigation"\)/);
  assert.match(file('classroom.mjs'),/bar\.append\(exit\)/);
  assert.match(file('classroom.css'),/\.board-footer \.focus-exit\{position:sticky;right:0/);
});
