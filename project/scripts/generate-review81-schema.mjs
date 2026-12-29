import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {prefixReviewSql} from '../cloudflare/published81/review81-database.js';
import {reviewSeedStatements} from '../cloudflare/published81/review81-seeds.js';
const root=resolve(import.meta.dirname,'..');
const supplementalFiles=['plans-schema.sql','family-schema.sql','school-readiness.sql'];
function splitMigration(source){
 return source.split('--> statement-breakpoint').map(statement=>statement.trim()).filter(Boolean);
}
export async function planSchoolFamilyStatements(){
 const sql=await Promise.all(supplementalFiles.map(name=>readFile(resolve(root,'cloudflare/published81',name),'utf8')));
 return sql.flatMap(splitMigration);
}
export async function teacherBankStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/published81/teacher-bank-schema.sql'),'utf8'));
}
export async function teacherStimuliStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/published81/teacher-bank-stimuli.sql'),'utf8'));
}
export async function teacherActivationStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/published81/teacher-activation-schema.sql'),'utf8'));
}
export async function suggestionsStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/published81/suggestions-schema.sql'),'utf8'));
}
export async function schoolPortfolioStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/published81/school-portfolio.sql'),'utf8'));
}
export async function wisaaPlatformStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/published81/wisaa/wisaa-schema.sql'),'utf8'));
}
export async function wisaaCompleteStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/published81/wisaa/wisaa-schema-v2.sql'),'utf8'));
}
export async function wisaaLifecycleStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/published81/wisaa/wisaa-schema-v3.sql'),'utf8'));
}
export async function wisaaGuardStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/migrations/0016_wisaa_session_generation_guards.sql'),'utf8'));
}
export async function wisaaV10Statements(){
 const files=['0017_wisaa_library_versions_shares.sql','0018_wisaa_learning_sources.sql','0019_wisaa_operation_session_recovery.sql'];
 return (await Promise.all(files.map(file=>readFile(resolve(root,'cloudflare/migrations',file),'utf8')))).flatMap(splitMigration);
}
export async function wisaaV12Statements(){
 const files=['0020_wisaa_collection_bundles.sql','0021_wisaa_source_registry.sql'];
 return (await Promise.all(files.map(file=>readFile(resolve(root,'cloudflare/migrations',file),'utf8')))).flatMap(splitMigration);
}
export async function wisaaAuditRepairStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/migrations/0022_wisaa_academic_terms.sql'),'utf8'));
}
export async function wisaaFormsRelayStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/migrations/0023_wisaa_forms_relay.sql'),'utf8'));
}
// A shared current schema tail keeps local dev and Worker fixtures at the same migration level.
export async function wisaaMediaStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/migrations/0024_wisaa_assessment_media.sql'),'utf8'));
}
export async function wisaaAuthAdminRightsStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/migrations/0025_wisaa_auth_admin_rights.sql'),'utf8'));
}
export async function wisaaFormsJobsGrowthStatements(){
 return splitMigration(await readFile(resolve(root,'cloudflare/migrations/0026_wisaa_forms_jobs_growth.sql'),'utf8'));
}
export async function wisaaCurrentStatements(){
 return [...await wisaaGuardStatements(),...await wisaaV10Statements(),...await wisaaV12Statements(),...await wisaaAuditRepairStatements(),...await wisaaFormsRelayStatements(),...await wisaaMediaStatements(),...await wisaaAuthAdminRightsStatements(),...await wisaaFormsJobsGrowthStatements()];
}
async function generateSupplementalMigration(tag,description,statements){
 const additions=statements.map(prefixReviewSql);
 if(additions.some(sql=>!/^(?:--[^\n]*\n\s*)*CREATE (TABLE|(?:UNIQUE )?INDEX|TRIGGER) IF NOT EXISTS\b/i.test(sql)))throw Error('Supplemental migration must contain additive schema only');
 const file=resolve(root,'drizzle',tag+'.sql');
 const sql='-- '+description+'\n'+additions.join('\n--> statement-breakpoint\n')+'\n';
 try{if(await readFile(file,'utf8')!==sql)throw Error('Existing migration changed: '+tag);}
 catch(error){if(error.code!=='ENOENT')throw error;await writeFile(file,sql);}
}
export async function review81Statements({includeSeeds=false}={}){
 const metadata=await readFile(resolve(root,'cloudflare/published81/schema-metadata.json'),'utf8');
 const rows=JSON.parse(metadata).result[0].results;
 const statements=[];
 for(const type of ['table','index','trigger'])for(const row of rows.filter(row=>row.type===type&&row.sql))statements.push(prefixReviewSql(row.sql)+';');
 const content=await readFile(resolve(root,'cloudflare/published81/public82-content.sql'),'utf8');
 statements.push(...content.split('--> statement-breakpoint').map(sql=>sql.trim()).filter(Boolean).map(prefixReviewSql));
 statements.push(`CREATE TABLE review81_native_accounts (
 user_key TEXT PRIMARY KEY NOT NULL, teacher_id TEXT UNIQUE NOT NULL,
 email TEXT NOT NULL, display_name TEXT NOT NULL DEFAULT '',
 role TEXT NOT NULL DEFAULT 'reviewer' CHECK(role IN ('owner','reviewer')),
 secret TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL,
 FOREIGN KEY(teacher_id) REFERENCES review81_classroom_teachers(id)
);`,
 `CREATE UNIQUE INDEX review81_native_single_owner ON review81_native_accounts(role) WHERE role='owner';`,
 `CREATE TABLE review81_native_student_owners (
 student_id TEXT PRIMARY KEY NOT NULL, user_key TEXT NOT NULL, claimed_at INTEGER NOT NULL,
 FOREIGN KEY(student_id) REFERENCES review81_classroom_students(id),
 FOREIGN KEY(user_key) REFERENCES review81_native_accounts(user_key)
);`,
 `CREATE INDEX review81_native_student_owner_user ON review81_native_student_owners(user_key);`);
 if(includeSeeds)statements.push(...reviewSeedStatements);
 return {statements,sourceHash:createHash('sha256').update(metadata).digest('hex'),counts:{baselineTables:rows.filter(r=>r.type==='table').length,baselineIndexes:rows.filter(r=>r.type==='index').length,baselineTriggers:rows.filter(r=>r.type==='trigger').length}};
}
export async function generateReview81Schema(){
 const {statements,sourceHash,counts}=await review81Statements();
 if(statements.some(sql=>!/^\s*(?:--[^\n]*\n\s*)*(?:CREATE|PRAGMA)\b/i.test(sql)))throw Error('Migration must contain schema only');
 await mkdir(resolve(root,'drizzle/meta'),{recursive:true});
 const sql='-- New empty owner-private review database. Schema only; no production rows or secrets.\n-- Preserved metadata SHA256: '+sourceHash+'\n'+statements.join('\n--> statement-breakpoint\n')+'\n';
 const migrationPath=resolve(root,'drizzle/0000_public81_review_schema.sql');
 try{const existing=await readFile(migrationPath,'utf8');if(existing!==sql)throw Error('Existing migration changed; append a new migration instead');}catch(error){if(error.code!=='ENOENT')throw error;await writeFile(migrationPath,sql);}
 const planTag='0001_review81_plan_scopes',bankTag='0002_review81_teacher_bank';
 const activationTag='0003_review81_teacher_activation',suggestionsTag='0004_review81_suggestions',stimuliTag='0005_review81_teacher_stimuli',portfolioTag='0006_review81_school_portfolio',wisaaTag='0007_review81_wisaa_platform',wisaaCompleteTag='0008_review81_wisaa_complete',wisaaLifecycleTag='0009_review81_wisaa_lifecycle',wisaaGuardTag='0010_review81_wisaa_guards',wisaaV10Tag='0011_review81_wisaa_v10';
 await generateSupplementalMigration(planTag,'Add plan, school and family tables to the private review namespace.',await planSchoolFamilyStatements());
 await generateSupplementalMigration(bankTag,'Add the teacher-owned question bank to the private review namespace.',await teacherBankStatements());
 await generateSupplementalMigration(activationTag,'Add single-use teacher activation codes to the private review namespace.',await teacherActivationStatements());
 await generateSupplementalMigration(suggestionsTag,'Add public suggestions and voting tables to the private review namespace.',await suggestionsStatements());
 await generateSupplementalMigration(stimuliTag,'Add teacher-authored question stimuli and equations to the private review namespace.',await teacherStimuliStatements());
 await generateSupplementalMigration(portfolioTag,'Add director-authored school portfolio sections to the private review namespace.',await schoolPortfolioStatements());
 await generateSupplementalMigration(wisaaTag,'Add Wisa platform reports, evidence, entities and AI workflow tables to the private review namespace.',await wisaaPlatformStatements());
 await generateSupplementalMigration(wisaaCompleteTag,'Add Wisa phase-2 library, teacher tools, assessments, Forms, language, writing and offline sync tables to the private review namespace.',await wisaaCompleteStatements());
 await generateSupplementalMigration(wisaaLifecycleTag,'Add Wisa phase-4 family links and school institutional lifecycle events tables to the private review namespace.',await wisaaLifecycleStatements());
 await generateSupplementalMigration(wisaaGuardTag,'Add scoped exam credentials and durable generation operations.',await wisaaGuardStatements());
 await generateSupplementalMigration(wisaaV10Tag,'Add library versions and shares, permitted learning snapshots, and student session recovery.',await wisaaV10Statements());
 const wisaaV12Tag='0012_review81_wisaa_v12';
 await generateSupplementalMigration(wisaaV12Tag,'Add version-pinned student resource bundles and teacher-reviewed source references.',await wisaaV12Statements());
 const wisaaAuditRepairTag='0013_review81_wisaa_audit_repair';
 await generateSupplementalMigration(wisaaAuditRepairTag,'Add explicit academic terms, reviewed assignments and source revision guards.',await wisaaAuditRepairStatements());
 const formsRelayTag='0014_review81_wisaa_forms_relay';
 await generateSupplementalMigration(formsRelayTag,'Add temporary encrypted teacher relay storage.',await wisaaFormsRelayStatements());
 const mediaTag='0015_review81_wisaa_assessment_media';
 await generateSupplementalMigration(mediaTag,'Scoped immutable images of an assessment.',await wisaaMediaStatements());
 const authAdminRightsTag='0016_review81_wisaa_auth_admin_rights';
 await generateSupplementalMigration(authAdminRightsTag,'Add multi-channel auth, reviewer delegations, admin governance, archive rights, and library media tables.',await wisaaAuthAdminRightsStatements());
 const formsJobsGrowthTag='0017_review81_wisaa_forms_jobs_growth';
 await generateSupplementalMigration(formsJobsGrowthTag,'Add durable forms idempotency jobs, persistent OAuth grant revocations, and zero-PII growth aggregates.',await wisaaFormsJobsGrowthStatements());
 await writeFile(resolve(root,'drizzle/meta/_journal.json'),JSON.stringify({version:'7',dialect:'sqlite',entries:[
  {idx:0,version:'6',when:1794013200000,tag:'0000_public81_review_schema',breakpoints:true},
  {idx:1,version:'6',when:1794355200000,tag:planTag,breakpoints:true},
  {idx:2,version:'6',when:1794355201000,tag:bankTag,breakpoints:true},
  {idx:3,version:'6',when:1794595200000,tag:activationTag,breakpoints:true},
  {idx:4,version:'6',when:1795200000000,tag:suggestionsTag,breakpoints:true},
  {idx:5,version:'6',when:1795300000000,tag:stimuliTag,breakpoints:true},
  {idx:6,version:'6',when:1795400000000,tag:portfolioTag,breakpoints:true},
  {idx:7,version:'6',when:1795500000000,tag:wisaaTag,breakpoints:true},
  {idx:8,version:'6',when:1795600000000,tag:wisaaCompleteTag,breakpoints:true},
  {idx:9,version:'6',when:1795700000000,tag:wisaaLifecycleTag,breakpoints:true},
  {idx:10,version:'6',when:1798200000000,tag:wisaaGuardTag,breakpoints:true},
  {idx:11,version:'6',when:1798200001000,tag:wisaaV10Tag,breakpoints:true},
  {idx:12,version:'6',when:1798200002000,tag:wisaaV12Tag,breakpoints:true},
  {idx:13,version:'6',when:1798200003000,tag:wisaaAuditRepairTag,breakpoints:true},
  {idx:14,version:'6',when:1798200004000,tag:formsRelayTag,breakpoints:true},
  {idx:15,version:'6',when:1798400000000,tag:mediaTag,breakpoints:true},
  {idx:16,version:'6',when:1798425600000,tag:authAdminRightsTag,breakpoints:true},
  {idx:17,version:'6',when:1798512000000,tag:formsJobsGrowthTag,breakpoints:true},
 ]},null,2)+'\n');
 return {sourceHash,counts,statements:statements.length,schemaOnly:true};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename))console.log(JSON.stringify(await generateReview81Schema()));
