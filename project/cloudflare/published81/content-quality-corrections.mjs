// Additive editorial corrections from the 2026-11-07 full semantic review.
// Original release81 modules remain unchanged. Keys and identities are preserved.
export const contentQualityCorrections = [
  {
    "id": "expand-test-g6-science-69-b",
    "before": {
      "question": "تقلصت مساحة النباتات في موطن أرانب بسبب البناء. ما الأثر المباشر المرجح؟",
      "options": [
        "تحول الأرانب إلى نباتات",
        "اختفاء حاجتها إلى الموطن",
        "نقص الغذاء والمأوى المتاحين للأرانب",
        "زيادة غذاء الأرانب دون سبب"
      ],
      "correct": 2,
      "explanation": "إزالة النباتات تقلل موارد الموطن مثل الغذاء وأماكن الاختباء التي تعتمد عليها الأرانب."
    },
    "after": {
      "question": "تقلصت مساحة النباتات في موطن أرانب بسبب البناء. ما الأثر المباشر المرجح؟",
      "options": [
        "زيادة الغذاء والمأوى المتاحين للأرانب",
        "نقص الغذاء وزيادة المأوى المتاحين للأرانب",
        "نقص الغذاء والمأوى المتاحين للأرانب",
        "زيادة الغذاء ونقص المأوى المتاحين للأرانب"
      ],
      "correct": 2,
      "explanation": "إزالة النباتات تقلل موارد الموطن مثل الغذاء وأماكن الاختباء التي تعتمد عليها الأرانب."
    }
  },
  {
    "id": "expand-test-g6-science-70-a",
    "before": {
      "question": "عدّ طلاب أنواع الطيور في الحديقة: عصافير 12، حمام 7، غربان 3. أي تمثيل يوضح مقارنة أعداد الأنواع بسهولة؟",
      "options": [
        "قائمة أسماء الأنواع دون قياسات",
        "رسم طائر واحد دون أي أعداد",
        "لون واحد يغطي الصفحة بلا مفتاح",
        "مخطط أعمدة بمحور للأنواع ومحور للأعداد"
      ],
      "correct": 3,
      "explanation": "الأعمدة تتيح مقارنة قيم عددية لفئات منفصلة مثل أنواع الطيور."
    },
    "after": {
      "question": "عدّ طلاب أنواع الطيور في الحديقة: عصافير 12، حمام 7، غربان 3. أي تمثيل يوضح مقارنة أعداد الأنواع بسهولة؟",
      "options": [
        "مخطط أعمدة بمحور للأنواع ومحور لسرعة الطيران",
        "جدول يذكر مجموع الطيور فقط دون تمييز الأنواع",
        "مخطط أعمدة بارتفاعات متساوية للأنواع الثلاثة",
        "مخطط أعمدة بمحور للأنواع ومحور للأعداد"
      ],
      "correct": 3,
      "explanation": "الأعمدة تتيح مقارنة قيم عددية لفئات منفصلة مثل أنواع الطيور."
    }
  },
  {
    "id": "expand-supp-g6-science-022-a",
    "before": {
      "question": "لماذا قد تهتز الأرض عندما تنزلق الصخور فجأة على جانبي صدع؟",
      "options": [
        "تتوقف الجاذبية عن جذب الصخور",
        "تنطفئ الشمس لحظة الانزلاق",
        "يتحول كل الوشاح إلى هواء",
        "تتحرر طاقة تنتقل في موجات زلزالية"
      ],
      "correct": 3,
      "explanation": "الانزلاق المفاجئ يحرر طاقة مرنة مخزنة في الصخور، وتنتشر على هيئة موجات زلزالية."
    },
    "after": {
      "question": "لماذا قد تهتز الأرض عندما تنزلق الصخور فجأة على جانبي صدع؟",
      "options": [
        "تتراكم الطاقة في الصخور فقط دون انتقالها إلى الصخور المجاورة",
        "تنتقل الحرارة وحدها من الصخور إلى الهواء فتنتج الاهتزازات",
        "تؤدي زيادة ضغط الهواء فوق الصدع إلى اهتزاز باطن الأرض",
        "تتحرر طاقة تنتقل في موجات زلزالية"
      ],
      "correct": 3,
      "explanation": "الانزلاق المفاجئ يحرر طاقة مرنة مخزنة في الصخور، وتنتشر على هيئة موجات زلزالية."
    }
  },
  {
    "id": "expand-supp-g9-science-023-b",
    "before": {
      "question": "سُخنت عينتان متساويتان في الكتلة من A وB بالطاقة نفسها. ارتفعت حرارة A بمقدار 2°س وB بمقدار 8°س. أيهما يحتاج طاقة أكثر لرفع كل جرام درجة واحدة؟",
      "options": [
        "A",
        "B",
        "كلاهما متساويان حتمًا",
        "لا تمتلك أي منهما حرارة نوعية"
      ],
      "correct": 0,
      "explanation": "ارتفاع A الأقل بالطاقة والكتلة نفسيهما يعني حرارة نوعية أكبر؛ cA تساوي 4cB في هذا النموذج."
    },
    "after": {
      "question": "سُخنت عينتان متساويتان في الكتلة من A وB بالطاقة نفسها، مع إهمال فقد الحرارة وعدم حدوث تغير حالة. ارتفعت حرارة A بمقدار 2°س وB بمقدار 8°س. أيهما يحتاج طاقة أكثر لرفع كل جرام درجة واحدة؟",
      "options": [
        "A",
        "B",
        "كلاهما متساويان حتمًا",
        "لا تمتلك أي منهما حرارة نوعية"
      ],
      "correct": 0,
      "explanation": "ارتفاع A الأقل بالطاقة والكتلة نفسيهما يعني حرارة نوعية أكبر؛ cA تساوي 4cB في هذا النموذج."
    }
  },
  {
    "id": "supp-g9-math-002",
    "before": {
      "question": "أي صيغة علمية صحيحة للعدد 0.00072 ؟",
      "options": [
        "7.2 × 10⁻⁴",
        "7.2 × 10⁴",
        "72 × 10⁻⁴",
        "0.72 × 10⁻³"
      ],
      "correct": 0,
      "explanation": "الصيغة العلمية يكون معاملها من 1 إلى أقل من 10. نحرّك الفاصلة أربع منازل لنحصل على 7.2؛ لذا الأس−4. الخيار 0.72×10⁻³ يساوي العدد، لكنه ليس بالصيغة العلمية القياسية."
    },
    "after": {
      "question": "أي صيغة علمية قياسية صحيحة للعدد 0.00072؟",
      "options": [
        "7.2 × 10⁻⁴",
        "7.2 × 10⁴",
        "72 × 10⁻⁴",
        "0.72 × 10⁻³"
      ],
      "correct": 0,
      "explanation": "الصيغة العلمية يكون معاملها من 1 إلى أقل من 10. نحرّك الفاصلة أربع منازل لنحصل على 7.2؛ لذا الأس−4. الخيار 0.72×10⁻³ يساوي العدد، لكنه ليس بالصيغة العلمية القياسية."
    }
  },
  {
    "id": "expand-test-g3-reading-1-a",
    "before": {
      "question": "ما الفكرة الرئيسة لنص «ركن الألعاب»؟",
      "options": [
        "شراء ألعاب كثيرة جديدة",
        "زيارة عمر مكتبة الحي",
        "تعاون الطلاب في إصلاح الألعاب وتنظيمها",
        "تعلم صناعة الفخار"
      ],
      "correct": 2,
      "explanation": "تدور الأحداث حول جمع الألعاب وفحصها وإصلاحها وترتيبها بتعاون الطلاب."
    },
    "after": {
      "question": "ما الفكرة الرئيسة لنص «ركن الألعاب»؟",
      "options": [
        "شراء ألعاب كثيرة جديدة",
        "زيارة عمر مكتبة الحي",
        "تعاون الطلاب في العناية بالألعاب وتنظيمها",
        "تعلم صناعة الفخار"
      ],
      "correct": 2,
      "explanation": "تدور الأحداث حول جمع الألعاب وفحصها وجمع قطعها وترتيبها بتعاون الطلاب."
    }
  }
];
const fields=['question','options','correct','explanation'];
const matches=(question,expected)=>fields.every(key=>JSON.stringify(question[key])===JSON.stringify(expected[key]));
const byId=new Map(contentQualityCorrections.map(rule=>[rule.id,rule]));
export function applyContentQualityCorrections(questions){
 const pending=[];
 for(const question of questions){
  // A fixed counted-noun form was incorrect for many generated values (for
  // example "4 بطاقة" / "2 مجموعات"). Neutral count labels work for every
  // bounded variant without changing its quantity, identity or answer key.
  if(question.id?.startsWith('gen26-g3-math-divide-')&&question.generation?.family==='divide'){
   const {a,b}=question.generation.params||{};
   if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<1)throw Error('division_language_boundary_changed:'+question.id);
   const before=`وُزّعت ${a} بطاقة بالتساوي على ${b} مجموعات. كم بطاقة في كل مجموعة؟`;
   const after=`عدد البطاقات: ${a}، وعدد المجموعات المتساوية: ${b}. كم بطاقة في كل مجموعة؟`;
   if(question.question!==before&&question.question!==after)throw Error('division_language_boundary_changed:'+question.id);
   if(question.question!==after)pending.push([question,{question:after}]);
  }
  const rule=byId.get(question.id);
  if(!rule)continue;
  if(matches(question,rule.after))continue;
  if(!matches(question,rule.before))throw Error('content_quality_boundary_changed:'+rule.id);
  pending.push([question,rule.after]);
 }
 // Validate every matching record before mutating any of this response.
 for(const [question,after]of pending)Object.assign(question,structuredClone(after));
 return questions;
}
