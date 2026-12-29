// Additions to the real published product. Google auth remains in the pinned
// kernel. The native private-review adapter is deliberately a separate entry.
import previous from './modules/growth-entry.js';
import {REVIEW_STATIC_ASSETS,readReviewStaticAsset} from './wisaa/review-static-assets.mjs';
import {nafsQuestionBank as questions,nafsActivityBank as units} from './modules/worker-v46.js';
import {route as archiveRoute} from './archive-api.js';
import {route as contentRoute,withdrawnQuestionIds,assertQuestionsAvailable} from './modules/content-review.js';
import teacherScript from './teacher-upgrade.js?raw';
import teacherStyle from './teacher-upgrade.css?raw';
import teacherWorkspaceScript from './teacher-workspace.js?raw';
import teacherWorkspaceStyle from './teacher-workspace.css?raw';
import mobileLayoutScript from './mobile-layout.js?raw';
import mobileLayoutStyle from './mobile-layout.css?raw';
import {patchCoachSearch,coachSearchCss} from './coach-search.mjs';
import followupScript from './learning-followup.js?raw';
import followupStyle from './learning-followup.css?raw';
import journeyScript from './journey-search.js?raw';
import journeyStyle from './journey-search.css?raw';
import experienceScript from './journey-experience.js?raw';
import experienceStyle from './journey-experience.css?raw';
import {protectedPdfPaths,patchProtectedPdfAsset} from './pdf-protected-downloads.mjs';
import readableStyle from './readable-ui.css?raw';
import {officialResourceAssets} from './official-resources.js';
import {additionalCatalog,registerAdditionalQuestions,extendQuestionResponse,patchVarietyClient} from './question-variety.mjs';
import {hasAdaptedReadingReference,questionSourceLabel} from './reading-option-balance.mjs';
import {selectionScript} from './question-selection.mjs';
import {patchClassroomProgression,patchLearningProgression} from './answer-progression.mjs';
import {patchOutcomeSkillActivity,patchSkillActivity,patchSkillPlanActivity} from './skill-activity.mjs';
import {patchIndependentReassessmentClient} from './independent-reassessment-client.mjs';
import {patchRemediationDocuments} from './remediation-plan-documents.mjs';
import {patchWeeklyLearningPlan} from './weekly-learning-plan.mjs';
import {patchClassroomTeacherJourney,patchReportSkillActions} from './classroom-teacher-journey.mjs';
import {patchLearningAssistance,patchSkillPlanAssistance} from './assistance-provenance.mjs';
import {patchConnectedLearningProvenance,patchConnectedActivityProvenance,patchConnectedCoachProvenance} from './connected-learning-provenance.mjs';
import {patchReviewedTaskLearning} from './reviewed-task-equivalence.mjs';
import {patchSkillEnrichmentFollowup,buildSkillEnrichment} from './skill-enrichment.mjs';
import {projectPortfolioBank,select as selectPortfolioMaterials} from './portfolio-materials.js';
import {isPortfolioStaticPath} from './portfolio-static-assets.mjs';
import practiceExtension from '../../static-snapshot/assets/practice-extension.json' with {type:'json'};
import supplementalQuestions from '../../static-snapshot/assets/supplemental-questions.json' with {type:'json'};
import {patchSmartAssistantClient} from './smart-assistant-recovery.mjs';
import {patchActivityWorksheets,patchLibraryClient,patchStudioLibrary} from './library-downloads.mjs';
import {officialHeaderPaths,patchOfficialHeader} from './official-header.mjs';
import {countWordingPaths,patchCountWording} from './count-wording.mjs';
import {patchQuickTrialTransferClient,patchQuickTrialTransferLearning,patchQuickTrialTransferOutcome} from './quick-trial-learning-transfer.mjs';
import {patchTimedStudentPractice} from './timed-student-practice.mjs';
import {patchSectionedStudentPractice} from './sectioned-student-practice.mjs';
import {patchUntimedLearningAttempts} from './untimed-learning-attempts.mjs';
import {additionalReviews,patchReviewedDistractors} from './reviewed-distractors.mjs';
import {activePlanWhere,routePlans} from './plans-api.js';
import {routeWisaa} from './wisaa/wisaa-api.js';
import {runWisaaScheduledMaintenance} from './wisaa/wisaa-maintenance.mjs';
import plansPage from './plans-page.html?raw';
import plansClient from './plans-client.js?raw';
import plansStyle from './plans.css?raw';
import {routeSchoolReadiness} from './school-readiness-api.js';
import {routeSchoolIntervention} from './school-intervention-api.js';
import {schoolMatchedComparison} from './modules/worker-v46.js';
import schoolReportFiltersClient from './school-report-filters.generated.js?raw';
import schoolPlanPage from './school-plan.html?raw';
import schoolPlanStyle from './school-plan.css?raw';
import schoolPlanClient from './school-plan.js?raw';
import workspaceEntryStyle from './workspace-entry-layout.css?raw';
import workspaceEntryClient from './workspace-entry-layout.js?raw';
import schoolPlanModel from './school-plan-model.mjs?raw';
import schoolInterventionClient from './school-intervention-client.js?raw';
import schoolReassessmentPanel from './school-reassessment-panel.js?raw';
import resultCardClient from './result-card.js?raw';
import resultCardModel from './result-card-model.mjs?raw';
import {patchWeeklyPlan} from './weekly-plan-prefill.mjs';
import {attachHomeRoleNavigation} from './home-role-navigation.js';
import {familyRoute} from './family-api.js';
import familyClient from './family-client.js?raw';
import {routeTeacherBank} from './teacher-bank-api.js';
import teacherBankPage from './teacher-bank.html?raw';
import teacherBankClient from './teacher-bank-client.js?raw';
import teacherBankStyle from './teacher-bank.css?raw';
import {activationAdminDenial,requireActivationAdmin,routeTeacherActivation} from './teacher-activation-api.js';
import teacherActivationPage from './teacher-activation.html?raw';
import teacherActivationClient from './teacher-activation-client.js?raw';
import {routeReportAssistant} from './report-assistant-api.js';
import reportAssistantClient from './report-assistant-client.js?raw';
import reportAssistantStyle from './report-assistant.css?raw';
import {routeSuggestions} from './suggestions-api.js';
import suggestionsPage from './suggestions-page.html?raw';
import suggestionsClient from './suggestions-client.js?raw';
import suggestionsStyle from './suggestions.css?raw';
import {subscribePage} from './subscribe-page.js';
import subscribeStyle from './subscribe.css?raw';
import platformPolishStyle from './platform-polish.css?raw';
import platformPolishScript from './platform-polish.js?raw';
import nafsUiStyle from './nafs-ui.css?raw';
import nafesAppV2Page from './nafes-app-v2.html?raw';
import nafesAppV2Style from './nafes-app-v2.css?raw';
import nafesAppV2Script from './nafes-app-v2.js?raw';
import {renderShellHeader,renderShellFooter,withUnifiedShell} from './nafs-shell.mjs';
import {nafsArtBase64} from './nafs-art.generated.mjs';
import {nafsArtSvg} from './nafs-art-svg.mjs';

