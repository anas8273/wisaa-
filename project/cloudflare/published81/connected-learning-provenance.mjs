// A hint is learner evidence, not merely transient board presentation. Keep the
// existing separation between exposure, assisted attempts and scored outcomes.
function replaceExact(source,before,after,label){
 if(source.split(before).length!==2)throw Error('connected_provenance_boundary_changed:'+label);
 return source.replace(before,()=>after);
}

// Apply after patchLearningAssistance / patchLearningProgression.
export function patchConnectedLearningProvenance(source){
 let code=replaceExact(source,'  for(const id of ids||[])if(questionById(id)){',
  "  const helpEvidence=new Set((ids||[]).map(questionById).filter(Boolean).map(q=>q.evidenceId||q.id));\n  if(!helpEvidence.size)return false;\n  const helpedIds=bank.questions.filter(q=>helpEvidence.has(q.evidenceId||q.id)).map(q=>q.id);\n  for(const id of helpedIds){",'semantic-help-aliases');
 code=replaceExact(code,'  return reserveExposure(ids)||changed;',
  '  return reserveExposure(helpedIds)||changed;','semantic-help-exposure');
 code=replaceExact(code,'  reserveExposure(learn.active?.ids);',
  '  reserveAssistance(Object.keys(learn.active?.hints||{}).filter(id=>learn.active.hints[id]));\n  reserveExposure(learn.active?.ids);','persist-round-hints');
 code=replaceExact(code,'if(a.hints?.[id]===true)clean.active.hints[id]=true;',
  'if(a.hints?.[id]===true){clean.active.hints[id]=true;clean.assistance[id] ||= clean.active.started;clean.exposed[id] ||= clean.active.started;}','restore-legacy-hints');
 code=replaceExact(code,'  }return clean;',
  `  }
  const helpByEvidence=new Map();for(const [id,time]of Object.entries(clean.assistance)){const q=questionById(id);if(q){const key=q.evidenceId||q.id;helpByEvidence.set(key,Math.min(helpByEvidence.get(key)||time,time));}}
  for(const q of bank.questions){const time=helpByEvidence.get(q.evidenceId||q.id);if(time){clean.assistance[q.id] ||= time;clean.exposed[q.id] ||= time;}}
  return clean;`,'restore-semantic-help');
 return replaceExact(code,'reserveExposure(qs.map(q=>q.id));for(const q of qs)',
  "reserveExposure(qs.map(q=>q.id));reserveAssistance(qs.filter(q=>typeof assisted==='object'?assisted?.[q.id]:assisted).map(q=>q.id));for(const q of qs)",'record-assisted-activity');
}

// Apply after patchSkillActivity. This also covers reviewed videos and coach
// output because those use the existing activity markAssistance entry point.
export function patchConnectedActivityProvenance(source){
 let code=replaceExact(source,' const save=({replace=false}={})=>{',
  " const save=({replace=false}={})=>{\n  const hinted=(state.active?.ids||[]).filter(id=>state.active.hints?.[id]);\n  if(hinted.length)void window.nafsLearning?.markAssistance?.(hinted);",'persist-activity-hints');
 code=replaceExact(code,"assisted:false,hints:{},feedback:'',recorded:false,boxOpen:false",
  "assisted:qs.some(q=>window.nafsLearning.getState().assistance?.[q.id]),hints:Object.fromEntries(qs.filter(q=>window.nafsLearning.getState().assistance?.[q.id]).map(q=>[q.id,true])),feedback:'',recorded:false,boxOpen:false",'inherit-assistance');
 code=replaceExact(code,"if(action==='flip'){a.flipped=!a.flipped;if(a.flipped&&!a.reviewed.includes(a.index))a.reviewed.push(a.index);}",
  "if(action==='flip'){a.flipped=!a.flipped;if(a.flipped&&!a.reviewed.includes(a.index))a.reviewed.push(a.index);if(a.flipped&&u.kind==='bank')void window.nafsLearning?.markAssistance?.([a.ids[a.index]]);}",'card-solution-assistance');
 return replaceExact(code,"  if(a.ids.some(id=>!a.orders[id]))return false;",
  "  if(a.done&&['quiz','boxes'].includes(a.mode)&&a.ids.some(id=>!a.responses[id]?.locked))return false;\n  if(a.ids.some(id=>!a.orders[id]))return false;",'reject-incomplete-done-board');
}

// Apply to the routed /coach.js response, after any existing transformations.
export function patchConnectedCoachProvenance(source){
 return replaceExact(source,"function recordShownAssistance(){if(view==='coach'&&result?.assistance&&!result.error)window.nafsActivities?.markAssistance?.([result.questionId]);}",
  "function recordShownAssistance(){if(view==='coach'&&result?.assistance&&!result.error){void window.nafsLearning?.markAssistance?.([result.questionId]);window.nafsActivities?.markAssistance?.([result.questionId]);}}",'shown-coach-solution');
}
