// Execute actual cloud block in a deterministic local event loop. No network or live credentials.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync(process.argv[2]||'cloudflare/published81/wisaa/create-wizard.js','utf8');
const block=js.slice(js.indexOf('var cloudClick23='),js.indexOf('[2,1,0].forEach(function(mode)',js.indexOf('var cloudClick23=')));
if(!block.includes('startPrivate23'))throw Error('missing cloud flow');
const results=[];
for(const mode of ['ready','offline','oldDraft','oldSchool','oldTeacher','detached','template','unreviewed','noItems','changedAlt','double','otherJob','badReply','rejected']){
 let reply,fail,asked=0,clicked=0,correctChannel=true;
 const ready=new Promise((resolve,reject)=>{reply=resolve;fail=reject;});
 const go={disabled:mode==='otherJob',click(){if(!this.disabled){clicked++;correctChannel&&=ctx.cloudClick23;}}};
 const ctx={teacherTools35:true,msOut:{},me:{teacherId:'u',scopeId:'s'},msAlt:{checked:false},msOpt:{checked:mode==='template'},msRun:0,googleRevision:0,formsTarget:{value:'0'},items:mode==='noItems'?[]:[{}],msBox:{appendChild(){}},h:(tag,o)=>({...o,isConnected:true}),tile(){},captureDraftState:()=>1,draftOperationCurrent:()=>ctx.fresh,questionReviewCurrent:()=>ctx.approved,fresh:true,approved:true,$:id=>id==='cw-ms-go'?go:ctx.cloudButton23,api(){asked++;return ready;}};
 runInNewContext(block,ctx);
 const button=ctx.cloudButton23;
 const launch=button.startPrivate23();
 if(mode==='double')button.startPrivate23();
 if(mode==='oldDraft')ctx.fresh=false;
 if(mode==='oldSchool')ctx.me.scopeId='s2';
 if(mode==='oldTeacher')ctx.me.teacherId='u2';
 if(mode==='detached')button.isConnected=false;
 if(mode==='unreviewed')ctx.approved=false;
 if(mode==='changedAlt')ctx.msAlt.checked=true;
 const early=clicked;
 const problems=[]; const handler=e=>problems.push(e.name);process.on('unhandledRejection',handler);
 if(mode==='rejected')fail(new Error('simulated abort'));else reply(mode==='badReply'?{ok:true}:{ok:true,data:{ready:mode!=='offline'}});
 await launch;
 await new Promise(r=>setImmediate(r));process.off('unhandledRejection',handler);
 const expect=['ready','double'].includes(mode)?1:0;
 const ok=asked===1&&!early&&!problems.length&&correctChannel&&clicked===expect;
 results.push({mode,ok,early,clicked,expect,problems});
}
console.log(JSON.stringify({passed:results.filter(x=>x.ok).length,total:results.length,results},null,2));if(results.some(x=>!x.ok))process.exitCode=1;