const artCache=new Map();
const patchedJsCache=new Map();
let withdrawnCache=new WeakMap();
const catalogCache=new Map();
const textEncoder=new TextEncoder();
const WITHDRAWN_TTL_MS=2000;
const CATALOG_CACHE_MAX=16;
function memoPatch(key,raw,compute){
 const hit=patchedJsCache.get(key);
 if(hit&&hit.raw===raw)return hit.out;
 const out=compute(raw);
 if(patchedJsCache.size>64)patchedJsCache.clear();
 patchedJsCache.set(key,{raw,out});
 return out;
}
async function memoPatchAsync(key,raw,compute){
 const hit=patchedJsCache.get(key);
 if(hit&&hit.raw===raw)return hit.out;
 const out=await compute(raw);
 if(patchedJsCache.size>64)patchedJsCache.clear();
 patchedJsCache.set(key,{raw,out});
 return out;
}
function weakEtag(body){
 const str=typeof body==='string'?body:null;
 const bytes=str===null?(body instanceof Uint8Array?body:new Uint8Array(body)):null;
 const len=str!==null?str.length:bytes.length;
 let h1=0x811c9dc5,h2=0x9e3779b9;
 if(str!==null){
  for(let i=0;i<len;i++){const c=str.charCodeAt(i);h1=Math.imul(h1^c,0x01000193)>>>0;h2=Math.imul(h2^(c+i),0x85ebca6b)>>>0;}
 }else{
  for(let i=0;i<len;i++){const c=bytes[i];h1=Math.imul(h1^c,0x01000193)>>>0;h2=Math.imul(h2^(c+i),0x85ebca6b)>>>0;}
 }
 return `W/"${len.toString(36)}-${h1.toString(36)}-${h2.toString(36)}"`;
}
function staticCachePolicy(url){
 return (url.searchParams.has('v')||url.pathname.startsWith('/fonts/'))?'public, max-age=31536000, immutable':'public, max-age=3600';
}
function etagMatch(request,etag){
 const header=request.headers.get('If-None-Match');
 if(!header||!etag)return false;
 return header==='*'||header.split(',').some(part=>part.trim()===etag);
}
function setBoundedCatalog(key,value){
 if(catalogCache.size>=CATALOG_CACHE_MAX){
  const oldest=catalogCache.keys().next().value;
  if(oldest!==undefined)catalogCache.delete(oldest);
 }
 catalogCache.set(key,value);
}
async function withdrawnQuestionIdsCached(env){
 if(!env?.DB)return withdrawnQuestionIds(env);
 const now=Date.now();
 const hit=withdrawnCache.get(env.DB);
 if(hit&&hit.expiresAt>now)return hit.value;
 const value=await withdrawnQuestionIds(env);
 withdrawnCache.set(env.DB,{value,expiresAt:now+WITHDRAWN_TTL_MS});
 return value;
}
function invalidateCatalogCaches(){
 withdrawnCache=new WeakMap();
 catalogCache.clear();
}
const lazyLogoImg=html=>html.replace(/<img\b([^>]*\bsrc="\/brand\/upgrade-original\.png"[^>]*)>/g,(m,attrs)=>`<img${attrs}${/\bloading=/.test(attrs)?'':' loading="lazy"'}${/\bdecoding=/.test(attrs)?'':' decoding="async"'}>`);
const renderLazyShellFooter=opts=>lazyLogoImg(renderShellFooter(opts));
const withLazyUnifiedShell=(html,opts)=>lazyLogoImg(withUnifiedShell(html,opts));
function artAsset(request,path,isPrivatePreview=true){
 if(!Object.hasOwn(nafsArtBase64,path)&&!Object.hasOwn(nafsArtSvg,path))return null;
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
 let body=artCache.get(path);
 if(!body){
  body=Object.hasOwn(nafsArtSvg,path)?nafsArtSvg[path]:Uint8Array.from(atob(nafsArtBase64[path]),c=>c.charCodeAt(0));
  artCache.set(path,body);
 }
 return new Response(request.method==='HEAD'?null:body,{headers:{
  'Content-Type':path.endsWith('.svg')?'image/svg+xml':'image/webp',
  'Cache-Control':isPrivatePreview?'private, no-store':'public, max-age=86400',
  'X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin',
  ...(path.endsWith('.svg')?{'Content-Security-Policy':"default-src 'none'; sandbox"}:{}),
 }});
}

registerAdditionalQuestions(questions,units);

