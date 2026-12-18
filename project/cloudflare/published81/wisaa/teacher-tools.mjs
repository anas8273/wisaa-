// Teacher tools: Madrasati schedule paste parser.
// Accepts rows copied from a timetable: "اليوم | الحصة (الوقت) | المادة | الفصل" (tabs, pipes or commas).
// Links periods to existing classes by normalized name, never creates duplicates, and reports
// time conflicts instead of resolving them silently.
import {normalizeArabicName, normalizeArabicDigits} from './analytics-engine.mjs';

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
const BREAK_RE = /فسحة|استراحة|صلاة/;

function normDay(v) {
  const n = String(v || '').trim().replace(/^ال/, '').replace(/إ/g, 'ا');
  return DAYS.find(d => d.replace(/^ال/, '').replace(/إ/g, 'ا') === n) || null;
}

export function parseMadrasatiSchedule(text, existingClasses = []) {
  const known = new Map(existingClasses.map(c => [normalizeArabicName(c.name || c), c.name || c]));
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 400);
  const periods = [];
  const issues = [];
  const classes = new Map();
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/\t|\||،|,/).map(c => c.trim()).filter(Boolean);
    if (cols.length < 3) { issues.push({line: i + 1, reason: 'too_few_columns', text: lines[i]}); continue; }
    const day = normDay(cols[0]);
    if (!day) { if (i === 0) continue; issues.push({line: i + 1, reason: 'unknown_day', text: cols[0]}); continue; }
    const periodCell = normalizeArabicDigits(cols[1]);
    const time = (/(\d{1,2}):(\d{2})/.exec(periodCell) || []).slice(1).join(':') || null;
    const number = Number((/(\d+)/.exec(periodCell.replace(/\d{1,2}:\d{2}/, '')) || [])[1]) || null;
    const isBreak = BREAK_RE.test(cols[1]) || BREAK_RE.test(cols[2] || '');
    const subject = isBreak ? null : cols[2];
    const className = isBreak ? null : (cols[3] || null);
    let classRef = null;
    if (className) {
      const key = normalizeArabicName(className);
      classRef = known.get(key) || classes.get(key)?.name || className;
      if (!classes.has(key)) classes.set(key, {name: classRef, existing: known.has(key), periods: 0});
      classes.get(key).periods++;
    }
    periods.push({day, number, time, kind: isBreak ? 'break' : 'lesson', subject, className: classRef});
  }
  const slots = new Map();
  for (const p of periods.filter(p => p.kind === 'lesson')) {
    const key = p.day + '|' + (p.time || 'n' + p.number);
    if (slots.has(key) && slots.get(key).className !== p.className) {
      issues.push({reason: 'time_conflict', day: p.day, slot: p.time || p.number, classes: [slots.get(key).className, p.className]});
    } else slots.set(key, p);
  }
  return {
    periods,
    classes: [...classes.values()],
    newClassesSuggested: [...classes.values()].filter(c => !c.existing).map(c => c.name),
    issues,
    noteAr: 'استيراد من نص ملصوق من جدول مدرستي؛ ليس اتصالًا بمدرستي. الفصول الجديدة اقتراحات تحتاج تأكيدك، ولا يُنشأ فصل مكرر لاسم موجود.',
  };
}
