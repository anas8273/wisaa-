import {patchActivityExposure,patchCompleteSkillPlan,patchOutcomeStudentContext} from './student-journey.mjs';

function replaceExact(code, before, after) {
  if (code.split(before).length !== 2) throw Error('skill_activity_boundary_changed: ' + before);
  return code.replace(before, () => after);
}

// These short activities are opened from a skill plan. They reuse the existing
// quiz and worksheet UI without adding copies to the general activity catalog.
export function createSkillActivity(bank, anchor) {
  if (!bank || !anchor || anchor.reassessment) return null;
  const questions = [anchor];
  const evidence = new Set([anchor.evidenceId || anchor.id]);
  for (const question of bank.questions) {
    if (questions.length === 3) break;
    if (!anchor.skillId || question.skillId !== anchor.skillId || question.reassessment
        || question.grade !== anchor.grade || question.subject !== anchor.subject
        || anchor.subject === 'reading' && question.passage !== anchor.passage) continue;
    const key = question.evidenceId || question.id;
    if (evidence.has(key)) continue;
    evidence.add(key);
    questions.push(question);
  }
  return {
    id: 'skill-' + anchor.id, title: anchor.skill, kind: 'bank', grade: anchor.grade,
    subject: anchor.subject, passage: anchor.passage, modes: ['quiz'],
    questionIds: questions.map(question => question.id), relatedResources: [],
  };
}

export function patchActivityStatementCopies(code) {
  return replaceExact(code, '<span>${ar(i+1)}</span>${num(s)}</button>',
    '<span>${ar(i+1)}</span><span class="statement-copy">${num(s)}</span></button>');
}

export function patchActivityMatchCopies(code) {
  code = replaceExact(code, ">${num(p[0])}${a.matched.includes(i)?icon('check'):''}</button>",
    "><span class=\"match-copy\">${num(p[0])}</span>${a.matched.includes(i)?icon('check'):''}</button>");
  return replaceExact(code, ">${num(list[i][1])}${a.matched.includes(i)?icon('check'):''}</button>",
    "><span class=\"match-copy\">${num(list[i][1])}</span>${a.matched.includes(i)?icon('check'):''}</button>");
}

export function patchSkillActivity(code) {
  code = patchActivityStatementCopies(code);
  code = patchActivityMatchCopies(code);
  code = replaceExact(code, "'/activities.json?v=6','/games-data.json?v=6'", "'/activities.json?v=7','/games-data.json?v=7'");
  code = replaceExact(code, 'const expected=u.questionIds||[];',
    'if(u.contentRevision && a.contentRevision!==u.contentRevision)return false;const expected=u.questionIds||[];');
  code = replaceExact(code, 'if(mode===\'match\'){a.right=core.shuffle(',
    "if(u.contentRevision)a.contentRevision=u.contentRevision;\n  if(mode==='match'){a.right=core.shuffle(");
  code = replaceExact(code, 'const extra=pool.filter(u=>u.id!==recommended?.id).sort(',
    'const extra=diverseActivities(pool.filter(u=>u.id!==recommended?.id)).sort(');
  code = replaceExact(code, ' const unitById=id=>units().find(u=>u.id===id);',
    ' const createSkillActivity=' + createSkillActivity.toString() + `;
 const skillUnit=id=>createSkillActivity(ctx()?.bank,window.nafsLearning?.questionById(id));
 const unitById=id=>units().find(u=>u.id===id)||(id?.startsWith('skill-')?skillUnit(id.slice(6)):undefined);`);
  code = replaceExact(code, 'window.nafsActivities={units,open,',
    'window.nafsActivities={units,skillUnit,open,');
  code = replaceExact(code, 'ids:a.ids,responses:a.responses})', "ids:a.ids,responses:a.responses,focus:u.id.startsWith('skill-')?{questionId:u.id.slice(6),purpose:'activity'}:undefined})");
  return patchActivityExposure(replaceExact(code, '<div class="activity-breadcrumb"><button class="text-button"',
    '<div class="activity-breadcrumb">${u.id.startsWith(\'skill-\')?\'<a class="text-button" href="#improvement/\'+u.grade+\'/\'+u.subject+\'/\'+u.id.slice(6)+\'">ارجع إلى خطة المهارة</a>\':\'\'}<button class="text-button"'));
}

export function patchSkillPlanActivity(code) {
  code = replaceExact(code, 'reassessmentIds:reassessment.slice(0,6).map(q=>q.id),activity,activities:matching',
    'reassessmentIds:reassessment.slice(0,6).map(q=>q.id),activity:window.nafsActivities?.skillUnit?.(anchor.id)||activity,activities:matching');
  return patchCompleteSkillPlan(replaceExact(code, 'يضم هذه المهارة. جرّب السؤال وفسّر اختيارك قبل التحقق.',
    'يبدأ بسؤال من هذه المهارة. فسّر اختيارك قبل التحقق.'));
}

export function patchOutcomeSkillActivity(code) {
  code = replaceExact(code, ' const anchors=new Set([...matched,...related].flatMap(q=>[q.baseQuestionId||q.id,q.id]));\n', '');
  const start=code.indexOf(' const units=catalog.units.filter(');
  const end=code.indexOf(' return {skillURL:',start);
  if(start<0||end<0)throw Error('outcome_activity_boundary_changed');
  code=code.slice(0,start)+code.slice(end);
  return patchOutcomeStudentContext(replaceExact(code, "activityURL:unit?'/#activity/'+encodeURIComponent(unit.id)+'/quiz':null,activityTitle:unit?.title||'',mixed:!!unit&&unit.questionIds.some(id=>!anchors.has(id))",
    "activityURL:'/#activity/skill-'+encodeURIComponent(anchor)+'/quiz',activityTitle:byId.get(anchor).skill,mixed:false"));
}