const files={
 '/school-plan':{body:schoolPlanPage,type:'text/html; charset=utf-8'},
 '/school-plan.css':{body:schoolPlanStyle,type:'text/css; charset=utf-8'},
 '/workspace-entry-layout.css':{body:workspaceEntryStyle,type:'text/css; charset=utf-8'},
 '/workspace-entry-layout.js':{body:workspaceEntryClient,type:'application/javascript; charset=utf-8'},
 '/subscribe':{body:subscribePage,type:'text/html; charset=utf-8'},
 '/subscribe.css':{body:subscribeStyle,type:'text/css; charset=utf-8'},
 '/school-plan.js':{body:schoolPlanClient,type:'application/javascript; charset=utf-8'},
 '/school-plan-model.js':{body:schoolPlanModel,type:'application/javascript; charset=utf-8'},
 '/school-intervention-client.js':{body:schoolInterventionClient,type:'application/javascript; charset=utf-8'},
 '/school-reassessment-panel.js':{body:schoolReassessmentPanel,type:'application/javascript; charset=utf-8'},
 '/result-card.js':{body:resultCardClient,type:'application/javascript; charset=utf-8'},
 '/result-card-model.js':{body:resultCardModel,type:'application/javascript; charset=utf-8'},
 ...officialResourceAssets,
 '/plans.js':{body:plansClient,type:'application/javascript; charset=utf-8'},
 '/plans.css':{body:plansStyle,type:'text/css; charset=utf-8'},
 '/easy-selection.js':{body:selectionScript,type:'application/javascript; charset=utf-8'},
 ...Object.fromEntries(Object.entries(additionalCatalog.figures).map(([path,body])=>[path,{body,type:'image/svg+xml'}])),
 '/review-readable.css':{body:readableStyle,type:'text/css; charset=utf-8'},
 '/review-teacher.js':{body:teacherScript,type:'application/javascript; charset=utf-8'},
 '/review-teacher.css':{body:teacherStyle,type:'text/css; charset=utf-8'},
 '/review-teacher-workspace.js':{body:teacherWorkspaceScript,type:'application/javascript; charset=utf-8'},
 '/review-teacher-workspace.css':{body:teacherWorkspaceStyle,type:'text/css; charset=utf-8'},
 '/review-mobile-layout.js':{body:mobileLayoutScript,type:'application/javascript; charset=utf-8'},
 '/review-mobile-layout.css':{body:mobileLayoutStyle,type:'text/css; charset=utf-8'},
 '/review-coach-search.css':{body:coachSearchCss,type:'text/css; charset=utf-8'},
 '/review-learning-followup.js':{body:followupScript ? patchSkillEnrichmentFollowup(followupScript) : followupScript,type:'application/javascript; charset=utf-8'},
 '/review-learning-followup.css':{body:followupStyle,type:'text/css; charset=utf-8'},
 '/review-journey-search.js':{body:journeyScript,type:'application/javascript; charset=utf-8'},
 '/review-journey-search.css':{body:journeyStyle,type:'text/css; charset=utf-8'},
 '/review-journey-experience.js':{body:experienceScript,type:'application/javascript; charset=utf-8'},
 '/review-journey-experience.css':{body:experienceStyle,type:'text/css; charset=utf-8'},
 '/report-assistant.js':{body:reportAssistantClient,type:'application/javascript; charset=utf-8'},
 '/report-assistant.css':{body:reportAssistantStyle,type:'text/css; charset=utf-8'},
 '/nafs-ui.css':{body:nafsUiStyle,type:'text/css; charset=utf-8'},
 '/app':{body:withLazyUnifiedShell(nafesAppV2Page,{header:{active:'/app',mode:'public',skipTarget:'#v2-stage',navLabel:'التنقل الرئيسي'},footer:true}),type:'text/html; charset=utf-8'},
 '/nafes-app-v2.css':{body:nafesAppV2Style,type:'text/css; charset=utf-8'},
 '/nafes-app-v2.js':{body:nafesAppV2Script,type:'application/javascript; charset=utf-8'},
 '/review-platform-polish.css':{body:platformPolishStyle,type:'text/css; charset=utf-8'},
 '/review-platform-polish.js':{body:platformPolishScript,type:'application/javascript; charset=utf-8'},
};
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Nafs-Review-Base':'public-81'};
const json=(value,status=200)=>Response.json(value,{status,headers});
const schoolPlanPolicy="default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const learningSourcesPolicy="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const defaultHtmlPolicy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'";
const pdfVendorPaths=new Set(['/vendor/nafes-pdf/pdf.js','/vendor/nafes-pdf/pdf.worker.js','/vendor/nafes-pdf/LICENSE.txt']);
const asset=(request,file,extra={},url=null,isPrivatePreview=true)=>{
 const isHtml=file.type.startsWith('text/html');
 const baseHeaders={...headers,...(file.type==='image/svg+xml'?{'Content-Security-Policy':"default-src 'none'; sandbox"}:{}),...extra,'Content-Type':file.type};
 if(!isPrivatePreview&&!isHtml&&url){
  const etag=weakEtag(file.body);
  baseHeaders['Cache-Control']=staticCachePolicy(url);
  baseHeaders['ETag']=etag;
  if(etagMatch(request,etag))return new Response(null,{status:304,headers:baseHeaders});
 }
 return new Response(request.method==='HEAD'?null:file.body,{headers:baseHeaders});
};
function availableQuestions(withdrawn){
 const hidden=new Set(withdrawn);
 if(!hidden.size)return hidden;
 for(const q of questions)if(withdrawn.has(q.baseQuestionId)||withdrawn.has(q.referenceQuestionId))hidden.add(q.id);
 return hidden;
}
function withdrawnCacheKey(hidden){
 return hidden.size?[...hidden].sort().join(','):'';
}
async function portfolioCatalogJson(env){
 const hidden=availableQuestions(await withdrawnQuestionIdsCached(env));
 const cacheKey='/portfolio-materials.json|'+withdrawnCacheKey(hidden);
 const hit=catalogCache.get(cacheKey);
 if(hit!==undefined)return hit;
 const serialized=textEncoder.encode(JSON.stringify(projectPortfolioBank(questions,hidden,buildSkillEnrichment,additionalCatalog.figures,{...practiceExtension.passages,...supplementalQuestions.passages})));
 setBoundedCatalog(cacheKey,serialized);
 return serialized;
}
async function portfolioCatalog(env){
 const hidden=availableQuestions(await withdrawnQuestionIdsCached(env));
 return projectPortfolioBank(questions,hidden,buildSkillEnrichment,additionalCatalog.figures,{...practiceExtension.passages,...supplementalQuestions.passages});
}
async function portfolioMockKey(env,scope){
 const selection=selectPortfolioMaterials(await portfolioCatalog(env),scope);
 const originals=new Map(questions.map(question=>[question.id,question.correct]));
 const supplements={'portfolio-g3-explicit-detail-1':2,'portfolio-g3-explicit-detail-2':0,'portfolio-g3-explicit-detail-3':3,'portfolio-g6-central-idea-1':1,'portfolio-g6-central-idea-2':3,'portfolio-g6-central-idea-3':0};
 return selection.paths.flatMap(path=>path.diagnostic.map(({item})=>{
  const index=originals.get(item.id)??supplements[item.id];
  if(!Number.isInteger(index)||index<0||index>=item.options.length)throw Error('portfolio_mock_key_unavailable');
  return {id:item.id,index};
 }));
}
async function staticJson(env,url,name){const r=await env.ASSETS.fetch(new Request(new URL(name,url),{method:'GET'}));if(!r.ok)throw Error('catalog_unavailable');return r.json();}
async function chosenIds(request){
 const reader=request.clone().body?.getReader();if(!reader)return[];let size=0,text='';const decoder=new TextDecoder();
 for(;;){const v=await reader.read();if(v.done)break;size+=v.value.byteLength;if(size>32768){await Promise.allSettled([reader.cancel(),request.body?.cancel()]);throw Object.assign(Error('request_too_large'),{status:413});}text+=decoder.decode(v.value,{stream:true});}
 let value;try{value=JSON.parse(text+decoder.decode());}catch{return[];}
 return Array.isArray(value?.questionIds)?value.questionIds.filter(v=>typeof v==='string'):[];
}
import {isPrivateBankAssetPath} from './wisaa/private-bank-assets.mjs';
import {routeOcrAsset} from './wisaa/ocr-asset-route.mjs';
export default {async scheduled(controller,env,ctx){
 const result=await runWisaaScheduledMaintenance(controller,env);
 console.log(JSON.stringify({event:'wisaa-maintenance',state:result.state,compactedCount:result.compactedCount,hasMore:result.hasMore===true}));
 return result;
},async fetch(request,env,ctx){
 const url=new URL(request.url),path=url.pathname;
 if(isPrivateBankAssetPath(path))return new Response(JSON.stringify({error:'not_found'}),{status:404,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
 const plexMatch=/^\/wisaa\/welcome\/plex-(400|600|700)\.woff2$/.exec(path);
 if(plexMatch&&['GET','HEAD'].includes(request.method)&&env?.ASSETS){
  const fontRes=await env.ASSETS.fetch(new Request(new URL(`/fonts/arabic-${plexMatch[1]}.woff2`,url),{method:request.method}));
  if(fontRes.ok){const fh=new Headers(fontRes.headers);fh.set('Content-Type','font/woff2');fh.set('Cache-Control',env.NAFS_REVIEW81_PRIVATE==='1'?'private, max-age=3600':'public, max-age=86400');fh.set('X-Content-Type-Options','nosniff');return new Response(request.method==='HEAD'?null:fontRes.body,{status:200,headers:fh});}
  await fontRes.body?.cancel?.();
 }
 const ocrAsset=await routeOcrAsset(request,env);if(ocrAsset)return ocrAsset;
 const isPrivatePreview=env.NAFS_REVIEW81_PRIVATE==='1';
 const adminPage=path==='/admin';
 const classroomPage=['/classroom','/classroom.html'].includes(path);
 const separateAdministration=env.CLASSROOM_ACTIVATION_ENABLED==='1';
 const cachedStaticResponse=(body,responseHeaders)=>{
  const h=new Headers(responseHeaders);
  h.delete('Content-Length');
  if(!isPrivatePreview){
   const etag=weakEtag(body);
   h.set('Cache-Control',staticCachePolicy(url));
   h.set('ETag',etag);
   if(etagMatch(request,etag))return new Response(null,{status:304,headers:h});
  }else{
   h.delete('ETag');
   h.set('Cache-Control','private, no-store');
  }
  return new Response(request.method==='HEAD'?null:body,{status:200,headers:h});
 };
 try{
  if(env.NAFS_REVIEW81_PRIVATE!=='1'&&env.CLASSROOM_ORIGIN&&url.origin===env.CLASSROOM_ORIGIN&&url.origin!=='https://upgrade-nafes.top'&&['/api/site-stats','/api/public-metrics','/api/presence','/api/platform-activity'].includes(path)){
   if(!['GET','HEAD','POST'].includes(request.method))return json({error:'method_not_allowed'},405);
   const previewBody=path==='/api/platform-activity'?{preview:true,readOnly:true,recorded:false,metrics:{}}:path==='/api/presence'?{ok:true,preview:true,readOnly:true,windowSeconds:300}:{preview:true,readOnly:true,recorded:false,cookieReady:false,visitors:0,users:0,registeredTeachers:0,preparedPdfs:0,completedRounds:0,activeNow:0,activeWindowSeconds:300,startedAt:null,updatedAt:Date.now()};
   return request.method==='HEAD'?new Response(null,{headers:{...headers,'Content-Type':'application/json'}}):json(previewBody);
  }
  if(adminPage){
   if(!separateAdministration)return json({error:'not_found'},404);
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   try{await requireActivationAdmin(request,env,ctx,previous);}
   catch(error){return activationAdminDenial(request,error);}
  }
  if(path==='/privacy'||path==='/privacy/'){
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   return new Response(null,{status:302,headers:{...headers,Location:'/classroom-privacy'}});
  }
  if(path.startsWith('/art/')){const art=artAsset(request,path,isPrivatePreview);if(art)return art;}
  if(isPortfolioStaticPath(path)){
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   const file=await env.ASSETS.fetch(new Request(url,{method:request.method}));
   const html=path==='/card-activity.html';
   const type=html?'text/html; charset=utf-8':path.endsWith('.js')?'application/javascript; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':path.endsWith('.json')?'application/json':path.endsWith('.ttf')?'font/ttf':path.endsWith('.webp')?'image/webp':'text/plain; charset=utf-8';
   if(!file.ok||(/text\/html/i.test(file.headers.get('Content-Type')||''))!==html){await file.body?.cancel();return json({error:'asset_unavailable'},404);}
   const h={...headers,'Content-Type':type,'X-Content-Type-Options':'nosniff',...(html?{'Content-Security-Policy':defaultHtmlPolicy,'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow, noarchive'}:{})};
   if(!isPrivatePreview&&!html){
    h['Cache-Control']=staticCachePolicy(url);
    const assetEtag=file.headers.get('ETag');
    if(assetEtag){
     h['ETag']=assetEtag;
     if(etagMatch(request,assetEtag)){await file.body?.cancel();return new Response(null,{status:304,headers:h});}
    }
   }
   return new Response(request.method==='HEAD'?null:file.body,{headers:h});
  }
  if(files[path]){
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   if(Object.hasOwn(REVIEW_STATIC_ASSETS,path)&&!files[path].body){
    const body=await readReviewStaticAsset(env,url,path);
    if(body===null)return json({error:'asset_unavailable'},404);
    return asset(request,{body,type:files[path].type},{},url,isPrivatePreview);
   }
   const extra=path==='/school-plan'
    ?{'Content-Security-Policy':schoolPlanPolicy,'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow, noarchive'}
    :path==='/learning-sources'
     ?{'Content-Security-Policy':learningSourcesPolicy,'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow, noarchive'}
     :path==='/subscribe'
      ?{'Content-Security-Policy':learningSourcesPolicy,'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow, noarchive'}
      :path==='/app'
       ?{'Content-Security-Policy':defaultHtmlPolicy,'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow, noarchive'}
       :{};
   return asset(request,files[path],extra,url,isPrivatePreview);
  }
  if(path.startsWith('/question-option-review/')){
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   const id=/^\/question-option-review\/([a-z0-9-]{1,150})\.json$/.exec(path)?.[1];
   if(!id||!Object.hasOwn(additionalReviews,id)||availableQuestions(await withdrawnQuestionIdsCached(env)).has(id))return json({error:'not_found'},404);
   if(request.method==='HEAD')return new Response(null,{headers:{...headers,'Content-Type':'application/json'}});
   return json({id,review:additionalReviews[id]});
  }
  if(pdfVendorPaths.has(path)){
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   const vendor=await env.ASSETS.fetch(request);
   const type=path.endsWith('.js')?'application/javascript; charset=utf-8':'text/plain; charset=utf-8';
   if(!vendor.ok||!/^(application\/javascript|text\/javascript|text\/plain|application\/octet-stream)(;|$)/i.test(vendor.headers.get('Content-Type')||'')){
    await vendor.body?.cancel();
    return json({error:'asset_unavailable'},404);
   }
   const h={...headers,'Content-Type':type};
   if(!isPrivatePreview){
    h['Cache-Control']=staticCachePolicy(url);
    const assetEtag=vendor.headers.get('ETag');
    if(assetEtag){
     h['ETag']=assetEtag;
     if(etagMatch(request,assetEtag)){await vendor.body?.cancel();return new Response(null,{status:304,headers:h});}
    }
   }
   return new Response(request.method==='HEAD'?null:vendor.body,{headers:h});
  }
  const lazyReviewAsset=async (p,fallback)=>fallback||(await readReviewStaticAsset(env,url,p))||'';
  const wisaa=await routeWisaa(request,env,ctx,{previous});if(wisaa)return wisaa;
  const plans=await routePlans(request,env,ctx,{previous,page:plansPage});if(plans)return plans;
  const school=await routeSchoolReadiness(request,env,ctx,{previous,filterClient:path==='/school-report-filters.js'?await lazyReviewAsset(path,schoolReportFiltersClient):schoolReportFiltersClient,schoolMatchedComparison,portfolioMockKey});if(school)return school;
  const intervention=await routeSchoolIntervention(request,env,ctx,{previous});if(intervention)return intervention;
  const family=await familyRoute(request,env,ctx,{previous,client:path==='/family.js'?await lazyReviewAsset(path,familyClient):familyClient});if(family)return family;
  const activation=await routeTeacherActivation(request,env,ctx,{previous,page:teacherActivationPage,client:path==='/activation.js'?await lazyReviewAsset(path,teacherActivationClient):teacherActivationClient,style:path==='/activation.css'?await lazyReviewAsset(path,teacherBankStyle):teacherBankStyle});if(activation)return activation;
  const teacherBank=await routeTeacherBank(request,env,ctx,{previous,page:teacherBankPage,client:path==='/teacher-bank.js'?await lazyReviewAsset(path,teacherBankClient):teacherBankClient,style:path==='/teacher-bank.css'?await lazyReviewAsset(path,teacherBankStyle):teacherBankStyle});if(teacherBank)return teacherBank;
  const reportAssistant=await routeReportAssistant(request,env,ctx,{previous});if(reportAssistant)return reportAssistant;
  const suggestions=await routeSuggestions(request,env,ctx,{previous,page:suggestionsPage,client:path==='/suggestions.js'?await lazyReviewAsset(path,suggestionsClient):suggestionsClient,style:path==='/suggestions.css'?await lazyReviewAsset(path,suggestionsStyle):suggestionsStyle});if(suggestions)return suggestions;
  const content=await contentRoute(request,env,ctx,{previous,questions,units});
  if(content){
   if(!['GET','HEAD'].includes(request.method)&&path.startsWith('/api/content-review')&&content.ok)invalidateCatalogCaches();
   return content;
  }
  const archive=await archiveRoute(request,env,ctx,{previous});if(archive)return archive;
  if(path==='/portfolio-materials.json'){
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   if(request.method==='HEAD')return new Response(null,{headers:{...headers,'Content-Type':'application/json'}});
   return new Response(await portfolioCatalogJson(env),{status:200,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  }
  if(path==='/journey-catalog.json'){
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   if(request.method==='HEAD')return new Response(null,{headers:{...headers,'Content-Type':'application/json'}});
   const hidden=availableQuestions(await withdrawnQuestionIdsCached(env));
   const cacheKey='/journey-catalog.json|'+withdrawnCacheKey(hidden);
   let serialized=catalogCache.get(cacheKey);
   if(serialized===undefined){
    const [content,index]=await Promise.all([staticJson(env,url,'/content.json'),previous.fetch(new Request(new URL('/easy-plan-resource-index.json',url)),env,ctx).then(async r=>{if(!r.ok)throw Error('catalog_unavailable');return r.json();})]);
    extendQuestionResponse('/easy-plan-resource-index.json',index);
    const meta=new Map((index.questions||[]).map(q=>[q.id,q])),projected=questions.filter(q=>!hidden.has(q.id)).map(q=>({id:q.id,skillId:meta.get(q.id)?.skillId||q.skillId,skill:q.skill,grade:q.grade,subject:q.subject,group:q.group,question:q.question,reassessment:q.reassessment===true,baseQuestionId:q.baseQuestionId,referenceQuestionId:q.referenceQuestionId}));
    const body={questions:projected,units:units.filter(u=>!u.questionIds?.length||u.questionIds.some(id=>!hidden.has(id))).map(u=>({id:u.id,title:u.title,grade:u.grade,subject:u.subject,modes:u.modes,questionIds:(u.questionIds||[]).filter(id=>!hidden.has(id))})),resources:(content.resources||[]).filter(r=>r.id!=='form-reference'),videos:index.videos||[],withdrawnQuestionIds:[...hidden]};
    serialized=textEncoder.encode(JSON.stringify(body));
    setBoundedCatalog(cacheKey,serialized);
   }
   return new Response(serialized,{status:200,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  }
  if(request.method==='POST'&&path==='/api/classroom/assignments'){
   const ids=await chosenIds(request);
   const known=new Map(questions.map(q=>[q.id,q]));
   await assertQuestionsAvailable(env,ids.flatMap(id=>[id,known.get(id)?.baseQuestionId,known.get(id)?.referenceQuestionId].filter(Boolean)));
  }
  const routedRequest=adminPage?new Request(new URL('/classroom',url),request):request;
  let response=await previous.fetch(routedRequest,env,ctx);
  if(request.method==='GET'&&path==='/api/classroom/auth/callback'&&response.status===303){
   const rawCk=request.headers.get('Cookie')||'';
   const retPart=rawCk.split(';').map(s=>s.trim()).filter(s=>s.startsWith('__Host-wisaa_return='));
   let rawNext='';try{rawNext=retPart.length===1?decodeURIComponent(retPart[0].slice(20)):'';}catch{}
   if(rawNext&&rawNext.startsWith('/wisaa')&&!rawNext.startsWith('//')&&!/[\u0000-\u001f\\\s]/.test(rawNext)&&!/^\/wisaa\/login(?:\/|$)/.test(rawNext)){
    const loc=response.headers.get('Location')||'';
    const h=new Headers(response.headers);
    const errMatch=/[?&](?:authError|error)=([a-z0-9_-]+)/i.exec(loc);
    h.set('Location',errMatch?`${url.origin}/wisaa/login?authError=${encodeURIComponent(errMatch[1])}&next=${encodeURIComponent(rawNext)}`:`${url.origin}${rawNext}`);
    h.append('Set-Cookie','__Host-wisaa_return=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
    response=new Response(null,{status:303,headers:h});
   }
  }
  if(request.method==='POST'&&path==='/api/classroom/logout'&&response.ok){
   const rawCk=request.headers.get('Cookie')||'';
   const readCk=n=>{const p=rawCk.split(';').map(s=>s.trim()).filter(s=>s.startsWith(n+'='));return p.length===1?p[0].slice(n.length+1):'';};
   const wl=readCk('__Host-wisaa_learner'),wlv=readCk('__Host-wisaa_live'),wg=readCk('__Host-wisaa_guardian');
   if(env?.DB&&(wl||wlv||wg)){
    const sha=async v=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))].map(b=>b.toString(16).padStart(2,'0')).join('');
    const rand=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');
    if(/^[a-f0-9]{64}$/.test(wl)){try{await env.DB.prepare('UPDATE wisaa_learners SET token_hash=? WHERE token_hash=?').bind(await sha('revoked|'+rand()),await sha(wl)).run();}catch{}}
    if(/^[a-f0-9]{64}$/.test(wlv)){try{await env.DB.prepare('UPDATE wisaa_live_participants SET token_hash=? WHERE token_hash=?').bind(await sha('revoked|'+rand()),await sha(wlv)).run();}catch{}}
    if(/^[a-f0-9]{64}$/.test(wg)){try{const nowTs=Date.now();await env.DB.prepare('UPDATE wisaa_family_links SET guardian_token_hash=NULL, revoked_at=COALESCE(revoked_at,?), updated_at=? WHERE guardian_token_hash=?').bind(nowTs,nowTs,await sha(wg)).run();}catch{}}
   }
   const h=new Headers(response.headers);
   h.append('Set-Cookie','__Host-wisaa_learner=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
   h.append('Set-Cookie','__Host-wisaa_live=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
   h.append('Set-Cookie','__Host-wisaa_guardian=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
   response=new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});
  }
  if(request.method==='POST'&&path==='/api/classroom/assignments'&&response.ok&&env.DB){
   try{
    const created=await response.clone().json();
    if(created?.id){
     const schoolAllowed=env.CLASSROOM_PLANS_ENABLED==='1'&&env.CLASSROOM_SCHOOL_ENABLED==='1';
     const sql=schoolAllowed
      ?"DELETE FROM nafs_school_assignments WHERE assignment_id=? AND (EXISTS(SELECT 1 FROM classroom_assignments ca WHERE ca.id=nafs_school_assignments.assignment_id AND ca.kind<>'test') OR NOT EXISTS(SELECT 1 FROM classroom_plans paid_plan WHERE paid_plan.scope_type='school' AND paid_plan.scope_id=nafs_school_assignments.school_id AND "+activePlanWhere('paid_plan')+"))"
      :"DELETE FROM nafs_school_assignments WHERE assignment_id=? AND EXISTS(SELECT 1 FROM classroom_assignments ca WHERE ca.id=nafs_school_assignments.assignment_id AND ca.kind<>'test')";
     await env.DB.prepare(sql).bind(created.id).run();
    }
   }catch{}
  }
  if(adminPage){
   response=new Response(response.body,response);
   response.headers.set('Cache-Control','private, no-store');
   response.headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
   response.headers.set('Referrer-Policy','same-origin');
  }
  if(request.method==='GET'&&response.ok&&['/app.js','/studio.js'].includes(path)){
   const original=await response.text();
   const code=memoPatch(path,original,src=>path==='/app.js'?patchLibraryClient(src):patchStudioLibrary(src));
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&['/classroom-smart.js','/easy-smart.js'].includes(path)){
   const code=memoPatch(path,await response.text(),patchSmartAssistantClient);
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&path==='/easy-learning.js'){
   const rawLearning=await response.text();
   const finalLearning=memoPatch(path,rawLearning,src=>{
    let code=src;
    const pause="if(action==='pause'){go('home');toast('حُفظت الجولة. يمكنك متابعتها من الرئيسية.');}";
    const replace=(before,after)=>{
     if(code.split(before).length!==2)throw Error('learning_boundary_changed');
     code=code.replace(before,()=>after);
    };
    replace('base.questions.length!==180','base.questions.length>180');
    replace('const newPractice=practice.questions.map','const newPractice=practice.questions.filter(q=>byId.has(q.referenceQuestionId)).map');
    replace('const extra=retest.questions.map','const extra=retest.questions.filter(q=>byId.has(q.baseQuestionId)).map');
    replace("q.origin==='platform-original'?'سؤال تدريبي أصلي للمنصة · ليس سؤالًا رسميًا':`من ملف الدعم المدرسي، صفحة ${ar(q.sourcePage)} · صياغة رقمية مراجعة`",
     '('+questionSourceLabel.toString()+')(q,ar)');
    replace('q.reviewedPdf!==false&&resources.some(r=>r.id===q.resource)?',
     'resources.some(r=>r.id===q.resource&&(q.reviewedPdf!==false||('+hasAdaptedReadingReference.toString()+')(q,r)))?');
    replace('if(new Set(questions.map(q=>q.id)).size!==questions.length','if(!questions.length||new Set(questions.map(q=>q.id)).size!==questions.length');
    const targetedPause="if(action==='pause'&&learn.active?.focus){const {grade,subject,focus}=learn.active;const hash='#improvement/'+grade+'/'+subject+'/'+focus.questionId;if(window.nafsUI?.navigate)window.nafsUI.navigate(hash,{refresh:true});else location.hash=hash;toast('حُفظت الجولة. يمكنك متابعتها من قسم التدريب.');return;}";
    replace(pause,targetedPause+pause);
    replace("$('#mobileMore').onclick=()=>openMenu($('#mobileMore'));","if($('#mobileMore'))$('#mobileMore').onclick=()=>openMenu($('#mobileMore'));");
    const learning=patchQuickTrialTransferLearning(patchConnectedLearningProvenance(patchReviewedTaskLearning(patchLearningAssistance(patchLearningProgression(code)))));
    return patchUntimedLearningAttempts(patchSectionedStudentPractice(patchTimedStudentPractice(patchReviewedDistractors(learning))))
     .replace('const feedback=locked&&!assessment;','const feedback=Boolean(locked&&!assessment);')
     .replace('function startTargeted(ids,options={}){','function startTargeted(ids,options={}){if(Array.isArray(ids))ids=[...new Set(ids)];')
     .replace('function sessionBanner(){return learn.active&&!learn.active.finished?`<div class="resume-banner"><span>${icon(\'test\')}لديك جولة محفوظة: ${grades[learn.active.grade]} · ${subjects[learn.active.subject]}</span><button class="text-button" data-do="resume">متابعة الجولة ${icon(\'arrow\')}</button></div>`:\'\';}','function sessionBanner(){return learn.active&&!learn.active.finished?`<div class="resume-banner"><span>${icon(\'test\')}لديك جولة محفوظة: ${grades[learn.active.grade]} · ${subjects[learn.active.subject]}</span><button class="text-button" data-do="resume">متابعة الجولة ${icon(\'arrow\')}</button><button class="text-button" data-do="discard">إغلاق الجولة</button></div>`:\'\';}')
     .replace('<button class="text-button" data-do="change-path">تغيير الصف أو المادة</button>','<button class="text-button" data-do="change-path">تغيير الصف أو المادة</button><button class="text-button" data-do="discard">إغلاق الجولة</button>');
   });
   return cachedStaticResponse(finalLearning,response.headers);
  }
  if(request.method==='GET'&&response.ok&&['/easy-activities-v3.js','/easy-improvement.js'].includes(path)){
   const original=await response.text();
   const code=memoPatch(path,original,src=>path==='/easy-improvement.js'?patchWeeklyLearningPlan(patchSkillPlanAssistance(patchSkillPlanActivity(src))):patchActivityWorksheets(patchConnectedActivityProvenance(patchSkillActivity(src))).replaceAll('الاختبار الشامل','الاختبار التدريبي'));
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&path==='/coach.js'){
   const code=memoPatch(path,await response.text(),s=>patchCoachSearch(patchConnectedCoachProvenance(s)));
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&path==='/easy-outcome.js'){
   const code=memoPatch(path,await response.text(),src=>patchQuickTrialTransferOutcome(patchOutcomeSkillActivity(src)));
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&path==='/easy-client.js'){
   const code=memoPatch(path,await response.text(),src=>patchQuickTrialTransferClient(patchVarietyClient(src)));
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&['/questions.json','/easy-practice-v2.json','/easy-supplemental-v2.json','/easy-generated-catalog.json','/easy-plan-resource-index.json','/reassessment.json'].includes(path)){
   const withdrawn=availableQuestions(await withdrawnQuestionIdsCached(env));
   const cacheKey=path+'|'+withdrawnCacheKey(withdrawn);
   let serialized=catalogCache.get(cacheKey);
   if(serialized!==undefined){
    await response.body?.cancel();
   }else{
    const value=extendQuestionResponse(path,await response.json());
    if(Array.isArray(value.questions))value.questions=value.questions.filter(q=>!withdrawn.has(q.id)&&!withdrawn.has(q.baseQuestionId)&&!withdrawn.has(q.referenceQuestionId));
    for(const key of ['activityUnits','units'])if(Array.isArray(value[key]))value[key]=value[key].filter(u=>!u.questionIds?.length||u.questionIds.some(id=>!withdrawn.has(id))).map(u=>({...u,...(u.questionIds?{questionIds:u.questionIds.filter(id=>!withdrawn.has(id))}:{}),...(u.matchIds?{matchIds:u.matchIds.filter(id=>!withdrawn.has(id))}:{})}));
    serialized=textEncoder.encode(JSON.stringify(value));
    setBoundedCatalog(cacheKey,serialized);
   }
   return new Response(serialized,{status:200,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  }
  if(request.method==='GET'&&response.ok&&path==='/easy-weekly-reports.js'){
   const code=memoPatch(path,await response.text(),patchWeeklyPlan);
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&path==='/easy-school.js'){
   const code=memoPatch(path,await response.text(),source=>{
    const anchor="status('');}catch(e){if(current!==revision)throw e;";
    if(source.split(anchor).length!==2)throw Error('school_reassessment_panel_boundary_changed');
    return source.replace(anchor,()=> "mountSchoolReassessments(document.getElementById('school-report'),api,qs,grades,subjects);"+anchor)+'\n'+schoolReassessmentPanel;
   });
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&(officialHeaderPaths.includes(path)||countWordingPaths.includes(path))&&!protectedPdfPaths.includes(path)){
   const code=memoPatch(path,await response.text(),raw=>{
    let out=patchCountWording(path,patchOfficialHeader(path,raw));
    if(path==='/classroom-report.js'||path==='/easy-report.js')out=patchReportSkillActions(out);
    return out;
   });
   return cachedStaticResponse(code,response.headers);
  }
  if(request.method==='GET'&&response.ok&&(protectedPdfPaths.includes(path)||path==='/classroom-remediation.js')){
   const cacheKey=path+(path==='/classroom.js'?'|act='+(env.CLASSROOM_ACTIVATION_ENABLED==='1'?'1':'0'):'');
   const code=await memoPatchAsync(cacheKey,await response.text(),async raw=>{
    let out=await patchProtectedPdfAsset(path,raw);
    if(path==='/classroom.js')out=patchClassroomTeacherJourney(patchClassroomProgression(out),{activation:env.CLASSROOM_ACTIVATION_ENABLED==='1'});
    if(path==='/easy-remediation.js'||path==='/classroom-remediation.js')out=patchRemediationDocuments(patchIndependentReassessmentClient(out));
    return patchCountWording(path,patchOfficialHeader(path,out));
   });
   const h=new Headers(response.headers);
   if(protectedPdfPaths.includes(path))h.set('X-Nafs-Protected-PDF','session-recheck-v1');
   return cachedStaticResponse(code,h);
  }
  if(request.method==='GET'&&response.ok&&(response.headers.get('content-type')||'').includes('text/html')&&!path.startsWith('/api/')&&!['/terms','/terms.html','/classroom-privacy','/classroom-privacy.html'].includes(path)){
   const learnerShell=path==='/'||path==='/index.html';
   const createTestPage=['/create-test','/create-test.html'].includes(path);
   const helpPage=['/easy-help','/easy-help.html','/help','/help.html'].includes(path);
   const schoolPage=['/easy-school','/easy-school.html'].includes(path);
   const reportsPage=['/easy-reports','/easy-reports.html'].includes(path);
   const workspacePage=adminPage||classroomPage;
   const guideScript='<script defer src="/review-journey-search.js?v=81r26"></script>';
   const experienceScript='<script defer src="/review-journey-experience.js?v=81r18"></script>';
   const polishScript='<script defer src="/review-platform-polish.js?v=12"></script>';
   const homeFontPreloads=[500,600,700].map(w=>'<link rel="preload" href="/fonts/arabic-'+w+'.woff2" as="font" type="font/woff2" crossorigin>').join('');
   const page=new HTMLRewriter().on('head',{element(e){
    if(learnerShell)e.prepend(homeFontPreloads+guideScript+experienceScript+polishScript,{html:true});
    else if(createTestPage)e.prepend('<link rel="preload" href="/fonts/arabic-400.woff2" as="font" type="font/woff2" crossorigin>'+homeFontPreloads,{html:true});
    let headAppend='<link rel="stylesheet" href="/review-journey-search.css?v=81r1">';
    if(learnerShell||createTestPage)headAppend+='<link rel="stylesheet" href="/review-learning-followup.css?v=81r1"><link rel="stylesheet" href="/review-journey-experience.css?v=81r19"><script defer src="/review-learning-followup.js?v=81r17"></script>'+(learnerShell?'':experienceScript);
    if(workspacePage)headAppend+='<link rel="stylesheet" href="/review-teacher.css?v=81r18"><script defer src="/review-teacher.js?v=81r1"></script>';
    if(learnerShell||createTestPage||classroomPage||helpPage)headAppend+='<link rel="stylesheet" href="/review-readable.css?v=81r16">';
    if(learnerShell||createTestPage||reportsPage||schoolPage)headAppend+='<link rel="stylesheet" href="/review-mobile-layout.css?v=81r12">';
    if(learnerShell)headAppend+='<link rel="stylesheet" href="/review-coach-search.css?v=81r12"><script defer src="/review-mobile-layout.js?v=81r12"></script>';
    if(workspacePage||learnerShell)headAppend+='<link rel="stylesheet" href="/review-teacher-workspace.css?v=81r20"><script defer src="/review-teacher-workspace.js?v=81r28"></script>';
    headAppend+='<link rel="stylesheet" href="/nafs-ui.css?v=12">';
    if(learnerShell)headAppend+='<link rel="stylesheet" href="/review-platform-polish.css?v=12">';
    if(!learnerShell)headAppend+=guideScript+polishScript;
    e.append(headAppend,{html:true});
   }});
   page.on('.footer-upgrade-logo img, .nafs-shell-upgrade-logo img',{element(e){
    e.setAttribute('loading','lazy');
    e.setAttribute('decoding','async');
    e.setAttribute('width','1790');
    e.setAttribute('height','878');
   }});
   page.on('script[src]',{element(e){
    const rawSrc=e.getAttribute('src').split('?')[0];
    const src=rawSrc==='classroom.js'?'/classroom.js':rawSrc;
    if(src==='/easy-weekly-reports.js'||src==='/easy-school.js')e.setAttribute('src',src+'?v=school-plan-3');
    else if(src==='/classroom.js')e.setAttribute('src',src+'?v=81r26');
    else if(src==='/classroom-report.js'||src==='/easy-report.js')e.setAttribute('src',src+'?v=81r17');
    else if(['/classroom-smart.js','/easy-smart.js'].includes(src))e.setAttribute('src',src+'?v=81r26');
    else if(['/app.js','app.js'].includes(src))e.setAttribute('src','/app.js?v=81r28');
    else if(['/studio.js','studio.js','/easy-activities-v3.js'].includes(src))e.setAttribute('src','/'+src.replace(/^\//,'')+'?v=81r27');
    else if(src==='/easy-learning.js')e.setAttribute('src',src+'?v=81r20');
    else if(['/easy-improvement.js','/easy-remediation.js','/easy-client.js','/easy-export.js'].includes(src))e.setAttribute('src',src+'?v=81r18');
    else if(['/easy-outcome.js','/coach.js','/classroom-export.js','/classroom-overview.js','/easy-overview-v3.js'].includes(src))e.setAttribute('src',src+'?v=81r16');
   }});
   if(workspacePage){
    const hasTeacherCookie=(request.headers.get('Cookie')||'').split(';').some(part=>/^__Host-nafs_teacher=[a-f0-9]{64}$/.test(part.trim()));
    const teacherHint=adminPage||(classroomPage&&(hasTeacherCookie||isPrivatePreview));
    const fonts=[400,500,600,700].map(weight=>'<link rel="preload" href="/fonts/arabic-'+weight+'.woff2" as="font" type="font/woff2" crossorigin>').join('');
    page.on('head',{element(e){
     e.prepend('<link rel="preload" href="/workspace-entry-layout.js" as="script">'+fonts,{html:true});
     e.append('<link rel="stylesheet" href="/workspace-entry-layout.css">',{html:true});
    }});
    page.on('body',{element(e){
     if(teacherHint)e.setAttribute('data-nu-teacher-ssr','1');
     e.prepend('<script src="/workspace-entry-layout.js"></script>',{html:true});
    }});
    page.on('#easy-teacher-start, a.skip',{element(e){e.remove();}});
    page.on('main#workspace',{element(e){e.before('<div class="nu-workbar nu-workbar-inline" id="nu-workbar"><div class="nu-location"><span class="nu-location-label">مساحة المعلم</span><strong class="nu-location-title">الاختبارات والمتابعة</strong></div><span class="nu-workbar-note">إعداد • مشاركة • متابعة</span></div>',{html:true});}});
   }
   if(adminPage){
    const adminTrailing='<a id="reportLinksNav" href="#report-links" hidden>روابط التقارير</a><a id="adminNav" href="/admin" hidden>لوحة الإدارة</a><button id="logout" type="button" class="nafs-shell-logout" hidden>تسجيل الخروج</button>';
    page.on('body',{element(e){e.setAttribute('data-admin-page','1');}});
    page.on('title',{element(e){e.setInnerContent('لوحة الإدارة · نافس');}});
    page.on('meta[name=referrer]',{element(e){e.setAttribute('content','same-origin');}});
    page.on('header.top',{element(e){e.replace(renderShellHeader({active:'/admin',mode:'admin',skipTarget:'#workspace',navLabel:'لوحة الإدارة',trailingHtml:adminTrailing}),{html:true});}});
    page.on('footer.page-footer',{element(e){e.replace(renderLazyShellFooter({flags:{school:false,teacherBank:false,family:false,activation:false},includePlatformCard:false}),{html:true});}});
    page.on('#workspace p',{element(e){e.setAttribute('data-initial-loading','');e.setInnerContent('جارٍ تحميل لوحة الإدارة…');}});
   }
   if(classroomPage&&env.CLASSROOM_PLANS_ENABLED==='1'){
    if(env.CLASSROOM_FAMILY_ENABLED==='1')page.on('head',{element(e){e.append('<script defer src="/family.js?v=2"></script>',{html:true});}});
   }
   if(classroomPage){
    const classroomFlags={
     school:env.CLASSROOM_PLANS_ENABLED==='1'&&env.CLASSROOM_SCHOOL_ENABLED==='1',
     family:env.CLASSROOM_PLANS_ENABLED==='1'&&env.CLASSROOM_FAMILY_ENABLED==='1',
     teacherBank:env.CLASSROOM_TEACHER_BANK_ENABLED==='1',
     activation:false,
    };
    const classroomTrailing='<a id="reportLinksNav" href="#report-links" hidden>روابط التقارير</a>'
     +'<a id="adminNav" href="'+(separateAdministration?'/admin':'#admin')+'" hidden>لوحة الإدارة</a>'
     +'<button id="logout" type="button" class="nafs-shell-logout" hidden>تسجيل الخروج</button>';
    page.on('head',{element(e){
     e.prepend('<script defer src="/report-assistant.js?v=2"></script>',{html:true});
     e.append('<link rel="stylesheet" href="/report-assistant.css?v=2">',{html:true});
    }});
    page.on('main#workspace > p[role="status"]',{element(e){e.setAttribute('data-initial-loading','');e.setInnerContent('جارٍ تحميل مساحة الصف…');}});
    page.on('header.top',{element(e){
     e.replace(renderShellHeader({
      active:'/classroom',
      mode:'teacher',
      flags:classroomFlags,
      skipTarget:'#workspace',
      navLabel:'لوحة المعلم',
      extraLinks:classroomFlags.family?[['/family','متابعة الأسرة']]:[],
      trailingHtml:classroomTrailing,
     }),{html:true});
    }});
    page.on('footer.page-footer',{element(e){
     e.replace(renderLazyShellFooter({flags:classroomFlags}),{html:true});
    }});
   }
   if(helpPage){
    page.on('head',{element(e){
     e.prepend('<link rel="preload" href="/fonts/arabic-400.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/arabic-700.woff2" as="font" type="font/woff2" crossorigin>',{html:true});
    }});
    page.on('main#main',{element(e){
     e.prepend('<nav id="nafsJourneyGuide" class="journey-page-guide" aria-label="موضعك والخطوة التالية"><div><span>أنت هنا</span><strong>دليل الاستخدام</strong><p>اختر المهمة التي تحتاجها، ثم عد لتطبيق الخطوات.</p></div><a href="/create-test" data-journey-guide-link="">معاينة اختبار <span aria-hidden="true">←</span></a></nav>',{html:true});
    }});
    page.on('.role-filter, .faq-search',{element(e){e.removeAttribute('hidden');}});
    page.on('img[src="/brand/nafs.svg"],img[src="brand/nafs.svg"]',{element(e){e.setAttribute('src','/brand/nafs-light.svg');}});
    page.on('header.easy-top,header.site-header',{element(e){e.replace(renderShellHeader({active:'/easy-help',mode:'public',skipTarget:'#main-content',navLabel:'التنقل الرئيسي'}),{html:true});}});
    page.on('footer.easy-footer,footer.site-footer',{element(e){e.replace(renderLazyShellFooter(),{html:true});}});
    page.on('#faq-print-pdf .faq-answer p:nth-of-type(2)',{element(e){
     e.setInnerContent('إذا تعذّرت المعاينة أو ظهر خطأ في تجهيز الملف، حدّث الصفحة ثم أعد فتح الورقة والمحاولة من متصفح حديث. وإذا استمر الخطأ، تواصل معنا مع ذكر هل ظهر أثناء المعاينة أو تجهيز الملف أو فتحه؛ فهذه خطوات مختلفة.');
    }});
   }
   if(['/easy-school','/easy-school.html'].includes(path)){
    page.on('a.school-skip',{element(e){e.remove();}});
    page.on('img[src="/brand/nafs.svg"],img[src="brand/nafs.svg"]',{element(e){e.setAttribute('src','/brand/nafs-light.svg');}});
    page.on('header.easy-top',{element(e){e.replace(renderShellHeader({active:'/easy-school',mode:'teacher',skipTarget:'#school-main',navLabel:'تنقل المدرسة'}),{html:true});}});
    page.on('footer.easy-footer',{element(e){e.replace(renderLazyShellFooter(),{html:true});}});
    page.on('main',{element(e){e.before('<div class="easy-main" style="padding-bottom:0"><p class="school-local-actions" style="margin:10px 0 6px"><a class="button primary" href="/school-readiness#school-portfolio">افتح ملف نافس المدرسي الكامل (١٤ قسمًا) ومؤشر الجاهزية</a> <a class="button" href="/school-plan#card-review">تحليل بطاقة نافس والخطة</a></p></div>',{html:true});}});
   }
   if(['/easy-reports','/easy-reports.html'].includes(path)){
    page.on('header.easy-top',{element(e){e.replace(renderShellHeader({active:'/easy-reports',mode:'teacher',skipTarget:'#report-app',navLabel:'تنقل التقارير'}),{html:true});}});
    page.on('footer.easy-footer',{element(e){e.replace(renderLazyShellFooter(),{html:true});}});
    page.on('#report-app',{element(e){
     e.after('<nav class="easy-main" aria-label="متابعة التقرير"><a href="/school-plan">خطّط لتدخل ومتابعة خلال أسبوعين</a> <a href="/school-readiness#school-portfolio">ملف نافس المدرسي (١٤ قسمًا)</a></nav>',{html:true});
    }});
   }
   if(separateAdministration&&(adminPage||classroomPage))page.on('#adminNav',{element(e){e.setAttribute('href','/admin');}});
   // The requested footer paragraph is removed at its source response, not
   // repeatedly hidden by a DOM observer. Legal/source links remain separate.
   page.on('footer .footer-bottom small',{element(e){e.remove();}});
   if(['/create-test','/create-test.html'].includes(path)){
    page.on('title',{element(e){e.setInnerContent('إعداد نموذج | نافس');}})
      .on('img[src="/brand/nafs.svg"],img[src="brand/nafs.svg"]',{element(e){e.setAttribute('src','/brand/nafs-light.svg');}})
      .on('header.easy-top',{element(e){e.replace(renderShellHeader({active:'/create-test',mode:'public',skipTarget:'#main-content',navLabel:'التنقل الرئيسي'}),{html:true});}})
      .on('footer.easy-footer',{element(e){e.replace('<p class="easy-small" style="text-align:center;margin:14px auto 0;max-width:760px">تُجهَّز أوراق الاختبار والطباعة في متصفحك دون حفظ نسخة على الخادم.</p>'+renderLazyShellFooter(),{html:true});}})
      .on('main h1',{element(e){e.setInnerContent('جهّز نموذجك');}});
   }
   if(path==='/'||path==='/index.html'){
    attachHomeRoleNavigation(page);
    page.on('#nafs-start-title',{element(e){e.setInnerContent('نافس للتدريب والاختبارات');}})
      .on('a[data-view="print"],#openPrintBtn,#printView,#queueResource,#printResource,#guideTeacher li:nth-child(4)',{element(e){e.remove();}})
      .on('#guideTeacher li:nth-child(2) p',{element(e){e.setInnerContent('صفِّ المكتبة حسب المهارة، ثم افتح المورد بالنسق الموحّد لتنزيله PDF أو احفظه في المفضلة.');}})
      .on('#settingsDialog > p.muted:first-of-type',{element(e){e.setInnerContent('تظهر هذه البيانات في أوراق المهارات.');}})
      .on('#nav .teacher-dropdown',{element(e){e.append('<a href="/wisaa">منصة وِساع الشاملة</a><a href="/create-test">إنشاء اختبار وأوراق A4</a><a href="/teacher-bank">بنك المعلم</a><a href="/school-plan#card-review">تحليل بطاقة نافس والخطة</a><a href="/school-readiness#school-portfolio">ملف نافس المدرسي (١٤ قسمًا)</a><a href="/family">متابعة الأسرة</a>',{html:true});}})
      .on('#nav a[href="/help"]',{element(e){e.remove();}})
      .on('#nav a[data-view="videos"]',{element(e){e.remove();}})
      .on('footer a[data-view="games"]',{element(e){e.before('<a href="#improvement" data-view="improvement">المهارات والدروس</a>',{html:true});e.setInnerContent('المختبرات والألعاب');}})
      .on('footer a[data-view="practice"]',{element(e){e.setInnerContent('محاكي الاختبار');}})
      .on('footer a[data-view="progress"]',{element(e){e.after('<a href="/create-test">إنشاء اختبار وأوراق A4</a><a href="/learning-sources">المصادر والنماذج الرسمية</a>',{html:true});}})
      .on('footer a[data-view="library"]',{element(e){e.setInnerContent('مكتبة المعلم والنماذج الموحّدة');e.after('<a href="/school-readiness#school-portfolio">ملف نافس المدرسي (١٤ قسمًا)</a><a href="/school-readiness">مؤشر جاهزية المدرسة</a><a href="/school-plan#card-review">تحليل بطاقة نافس والخطة</a><a href="/teacher-bank">بنك المعلم</a><a href="/family">متابعة الأسرة</a>',{html:true});}})
      .on('.footer-socials a[href^="https://wa.me/"]',{element(e){e.replace('<a href="mailto:upgrade.sa.academic@gmail.com" aria-label="التواصل عبر البريد الإلكتروني" title="التواصل والدعم"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><span>التواصل والدعم</span></a>',{html:true});}})
      .on('.footer-contact-alt',{element(e){e.remove();}})
      .on('#easy-home .nafs-mini-steps,#easy-home .nafs-free-note,#easy-home .nafs-services-heading,#easy-home .nafs-services,#easy-home .nafs-form-heading p',{element(e){e.remove();}})
      .on('#easy-home .nafs-form-note',{element(e){e.setInnerContent('تظهر المعاينة أولًا. رابط الطلاب يُنشأ من أدوات المعلم.');}})
      .on('#nav a[data-view="games"]',{element(e){e.before('<a href="#improvement" data-view="improvement"><svg><use href="#i-target"/></svg>المهارات والدروس</a>',{html:true});e.setInnerContent('<svg><use href="#i-game"/></svg>المختبرات والألعاب',{html:true});}})
      .on('#nav a[data-view="practice"]',{element(e){e.setInnerContent('<svg><use href="#i-test"/></svg>محاكي الاختبار',{html:true});}})
      .on('#nav a[data-view="coach"]',{element(e){e.setInnerContent('<svg><use href="#i-spark"/></svg>المساعد الذكي',{html:true});}})
      .on('.mobile-dock [data-mobile-view="games"]',{element(e){e.replace('<a href="#improvement" data-mobile-view="improvement" aria-label="المهارات والتدريب"><svg aria-hidden="true"><use href="#i-target"></use></svg>التدريب</a>',{html:true});}})
      .on('.mobile-dock [data-mobile-view="practice"]',{element(e){e.setAttribute('aria-label','محاكي الاختبار');e.setInnerContent('<svg aria-hidden="true"><use href="#i-test"></use></svg>الاختبار',{html:true});}})
      .on('.mobile-dock #mobileMore',{element(e){e.replace('<a href="/classroom" aria-label="أدوات المعلم والمدرسة"><svg aria-hidden="true"><use href="#i-book"></use></svg>المعلم</a>',{html:true});}});
   }
   response=page.transform(response);
   const h=new Headers(response.headers);h.delete('Content-Length');h.delete('ETag');for(const[k,v]of Object.entries(headers))h.set(k,v);
   if(!h.has('Content-Security-Policy'))h.set('Content-Security-Policy',defaultHtmlPolicy);
   if(!h.has('X-Frame-Options'))h.set('X-Frame-Options','DENY');
   if(adminPage)h.set('Referrer-Policy','same-origin');
   return new Response(response.body,{status:response.status,headers:h});
  }
  if(request.method==='GET'&&response.ok&&(response.headers.get('content-type')||'').includes('text/html')&&['/terms','/terms.html','/classroom-privacy','/classroom-privacy.html'].includes(path)){
   const legalActive=path.startsWith('/terms')?'/terms':'/classroom-privacy';
   const legalPage=new HTMLRewriter()
    .on('head',{element(e){e.append('<link rel="stylesheet" href="/nafs-ui.css?v=12"><script defer src="/review-platform-polish.js?v=12"></script>',{html:true});}})
    .on('a.skip',{element(e){e.remove();}})
    .on('header.top.policy-header',{element(e){e.replace(renderShellHeader({active:legalActive,mode:'public',skipTarget:'#policy',navLabel:'التنقل الرئيسي'}),{html:true});}})
    .on('body',{element(e){e.append(renderLazyShellFooter(),{html:true});}});
   response=legalPage.transform(response);
   const h=new Headers(response.headers);h.delete('Content-Length');h.delete('ETag');for(const[k,v]of Object.entries(headers))h.set(k,v);
   if(!h.has('Content-Security-Policy'))h.set('Content-Security-Policy',defaultHtmlPolicy);
   if(!h.has('X-Frame-Options'))h.set('X-Frame-Options','DENY');
   return new Response(response.body,{status:response.status,headers:h});
  }
  if(response.status===404&&['GET','HEAD'].includes(request.method)&&!path.startsWith('/api/')&&!path.startsWith('/__')&&!/\.[a-z0-9]{1,8}$/i.test(path)&&(request.headers.get('accept')||'').includes('text/html')){
   await response.body?.cancel();
   const notFoundHtml=withLazyUnifiedShell("<!doctype html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"robots\" content=\"noindex,nofollow,noarchive\"><title>الصفحة غير موجودة · نافس</title><link rel=\"stylesheet\" href=\"/nafs-ui.css?v=12\"><script defer src=\"/review-platform-polish.js?v=12\"></script></head><body><main id=\"main-content\" class=\"nafs-not-found\" tabindex=\"-1\"><section class=\"nafs-not-found-card\"><span class=\"nafs-not-found-code\">٤٠٤</span><h1>الصفحة المطلوبة غير موجودة</h1><p>قد يكون الرابط غير مكتمل أو تغيّر مساره. يمكنك العودة إلى الرئيسية أو اختيار الأداة التي تحتاجها مباشرة.</p><div class=\"nafs-not-found-actions\"><a class=\"nafs-nf-primary\" href=\"/\">العودة إلى الرئيسية</a><a href=\"/#improvement\">المهارات والدروس</a><a href=\"/create-test\">إنشاء اختبار A4</a><a href=\"/classroom\">لوحة المعلم</a></div></section></main></body></html>",{header:{active:'',mode:'public',skipTarget:'#main-content',navLabel:'التنقل الرئيسي'},footer:true});
   return new Response(request.method==='HEAD'?null:notFoundHtml,{status:404,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':defaultHtmlPolicy,'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow, noarchive'}});
  }
  const contentType=response.headers.get('content-type')||'';
  if(path.endsWith('/wisaa-archive-data.js')){
   const h=new Headers(response.headers);
   h.set('Cache-Control','private, no-store, max-age=0');
   h.delete('ETag');
   return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});
  }
  const isStaticAsset=/^(?:text\/css|application\/javascript|text\/javascript|font\/|image\/)/i.test(contentType);
  const isStaticJson=/^application\/json\b/i.test(contentType)&&(url.searchParams.has('v')||path==='/learning-sources.json');
  if(!isPrivatePreview&&request.method==='GET'&&response.ok&&!path.startsWith('/api/')&&!path.startsWith('/__')&&(isStaticAsset||isStaticJson)){
   const h=new Headers(response.headers);
   h.set('Cache-Control',staticCachePolicy(url));
   return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});
  }
  return response;
 }catch(error){
  const allowed=['content_withdrawn','question_withdrawn','request_too_large','catalog_unavailable'];
  const code=allowed.includes(error?.code||error?.message)?(error.code||error.message):'review_service_unavailable';
  console.error(JSON.stringify({event:'public81-review-error',path,code}));return json({error:code,message:'تعذّر إكمال الطلب. أعد المحاولة، وتبقى نتائجك المحفوظة كما هي.'},Number.isInteger(error?.status)?error.status:503);
 }
}};
