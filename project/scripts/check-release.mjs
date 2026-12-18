// Reproducible checks against an already-built private release. No hosted writes.
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {sourceFingerprint} from './check-quality-gate.mjs';
const output=path.resolve(process.argv[2]||'.sites-runtime/release-checks');
await fs.mkdir(output,{recursive:true});
const suites=[
 ['configuration','check-review-configuration.mjs'],
 ['migration-rehearsal','check-migration-rehearsal.mjs'],
 ['identity','check-public81-private.mjs'],
 ['canonical-google-oauth','check-canonical-google-oauth.mjs'],
 ['review-errors','check-private-review-errors.mjs'],
 ['auth-navigation','check-private-review-auth-navigation.mjs'],
 ['ai-recovery','check-smart-assistant-recovery.mjs'],
 ['subscriber-assistant','check-subscriber-assistant.mjs'],
 ['quick-trial-transfer','check-quick-trial-transfer.mjs','built'],
 ['integration','check-public81-integration.mjs'],
 ['teacher','check-public81-teacher.mjs'],
 ['chain','check-public81-chain-lifecycle.mjs'],
 ['reassessment','check-independent-reassessment.mjs'],
 ['reserved-reassessment','check-reserved-reassessment.mjs'],
 ['fresh-transport','check-fresh-learning-transport.mjs'],
 ['fresh-catalog','check-fresh-question-catalog.mjs'],
 ['gap-math-primary','check-gap-math-primary.mjs'],
 ['gap-math-middle','check-gap-math-middle.mjs'],
 ['gap-reading-primary','check-gap-reading-primary.mjs'],
 ['gap-reading-middle','check-gap-reading-middle.mjs'],
 ['reading-option-balance','check-reading-option-balance.mjs','stdout-json'],
 ['gap-science-primary','check-gap-science-primary.mjs'],
 ['gap-science-middle','check-gap-science-middle.mjs'],
 ['variety','check-question-variety.mjs'],
 ['paper-layouts','check-paper-layouts.mjs'],
 ['preview-lifecycle','check-paper-preview-lifecycle.mjs'],
 ['pagination','check-pdf-sheet-pagination.mjs'],
 ['pdf-handler','check-review-pdf.mjs'],
 ['pdf-delivery','check-public81-pdf-delivery.mjs'],
 ['pdf-notification','check-public81-pdf-notification.mjs'],
 ['pdf-resources','check-public81-pdf-resources.mjs'],
 ['pdf-preparation','check-public81-pdf-preparation.mjs'],
 ['pdf-protected','check-public81-pdf-protected.mjs','directory'],
 ['workspace','check-practice-workspace.mjs'],
 ['teacher-actions','check-teacher-action-lifecycle.mjs'],
 ['teacher-controls','check-public81-teacher-controls.mjs'],
 ['coach-search','check-coach-search.mjs','built'],
 ['teacher-workspace','check-teacher-workspace.mjs','stdout-json'],
 ['teacher-role-api','check-public81-teacher-role-api.mjs'],
 ['mobile-harness','test-local-mobile-qa.mjs'],
 ['preview-snapshot','test-local-preview-snapshot.mjs'],
 ['local-teacher-qa','check-local-teacher-qa.mjs','stdout-json'],
 ['student-journey','check-student-journey-complete.mjs'],
 ['teacher-journey','check-teacher-journey-complete.mjs','built'],
 ['weekly-remediation-summary','check-weekly-remediation-summary.mjs','stdout-json'],
 ['security-complete','check-security-complete.mjs','built'],
 ['content-review-security','check-content-review-security.mjs','built'],
 ['content-complete','check-content-complete.mjs'],
 ['journey-experience','check-journey-experience.mjs'],
 ['product-routes','check-product-routes.mjs'],
 ['assistance-provenance','check-assistance-provenance.mjs','built'],
 ['connected-learning','check-connected-learning.mjs'],
 ['timed-student-practice','check-timed-student-practice.mjs'],
 ['sectioned-student-practice','check-sectioned-student-practice.mjs'],
 ['reviewed-distractors','check-reviewed-distractors.mjs'],
 ['skill-enrichment','check-skill-enrichment.mjs','built'],
 ['followup-recovery','check-followup-recovery.mjs','built'],
 ['teacher-connected','check-teacher-connected-final.mjs'],
 ['plan-scopes','check-plan-scopes.mjs'],
 ['teacher-bank','check-teacher-bank.mjs'],
 ['teacher-activation','check-teacher-activation.mjs'],
 ['report-assistant','check-report-assistant.mjs'],
 ['school-readiness','check-school-readiness.mjs','built'],
 ['family-flow','check-family-flow.mjs','built'],
 ['math-reviewed','audit-math-content-final.mjs'],
 ['science-reviewed','audit-science-content-final.mjs'],
 ['reading-reviewed','audit-reading-content-final.mjs'],
 ['outcome-transport','check-outcome-coverage-transport.mjs'],
 ['reading-outcomes','check-reading-outcome-coverage.mjs'],
 ['math-outcomes','check-math-outcome-coverage.mjs'],
 ['school-plan','check-school-plan.mjs','stdout-json'],
 ['result-card','check-result-card.mjs','stdout-json'],
 ['unified-audit','check-unified-audit.mjs'],
 ['suggestions-and-polish','check-suggestions-and-polish.mjs'],
 ['acceptance-preview-gateway','check-acceptance-preview-gateway.mjs'],
 ['app-catalog-flow','check-app-catalog-flow.mjs'],
 ['page-coverage','check-page-coverage.mjs'],
 ['school-portfolio-export','check-school-portfolio-export.mjs'],
 ['native-portfolio-api','check-native-portfolio-api.mjs'],
 ['portfolio-card-activity','check-portfolio-card-activity.mjs'],
 ['portfolio-materials-independence','check-portfolio-materials-independence.mjs'],
 ['portfolio-raster','check-portfolio-raster.mjs'],
 ['portfolio-png','check-portfolio-png.mjs'],
 ['portfolio-pdf-navigation','check-portfolio-pdf-navigation.mjs'],
 ['portfolio-pdf-integration','check-portfolio-pdf-integration.mjs'],
 ['content-enrichment','check-content-enrichment.mjs','stdout-json'],
];
const results=[];
const evidenceGroups={
 'isolated-server':['reserved-reassessment','configuration','identity','canonical-google-oauth','review-errors','subscriber-assistant','integration','teacher','chain','reassessment','fresh-transport','pdf-handler','teacher-role-api','security-complete','content-review-security','product-routes','teacher-connected','plan-scopes','teacher-bank','teacher-activation','report-assistant','school-readiness','family-flow','outcome-transport','unified-audit','suggestions-and-polish','acceptance-preview-gateway','page-coverage'],
 'simulated-browser':['auth-navigation','ai-recovery','quick-trial-transfer','preview-lifecycle','pagination','pdf-delivery','pdf-notification','pdf-resources','pdf-preparation','pdf-protected','workspace','teacher-actions','teacher-controls','coach-search','teacher-workspace','student-journey','teacher-journey','weekly-remediation-summary','journey-experience','assistance-provenance','connected-learning','timed-student-practice','sectioned-student-practice','reviewed-distractors','skill-enrichment','followup-recovery','app-catalog-flow','school-portfolio-export'],
 'static-content':['fresh-catalog','gap-math-primary','gap-math-middle','gap-reading-primary','gap-reading-middle','reading-option-balance','gap-science-primary','gap-science-middle','variety','paper-layouts','content-complete','math-reviewed','science-reviewed','reading-reviewed','reading-outcomes','math-outcomes','school-plan','result-card','content-enrichment'],
 'isolated-database':['migration-rehearsal'],
 'harness-test':['mobile-harness','preview-snapshot','local-teacher-qa','native-portfolio-api','portfolio-card-activity','portfolio-materials-independence','portfolio-raster','portfolio-png','portfolio-pdf-navigation','portfolio-pdf-integration'],
};
const sourceBefore=await sourceFingerprint();
const fileHash=async file=>createHash('sha256').update(await fs.readFile(file)).digest('hex');
const currentWorkers=()=>Promise.all([fileHash('dist/server/index.js'),fileHash('.sites-runtime/public81-draft-build/canonical-worker.js')]);
const [workerBefore,canonicalBefore]=await currentWorkers();
for(const [name,file,kind] of suites){
 const started=Date.now(),args=['scripts/'+file,...(kind==='built'?['--built']:[]),...(kind==='stdout-json'?[]:[path.join(output,name+(kind==='directory'?'':'.json'))])];
 let log='',stdout='';
 const child=spawn(process.execPath,args,{stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',chunk=>{log+=chunk;stdout+=chunk;});child.stderr.on('data',chunk=>{log+=chunk;});
 const result=await new Promise(resolve=>{child.once('error',error=>resolve({code:1,error:String(error)}));child.once('close',(code,signal)=>resolve({code,signal}));});
 await fs.writeFile(path.join(output,name+'.log'),log);
 // These harnesses expose their complete JSON result on stdout, not a file CLI.
 if(kind==='stdout-json'&&result.code===0){
  try{const evidence=JSON.parse(stdout);if(evidence.passed!==true)throw Error('Missing passed result');await fs.writeFile(path.join(output,name+'.json'),JSON.stringify(evidence,null,2)+'\n');}
  catch(error){result.code=1;result.error='Invalid stdout evidence: '+String(error);}
 }
 const evidenceType=Object.entries(evidenceGroups).find(([,names])=>names.includes(name))?.[0]||'unclassified';
 results.push({name,evidenceType,realBrowser:false,command:[process.execPath,...args],...result,passed:result.code===0,milliseconds:Date.now()-started});
 console.log(JSON.stringify({suite:name,passed:result.code===0,milliseconds:Date.now()-started}));
}
const [workerAfter,canonicalAfter]=await currentWorkers();
const unchanged=sourceBefore===await sourceFingerprint()&&workerBefore===workerAfter&&canonicalBefore===canonicalAfter;
const report={recordedAt:new Date().toISOString(),sourceFingerprint:sourceBefore,workerSha256:workerBefore,inputsUnchanged:unchanged,passed:unchanged&&results.every(r=>r.passed&&r.evidenceType!=='unclassified'),productAccepted:false,suites:results.length,results,limits:['Suite categories describe their dominant evidence; none of these suites drives a real browser. Harness tests do not verify a real mobile layout.','Local isolated checks do not establish real hosted sign-in, physical Android download or printer receipt.','Hosted runtime environment values must be verified with native Sites tools before private deployment.','Software success is separate from mandatory acceptance in docs/quality/acceptance.json.']};
report.canonicalWorkerSha256=canonicalBefore;
await fs.writeFile(path.join(output,'release-checks.json'),JSON.stringify(report,null,2)+'\n');
if(!report.passed)process.exitCode=1;
