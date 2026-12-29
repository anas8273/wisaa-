// Local only. Run with Node.js + Playwright + Chromium. No account or server.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const file=new URL('../../review/science-landforms-v34/Wisaa-Landforms-Practice-V34.html',import.meta.url);
const html=readFileSync(file,'utf8');
const data=JSON.parse(html.match(/<script type="application\/json" id="practice">([\s\S]*?)<\/script>/)[1]);
assert.ok(data.practiceOnly && !data.officialApproval && !data.humanExpertVerified && data.edition===null);
assert.equal(data.questions.length,8);
assert.equal(new Set(data.questions.map(q=>q.id)).size,8);
const answers=['هضبة','وادٍ','رافد','أخدود بحري','تُحيط بالمزارع تلال منخفضة','نهر وبحيرة ومحيط','القشرة ثم الستار ثم اللب','خارجيّ سائل وداخليّ صلب'];
const correct=answers.map((answer,i)=>{
  const row=data.questions[i];
  assert.equal(new Set(row.choices).size,4);
  assert.equal(answer,row.choices[row.key]);
  assert.ok(row.why.length>25);
  return row.choices.indexOf(answer);
});
const browser=await chromium.launch({executablePath:process.env.WISAA_CHROMIUM || process.env.CHROMIUM_PATH,headless:true});
const checks={widths:[],submissions:0,touchAnswers:0,optionsIndividuallyChecked:0,emptyBlocked:0,retries:0,externalRequests:0};
const arabic=n=>String(n).replace(/\d/g,c=>'٠١٢٣٤٥٦٧٨٩'[c]);
try{
 for(const width of [320,390,430]){
  const ctx=await browser.newContext({viewport:{width,height:800},isMobile:true,hasTouch:true,offline:true});
  const tab=await ctx.newPage(),errors=[];
  tab.on('pageerror',e=>errors.push(e.message));
  tab.on('request',r=>{if(!r.url().startsWith('file:'))checks.externalRequests++});
  await tab.goto(file.href);
  const boxes=tab.locator('section'),submit=tab.locator('button');
  assert.equal(await boxes.count(),8);
  assert.equal(await tab.locator('section svg[role="img"][aria-label]').count(),2);
  assert.equal(await tab.locator('input[type=radio]').count(),32);
  assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok(await tab.locator('label').evaluateAll(nodes=>nodes.every(el=>el.getBoundingClientRect().height>=44)));
  await submit.tap();
  assert.match(await tab.locator('#result').innerText(),/لم تكتمل/);
  assert.equal(await tab.locator('section[data-mark]').count(),0);
  checks.emptyBlocked++;
  const submitPlan=async(plan,touch=false)=>{
    if(touch){
     for(const [i,j] of plan.entries()){await boxes.nth(i).locator('label').nth(j).tap();checks.touchAnswers++}
    }else await tab.evaluate(plan=>plan.forEach((j,i)=>document.querySelectorAll('section')[i].querySelectorAll('input')[j].click()),plan);
    await submit.tap();
    const score=plan.reduce((t,j,i)=>t+Number(j===correct[i]),0);
    assert.ok((await tab.locator('#result').innerText()).includes(arabic(score)+' من ٨'));
    assert.equal(await tab.locator('label.correct').count(),8);
    assert.equal(await tab.locator('label.incorrect').count(),8-score);
    assert.equal(await tab.locator('input:disabled').count(),32);
    assert.deepEqual((await tab.locator('label.correct').allTextContents()),answers);
    assert.equal(await tab.locator('section[data-mark="yes"]').count(),score);
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    checks.submissions++;
    await submit.tap();
    assert.equal(await tab.locator('input:checked,input:disabled,.correct,.incorrect').count(),0);
    assert.equal(await tab.locator('#result').innerText(),'');
    checks.retries++;
  };
  await submitPlan(correct,true);
  await submitPlan(correct.map(j=>(j+1)%4),true);
  if(width===390){
   for(let i=0;i<8;i++)for(let j=0;j<4;j++){
     const plan=correct.slice();plan[i]=j;await submitPlan(plan);
     checks.optionsIndividuallyChecked++;
   }
  }
  assert.deepEqual(errors,[]);
  checks.widths.push(width);
  await ctx.close();
 }
}finally{await browser.close()}
assert.equal(checks.externalRequests,0);
console.log(JSON.stringify(checks));
