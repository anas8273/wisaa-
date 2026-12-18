// These nine accessible diagrams ship with the platform and its printable question sheets.
export const bankFigures = [
 ['books-bars-g3-v12','أعمدة الكتب','أعمدة تبدأ من الصفر. قرأ أ أربعة كتب، وب سبعة، وج خمسة، ود ثمانية.'],
 ['books-bars-v12','مقارنة أعداد الكتب','أعمدة تبدأ من الصفر. القيم A أربعة كتب، وB سبعة، وC خمسة، وD ثمانية.'],
 ['cube-net-v12','شبكة المكعب','أربعة مربعات متساوية في عمود ومربع على كل جانب من المربع الثاني من أعلى.'],
 ['parallel-angles-v12','الزاويتان والمستقيمان المتوازيان','يقطع مستقيم صاعد مستقيمين متوازيين. الزاوية فوق الأول ويمين القاطع ٦٠ درجة، والزاوية θ فوق الثاني ويمين القاطع.'],
 ['particle-order-v12','ترتيب الجسيمات','جسيمات A مرتبة في أربعة صفوف وأربعة أعمدة متساوية التباعد. جسيمات B لا تتبع نمطًا منتظمًا.'],
 ['wave-length-v12','مقارنة موجتين','موجتان لهما السعة نفسها. خلال المسافة نفسها تكمل A دورتين وتكمل B أربع دورات.'],
 ['reflection-angle-v12','انعكاس الضوء','مرآة أفقية وعمود متقطع N عند نقطة السقوط. يصنع الشعاع الساقط مع العمود زاوية ٣٥ درجة.'],
 ['earthquake-focus-v12','بؤرة الزلزال','النقطة B في باطن الأرض عند صدع وحولها دوائر موجية. تقع النقطة A على السطح فوق B مباشرة.'],
 ['negative-charge-field-v12','المجال الكهربائي','ثلاثة سهام للمجال E متجهة إلى اليمين وبينها رمز شحنة اختبار سالبة.'],
].map(([name,label,alt])=>({src:'figures/'+name+'.svg',label,alt}));

const figures=new Set(bankFigures.map(figure=>figure.src));

export function readBankStimulus(value,text,fail){
 if(value==null)return null;
 if(value.type==='image'&&figures.has(value.src)){
  return {type:'image',src:value.src,alt:text(value.alt,1,320),caption:text(value.caption??'',0,120)};
 }
 if(value.type!=='table'||!Array.isArray(value.columns)||!Array.isArray(value.rows)||
    value.columns.length<1||value.columns.length>6||value.rows.length<1||value.rows.length>12||
    !value.rows.every(row=>Array.isArray(row)&&row.length===value.columns.length))fail(400,'invalid_question_stimulus');
 return {type:'table',caption:text(value.caption,1,120),columns:value.columns.map(cell=>text(cell,1,60)),
  rows:value.rows.map(row=>row.map(cell=>text(cell,1,80)))};
}
