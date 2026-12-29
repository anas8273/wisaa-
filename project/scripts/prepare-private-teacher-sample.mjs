// The external private repository has one curriculum source. The Sites source
// tree starts at project/, so copy only the reviewed fixture into worker/private
// when packaging that private tree. Never put the file into dist/client.
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const base = resolve(import.meta.dirname, '..');
const input = resolve(base, '../review/science-v34/questions.json');
const folder = resolve(base, 'worker/private');
const output = resolve(folder,'teacher-science34.json');
const digest = 'c76f21fade20f75383d63682875370415d2b16cff672f3800c2eab6692d3c2a3';
let source;
try {source = await readFile(input)} catch (e) {
  if(e.code!=='ENOENT')throw e;
  source = await readFile(output);
}
assert.equal(createHash('sha256').update(source).digest('hex'),digest,'Use the reviewed V34 source before building the private Worker');
const questions = JSON.parse(source);
assert.equal(questions.length,10);
for(const [index,item] of questions.entries()){
  assert.equal(item.id,'q'+(index+1));
  assert.equal(item.type,'mcq');
  assert.equal(item.points,1);
  assert.equal(item.options.length,4);
  assert(item.stem && item.explanation && Number.isInteger(item.c));
  const approved = item.options[item.c];
  assert.equal(item.answerKey,typeof approved==='string' ? approved : approved.id);
}
const media = questions.flatMap(q=>[q,...q.options]).map(o=>o.media).filter(Boolean);
assert.equal(media.length,5);
assert(media.every(m=>m.alt && m.src.startsWith('data:image/png;base64,')));
await mkdir(folder,{recursive:true});
let existing;
try {existing=await readFile(output)}catch(e){if(e.code!=='ENOENT')throw e}
if(!existing?.equals(source))await writeFile(output,source);
console.log(JSON.stringify({id:'science34',questions:questions.length,images:media.length,sha256:digest}));
