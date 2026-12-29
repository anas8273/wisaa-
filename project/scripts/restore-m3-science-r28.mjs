// In-memory historical reconstruction only. Keep the original acceptance pins intact.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex');
const encode=v=>Buffer.from(JSON.stringify(v,null,2)+'\n');
export function restoreM3BeforeEditorial(packs,manifest){
  const bytes=readFileSync(new URL('../docs/wisaa/scope-archive-m3-science-r28.json',import.meta.url));
  const {changes,baseManifest,generatedAtBefore,officialApproval,humanExpertVerified}=JSON.parse(bytes);
  assert.equal(sha(bytes),manifest.scopeRepairM3Science.historicalArchiveSha256);
  assert.equal(baseManifest,'0ea228229b1e4c9c868b04883561d4e7142efe7a60e9486d5d6d11bb427b0e68');
  assert.deepEqual([officialApproval,humanExpertVerified,manifest.scopeRepairM3Science.officialApproval],[false,false,false]);
  assert.equal(changes.length,30);
  assert.equal(changes.length,manifest.scopeRepairM3Science.revisedItems);
  const pack=packs.get('m3-science');
  const items=new Map(Object.values(pack.semesters).flatMap(pool=>pool.models).flatMap(m=>m.items).map(q=>[q.id,q]));
  const row=manifest.packs.find(p=>p.key==='m3-science');
  assert.deepEqual([row.sha256,row.bytes],[sha(encode(pack)),encode(pack).length]);
  for (const {id,previous,sha256} of changes){
    const now=items.get(id);
    assert.equal(sha(encode(now)),sha256,id);
    for (const k of ['id','c','lessonId','unitId','difficulty','bloom']) assert.equal(now[k],previous[k],id);
    assert.equal(new Set(now.o).size,4);
    Object.assign(now,previous);
  }
  const restored=encode(pack);
  assert.equal(sha(restored),'490b6e707a1d5dc7627b5fdce02d6c6104930bfa792babf8ce0ef4a996b493ef');
  Object.assign(row,{bytes:restored.length,sha256:sha(restored)});
  delete manifest.scopeRepairM3Science;
  manifest.generatedAt=generatedAtBefore;
  assert.equal(sha(encode(manifest)),baseManifest);
}
