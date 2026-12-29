"""Worker -> actual runner via loopback. Fake session, TLS transport and Microsoft UI only."""
import subprocess,threading,tempfile,time,os,secrets
from test_runner import SITE,PYZ,EDIT
import runner
worker_test="""
import assert from 'node:assert/strict';
const {cloudQuiz}=await import(process.env.TEST_WORKER);
import {readFileSync} from 'node:fs';
import {prepareMs25,cloud23} from './cloudflare/published81/wisaa/google-draft.mjs';
import {createCanvas,Image} from '@napi-rs/canvas';
globalThis.Image=Image;globalThis.document={createElement:()=>createCanvas(1,1)};
const src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const input={title:'تدريب',includeKey:true,teacherTools35:true,reviewed:true,questions:[{stem:'حدّد الإجابة الصحيحة',type:'mcq',points:1,answerKey:'opt_1',options:['أ','ب'],media:{type:'image',src,alt:'PRIVATE_ALT'}}]};
input.questions=JSON.parse(readFileSync('worker/private/teacher-science34.json','utf8'));
const draft=await prepareMs25(input);
draft.createTemplate=false;
assert.equal(draft.questions.length,10);
assert.equal(JSON.stringify(draft).split('data:image/').length-1,2);
const env={WISAA_RUNNER_OWNER_ID:'test',WISAA_RUNNER_ORIGIN:'https://test.invalid',WISAA_RUNNER_TOKEN:process.env.TEST_TOKEN};
const actor={teacherId:'T1',scopeId:'S1'};
const internal=async path=>Response.json(path==='/review-context'?{csrf:'test'}:actor);
const transport=(url,opts)=>{
    const target=new URL(url);
    assert.equal(target.origin,env.WISAA_RUNNER_ORIGIN);
    return fetch('http://127.0.0.1:'+process.env.TEST_PORT+target.pathname,opts);
};
const post=async (data,uid='test')=>{
    const request=new Request('https://wisaa.invalid/test',{method:'POST',headers:{origin:'https://wisaa.invalid','Content-Type':'application/json','X-CSRF-Token':'test'},body:JSON.stringify(data)});
    const response=await cloudQuiz(request,env,{uid},internal,transport);
    return [response.status,await response.json()];
};
assert.deepEqual(await post({op:'ready'}),[200,{ready:true}]);
let first;
const api=async(path,body)=>{
 assert.equal(path,'/api/wisaa/teacher/cloud-quiz');
 if(!first)first=body;
 const [status,data]=await post(body);
 return {ok:status===200,status,data};
};
const dev=cloud23(api,actor.teacherId,actor.scopeId);
const remote=await dev.remote(draft,()=>true,()=>{});
let result;
for(let i=0;i<30;i++){
 result=await remote.status();
 if(result.status==='ready'||result.status==='failed')break;
 await new Promise(resolve=>setTimeout(resolve,100));
}
assert.equal(result.status,'ready');
assert.equal(result.editUrl,process.env.TEST_EDIT);
await dev.remote(draft,()=>true,()=>{});
assert.equal((await post({...first,scopeId:'wrong'}))[0],403);
assert.equal((await post({...first,draft:{...draft,title:'another'}}))[0],409);
"""
if __name__=='__main__':
    runner.load_worker(PYZ)
    with tempfile.TemporaryDirectory() as tmp:
        db=runner.Ledger(tmp,owner='test')
        token=secrets.token_urlsafe(32)
        with runner.service(db,token,0) as server:
            db.until=time.monotonic()+30
            threading.Thread(target=server.serve_forever,daemon=True).start()
            seen=[]
            def simulated_browser(data,*,allow_template):
                assert not allow_template and len(data['questions'])==10 and str(data).count('data:image/')==2
                seen.append(1)
                return dict(editUrl=EDIT,verified=True)
            env=dict(os.environ,TEST_WORKER=(SITE/'worker/cloud-quiz23.mjs').as_uri(),TEST_TOKEN=token,TEST_PORT=str(server.server_port),TEST_EDIT=EDIT)
            try:
                with subprocess.Popen(['node','--input-type=module','-e',worker_test],cwd=SITE,env=env) as proc:
                    while proc.poll() is None:
                        db.step(simulated_browser)
                    assert proc.returncode==0 and len(seen)==1
                print('PASS: 10 questions, 5 inputs in 2 panels via client adapter delivered once via Worker + Python loopback. Microsoft UI, session and TLS simulated.')
            finally:
                server.shutdown()
                db.close()
