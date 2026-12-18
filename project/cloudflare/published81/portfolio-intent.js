  const normalize = value => String(value || '').normalize('NFKC').replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[–‑]/g,'-').trim();
  const gradeTerms={g3:/الثالث (?:ال)?ابتدائي|ثالث (?:ال)?ابتدائي|ابتدائي ثالث|g3/i,g6:/السادس|سادس|g6/i,g9:/الثالث (?:ال)?متوسط|ثالث (?:ال)?متوسط|التاسع|تاسع|g9/i};
  const subjectTerms={reading:/قراء|قراي|قرائي|لغتي/,math:/رياضيات|رياضيه|حساب/,science:/علوم|علمي/};
  const sectionTerms={worksheets:/اوراق (?:ال)?عمل|ورقه (?:ال)?عمل/,mock:/محاكا|محاكي|نموذج تدريبي|اختبار تدريبي/,answer:/ورقه (?:ال)?اجابه/,remediation:/علاجي|علاج/,enrichment:/اثرائي|اثراء/,preparation:/تهيئه/,procedure:/اجرائي|فصلي/,evidence:/شواهد/,guides:/ارشادات|ادله/,skills:/قائمه المهارات|المهارات المستهدفه/};
  const capture=(terms,value)=>Object.keys(terms).filter(key=>terms[key].test(value));
  const ordinals=['','اول','ثاني','ثالث','رابع','خامس','سادس','سابع','ثامن','تاسع','عاشر','حادي عشر','ثاني عشر'];
  const gradeWord='(ثاني عشر|حادي عشر|'+ordinals.slice(1,11).join('|')+'|[0-9]+)';
  const stageWord='(ابتدائي|متوسط|ثانوي)';
  const namedGrade=new RegExp('(?:الصف|للصف|(?:^|\\s)صف)\\s+(?:ال)?'+gradeWord+'(?![\\p{L}\\d])(?:\\s+(?:ال)?'+stageWord+')?','gu');
  const stagedGrade=new RegExp(gradeWord+'\\s+(?:ال)?'+stageWord,'gu');
  function requestedGrades(value){
    const found=new Set(capture(gradeTerms,value));
    const unsupported=()=>{throw Error('الصفوف المستهدفة هي الثالث الابتدائي والسادس الابتدائي والثالث المتوسط. راجع الصف المطلوب.');};
    for(const pattern of [namedGrade,stagedGrade]){
      for(const [,word,stage] of value.matchAll(pattern)){
        const number=/^\d+$/.test(word)?Number(word):ordinals.indexOf(word);
        if(stage==='متوسط'&&number===3)found.add('g9');
        else if((!stage||stage==='ابتدائي')&&[3,6].includes(number))found.add('g'+number);
        else if(!stage&&number===9)found.add('g9');
        else unsupported();
      }
    }
    for(const [,number] of value.matchAll(/\bg(\d+)\b/gi))
      if(!Object.hasOwn(gradeTerms,'g'+number))unsupported();
    return [...found];
  }
  function learnerEdition(value,previous){
    const withoutAnswers=/(?:من دون|بدون|دون|بلا)\s+(?:ال)?(?:مفتاح|مفاتيح|حلول|اجابات)(?:\s+(?:ال)?(?:المعلم|المعلمه|معلم|معلمه|الاجابه|اجابه))?/gu;
    const text=value.replace(withoutAnswers,' ');
    const documentName='(?:نسخه|طبعه|ملف|ورقه|اوراق|كراسه|مفتاح)(?:\\s+(?:ال)?عمل)?\\s+(?:ال)?';
    const addressedTo='(?:'+documentName+'|لل|ولل|وال)';
    const learner=new RegExp(addressedTo+'(?:طالب(?:ه|ات)?|طلاب|طلبه|متعلم(?:ه|ات|ين|ون)?)(?![\\p{L}])','u').test(text);
    const school=new RegExp(addressedTo+'(?:مدرسه|معلم(?:ه|ات|ين|ون)?|قائد(?:ه)?)(?![\\p{L}])','u').test(text);
    if(learner&&school)throw Error('حدّد طبعة واحدة: أوراق المتعلم أو ملف المدرسة والمعلم.');
    if(text!==value)return true;
    return learner||(!school&&previous===true);
  }
  function requestedResource(value){
    const codes=new Set(Array.from(value.matchAll(/\b([rms]\d+-\d+)\b/gi),match=>match[1].toUpperCase()));
    if(codes.size>1)throw Error('اختر رمز مهارة واحدًا، أو حدّد نطاق الصف والمادة من القوائم.');
    const [code]=codes;
    if(code&&!/^[RMS][369]-\d{2}$/.test(code))throw Error('راجع رمز المهارة المطلوب في دليل المهارات.');
    return code||'';
  }
  function interpret(input,defaults={}){
    const value=normalize(input),g=requestedGrades(value),s=capture(subjectTerms,value);
    if(g.length>1||s.length>1)throw Error('يمكن اختيار صف واحد أو جميع الصفوف، ومادة واحدة أو جميع المواد. حدّد النطاق من القوائم.');
    const id=requestedResource(value);
    const grade=g[0] || (id||/كل الصفوف|جميع الصفوف/.test(value)?'':defaults.grade||'');
    const subject=s[0] || (id||/كل المواد|جميع المواد/.test(value)?'':defaults.subject||'');
    if(grade==='g3'&&subject==='science')throw Error('الصف الثالث الابتدائي يشمل القراءة والرياضيات. اختر المادة أو غيّر الصف.');
    const template=/الوان وزاره التعليم|طبعه مكتبيه|طباعة مكتبيه|طباعه مكتبيه/.test(value)?'office':/ملف الاختبارات الوطنيه|قالب الاختبارات الوطنيه|القالب الوطني/.test(value)?'national':/قالب (?:كل|الصفوف)|قالب نافس لكل الصفوف|ملف نافس لكل الصفوف المستهدفه/.test(value)?'complete':'';
    return {grade,subject,resource:id,keys:/كامل|متكامل|جميع الاقسام|كل الاقسام/.test(value)?[]:capture(sectionTerms,value),learner:learnerEdition(value,defaults.learner),volume:/تنفيذي|مختصر|موجز/.test(value)?'practical':'all',...(template?{template}:{})};
  }
  function link(intent){
    const params=new URLSearchParams({portfolio:'1'});
    if(Object.hasOwn(gradeTerms,intent.grade))params.set('grade',intent.grade);
    if(Object.hasOwn(subjectTerms,intent.subject))params.set('subject',intent.subject);
    if(intent.resource)params.set('resource',intent.resource);
    if(intent.keys?.length)params.set('sections',intent.keys.join(','));
    if(intent.learner)params.set('edition','learner');
    if(intent.volume==='practical')params.set('volume','practical');
    if(['national','complete','office'].includes(intent.template))params.set('template',intent.template);
    return '/school-readiness?'+params+'#school-portfolio';
  }

export {interpret,link};
