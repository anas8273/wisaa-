import fs from 'node:fs';
import {buildExamSheetDocx,normalizeSaudiPrintOpts} from '../cloudflare/published81/wisaa/docx-export.mjs';
const [input,out,subject,topic]=process.argv.slice(2);
const exam=JSON.parse(fs.readFileSync(input));
const questions=exam.questions.map(q=>q.type==='short_answer'?{...q,answerLines:1}:q).sort((a,b)=>a.type.localeCompare(b.type));
const opts=normalizeSaudiPrintOpts({hdr:'saudi',headerLayout:'compact',scoreTableMode:'total',questionLayout:'table',subject,school:'',duration:'١٠ دقائق',digits:'ar',language:'ar',includeKey:false});
const doc=buildExamSheetDocx({title:'تقويم قصير في '+topic,modelId:'WS21-'+subject,forms:[{label:'أ',questions}],opts,footerNote:'تقويم تدريبي من نص الدرس'});
fs.writeFileSync(out,doc);
