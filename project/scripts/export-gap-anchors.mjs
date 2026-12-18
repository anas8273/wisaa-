// Read-only baseline extraction. Keeps original modules byte-identical.
import {build} from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const report=JSON.parse(await fs.readFile(path.join(root,'docs/fresh-question-catalog-checks-20261108.json'),'utf8'));
const compiled=await build({stdin:{contents:"import './cloudflare/published81/modules/growth-entry.js';export {nafsQuestionBank as questions} from './cloudflare/published81/modules/worker-v46.js';",resolveDir:root},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'read-only-bank',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'stub-env',namespace:'audit'}));b.onLoad({filter:/.*/,namespace:'audit'},()=>({contents:'export const env={};'}));}}]});
const {questions}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const anchors={};
for(const row of report.coverage.filter(r=>!r.after.eligible)){
 const q=questions.find(q=>q.id===row.anchor);
 if(!q||['grade','subject','skill','group'].some(k=>q[k]!==row[k]))throw Error('gap_anchor_mismatch:'+row.anchor);
 anchors[q.id]=Object.fromEntries(['grade','subject','resource','skill','group',...(q.skillId?['skillId']:[])].map(k=>[k,q[k]]));
}
if(Object.keys(anchors).length!==184)throw Error('unexpected_gap_anchor_count');
await fs.writeFile(path.join(root,'cloudflare/published81/gap-item-anchors.mjs'),'// Existing identities with exhausted follow-up pools in the v4 audit.\nexport const gapItemAnchors='+JSON.stringify(anchors,null,2)+';\n');
console.log(JSON.stringify({anchors:Object.keys(anchors).length}));
