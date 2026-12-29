// Release gate. A positive self-test validates the checker only.
import {readFileSync,existsSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex');
const contract=JSON.parse(readFileSync(new URL('../qa/r126/acceptance.json',import.meta.url)));
const expected=new Set(contract.map(x=>x.id));
assert.equal(expected.size,126);assert.equal(contract.length,126);
const required={F01:'live-microsoft-mobile',F02:'live-microsoft',F03:'live-microsoft',F04:'live-google',M05:'physical',M06:'human-study',Q05:'physical',P06:'physical',G01:'deployment-comparison',G05:'benchmark'};
function check(rows,revision,proofRoot,proofCheck){
 const errors=[],seen=new Set();
 if(!/^[a-f0-9]{40}$/.test(revision))errors.push('invalid revision');
 for(const r of rows){
   const {id}=r;
   if(!expected.has(id))errors.push('unexpected '+id);
   if(seen.has(id))errors.push('duplicate '+id);
   seen.add(id);
   if(r.status!=='PASS'||r.skip||r.simulated===true||r.remaining||!r.observed?.trim())errors.push('open '+id);
   if(r.revision!==revision)errors.push('revision '+id);
   if(required[id]&&r.method!==required[id])errors.push('method '+id);
   if(!r.method||!r.reviewer||!r.executor||r.reviewer===r.executor)errors.push('review '+id);
   if(!proofCheck(r,proofRoot))errors.push('proof '+id);
 }
 for(const id of expected)if(!seen.has(id))errors.push('missing '+id);
 return {expected:126,rows:rows.length,unique:seen.size,revision,decision:errors.length?'NO-GO':'eligible-for-human-review',errors};
}
function checkProof(r,dir){
 try{
  if(!r.evidence||!r.proofHash)return false;
  const f=realpathSync(resolve(dir,r.evidence));
  if(!f.startsWith(realpathSync(dir)+sep))return false;
  const buf=readFileSync(f);return buf.length>0&&sha(buf)===r.proofHash;
 }catch{return false;}
}
if(process.argv[2]==='--self-test'){
 const revision='a'.repeat(40),gold=contract.map(({id})=>({id,revision,method:required[id]||'local',reviewer:'r',executor:'e',observed:'synthetic',status:'PASS',proofHash:'fixture'}));
 const run=x=>check(x,revision,'',r=>r.proofHash==='fixture').errors;
 assert.deepEqual(run(gold),[]);
 const faults=[x=>x.shift(),x=>x.push(x[1]),x=>x.find(y=>y.id==='F01').method='mock',x=>x[2].proofHash='fake',x=>x[4].revision='b'.repeat(40),x=>x[3].skip=true,x=>x[7].reviewer='e',x=>x[5].status='PARTIAL',x=>x[8].simulated=true];
 const rejected=faults.map(mutate=>{const x=structuredClone(gold);mutate(x);const err=run(x);assert.ok(err.length);return err});
 console.log(JSON.stringify({selfTestOnly:true,control:true,rejected}));
}else{
 const [file,revision,dir]=process.argv.slice(2);if(!dir||!file||!existsSync(file))throw Error('results.json SHA evidenceRoot');
 const rows=JSON.parse(readFileSync(file));const result=check(rows,revision,dir,checkProof);
 console.log(JSON.stringify(result,null,2));if(result.errors.length)process.exitCode=1;
}
