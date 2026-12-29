import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const runner=readFileSync('scripts/check-r126-print-docx.mjs','utf8').split('const results=[];')[0].replaceAll("from '../cloudflare/","from './cloudflare/").replace("import('../cloudflare/","import('./cloudflare/").replace("path.resolve(import.meta.dirname,'..')","process.cwd()").replace("process.argv[2]","process.argv[1]").replace('تجربة اصطناعية للطباعة · علوم','مراجعة تجريبية • علوم الصف الخامس');
const extra=`
const qs=JSON.parse(readFileSync('worker/private/teacher-science34.json','utf8'));
for(const key of [false,true]){
const r=await request(key?'Wisaa-Science34-Teacher':'Wisaa-Science34-Student',qs,{font:'naskh',schoolName:'',showExplain:key,layout:'table',headerLayout:'school',textSize:'normal',orientation:'portrait'}, key);
const pictures=[...r.z.keys()].filter(n=>n.startsWith('word/media/'));
const media=qs.flatMap(q=>[q,...q.options]).filter(a=>a.media?.src).map(a=>sha(Buffer.from(a.media.src.split(',')[1],'base64')));
const have=pictures.map(k=>sha(r.z.get(k)));
console.log(JSON.stringify({key,pictures:pictures.length,sourceImages:media.length,exact:media.filter(h=>have.includes(h)).length,fields:qs.length,written:written.at(-1)}));
if(!key){assert.equal(media.length,5);assert.equal(media.filter(h=>have.includes(h)).length,5);for(const q of qs)assert.ok(!r.doc.includes(q.explanation));}
}
`;
const r=spawnSync(process.execPath,['--input-type=module','-e',runner+extra,'../../science'],{stdio:'inherit'});process.exitCode=r.status;
