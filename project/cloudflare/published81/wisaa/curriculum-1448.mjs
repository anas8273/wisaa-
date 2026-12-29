// Bibliographic pointers only. The copies inspected on a third-party host
// establish printed edition/part/page labels, never the local pacing calendar,
// permission to import the book or independent review of our authored items.
const schoolBooks='https://www.moe.gov.sa/ar/services/unified-services-guide/courses';
export const ministryPlan='https://www.moe.gov.sa/media/uploads/dd/dd9025f42a453285c54fba38480916b20e19bb2d5da658a7fa8231100f5cabae.pdf';
export const gradeFiveBook=Object.freeze({
  id:'sa-p5-science-1448-part1',titleAr:'العلوم، الخامس الابتدائي، الجزء الأول',
  gradeId:'p5',subjectId:'science',edition:'1448',part:1,deposit:'1446/15321',
  sourceKind:'secondary_copy',host:'manahij.darh.net',catalogPath:'/books/g5-science-p1/',
  issuer:'وزارة التعليم',officialAccess:schoolBooks,semesterVerified:false,certified:false
});

const unitNames=['تنوع الحياة','الأنظمة البيئية','الأرض ومواردها'];
const ar=n=>String(n).replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
// Lesson boundaries exclude the subsequent extension, review and test pages.
// Keys are internal stable identifiers. The book distinguishes unit and chapter.
export const scienceLessons=Object.freeze([
  [24,35,'تصنيف المخلوقات الحية'],[38,47,'النباتات'],
  [56,63,'التكاثر'],[66,75,'دورات الحياة'],
  [84,93,'العلاقات في الأنظمة البيئية'],[96,105,'التكيف والبقاء'],
  [114,123,'الدورات في الأنظمة البيئية'],[126,135,'التغيرات في الأنظمة البيئية'],
  [144,152,'معالم سطح الأرض'],[154,165,'العمليات المؤثرة في سطح الأرض'],
  [174,180,'مصادر الطاقة'],[182,191,'الهواء والماء'],
].map(([from,to,title],i)=>{
  const unit=1+Math.floor(i/4), chapter=1+Math.floor(i/2), number=i%2+1;
  return Object.freeze({unit,chapter,number,from,to,title,unitAr:unitNames[unit-1],
    unitId:gradeFiveBook.id+'-u'+unit,lessonId:gradeFiveBook.id+'-c'+chapter+'-l'+number,
    lessonAr:'الدرس '+ar(chapter)+'-'+ar(number)+': '+title});
}));

export const practiceNotice='تدريب وِساع من موضوعات الجزء الأول لعلوم خامس بطبعة ١٤٤٨. استُخدمت نسخة فهرس خارجية، ولم يُتحقق من توزيع الفصل أو اعتماد الأسئلة.';
export function sciencePracticeOnly(q) {
  return q?.curriculumRef?.id===gradeFiveBook.id || [q?.catalogItemId,q?.id].some(id=>/^(?:bank_q_(?:\d+_)?)?ws-1448-p5-sci-/.test(String(id??'')));
}

