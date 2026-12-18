// The browser runs this bounded solver against the displayed stem and choices.
// It uses family metadata to select a grammar, never as an arithmetic oracle.
// Keep dependencies local because this function is also serialized to the learner asset.
export function generatedMathOptionReasons(question) {
 const id = /^gen(26|27)-(g[369])-math-([a-z-]+)-(0[1-9]|[12][0-9]|3[0-2])$/.exec(question.id);
 const families = {
  g3: ['place','add','subtract','multiply','divide','pattern','perimeter','time'],
  g6: ['decimal-add','fraction-add','percent','area','volume','mean','ratio','division'],
  g9: ['equation','slope','pythagoras','angles','discount','range','integers','probability'],
 };
 if (!id || id[2] !== question.grade || question.subject !== 'math' || question.passage ||
     !families[id[2]].includes(id[3]) || id[1] !== (id[2] === 'g3' ? '26' : '27') ||
     question.generation?.family !== id[3] || question.generation?.version !== (id[1] === '26' ? 1 : 2) ||
     !Array.isArray(question.options) || question.options.length !== 4 ||
     !Number.isInteger(question.correct) || question.correct < 0 || question.correct > 3 ||
     typeof question.question !== 'string') return null;
 const family = id[3];
 if (!['mean','area','pythagoras'].includes(family) && question.stimulus != null) return null;

 const text = question.question.replace(/[\u064b-\u065f]/g,'').replaceAll('−','-');
 const numberPattern = /^-?(?:0|[1-9][0-9]{0,6})$/;
 const integer = value => typeof value === 'string' && numberPattern.test(value) ? Number(value) : NaN;
 const clock = value => {
  const parts = typeof value === 'string' && /^(\d{1,2}):([0-5]\d)$/.exec(value);
  return parts && Number(parts[1]) < 24 ? Number(parts[1])*60 + Number(parts[2]) : NaN;
 };
 const cents = value => {
  const parts = typeof value === 'string' && /^(0|[1-9][0-9]{0,6})(?:\.(\d{1,2}))?$/.exec(value);
  return parts ? Number(parts[1])*100 + Number((parts[2] || '').padEnd(2,'0')) : NaN;
 };
 const formatCents = value => String(Number((value/100).toFixed(2)));
 const formatClock = minutes => Math.floor(minutes/60)+':'+String(minutes%60).padStart(2,'0');
 const args = expression => text.match(expression)?.slice(1).map(Number);
 const matchesFigure = (alt,caption) => question.stimulus?.type==='image' &&
  question.stimulus.src==='figures/'+question.id+'.svg' && question.stimulus.alt===alt && question.stimulus.caption===caption;
 const difference = (proposed, wanted) => proposed>wanted ? 'يزيد بمقدار '+(proposed-wanted) : 'ينقص بمقدار '+(wanted-proposed);
 const countNoun = (n, s1, s2, p3_10, acc11_99, gen100=acc11_99) => {
  const k = Math.abs(Math.trunc(Number(n)));
  if (k === 1) return s1;
  if (k === 2) return s2;
  const r = k % 100;
  if (r >= 3 && r <= 10) return k + ' ' + p3_10;
  if (r >= 11) return k + ' ' + acc11_99;
  return k + ' ' + gen100;
 };
 const exact = (expected, correct, incorrect, parse=integer) => ({expected,correct,incorrect,parse});
 const sharing = (total, groups, object, grouped) => exact(total/groups,
  'نقسم عدد '+object+' على عدد '+grouped+' بالتساوي: '+total+' ÷ '+groups+' = '+total/groups+'.',
  value=>'إذا وضعنا '+value+' في كل مجموعة فسنوزع '+value+' × '+groups+' = '+value*groups+'، بينما العدد المتاح '+total+'.');

 const rules = {
  place() {
   const parts = text.match(/^ما القيمة المنزلية للرقم (\d) في منزلة (المئات|الآلاف) في العدد (\d{4})؟$/);
   if (!parts) return null;
   const digit = Number(parts[1]), place = parts[2] === 'المئات' ? 100 : 1000;
   if (digit === 0 || Math.floor(Number(parts[3])/place)%10 !== digit) return null;
   const expected = digit*place;
   return exact(expected,'الرقم '+digit+' في منزلة '+parts[2]+'، فقيمته '+digit+' × '+place+' = '+expected+'.',
    value=>'القيمة '+value+' '+difference(value,expected)+' عن قيمة '+digit+' في منزلة '+parts[2]+'. للتحقق اضرب '+digit+' في '+place+'.');
  },
  add() {
   const numbers = args(/^ما ناتج (\d{3}) \+ (\d{3})؟$/);
   if (!numbers) return null;
   const [a,b] = numbers;
   return exact(a+b,'نجمع '+a+' و'+b+' مع محاذاة المنازل فنحصل على '+(a+b)+'.',
    value=>'للتحقق من المجموع نطرح '+b+' من '+value+'؛ نحصل على '+(value-b)+'، وكان ينبغي أن نحصل على '+a+'.');
  },
  subtract() {
   const numbers = args(/^ما ناتج (\d{3}) - (\d{3})؟$/);
   if (!numbers) return null;
   const [a,b] = numbers;
   return exact(a-b,'نطرح '+b+' من '+a+' فنحصل على '+(a-b)+'. نتحقق بجمع الناتج مع '+b+'.',
    value=>'إذا كان الفرق '+value+' فجمعه مع '+b+' يعطي '+(value+b)+'، بينما يجب أن يعود بنا إلى '+a+'.');
  },
  multiply() {
   const numbers = args(/^عدد المجموعات المتساوية: (\d+)، وعدد البطاقات في كل مجموعة: (\d+)\. كم عدد البطاقات كلها؟$/);
   if (!numbers) return null;
   const [groups,each] = numbers, expected = groups*each;
   return exact(expected,'نجمع '+each+' لكل مجموعة من المجموعات الـ'+groups+'؛ أي '+groups+' × '+each+' = '+expected+' بطاقة.',
    value=>'عدد البطاقات '+value+' '+difference(value,expected)+' عن مجموع المجموعات المتساوية. نتحقق بضرب '+groups+' في '+each+'.');
  },
  divide() {
   const numbers = args(/^عدد البطاقات: (\d+)، وعدد المجموعات المتساوية: (\d+)\. كم بطاقة في كل مجموعة؟$/);
   return numbers ? sharing(...numbers,'البطاقات','المجموعات') : null;
  },
  pattern() {
   const numbers = args(/^ما العدد التالي في النمط: (\d+)، (\d+)، (\d+)، …؟$/);
   if (!numbers) return null;
   const [first,middle,last] = numbers, step = middle-first;
   if (step <= 0 || last-middle !== step) return null;
   return exact(last+step,'الزيادة من حد إلى الذي يليه '+step+'. نضيفها إلى '+last+' فنحصل على '+(last+step)+'.',
    value=>'الفرق بين '+value+' و'+last+' هو '+(value-last)+'، بينما الزيادة الثابتة بين الحدود المعروضة '+step+'.');
  },
  perimeter() {
   const numbers = args(/^مستطيل طوله (\d+) سم وعرضه (\d+) سم\. ما محيطه بالسنتيمتر؟$/);
   if (!numbers) return null;
   const [a,b] = numbers, expected = 2*(a+b);
   return exact(expected,'في المحيط نجمع الطولين والعرضين: '+a+' + '+a+' + '+b+' + '+b+' = '+expected+' سم.',
    value=>'المحيط المقترح '+value+' سم '+difference(value,expected)+' سم عن مجموع أضلاع المستطيل الأربعة '+expected+' سم.');
  },
  time() {
   const parts = text.match(/^بدأ نشاط الساعة (\d{1,2}:\d{2}) صباحا واستمر (\d+) دقيقة\. متى انتهى؟$/);
   if (!parts) return null;
   const start = clock(parts[1]), duration = Number(parts[2]), end = start+duration;
   if (!Number.isFinite(start) || end >= 720) return null;
   return exact(end,'نضيف '+duration+' دقيقة إلى '+parts[1]+'؛ ينتهي النشاط عند '+formatClock(end)+'.',
    value=>'الوصول من '+parts[1]+' إلى '+formatClock(value)+' يستغرق '+(value-start)+' دقيقة، والمدة المعطاة '+duration+' دقيقة.',clock);
  },
  'decimal-add'() {
   const parts = text.match(/^اشترت مريم شريطا طوله ([\d.]+) متر وآخر طوله ([\d.]+) متر\. ما مجموع الطولين بالمتر؟$/);
   if (!parts) return null;
   const a = cents(parts[1]), b = cents(parts[2]);
   return exact(a+b,'نحاذي الفواصل العشرية ونجمع '+formatCents(a)+' و'+formatCents(b)+' فنحصل على '+formatCents(a+b)+' متر.',
    value=>'إذا طرحنا '+formatCents(a)+' متر من '+formatCents(value)+' متر، يبقى '+formatCents(value-a)+' متر. طول الشريط الآخر '+formatCents(b)+' متر.',cents);
  },
  'fraction-add'() {
   const numbers = args(/^ما ناتج (\d+)\/(\d+) \+ (\d+)\/(\d+)؟$/);
   if (!numbers) return null;
   const [a,d,b,other] = numbers;
   if (!d || d !== other) return null;
   return exact(a+b,'المقامات متساوية. نجمع البسطين '+a+' + '+b+' = '+(a+b)+'، فيبقى المقام '+d+'.',
    value=>'البسط '+value+' يعني '+countNoun(value,'جزءًا واحدًا','جزأين','أجزاء','جزءًا','جزء')+' من أصل '+d+'، بينما جمع الجزأين المعطيين يعطي '+countNoun(a+b,'جزءًا واحدًا','جزأين','أجزاء','جزءًا','جزء')+'.',
    value=>fractionNumerator(value,d));
  },
  percent() {
   const numbers = args(/^شارك (\d+)% من (\d+) طالبا في نشاط المكتبة\. كم طالبا شارك؟$/);
   if (!numbers) return null;
   const [percent,total] = numbers, expected = percent*total/100;
   return exact(expected,'نحوّل '+percent+'% إلى '+percent+'/100 ونضرب في '+total+'؛ عدد المشاركين '+expected+'.',
    value=>'نختبر '+countNoun(value,'طالبًا واحدًا','طالبين','طلاب','طالبًا','طالب')+' بالتناسب: '+value+' × 100 = '+value*100+'، بينما '+percent+' × '+total+' = '+percent*total+'. الناتجان غير متساويين.');
  },
  area() {
   const numbers = args(/^ما مساحة المستطيل الموضح بالمتر المربع إذا كان طوله ([1-9]\d?) م وعرضه ([1-9]\d?) م؟$/);
   if (!numbers) return null;
   const [length,width] = numbers, expected = length*width;
   if (!matchesFigure('مستطيل طوله '+length+' متر وعرضه '+width+' متر. الرسم تخطيطي وليس مقياسًا للطول.',
    'الشكل للتوضيح؛ استخدم الأبعاد المكتوبة.')) return null;
   const perimeter = 2*(length+width);
   return exact(expected,'المساحة عدد المربعات التي تغطي المستطيل: '+length+' × '+width+' = '+expected+' م².',
    value=>value===perimeter
     ? 'العدد '+value+' ينتج من جمع أطوال أضلاع المستطيل، ووحدته متر. المطلوب مساحة السطح، فنضرب الطول في العرض.'
     : 'المساحة المقترحة '+value+' م² '+difference(value,expected)+' م². تغطية '+countNoun(width,'صف واحد','صفين','صفوف','صفًا','صف')+'، في كل صف '+countNoun(length,'مربع وحدة','مربعا وحدة','مربعات وحدة','مربع وحدة','مربع وحدة')+'، تعطي '+expected+' م².');
  },
  volume() {
   const numbers = args(/^صندوق على شكل متوازي مستطيلات أبعاده (\d+) سم و(\d+) سم و(\d+) سم\. ما حجمه بالسنتيمتر المكعب؟$/);
   if (!numbers) return null;
   const [a,b,c] = numbers, expected = a*b*c;
   return exact(expected,'نضرب الأبعاد الثلاثة: '+a+' × '+b+' × '+c+' = '+expected+' سم³.',
    value=>value===a*b || value===a*c || value===b*c
     ? 'العدد '+value+' ينتج عن ضرب بُعدين، فيمثل مساحة وجه بالسنتيمتر المربع. الحجم يحتاج الأبعاد الثلاثة.'
     : 'الحجم المقترح '+value+' سم³ '+difference(value,expected)+' سم³ عن ناتج ضرب الأبعاد الثلاثة '+expected+' سم³.');
  },
  mean() {
   const table = question.stimulus;
   if (text !== 'يوضح الجدول عدد الصفحات التي قرأها طالب خلال ثلاثة أيام. ما المتوسط الحسابي لعدد الصفحات في اليوم؟' ||
       table?.type !== 'table' || table.caption !== 'قراءة طالب خلال ثلاثة أيام — بيانات تدريبية' ||
       JSON.stringify(table.columns) !== '["اليوم","عدد الصفحات"]' || !Array.isArray(table.rows) || table.rows.length !== 3 ||
       table.rows.some((row,index)=>!Array.isArray(row) || row.length !== 2 || row[0] !== ['الأول','الثاني','الثالث'][index])) return null;
   const values = table.rows.map(row=>integer(row[1]));
   if (values.some(value=>!Number.isSafeInteger(value) || value<0)) return null;
   const total = values.reduce((sum,value)=>sum+value,0);
   return exact(total/3,'مجموع الصفحات '+values.join(' + ')+' = '+total+'؛ نقسم على الأيام الثلاثة فنحصل على '+total/3+'.',
    value=>value===total
     ? 'العدد '+value+' هو مجموع الصفحات خلال الأيام الثلاثة. نقسمه على 3 لإيجاد متوسط اليوم الواحد.'
     : 'المتوسط '+countNoun(value,'صفحة واحدة','صفحتين','صفحات','صفحة','صفحة')+' يوميًا يعطي مجموعًا '+countNoun(value*3,'صفحة واحدة','صفحتين','صفحات','صفحة','صفحة')+' في ثلاثة أيام، بينما مجموع الجدول '+total+'.');
  },
  ratio() {
   const numbers = args(/^نسبة عدد الأقلام الزرقاء إلى الحمراء (\d+) إلى (\d+)\. إذا كان عدد الزرقاء (\d+)، فكم عدد الحمراء؟$/);
   if (!numbers) return null;
   const [a,b,blue] = numbers, scale = blue/a;
   if (!Number.isSafeInteger(scale) || scale<=0 || b<=0) return null;
   return exact(b*scale,'ضُرب عدد الأقلام الزرقاء من '+a+' إلى '+blue+' في '+scale+'؛ نضرب '+b+' في '+scale+' فنجد '+(b*scale)+' حمراء.',
    value=>'للحفاظ على النسبة نضرب جزأيها في '+scale+'. العدد '+value+' '+difference(value,b*scale)+' عن حاصل ضرب '+b+' في '+scale+'.');
  },
  division() {
   const numbers = args(/^وزعت (\d+) ورقة بالتساوي على (\d+) مجموعة\. كم ورقة نالت كل مجموعة؟$/);
   return numbers ? sharing(...numbers,'الأوراق','المجموعات') : null;
  },
  equation() {
   const numbers = args(/^حل المعادلة (\d+)x \+ (\d+) = (\d+)\. ما قيمة x؟$/);
   if (!numbers) return null;
   const [a,b,rhs] = numbers, expected = (rhs-b)/a;
   return exact(expected,'نطرح '+b+' من الطرفين ثم نقسم على '+a+'؛ قيمة x هي '+expected+'.',
    value=>'عند تعويض x بـ'+value+' يصبح الطرف الأيسر '+a+' × '+value+' + '+b+' = '+(a*value+b)+'، ولا يساوي '+rhs+'.');
  },
  slope() {
   const numbers = args(/^ما ميل المستقيم المار بالنقطتين \((\d+), (\d+)\) و\((\d+), (\d+)\)؟$/);
   if (!numbers) return null;
   const [x1,y1,x2,y2] = numbers, dx = x2-x1, dy = y2-y1;
   return exact(dy/dx,'الميل يساوي التغير في y مقسومًا على التغير في x: '+dy+' ÷ '+dx+' = '+dy/dx+'.',
    value=>'الميل '+value+' مع تغير أفقي '+dx+' يعطي تغيرًا رأسيًا '+(value*dx)+'، بينما فرق الإحداثيين الرأسيين '+dy+'.');
  },
  pythagoras() {
   const numbers = args(/^المثلث في الرسم قائم الزاوية، وطولا ضلعي القائمة ([1-9]\d{0,2}) سم و([1-9]\d{0,2}) سم\. ما طول الوتر بالسنتيمتر؟$/);
   if (!numbers) return null;
   const [a,b] = numbers, square = a*a+b*b, expected = Math.sqrt(square);
   if (!matchesFigure('مثلث قائم الزاوية ضلعا قائمته '+a+' سم و'+b+' سم، والوتر مجهول. الرسم ليس مقياسًا.',
    'علامة المربع تحدد الزاوية القائمة.')) return null;
   return exact(expected,'نجمع مربعي ضلعي القائمة: '+a+'² + '+b+'² = '+square+'، ثم نأخذ الجذر التربيعي الموجب فنحصل على '+expected+' سم.',
    value=>value===a+b
     ? 'العدد '+value+' سم يساوي مجموع طولي ضلعي القائمة. لإيجاد الوتر نجمع مربعي الطولين ثم نأخذ الجذر التربيعي للمجموع.'
     : 'مربع الطول المقترح '+value+' سم يساوي '+(value*value)+' سم². يجب أن يساوي مربع الوتر مجموع مربعي ضلعي القائمة، وهو '+square+' سم².');
  },
  angles() {
   const numbers = args(/^زاويتان متكاملتان، قياس إحداهما (\d+)°\. ما قياس الأخرى بالدرجات؟$/);
   if (!numbers || numbers[0] <= 0 || numbers[0] >= 180) return null;
   const [angle] = numbers;
   return exact(180-angle,'مجموع قياسي الزاويتين المتكاملتين 180°. بطرح '+angle+'° يبقى '+(180-angle)+'°.',
    value=>'جمع '+value+'° مع '+angle+'° يعطي '+(value+angle)+'°، بينما المطلوب أن يكون المجموع 180°.');
  },
  discount() {
   const numbers = args(/^سعر حقيبة (\d+) ريالا\. ما السعر بعد خصم (\d+)% بالريال؟$/);
   if (!numbers) return null;
   const [price,percent] = numbers, reduction = price*percent/100;
   return exact(price-reduction,'نحسب الخصم '+price+' × '+percent+'/100 = '+reduction+' ريالًا، ثم نطرحه من السعر الأصلي فيبقى '+(price-reduction)+' ريالًا.',
    value=>value===reduction
     ? 'العدد '+value+' ريالًا هو قيمة الخصم. السعر الجديد هو ما يتبقى من '+price+' ريالًا بعد طرحه.'
     : 'إذا دفعنا '+value+' ريالًا فإن الفرق عن السعر الأصلي '+(price-value)+' ريالًا، بينما الخصم '+reduction+' ريالًا.');
  },
  range() {
   const parts = text.match(/^ما المدى للقيم (\d+، \d+، \d+، \d+)؟$/);
   if (!parts) return null;
   const values = parts[1].split('، ').map(Number), low = Math.min(...values), high = Math.max(...values);
   return exact(high-low,'نطرح أصغر قيمة '+low+' من أكبر قيمة '+high+' فنحصل على المدى '+(high-low)+'.',
    value=>value===high
     ? 'العدد '+value+' أكبر قيمة. للحصول على المدى اطرح منها أصغر قيمة '+low+'.'
     : 'لو كان المدى '+value+' لكان أكبر عدد يساوي '+low+' + '+value+' = '+(low+value)+'، بينما الأكبر في القائمة '+high+'.');
  },
  integers() {
   const numbers = args(/^ما ناتج \((-\d+)\) \+ (\d+)؟$/);
   if (!numbers) return null;
   const [a,b] = numbers;
   return exact(a+b,'نبدأ من '+a+' على خط الأعداد ونتحرك '+countNoun(b,'خطوة واحدة','خطوتين','خطوات','خطوة','خطوة')+' إلى اليمين؛ نصل إلى '+(a+b)+'.',
    value=>value<a
     ? 'الانتقال من '+a+' إلى '+value+' يحتاج '+countNoun(a-value,'خطوة واحدة','خطوتين','خطوات','خطوة','خطوة')+' إلى اليسار، بينما إضافة '+b+' تحرّكنا إلى اليمين.'
     : 'الانتقال من '+a+' إلى '+value+' يحتاج '+countNoun(value-a,'خطوة واحدة','خطوتين','خطوات','خطوة','خطوة')+' إلى اليمين، بينما العدد المضاف '+b+'.');
  },
  probability() {
   const numbers = args(/^في كيس (\d+) كرات زرقاء و(\d+) كرات حمراء، جميعها متماثلة في الحجم\. سحبت كرة عشوائيا\. ما احتمال أن تكون زرقاء؟$/);
   if (!numbers) return null;
   const [blue,red] = numbers, total = blue+red;
   if (blue<=0 || red<=0) return null;
   return exact(blue,'هناك '+countNoun(blue,'كرة زرقاء واحدة','كرتان زرقاوان','كرات زرقاء','كرة زرقاء','كرة زرقاء')+' من أصل '+countNoun(total,'كرة واحدة','كرتين','كرات','كرة','كرة')+'، فيكون الاحتمال '+blue+'/'+total+'.',
    value=>value===total
     ? 'البسط '+value+' يساوي عدد جميع الكرات. هذا يعني أن كل الكرات زرقاء، لكن الكيس يحتوي أيضًا على '+countNoun(red,'كرة حمراء واحدة','كرتين حمراوين','كرات حمراء','كرة حمراء','كرة حمراء')+'.'
     : 'البسط '+value+' يفترض أن عدد الكرات الزرقاء '+value+'، بينما يذكر السؤال أن عددها '+blue+'.',
    value=>fractionNumerator(value,total));
  },
 };
 function fractionNumerator(value, expectedDenominator) {
  const parts = typeof value === 'string' && /^(0|[1-9]\d{0,6})\/([1-9]\d{0,6})$/.exec(value);
  return parts && Number(parts[2])===expectedDenominator ? Number(parts[1]) : NaN;
 }

 const rule = rules[family]();
 if (!rule || !Number.isSafeInteger(rule.expected)) return null;
 const values = question.options.map(rule.parse);
 if (values.some(value=>!Number.isSafeInteger(value)) || new Set(values).size !== 4 || values[question.correct] !== rule.expected) return null;
 return values.map((value,index)=>index===question.correct ? rule.correct : rule.incorrect(value));
}
