import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const raw=readFileSync('cloudflare/published81/wisaa/visual-assets/wisaa-archive-data.js','utf8');
const d=JSON.parse(raw.slice(raw.indexOf('=')+1).trim().slice(0,-1));
const units=[...d.extensionSets,...d.guides,...d.focused];
assert.equal(new Set(units.map(x=>x.key)).size,49);
assert.equal(d.guides.length,24);
assert.equal(new Set(units.flatMap(x=>x.items.map(q=>q.stem.trim()))).size,196);
for(const x of d.guides){
 assert.equal(x.term,null);
 assert.ok(x.summary && x.example && !x.models && x.items.length===4);
 for(const q of x.items){
  assert.ok(q.why && q.tip && q.skill && Number.isInteger(q.answer) && q.options[q.answer]);
  assert.equal(new Set(q.options).size,4);
 }
}
const topics=new Set(d.guides.map(x=>x.subject));
for(let i=1;i<=9;i++)for(const s of topics)assert.ok(units.some(x=>+x.grade===i&&x.subject===s),s+i);
assert.equal(topics.size,3);
console.log({guides:d.guides.length,distinct:196,topics:[...topics]});
