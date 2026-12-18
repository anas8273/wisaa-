import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {mock} from 'node:test';
import {createHash} from 'node:crypto';
import {requiredIds,requiredEvidence,sourceFingerprint,validateLedger} from './check-quality-gate.mjs';
const base=await fs.mkdtemp(path.join(os.tmpdir(),'nafes-acceptance-'));
try{
 const bytes='controlled test evidence, not a product acceptance record\n';
 await fs.writeFile(path.join(base,'evidence.txt'),bytes);
 const fingerprint='a'.repeat(64),evidence={type:'source-review',outcome:'passed',path:'evidence.txt',sha256:createHash('sha256').update(bytes).digest('hex')};
 const ledger={schemaVersion:1,sourceFingerprint:fingerprint,gates:requiredIds.map(id=>({id,criterion:'fixture',owner:'fixture',nextAction:'none',status:'accepted',reviewedBy:'fixture',reviewedSourceFingerprint:fingerprint,evidence:requiredEvidence[id].map(type=>({...evidence,type}))}))};
 const check=l=>validateLedger(l,{base,currentFingerprint:fingerprint});
 assert.equal((await check(ledger)).ready,true);
 let bad=structuredClone(ledger);bad.gates[0].status='blocked';assert.equal((await check(bad)).ready,false);
 bad=structuredClone(ledger);bad.gates.shift();assert.equal((await check(bad)).valid,false);
 bad=structuredClone(ledger);bad.gates[0].evidence=[];assert.equal((await check(bad)).ready,false);
 bad=structuredClone(ledger);bad.gates[0].reviewedSourceFingerprint='b'.repeat(64);assert.equal((await check(bad)).ready,false);
 bad=structuredClone(ledger);bad.gates[0].evidence[0].path='../outside.txt';assert.equal((await check(bad)).valid,false);
 assert.equal((await validateLedger(ledger,{base,currentFingerprint:'b'.repeat(64)})).ready,false);
 bad=structuredClone(ledger);bad.gates.find(g=>g.id==='paper-delivery').evidence=[evidence];assert.equal((await check(bad)).ready,false,'source review cannot prove device delivery');
 bad=structuredClone(ledger);bad.gates[0].evidence[0].outcome='failed';assert.equal((await check(bad)).ready,false);
 const failed='{"passed":false}';await fs.writeFile(path.join(base,'failed.json'),failed);
 bad=structuredClone(ledger);Object.assign(bad.gates[0].evidence[0],{path:'failed.json',sha256:createHash('sha256').update(failed).digest('hex')});assert.equal((await check(bad)).ready,false,'failed JSON cannot be relabelled passed');
 await fs.writeFile(path.join(base,'evidence.txt'),'changed');assert.equal((await check(ledger)).ready,false);
 const originalLstat=fs.lstat.bind(fs);
 const metadata=mock.method(fs,'lstat',(file,...args)=>file===path.join(base,'.openai')
  ? Promise.resolve({isSymbolicLink:()=>true}) : originalLstat(file,...args));
 try {await assert.rejects(sourceFingerprint(base),/Symlink in evidence source: \.openai/);}
 finally {metadata.mock.restore();}
 console.log(JSON.stringify({passed:true,checks:12,scope:'acceptance gate fail-closed behavior and source traversal; synthetic fixture, not product acceptance'}));
}finally{await fs.rm(base,{recursive:true,force:true});}
