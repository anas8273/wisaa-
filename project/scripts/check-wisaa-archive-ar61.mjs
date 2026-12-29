import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const raw = readFileSync(new URL('../cloudflare/published81/wisaa/visual-assets/wisaa-archive-data.js', import.meta.url), 'utf8');
const { resources: rows, courses, focused, extensionSets } = JSON.parse(raw.slice('window.wisaaArchiveData='.length).trim().slice(0,-1));
const one = id => rows.find(r => r.id === id);

test('preserve dated archive and avoid conflating source types', () => {
  assert.equal(rows.length,389);
  assert.equal(new Set(rows.map(r=>r.id)).size,389);
  assert.equal(new Set(rows.map(r=>decodeURI(r.url))).size,389);
  for (const [type,count] of Object.entries({central:38,periodic:145,nafes:17,diagnostic:42,final:108,summary:39})) {
    assert.equal(rows.filter(r=>r.type===type).length,count,type);
  }
  assert.equal(rows.filter(r=>r.kind==='past').length,82);
  assert.equal(rows.filter(r=>r.unconfirmed).length,4);
  assert.equal(one('a341d3713ca0').year,null);
  assert.equal(one('a341d3713ca0').term,3);
  assert.ok(!one('27fd67416127'));
  for (let grade=1;grade<=12;grade++) for (const term of [1,2,3]){
    assert.ok(rows.some(r=>r.grade===String(grade)&&r.term===term&&r.type!=='summary'));
  }
});

test('warn about embedded solutions while retaining unsolved material',()=>{
  for(const id of ['cc809cb0b399','df9d39e5863f','35726e7acd75','fa6c3859c714','f7f9599cf1d7','ar31extra005'])assert.equal(one(id).solutions,true,id);
  for(const id of ['5c5f031d43f5','809c87632eb4'])assert.ok(!one(id).solutions,id);
  assert.equal(rows.filter(r=>r.solutions).length,94);
  assert.equal(rows.filter(r=>r.kind==='key').length,0);
  assert.ok(!rows.some(r=>r.url.toLowerCase().includes('asmaworld/3147')));
});

test('preserve course scope and keep skill practice outside model catalog',()=>{
  assert.equal(courses.length,168);
  assert.equal(new Set(courses.flatMap(c=>c.models)).size,336);
  assert.equal(focused.length,12);
  assert.equal(extensionSets.length,13);
  assert.equal(extensionSets.filter(c=>c.term===null).length,7);
  assert.deepEqual(focused.map(c=>c.key).sort(),courses.filter(c=>c.advice).map(c=>c.key).sort());
  const all=[...focused,...extensionSets], stems=new Set();
  for (const c of all) {
    assert(!c.models);
    assert.equal(c.items.length,4);
    for(const q of c.items){
      assert(q.stem&&q.why&&q.skill&&q.tip);
      assert(!stems.has(q.stem));
      stems.add(q.stem);
      assert.equal(new Set(q.options).size,4);
      assert(Number.isInteger(q.answer)&&q.options[q.answer]);
    }
  }
  assert.equal(stems.size,100);
});