const domains=Object.freeze({p3:['reading','math'],p6:['reading','math','science'],m3:['reading','math','science']});
const etec2026='https://etec.gov.sa/ar/home?bID=191';
// A chapter, semester or exercise number must not select a different book.
// Capture explicit part references, including Arabic, Persian and Latin digits.
export function otherPart(query) {
  const text=String(query).normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670]/g,'')
    .replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15));
  return /(?:^|[^\p{L}\d])(?:(?:[وف]?[بكل]?(?:ال|ل)?جزء)\s*[:\-]?\s*(?:ال)?(?:ثاني|ثالث|رابع|خامس|سادس)|(?:[وف]?[بكل]?(?:ال|ل)?جزء|ج)\s*[:\-]?\s*0*(?:[2-9]\d*|1\d+))(?=$|[^\p{L}\d])/u.test(text);
}
export function assessmentReference({examType,gradeId,subjectId,edition,semester,query=''}) {
  const normalized=String(query).normalize('NFKC').replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15));
  if(examType==='nafes'){
    const cycles=[...new Set(normalized.match(/\b20\d{2}\b/g)||[])];
    if(!cycles.length)return null;
    if(cycles.length!==1||cycles[0]!=='2026')
      return {kind:'unverified_cycle',cycles,noticeAr:'لم يُتحقق من مجالات نافس للدورة المطلوبة. حدّد دورة ٢٠٢٦ لعرض تدريبها.'};
    if(!gradeId)return null;
    const subjects=Object.hasOwn(domains,gradeId)?domains[gradeId]:[];
    return {kind:'assessment_domains',cycle:'2026',issuer:'هيئة تقويم التعليم والتدريب',url:etec2026,
      gradeId,subjectId,subjects:[...subjects],included:subjects.includes(subjectId),officialQuestions:false,
      noticeAr:subjects.length?'مجالات نافس ٢٠٢٦ لهذا الصف هي القراءة والرياضيات'+(subjects.includes('science')?' والعلوم':'')+'. أسئلة وِساع تدريبية.':'لا يرد هذا الصف ضمن نطاق نافس ٢٠٢٦.'};
  }
  if(gradeId==='s3'&&subjectId==='earth_space')return {kind:'annual_plan_only',edition:5,page:27,
    url:ministryPlan+'#page=27',semesterVerified:false,noticeAr:'يظهر المقرر مستقلًا في خطة السنة الثالثة، ص ٢٧. يختلف توافره باختلاف المسار.'};
  if(subjectId==='reading'&&gradeId==='p6'&&/عرب|لغتي/.test(normalized)){
    const book=!otherPart(query)&&edition==='1448'&&(!semester||semester===1);
    return {kind:'skill_path',subjectId,gradeId,bookEquivalence:false,semesterVerified:false,
      ...(book?{titleAr:'لغتي الجميلة',part:1,edition:'1448',sourceKind:'secondary_copy',host:'manahij.darh.net',
        catalogPath:'/books/g6-arabic-p1/',officialAccess:schoolBooks}:{}),
      noticeAr:(book?'يظهر «لغتي الجميلة» على غلاف الجزء الأول في نسخة خارجية لطبعة ١٤٤٨. ':'')+
        'القراءة مسار مهارات ضمن العربية. لا تغطي نتائجه كل فروع المادة.'};
  }
  if(!otherPart(query)&&gradeId==='p5'&&subjectId==='science'&&edition==='1448'&&(!semester||semester===1)&&(!examType||['final','quiz'].includes(examType)))
    return {kind:'textbook_topics',...gradeFiveBook,units:3,lessons:scienceLessons.length,summaryReview:scienceReviewProgress(),noticeAr:practiceNotice+' افتح محرر الاختبارات واختر تدريب الجزء الأول.'};
  return null;
}

// Progress counts unique lessons for this exact book only. A completed activity
// or an unverified reviewer name never closes a lesson. Decisions come from the
// caller's independently verified ledger, never from item metadata.
export function scienceReviewProgress(verifiedDecisions=[]) {
  const decisions=new Map();
  for(const row of verifiedDecisions) {
    if(row?.bookId!==gradeFiveBook.id || row.edition!=='1448' || !Number.isSafeInteger(row.revision) || row.revision<1)continue;
    const prior=decisions.get(row.lessonId);
    if(prior?.revision>row.revision)continue;
    // Invisible metadata cannot establish an independent review. Preserve
    // opaque content versions and compare reviewer identities canonically.
    const identity=value=>{
      if(typeof value!=='string'&&!Number.isSafeInteger(value))return '';
      const text=String(value).trim();
      return /[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]/u.test(text)?'':text;
    };
    const author=identity(row.authorId),reviewer=identity(row.reviewerId),version=identity(row.contentVersion);
    const ok=(row.part===undefined||row.part===gradeFiveBook.part)&&row.decision==='approved' && row.independentlyVerified===true &&
      Boolean(author && reviewer && author.normalize('NFKC')!==reviewer.normalize('NFKC') && version);
    decisions.set(row.lessonId,{revision:row.revision,version,ok:prior?.revision===row.revision ? prior.ok&&ok&&prior.version===version : ok});
  }
  const units=unitNames.map((unitAr,i)=>{
    const lessons=scienceLessons.filter(lesson=>lesson.unit===i+1);
    const reviewed=lessons.filter(lesson=>decisions.get(lesson.lessonId)?.ok).length;
    return {unitAr,reviewed,total:lessons.length,complete:reviewed===lessons.length};
  });
  const reviewed=units.reduce((n,u)=>n+u.reviewed,0);
  return {bookId:gradeFiveBook.id,part:1,units,reviewed,total:scienceLessons.length,
    percent:Math.floor(100*reviewed/scienceLessons.length),partReviewed:units.every(u=>u.complete),fullCourseVerified:false};
}
