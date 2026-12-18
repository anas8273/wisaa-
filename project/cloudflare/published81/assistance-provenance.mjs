// Keep solved-example help distinct from mere question exposure. The map uses
// the same per-learner durable store and reset lifecycle as answers and rounds.
function replaceExact(code, before, after) {
  if (code.split(before).length !== 2) throw Error('assistance_provenance_boundary_changed: ' + before);
  return code.replace(before, () => after);
}

export function patchLearningAssistance(source) {
  let code = replaceExact(source, 'answers:{},exposed:{},sessions:[]', 'answers:{},exposed:{},assistance:{},sessions:[]');
  code = replaceExact(code, 'exposed:{...remote.exposed,...local.exposed},sessions:',
    'exposed:{...remote.exposed,...local.exposed},assistance:{...remote.assistance,...local.assistance},sessions:');
  code = replaceExact(code, ' function reserveExposure(ids){', ` function reserveAssistance(ids){
  learn.assistance ||= {};let changed=false;
  for(const id of ids||[])if(questionById(id)){
   if(!learn.assistance[id]){learn.assistance[id]=Date.now();changed=true;}
   if(learn.active?.ids?.includes(id)&&!learn.active.responses[id]?.recorded&&!learn.active.hints[id]){learn.active.hints[id]=true;changed=true;}
  }
  return reserveExposure(ids)||changed;
 }
 function reserveExposure(ids){`);
  code = replaceExact(code, "  if(raw.exposed&&typeof raw.exposed==='object')",
    "  if(raw.assistance&&typeof raw.assistance==='object')for(const [id,time]of Object.entries(raw.assistance))if(questionById(id)&&Number.isSafeInteger(time)&&time>0){clean.assistance[id]=time;clean.exposed[id]=time;}\n  if(raw.exposed&&typeof raw.exposed==='object')");
  code = replaceExact(code, 'window.nafsLearning={markExposure:',
    'window.nafsLearning={markAssistance:ids=>reserveAssistance(ids)?save():Promise.resolve(true),markExposure:');
  code = replaceExact(code, '(Array.isArray(options.assistedIds)?options.assistedIds:[]).filter(id=>ids.includes(id))',
    '[...(Array.isArray(options.assistedIds)?options.assistedIds:[]),...ids.filter(id=>learn.assistance?.[id])].filter(id=>ids.includes(id))');
  code = replaceExact(code, 'function record(q,r,s){if(r.recorded)return;r.recorded=true;',
    'function record(q,r,s){if(r.recorded)return;if(learn.assistance?.[q.id])s.hints[q.id]=true;r.recorded=true;');
  code = replaceExact(code, "assisted:typeof assisted==='object'?Boolean(assisted[q.id]):Boolean(assisted),time:",
    "assisted:Boolean(learn.assistance?.[q.id])||(typeof assisted==='object'?Boolean(assisted[q.id]):Boolean(assisted)),time:");
  code = replaceExact(code, "assisted:typeof assisted==='object'?qs.filter(q=>assisted[q.id]).length:assisted?qs.length:0,",
    "assisted:qs.filter(q=>learn.assistance?.[q.id]||(typeof assisted==='object'?Boolean(assisted[q.id]):Boolean(assisted))).length,");
  return code;
}

export function patchSkillPlanAssistance(source) {
  let code = replaceExact(source, 'p.practiceIds.filter(id=>explained.has(id))',
    'p.practiceIds.filter(id=>explained.has(id)||state().assistance?.[id])');
  code = replaceExact(code, 'void window.nafsLearning?.markExposure?.([event.target.dataset.improveExplanation]);',
    'void window.nafsLearning?.markAssistance?.([event.target.dataset.improveExplanation]);');
  return replaceExact(code,
    "if(view==='improvement'&&event.detail?.kind==='question')explained.add(event.detail.id);",
    "if(view==='improvement'&&event.detail?.kind==='question'){explained.add(event.detail.id);void window.nafsLearning?.markAssistance?.([event.detail.id]);}");
}
