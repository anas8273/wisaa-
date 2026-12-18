// Acceptance bookkeeping, not a substitute for testing or a hosting access rule.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
export const root=path.resolve(import.meta.dirname,'..');
export const requiredIds=['student-context','learning-feedback','activity','assessment','remediation','remeasurement','teacher-authoring','assignment-report','authorization','curriculum','ux-accessibility','failure-recovery','paper-delivery','hosted-services','plan-entitlement','school-family','competition-value'];
export const requiredEvidence={
 'student-context':['real-browser','simulated-browser'],
 'learning-feedback':['real-browser','simulated-browser'],
 activity:['real-browser','simulated-browser'],assessment:['real-browser','isolated-server'],
 remediation:['real-browser','subject-review'],remeasurement:['real-browser','isolated-server'],
 'teacher-authoring':['real-browser','hosted-identity'],
 'assignment-report':['real-browser','hosted-identity','isolated-server'],
 authorization:['isolated-server','hosted-identity'],curriculum:['static-content','subject-review'],
 'ux-accessibility':['real-browser'],'failure-recovery':['real-browser','isolated-server'],
 'paper-delivery':['real-browser','physical-device'],'hosted-services':['hosted-identity'],
 'plan-entitlement':['isolated-server','hosted-identity'],'school-family':['isolated-server','real-browser','hosted-identity'],
 'competition-value':['source-review','real-browser'],
};
const states=new Set(['accepted','partial','failed','not-tested','blocked']);
const types=new Set(['source-review','isolated-server','simulated-browser','static-content','harness-test','real-browser','hosted-identity','physical-device','subject-review']);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function sourceFingerprint(base=root){
 const hash=createHash('sha256');
 // Preserve the original sorted depth-first path/byte order while bounding
 // filesystem work and buffered file contents to eight concurrent inputs.
 const concurrency=8,waiting=[];let active=0;
 function pump(){
  while(active<concurrency&&waiting.length){
   const job=waiting.shift();active++;
   Promise.resolve().then(job.run).then(job.resolve,job.reject).finally(()=>{active--;pump();});
  }
 }
 const limited=run=>new Promise((resolve,reject)=>{waiting.push({run,resolve,reject});pump();});
 async function visit(relative){
  const absolute=path.join(base,relative);let stat;
  try{stat=await limited(()=>fs.lstat(absolute));}catch(e){if(e.code==='ENOENT')return [];throw e;}
  if(stat.isSymbolicLink())throw Error('Symlink in evidence source: '+relative);
  if(stat.isDirectory())return (await Promise.all((await limited(()=>fs.readdir(absolute))).sort().map(item=>visit(relative+'/'+item)))).flat();
  return stat.isFile()?[relative]:[];
 }
 const roots=['cloudflare','worker','static-snapshot','static-overrides','drizzle','scripts','package.json','package-lock.json','.openai/hosting.json'];
 // The hosting descriptor is selected individually, so its parent is not visited.
 try {
  const directory=await fs.lstat(path.join(base,'.openai'));
  if(directory.isSymbolicLink())throw Error('Symlink in evidence source: .openai');
 }catch(error){if(error.code!=='ENOENT')throw error;}
 const files=(await Promise.all(roots.map(visit))).flat(),reads=new Map();let next=0;
 const schedule=index=>{
  const relative=files[index],absolute=path.join(base,relative);
  const task=(async()=>{
   const stat=await limited(()=>fs.lstat(absolute));
   if(stat.isSymbolicLink())throw Error('Symlink in evidence source: '+relative);
   if(!stat.isFile())throw Error('Evidence input changed type: '+relative);
   return limited(()=>fs.readFile(absolute));
  })();
  task.catch(()=>{});reads.set(index,task);
 };
 while(next<Math.min(concurrency,files.length))schedule(next++);
 for(let index=0;index<files.length;index++){
  const bytes=await reads.get(index);reads.delete(index);
  hash.update(files[index]+'\0');hash.update(bytes);hash.update('\0');
  if(next<files.length)schedule(next++);
 }
 return hash.digest('hex');
}
export async function validateLedger(ledger,{base=root,currentFingerprint}={}){
 const errors=[],seen=new Set();
 if(ledger?.schemaVersion!==1)errors.push('Unsupported ledger schema');
 if(!/^[a-f0-9]{64}$/.test(ledger?.sourceFingerprint||''))errors.push('Missing reviewed source fingerprint');
 if(currentFingerprint&&ledger?.sourceFingerprint!==currentFingerprint)errors.push('Source changed: review affected gates before recording a new fingerprint');
 if(!Array.isArray(ledger?.gates))return {valid:false,ready:false,errors:[...errors,'Missing gates'],open:[]};
 for(const gate of ledger.gates){
  if(!gate.id||seen.has(gate.id))errors.push('Missing or duplicate gate: '+gate.id);seen.add(gate.id);
  if(!states.has(gate.status))errors.push('Invalid status: '+gate.id);
  for(const key of ['criterion','owner','nextAction'])if(typeof gate[key]!=='string'||!gate[key].trim())errors.push('Missing '+key+': '+gate.id);
  if(!Array.isArray(gate.evidence))errors.push('Missing evidence list: '+gate.id);
  if(gate.status==='accepted'&&(!gate.evidence?.length||gate.reviewedSourceFingerprint!==ledger.sourceFingerprint||!gate.reviewedBy))errors.push('Accepted gate lacks current review evidence: '+gate.id);
  if(gate.status==='accepted')for(const type of requiredEvidence[gate.id]||[])if(!gate.evidence?.some(e=>e.type===type&&e.outcome==='passed'))errors.push('Accepted gate lacks required '+type+' evidence: '+gate.id);
  for(const evidence of gate.evidence||[]){
   if(!types.has(evidence.type))errors.push('Invalid evidence type: '+gate.id);
   if(!['passed','partial','failed','historical'].includes(evidence.outcome))errors.push('Missing evidence outcome: '+gate.id);
   if(gate.status==='accepted'&&evidence.outcome!=='passed')errors.push('Accepted gate includes unpassed evidence: '+gate.id);
   const relative=evidence.path;
   if(typeof relative!=='string'||path.isAbsolute(relative)||relative.split(/[\\/]/).includes('..')){errors.push('Invalid evidence path: '+gate.id);continue;}
   try{const bytes=await fs.readFile(path.join(base,relative));if(!/^[a-f0-9]{64}$/.test(evidence.sha256||'')||sha(bytes)!==evidence.sha256)errors.push('Evidence changed or unsigned: '+relative);if(evidence.outcome==='passed'&&relative.endsWith('.json')){const result=JSON.parse(bytes);if(result.passed===false||result.ok===false||result.status==='failed')errors.push('Failed report labelled passed: '+relative);}}
   catch{errors.push('Evidence file missing: '+relative);}
  }
 }
 for(const id of requiredIds)if(!seen.has(id))errors.push('Required gate omitted: '+id);
 const open=ledger.gates.filter(g=>g.status!=='accepted').map(g=>({id:g.id,status:g.status,nextAction:g.nextAction}));
 return {valid:errors.length===0,ready:errors.length===0&&open.length===0,errors,open};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const fingerprint=await sourceFingerprint();
  if(process.argv.includes('--fingerprint'))console.log(fingerprint);
  else{
   const at=process.argv.indexOf('--ledger');
   const ledger=JSON.parse(await fs.readFile(at>=0?process.argv[at+1]:path.join(root,'docs/quality/acceptance.json'),'utf8'));
   const result=await validateLedger(ledger,{currentFingerprint:fingerprint});
   console.log(JSON.stringify({sourceFingerprint:fingerprint,...result,meaning:result.ready?'Recorded mandatory acceptance is complete; this does not change site access.':'Product acceptance remains open; software checks alone do not approve launch.'},null,2));
   if(!result.valid)process.exitCode=1;else if(process.argv.includes('--require-accepted')&&!result.ready)process.exitCode=2;
  }
 }catch(error){console.error(String(error));process.exitCode=1;}
}
