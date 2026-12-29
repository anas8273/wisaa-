// Run from the project root with node /path/to/check-images.mjs. Uses the standard local FormApp fake, with independent fault injection at provider readback.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const f=x=>readFileSync(x,'utf8'),src=f('scripts/check-next-google.mjs');
const start=src.indexOf('const provider=mock();'), stop=src.indexOf('const before=calls;');
if(start<0||stop<start) throw Error('review fixture mapping');
const model=src.slice(0,start).replace("'../cloudflare/published81/wisaa/google-executable.mjs'",JSON.stringify(pathToFileURL(resolve('cloudflare/published81/wisaa/google-executable.mjs')).href)).replace("new URL('./Wisaa-Google-Executable.gs',import.meta.url)",JSON.stringify(resolve('scripts/Wisaa-Google-Executable.gs')));
const sandbox=src.slice(start,stop).replace('const provider=mock();','let provider;').replace("const result=provider.exec(args.parameters[0]);", "const result=provider.exec(args.parameters[0]); if (fail==='evidence-removed') { for (const c of result.checks) delete c.imageVerified; }").replace('const open=await invoke','provider=mock(); const open=await invoke');
const tests=`
const cases=[], changes={
 control:()=>{},
 missing(f){f.items.splice(2,1)},
 replaced(f){const q=f.items.filter(x=>x.img);q[0].img=q[1].img},
 shuffled(f){const q=f.items.filter(x=>x.img);[q[0].img,q[2].img]=[q[2].img,q[0].img]},
 unreadable(f){f.items.find(x=>x.img).getImage=()=>{throw Error('image read failure')}},
 title(f){f.items.find(x=>x.img).title='conflict'},
 published(f){f.published=true},
 noReceiptField:()=>{},
};
for(const [name,change] of Object.entries(changes)) {
 let once=false;provider=mock(f=>{if(!once) {once=true; change(f)}});
 fail=name==='noReceiptField'?'evidence-removed':'';
 const run=async()=>{try{const res=await invoke('create');const body=await res.json();return {status:res.status,editUrl:!!body.editUrl,images:body.images}}catch(e){return {status:e.status,reason:e.code,editUrl:false}}};
 const result=await run();
 const pass=name==='control'?result.status===200&&result.editUrl&&result.images===5:result.status===409&&!result.editUrl;
 const recheck=await run();assert.equal(provider.forms.length,1);
 cases.push({name,result,recheck,forms:provider.forms.length,pass});
}
console.log(JSON.stringify(cases));
`;
const rows=JSON.parse(execFileSync(process.execPath,['--input-type=module','-'],{input:model+sandbox+tests,encoding:'utf8'}));
const product=Object.fromEntries(['cloudflare/published81/wisaa/google-executable.mjs','scripts/Wisaa-Google-Executable.gs','scripts/check-next-google.mjs'].map(x=>[x,createHash('sha256').update(f(x)).digest('hex')]));
console.log(JSON.stringify({product,provider:'Google FormApp simulated, real script and HTTP handler, no network. noReceiptField is a proposed stronger guard.',passed:rows.filter(x=>x.pass).length,total:rows.length,rows},null,2));
if(rows.some(r=>!r.pass))process.exitCode=1;
