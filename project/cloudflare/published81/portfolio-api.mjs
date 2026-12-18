import {classroomJsonInput} from './classroom-account.mjs';
import referenceMaterials from './portfolio-drive-materials.json' with {type:'json'};
import referenceActivities from './portfolio-reference-activities.json' with {type:'json'};
import outcomeIndex from './portfolio-reference-outcomes.json' with {type:'json'};
import referenceLinks from './portfolio-reference-links.json' with {type:'json'};
import {renderNativePortfolio} from './portfolio-native-pdf.mjs';

const sectionKeys = new Set([
 'overview','goals','groups','skills','guides','preparation','mock','answer','worksheets',
 'procedure','remediation','enrichment','evidence','conclusion',
]);
const columns = 'section_key AS key, section_text AS text, revision';

export function schoolPortfolioRoutes({requireAccess,response,fail}) {
 async function read(db,account,env,schoolId,_id,url,_request,_comparison,portfolioMockKey) {
  const guard=await requireAccess(db,account,schoolId,'director');
  if(url?.searchParams.get('view')==='reference-materials')return response({...referenceMaterials,sourceLinks:referenceLinks.links,outcomes:outcomeIndex.outcomes,skills:referenceMaterials.skills.map(row=>({...row,...referenceActivities[row.id],...outcomeIndex.skills[row.id]}))});
  if(url?.searchParams.get('view')==='mock-key'){
   const scope=Object.fromEntries(['grade','subject','skill'].map(key=>[key,url.searchParams.get(key)||'']));
   if(!['','g3','g6','g9'].includes(scope.grade)||!['','math','science','reading'].includes(scope.subject)||scope.skill.length>180||typeof portfolioMockKey!=='function')fail(400,'invalid_portfolio_scope');
   return response({keys:await portfolioMockKey(env,scope)});
  }
  const {results}=await db.prepare(`SELECT ${columns} FROM nafs_school_portfolio
   WHERE school_id=? AND ${guard.sql} ORDER BY section_key`).bind(schoolId,...guard.values).all();
  return response({sections:results,nativePdf:typeof env.NAFES_PORTFOLIO_PDF?.fetch==='function'});
 }

 async function write(db,account,_env,schoolId,_id,_url,request) {
  const guard=await requireAccess(db,account,schoolId,'director');
  const input=await classroomJsonInput(request,16384);
  const {key,revision}=input;
  if (Object.keys(input).some(name=>!['key','text','revision'].includes(name)) ||
      !sectionKeys.has(key) || !Number.isSafeInteger(revision) || revision<0 ||
      typeof input.text!=='string') fail(400,'invalid_portfolio_section');
  const value=input.text.replace(/\r\n?/g,'\n').trim();
  if (value.length>2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) fail(400,'invalid_portfolio_section');

  const statement=revision===0
   ? db.prepare(`INSERT INTO nafs_school_portfolio(school_id,section_key,section_text,revision)
      SELECT ?,?,?,1 WHERE ${guard.sql}
      ON CONFLICT(school_id,section_key) DO NOTHING RETURNING ${columns}`).bind(schoolId,key,value,...guard.values)
   : db.prepare(`UPDATE nafs_school_portfolio SET section_text=?,revision=revision+1
      WHERE school_id=? AND section_key=? AND revision=? AND section_text<>? AND ${guard.sql}
      RETURNING ${columns}`).bind(value,schoolId,key,revision,value,...guard.values);
  const updated=await statement.first();
  if (updated) return response(updated);
  await requireAccess(db,account,schoolId,'director');
  const current=await db.prepare(`SELECT ${columns} FROM nafs_school_portfolio
   WHERE school_id=? AND section_key=? AND ${guard.sql}`).bind(schoolId,key,...guard.values).first();
  if (current?.text===value && (current.revision===revision || current.revision===revision+1)) return response(current);
  fail(409,'portfolio_revision_conflict');
 }
 async function print(db,account,env,schoolId,_id,url,request){
  await requireAccess(db,account,schoolId,'director');
  if(url.searchParams.get('view')!=='print')fail(400,'invalid_portfolio_document');
  if(typeof env.NAFES_PORTFOLIO_PDF?.fetch!=='function')fail(503,'portfolio_native_unavailable');
  const input=await classroomJsonInput(request,16*1024*1024);
  return renderNativePortfolio(request,env,{input,fail,authorize:()=>requireAccess(db,account,schoolId,'director')});
 }
 return {'GET portfolio':read,'PUT portfolio':write,'POST portfolio':print};
}
