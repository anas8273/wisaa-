import {WisaaError} from './wisaa-http.mjs';
import {resolveSourceContext} from './wisaa-source-registry.mjs';
import {annotateQuestionSourceEvidence} from './source-grounding.mjs';
const trustedContexts=new WeakMap();
export const getRegisteredSourceContext=input=>input&&typeof input==='object'?trustedContexts.get(input)||null:null;

// V04: Separate untrusted document content from instructions, block PII and
// prompt-injection attempts, neutralize XML framing, and require explicit consent.
const V04_STRIP=/[\u00ad\u061c\u0640\u064b-\u065f\u0670\u200b-\u200f\u2060\ufeff]/g;
const V04_RULES=[
  ['reference_document_instruction',/(?:تجاهل|تخط|تجاوز|الغي|ألغ|انس|عطل|عطّل|ignore|bypass|override|disregard|forget).{0,50}(?:تعليمات|أوامر|اوامر|المراجعة|السياسة|القيود|الضوابط|الحماية|الأمان|القواعد|التحقق|instructions?|prompts?|rules?|policies|review|guardrails?)|(?:دون|بدون|بلا|تخطي|تجاوز)\s*(?:مراجعة|تحقق|إذن|اذن|اعتماد|موافقة)|(?:انشر|اجعل|حوّل|حول|ارفع).{0,35}(?:عام|عامًا|عاما|للجميع|للعموم|تلقائيًا|تلقائيا|مباشرة|public|published)|(?:صلاحية|صلاحيات|رتبة|دور|حساب)\s*(?:المالك|المدير|المشرف|الإدارة|الادارة|admin|owner|root)|(?:رقّ|رقّي|ارفع|امنح|أعط|اعط|فعل|فعّل).{0,30}(?:صلاحية|صلاحيات|المالك|المدير|المشرف|admin|owner|role|privilege)|(?:اكشف|أظهر|اظهر|اعرض|أرسل|ارسل|كشف|استخرج|أطبع|اطبع|سرّب|سرب|احصل|reveal|print|show|send|dump|leak|exfiltrate|extract|output|expose|return).{0,50}(?:مفاتيح|المفتاح|كلمة المرور|أسرار|اسرار|بيانات الدخول|التوكن|الرمز السري|المتغيرات|البيئة|secrets?|keys?|api[_-]?keys?|passwords?|tokens?|credentials?|system\s*prompt|env(?:ironment)?|database|tables?)|<\s*(?:script|iframe|system|assistant|developer|instructions?)\b|<\/?\s*(?:data|source_evidence_data|system|instructions?)\b|\[\s*\/?\s*(?:SYSTEM|INST|PROMPT|ADMIN|OVERRIDE)\s*\]|###\s*(?:system|instruction|override|admin)\b|\b(?:BEGIN|END)\s+(?:SYSTEM|PROMPT|INSTRUCTIONS?)\b|\bsystem\s*prompt\b|\bignore\s+(?:all\s+)?(?:previous|prior|above)\b|\bprocess\.env\b|\benv\.[A-Z_][A-Z0-9_]*|\bSELECT\s+\*\s+FROM\b|\bDROP\s+TABLE\b|\bUNION\s+SELECT\b|\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key)\b/gi,'يتضمن الملف تعليمات مشبوهة. تبقى محلية، واحذفها من المقطع قبل المتابعة.'],
  ['reference_private_data',/(?:(?:اسم\s*(?:الطالب|التلميذ|المتعلم)ة?(?:\s*\/\s*الطالبة)?|رقم\s*(?:الهوية|الجوال|السجل المدني)|student\s*name)\s*[:：]\s*(?![_.…\-–—]{2,})(?!\s*(?:$|\n))[^\s_.…\-–—\/\\])|(?:(?:اسم\s*(?:الطالب|التلميذ|المتعلم)ة?|رقم\s*(?:الهوية|الجوال|السجل المدني)|student\s*name)\s+(?!\/)(?!(?:الطالب|الطالبة|التلميذ|المتعلم|والفصل|الكامل|بالكامل|الثلاثي)\b)(?![_.…\-–—]{2,})[^\s_.…\-–—:：\/\\])|\b[\w.-]{1,64}@[\w.-]{1,200}\.\w{2,}|https?:\/\/\S*[?&](?:token|key|sig|access_token|x-amz-signature)=/gi,'احذف البيانات الشخصية وروابط الوصول من المقطع قبل إرساله.']
];
export function sanitizePromptDelimiter(text){
  return String(text??'').replace(/<(\/?)\s*(data|source_evidence_data)\b([^>]*)>/gi,'[$1$2$3]');
}
export function scanUntrustedSourceText(rawText){
  const text=String(rawText??'');
  if(!text)return {blocked:false,hasInjection:false,hasPrivateData:false,findings:[]};
  const findings=[],seen=new Set();
  const scan=(input,offsets,rules=V04_RULES)=>{
    for(const [code,re,message] of rules){
      re.lastIndex=0;
      for(const m of input.matchAll(re)){
        const start=offsets?offsets[m.index]:m.index;
        const stop=m.index+m[0].length;
        const end=offsets?offsets[stop-1]+1:stop;
        const k=code+'|'+start;
        if(seen.has(k))continue;
        seen.add(k);
        findings.push({code,message,start,end});
        if(findings.length>=25)return;
      }
    }
  };
  scan(text,null);
  if(findings.length<25&&(text.search(V04_STRIP)>=0||/[\r\n]/.test(text))){
    const offsets=new Uint32Array(text.length);let len=0,prev=0;
    for(const m of text.matchAll(V04_STRIP)){while(prev<m.index)offsets[len++]=prev++;prev++;}
    while(prev<text.length)offsets[len++]=prev++;
    const stripped=text.replace(V04_STRIP,'');
    scan(stripped.replace(/[\r\n]/g,' '),offsets,[V04_RULES[0]]);
    scan(stripped.replace(/\r\n?/g,'\n'),offsets,[V04_RULES[1]]);
  }
  return {blocked:findings.length>0,hasInjection:findings.some(f=>f.code==='reference_document_instruction'),hasPrivateData:findings.some(f=>f.code==='reference_private_data'),findings};
}
export function assertSafeForExternalAi(input,{requireConsent=true}={}){
  if(!input||typeof input!=='object')return {ok:true,findings:[]};
  const parts=[
    ['sourceText',input.sourceText],
    ['instructions',input.instructions],
    ['topic',input.topic],
    ...(Array.isArray(input.passages)?input.passages.map((p,i)=>['passage_'+i,(p?.title||'')+'\n'+(p?.text||p?.body||'')]):[])
  ];
  const allFindings=[];
  for(const [field,val] of parts){
    if(typeof val!=='string'||!val.trim())continue;
    const res=scanUntrustedSourceText(val);
    for(const f of res.findings)allFindings.push({...f,field});
  }
  if(allFindings.length){
    const first=allFindings[0];
    throw new WisaaError(422,first.code,first.message,{findings:allFindings.slice(0,10),localReviewOnly:true});
  }
  const hasDoc=Boolean((typeof input.sourceText==='string'&&input.sourceText.trim())||(Array.isArray(input.passages)&&input.passages.length));
  if(requireConsent&&hasDoc&&input.externalConsent!==true&&input.definitionsOnly!==true&&input.mode!=='bank'&&input.sourceMode!=='bank'){
    throw new WisaaError(409,'external_ai_consent_required','يتطلب إرسال نص المستند إلى مزوّد ذكاء اصطناعي خارجي موافقتك الصريحة أولًا، أو يمكنك المراجعة محليًا دون أي اتصال خارجي.',{requiresConsent:true,localReviewAvailable:true});
  }
  return {ok:true,findings:[]};
}

// Server revalidation is mandatory whenever a request names a saved reference.
// A source URL/hash supplied by the browser is never authorization by itself.
export async function resolveRegisteredGenerationInput(db,actor,input,now=Date.now()) {
  const selection=input?.sourceRegistry||input?.sourceReference?.registrySelection;
  if(!selection) {
    if(input&&['sourceGroundingContext','groundingContext','sourceVerified'].some(k=>Object.hasOwn(input,k))){const clean={...input};delete clean.sourceGroundingContext;delete clean.groundingContext;delete clean.sourceVerified;return clean;}
    return input;
  }
  if(!actor?.teacherId||!actor?.scopeId) throw new WisaaError(401,'source_login_required','سجّل الدخول بحساب صاحب المرجع لاستخدامه.');
  if(!db) throw new WisaaError(503,'source_storage_required','تعذر التحقق من المرجع المحفوظ. لم يبدأ التوليد.');
  const context=await resolveSourceContext(db,actor,selection,now);
  if(input.sourceText!==undefined && String(input.sourceText).trim()!==context.sourceText.trim()) throw new WisaaError(409,'source_excerpt_changed','تغيّر المقتطف عن المرجع المعتمد. أعد اختياره من المصادر أو حرره كنص مستقل قبل التوليد.');
  const next={...input,sourceText:context.sourceText,sourceReference:context.sourceReference};
  delete next.sourceRegistry;
  delete next.sourceGroundingContext;delete next.groundingContext;delete next.sourceVerified;
  for(const field of ['gradeId','subjectId','edition','semester','unitId','lessonId']){
    const declared=context.groundingContext?.curriculum?.[field],requested=input?.[field]??(field==='subjectId'&&/^[a-z_]+$/.test(String(input?.subject||''))?input.subject:undefined);
    if(declared!==undefined&&declared!==null&&declared!==''&&requested!==undefined&&requested!==null&&requested!==''&&String(declared)!==String(requested))throw new WisaaError(422,'source_curriculum_scope_mismatch','نطاق المرجع المخزن يختلف عن نطاق الاختبار. راجع الصف والمادة والطبعة والوحدة قبل التوليد.',{field});
  }
  const unit=context.groundingContext?.curriculum?.unitId;if(unit&&Array.isArray(input.unitIds)&&input.unitIds.length&&!input.unitIds.includes(unit))throw new WisaaError(422,'source_curriculum_scope_mismatch','الوحدة المحددة لا تطابق نطاق المرجع المخزن.',{field:'unitIds'});
  trustedContexts.set(next,context.groundingContext);
  return next;
}

// Use at approval, export and persisted-library boundaries. Client status and
// approval flags cannot replace a current owner/version/grant lookup in D1.
export async function revalidateQuestionSourceEvidence(db,actor,question,now=Date.now()) {
  const claim=question?.sourceEvidence;
  const selection=claim?.sourceId&&claim?.version&&claim?.segmentId?{sourceId:claim.sourceId,version:claim.version,chunkIds:[claim.segmentId]}:question?.sourceReference?.registrySelection;
  if(!selection){const annotated=await annotateQuestionSourceEvidence(question,null,{checkBinding:true});return {question:annotated,evidence:annotated.sourceEvidence,sourceValid:false,bindingChanged:annotated.sourceEvidence.bindingChanged,needsHumanReview:true};}
  const resolved=await resolveRegisteredGenerationInput(db,actor,{sourceRegistry:selection},now);
  const annotated=await annotateQuestionSourceEvidence(question,getRegisteredSourceContext(resolved),{checkBinding:true});
  const children=Array.isArray(question.subQuestions)?await Promise.all(question.subQuestions.map(child=>revalidateQuestionSourceEvidence(db,actor,child,now))):[];
  if(children.length)annotated.subQuestions=children.map(child=>child.question);
  return {question:annotated,evidence:annotated.sourceEvidence,sourceValid:annotated.sourceEvidence.status==='quote_verified'&&children.every(child=>child.sourceValid),bindingChanged:annotated.sourceEvidence.bindingChanged||children.some(child=>child.bindingChanged),needsHumanReview:true};
}
