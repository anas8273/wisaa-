// Reverse only the pinned editorial delta for historical checks.
// Operates on a deep copy, never on the live student catalog.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const sha=data=>createHash('sha256').update(data).digest('hex');
const pretty=data=>JSON.stringify(data,null,2)+'\n';
export function restoreScienceV35(packs,manifest){
  const bytes=readFileSync(new URL('../docs/wisaa/scope-archive-v36.json',import.meta.url));
  assert.equal(sha(bytes),'1d8e564ceea6f3ae37e6f188792746540d009b8dc7ed89770e9754abb3487a18');
  const {changes,basePack,baseManifest}=JSON.parse(bytes);
  const science=packs.get('m2-science');
  const questions=new Map(Object.values(science.semesters).flatMap(p=>p.models).flatMap(m=>m.items).map(q=>[q.id,q]));
  assert.equal(changes.length,2);
  for(const {previous,afterHash} of changes){
    const current=questions.get(previous.id);
    assert.equal(sha(pretty(current)),afterHash);
    assert.equal(current.c,previous.c);
    assert.equal(current.lessonId,previous.lessonId);
    Object.assign(current,previous);
  }
  const restored=pretty(science);
  assert.equal(sha(restored),basePack);
  const row=manifest.packs.find(p=>p.key==='m2-science');
  Object.assign(row,{bytes:Buffer.byteLength(restored),sha256:basePack});
  assert.equal(sha(pretty(manifest)),baseManifest);
}
