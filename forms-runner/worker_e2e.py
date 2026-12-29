"""Worker -> actual runner via loopback. Fake session, TLS transport and Microsoft UI only."""
import subprocess,threading,tempfile,time,os,secrets
from test_runner import SITE,PYZ,EDIT
import runner
worker_test="""
import assert from 'node:assert/strict';
const {cloudQuiz}=await import(process.env.TEST_WORKER);
import {prepareMs25} from './cloudflare/published81/wisaa/google-draft.mjs';
const src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const input={title:'تدريب',includeKey:true,teacherTools35:true,reviewed:true,questions:[{stem:'حدّد الإجابة الصحيحة',type:'mcq',points:1,answerKey:'opt_1',options:['أ','ب'],media:{type:'image',src,alt:'PRIVATE_ALT'}}]};
const draft={...await prepareMs25(input),createTemplate:false};
const env={WISAA_RUNNER_OWNER_ID:'test',WISAA_RUNNER_ORIGIN:'https://test.invalid',WISAA_RUNNER_TOKEN:process.env.TEST_TOKEN};
const actor={teacherId:'T1',scopeId:'S1'};
const internal=async path=>Response.json(path==='/review-context'?{csrf:'test'}:actor);
let sent=0;
const transport=(url,opts)=>{
    if(opts.body)sent++;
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
const job={...actor,sourceId:'A'.repeat(32)};
const create={...job,reviewed:true,op:'submit',draft};
assert.equal((await post(create,'other'))[0],503);
// Simulate two otherwise valid owner configurations sharing a bearer secret.
// The runner must reject the other owner before receiving any image bytes.
env.WISAA_RUNNER_OWNER_ID='test-other';
assert.deepEqual(await post({op:'ready'},'test-other'),[200,{ready:false}]);
assert.equal((await post(create,'test-other'))[0],503);
assert.equal((await post({...job,op:'status'},'test-other'))[0],503);
assert.equal(sent,0);
env.WISAA_RUNNER_OWNER_ID='test';
assert.equal((await post({...create,scopeId:'S2'}))[0],403);
assert.deepEqual(await post(create),[200,{status:'queued'}]);
let result;
for(let i=0;i<20;i++){
    result=await post({...job,op:'status'});
    if(result[1].status==='ready')break;
    await new Promise(resolve=>setTimeout(resolve,100));
}
assert.deepEqual(result,[200,{status:'ready',editUrl:process.env.TEST_EDIT}]);
assert.deepEqual(await post(create),result);
assert.equal((await post({...create,draft:{...draft,title:'تغيير'}}))[0],409);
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
                assert not allow_template and data['questions'][0]['image'].startswith('data:image/png;')
                seen.append(1)
                return dict(editUrl=EDIT,verified=True)
            env=dict(os.environ,TEST_WORKER=(SITE/'worker/cloud-quiz23.mjs').as_uri(),TEST_TOKEN=token,TEST_PORT=str(server.server_port),TEST_EDIT=EDIT)
            try:
                with subprocess.Popen(['node','--input-type=module','-e',worker_test],cwd=SITE,env=env) as proc:
                    while proc.poll() is None:
                        db.step(simulated_browser)
                    assert proc.returncode==0 and len(seen)==1
                print('PASS: rejected mismatched owner without sending images, one image draft delivered once via Worker + Python loopback. Microsoft UI, session and TLS simulated.')
            finally:
                server.shutdown()
                db.close()
