// Wisa'a Word Lab core vocabulary — ORIGINAL platform-authored list of common English words
// (ordered roughly from most to less frequent for beginners, then grouped into levels of 50).
// Written from general knowledge of everyday English; not copied from any published frequency list.
// Line format: english|pos|arabic meaning|topic|emoji (optional)|IPA (optional, British-based, "(r)" = US r)

export const POS_LABELS = {
  n: 'اسم', v: 'فعل', adj: 'صفة', adv: 'ظرف', prep: 'حرف جر', pron: 'ضمير', conj: 'أداة ربط', det: 'محدِّد', num: 'عدد', int: 'تعبير',
};

export const WORD_TOPICS = [
  {id: 'grammar', ar: 'كلمات أساسية', emoji: '🧱'},
  {id: 'actions', ar: 'أفعال يومية', emoji: '🏃'},
  {id: 'people', ar: 'الناس والعائلة', emoji: '👨‍👩‍👧'},
  {id: 'body', ar: 'الجسم والصحة', emoji: '🫀'},
  {id: 'food', ar: 'الطعام والشراب', emoji: '🍎'},
  {id: 'animals', ar: 'الحيوانات', emoji: '🦁'},
  {id: 'home', ar: 'البيت والأدوات', emoji: '🏠'},
  {id: 'school', ar: 'المدرسة والتعلّم', emoji: '🏫'},
  {id: 'colors', ar: 'الألوان والأشكال', emoji: '🎨'},
  {id: 'numbers', ar: 'الأعداد والوقت', emoji: '⏰'},
  {id: 'nature', ar: 'الطبيعة والطقس', emoji: '🌦️'},
  {id: 'places', ar: 'الأماكن والمدينة', emoji: '🏙️'},
  {id: 'travel', ar: 'السفر والمواصلات', emoji: '✈️'},
  {id: 'clothes', ar: 'الملابس', emoji: '👕'},
  {id: 'work', ar: 'المهن والعمل', emoji: '💼'},
  {id: 'feelings', ar: 'المشاعر والصفات', emoji: '😊'},
  {id: 'sports', ar: 'الرياضة والهوايات', emoji: '⚽'},
  {id: 'science', ar: 'العلوم', emoji: '🔬'},
  {id: 'tech', ar: 'التقنية والرقمنة', emoji: '💻'},
  {id: 'academic', ar: 'مفردات STEP والأكاديمي', emoji: '🎓'},
  {id: 'saudi', ar: 'الثقافة والحياة اليومية', emoji: '🌴'},
];

const RAW = `
the|det|الـ (أداة التعريف)|grammar||ðə
be|v|يكون|grammar||biː
and|conj|و|grammar||ænd
of|prep|مِن / لـ (للملكية)|grammar||ɒv
a|det|أداة نكرة (واحد)|grammar||ə
in|prep|في|grammar||ɪn
to|prep|إلى|grammar||tuː
have|v|يملك / لديه|actions||hæv
it|pron|هو / هي (لغير العاقل)|grammar||ɪt
I|pron|أنا|grammar||aɪ
that|det|ذلك / تلك|grammar||ðæt
for|prep|لِـ / من أجل|grammar||fɔː(r)
you|pron|أنتَ / أنتِ / أنتم|grammar||juː
he|pron|هو|grammar||hiː
with|prep|مع|grammar||wɪð
on|prep|على|grammar||ɒn
do|v|يفعل|actions||duː
say|v|يقول|actions|🗣️|seɪ
this|det|هذا / هذه|grammar||ðɪs
they|pron|هم / هنّ|grammar||ðeɪ
at|prep|عند / في|grammar||æt
but|conj|لكن|grammar||bʌt
we|pron|نحن|grammar||wiː
his|det|له / الخاص به|grammar||hɪz
from|prep|من|grammar||frɒm
not|adv|لا / ليس|grammar||nɒt
by|prep|بواسطة / بجانب|grammar||baɪ
she|pron|هي|grammar||ʃiː
or|conj|أو|grammar||ɔː(r)
as|conj|كَـ / بينما|grammar||æz
what|pron|ماذا / ما|grammar|❓|wɒt
go|v|يذهب|actions|🚶|gəʊ
their|det|لهم / الخاص بهم|grammar||ðeə(r)
can|v|يستطيع|actions||kæn
who|pron|مَن|grammar||huː
get|v|يحصل على|actions||get
if|conj|إذا / لو|grammar||ɪf
would|v|سوف (للاحتمال والتمني)|grammar||wʊd
her|det|لها / الخاص بها|grammar||hɜː(r)
all|det|كل / جميع|grammar||ɔːl
my|det|لي / الخاص بي|grammar||maɪ
make|v|يصنع|actions|🛠️|meɪk
about|prep|عن / حول|grammar||əˈbaʊt
know|v|يعرف|actions||nəʊ
will|v|سوف|grammar||wɪl
up|adv|إلى الأعلى|grammar|⬆️|ʌp
one|num|واحد|numbers|1️⃣|wʌn
time|n|وقت|numbers|⏰|taɪm
there|adv|هناك|grammar||ðeə(r)
year|n|سنة / عام|numbers|📅|jɪə(r)
so|adv|لذلك / جدًا|grammar||səʊ
think|v|يفكّر / يظن|actions|🤔|θɪŋk
when|adv|متى / عندما|grammar||wen
which|pron|أيّ / الذي|grammar||wɪtʃ
them|pron|هم (ضمير مفعول)|grammar||ðem
some|det|بعض|grammar||sʌm
me|pron|ـني (ضمير المتكلم مفعولًا)|grammar||miː
people|n|ناس|people|👥|ˈpiːpl
take|v|يأخذ|actions||teɪk
out|adv|إلى الخارج|grammar||aʊt
into|prep|إلى داخل|grammar||ˈɪntuː
just|adv|فقط / للتو|grammar||dʒʌst
see|v|يرى|actions|👀|siː
him|pron|ـه (ضمير المفعول للمذكر)|grammar||hɪm
your|det|لكَ / الخاص بك|grammar||jɔː(r)
come|v|يأتي|actions||kʌm
could|v|استطاع / يمكن|grammar||kʊd
now|adv|الآن|numbers||naʊ
than|conj|من (للمقارنة)|grammar||ðæn
like|v|يحب / يشبه|feelings|👍|laɪk
other|adj|آخر|grammar||ˈʌðə(r)
how|adv|كيف|grammar||haʊ
then|adv|ثم / حينئذٍ|grammar||ðen
its|det|له / لها (لغير العاقل)|grammar||ɪts
our|det|لنا / الخاص بنا|grammar||ˈaʊə(r)
two|num|اثنان|numbers|2️⃣|tuː
more|det|أكثر|grammar||mɔː(r)
these|det|هؤلاء / هذه|grammar||ðiːz
want|v|يريد|actions||wɒnt
way|n|طريق / طريقة|places||weɪ
look|v|ينظر|actions|👁️|lʊk
first|adj|أول|numbers|🥇|fɜːst
also|adv|أيضًا|grammar||ˈɔːlsəʊ
new|adj|جديد|feelings|🆕|njuː
because|conj|لأنّ|grammar||bɪˈkɒz
day|n|يوم|numbers|📆|deɪ
use|v|يستخدم|actions||juːz
no|det|لا / لا يوجد|grammar|🚫|nəʊ
man|n|رجل|people|👨|mæn
find|v|يجد|actions|🔍|faɪnd
here|adv|هنا|grammar|📍|hɪə(r)
thing|n|شيء|grammar||θɪŋ
give|v|يعطي|actions|🎁|gɪv
many|det|كثير (للمعدود)|grammar||ˈmeni
well|adv|جيدًا|feelings||wel
only|adv|فقط|grammar||ˈəʊnli
those|det|أولئك / تلك|grammar||ðəʊz
tell|v|يخبر|actions||tel
very|adv|جدًا|grammar||ˈveri
even|adv|حتى|grammar||ˈiːvn
back|adv|إلى الخلف / عائدًا|grammar|🔙|bæk
any|det|أيّ|grammar||ˈeni
good|adj|جيد|feelings|👍|gʊd
woman|n|امرأة|people|👩|ˈwʊmən
through|prep|عبر / من خلال|grammar||θruː
us|pron|ـنا (ضمير المتكلمين مفعولًا)|grammar||ʌs
life|n|حياة|people||laɪf
child|n|طفل|people|🧒|tʃaɪld
work|v|يعمل|work|💼|wɜːk
down|adv|إلى الأسفل|grammar|⬇️|daʊn
may|v|قد / ربما|grammar||meɪ
after|prep|بعد|numbers||ˈɑːftə(r)
should|v|ينبغي|grammar||ʃʊd
call|v|يتصل / ينادي|actions|📞|kɔːl
world|n|العالم|places|🌍|wɜːld
over|prep|فوق / أكثر من|grammar||ˈəʊvə(r)
school|n|مدرسة|school|🏫|skuːl
still|adv|ما زال|grammar||stɪl
try|v|يحاول|actions||traɪ
last|adj|أخير / الماضي|numbers||lɑːst
ask|v|يسأل|actions|🙋|ɑːsk
need|v|يحتاج|actions||niːd
too|adv|أيضًا / أكثر من اللازم|grammar||tuː
feel|v|يشعر|feelings||fiːl
three|num|ثلاثة|numbers|3️⃣|θriː
never|adv|أبدًا|grammar||ˈnevə(r)
become|v|يصبح|actions||bɪˈkʌm
between|prep|بين|grammar||bɪˈtwiːn
high|adj|عالٍ / مرتفع|feelings||haɪ
really|adv|حقًا|grammar||ˈrɪəli
something|pron|شيء ما|grammar||ˈsʌmθɪŋ
most|det|معظم / الأكثر|grammar||məʊst
another|det|آخر / واحد آخر|grammar||əˈnʌðə(r)
family|n|عائلة|people|👨‍👩‍👧‍👦|ˈfæməli
own|adj|خاص (مِلك)|grammar||əʊn
leave|v|يغادر / يترك|actions|🚪|liːv
put|v|يضع|actions||pʊt
old|adj|قديم / كبير في السن|feelings|👴|əʊld
while|conj|بينما|grammar||waɪl
mean|v|يعني|actions||miːn
keep|v|يحتفظ / يستمر|actions||kiːp
student|n|طالب|school|🧑‍🎓|ˈstjuːdnt
why|adv|لماذا|grammar|❔|waɪ
let|v|يدع / يسمح|actions||let
great|adj|عظيم / رائع|feelings|🌟|greɪt
same|adj|نفس / مماثل|grammar||seɪm
big|adj|كبير|feelings|🐘|bɪg
group|n|مجموعة|people|👥|gruːp
begin|v|يبدأ|actions|▶️|bɪˈgɪn
help|v|يساعد|actions|🤝|help
every|det|كل|grammar||ˈevri
country|n|بلد / دولة|places|🗺️|ˈkʌntri
home|n|منزل / بيت|home|🏠|həʊm
water|n|ماء|food|💧|ˈwɔːtə(r)
room|n|غرفة|home|🚪|ruːm
mother|n|أم|people|👩|ˈmʌðə(r)
father|n|أب|people|👨|ˈfɑːðə(r)
area|n|منطقة|places||ˈeəriə
money|n|مال / نقود|work|💰|ˈmʌni
story|n|قصة|school|📖|ˈstɔːri
fact|n|حقيقة|school||fækt
month|n|شهر|numbers|🗓️|mʌnθ
right|adj|صحيح / يمين|grammar|✅|raɪt
study|v|يدرس|school|📚|ˈstʌdi
book|n|كتاب|school|📕|bʊk
eye|n|عين|body|👁️|aɪ
job|n|وظيفة|work|💼|dʒɒb
word|n|كلمة|school|🔤|wɜːd
side|n|جانب|grammar||saɪd
kind|n|نوع|grammar||kaɪnd
head|n|رأس|body|🙂|hed
house|n|منزل|home|🏡|haʊs
friend|n|صديق|people|🧑‍🤝‍🧑|frend
hour|n|ساعة (زمنية)|numbers|⌛|ˈaʊə(r)
game|n|لعبة|sports|🎮|geɪm
line|n|خط / سطر|school|➖|laɪn
end|n|نهاية|grammar|🏁|end
city|n|مدينة|places|🏙️|ˈsɪti
car|n|سيارة|travel|🚗|kɑː(r)
name|n|اسم|people|🏷️|neɪm
night|n|ليل / ليلة|numbers|🌙|naɪt
idea|n|فكرة|school|💡|aɪˈdɪə
face|n|وجه|body|😊|feɪs
door|n|باب|home|🚪|dɔː(r)
hand|n|يد|body|✋|hænd
small|adj|صغير|feelings|🐜|smɔːl
long|adj|طويل|feelings|📏|lɒŋ
little|adj|صغير / قليل|feelings||ˈlɪtl
young|adj|صغير السن / شاب|feelings||jʌŋ
important|adj|مهم|feelings|❗|ɪmˈpɔːtnt
early|adj|مبكر|numbers|🌅|ˈɜːli
happy|adj|سعيد|feelings|😀|ˈhæpi
open|v|يفتح|actions|📂|ˈəʊpən
walk|v|يمشي|actions|🚶|wɔːk
learn|v|يتعلم|school|🎓|lɜːn
read|v|يقرأ|school|📖|riːd
write|v|يكتب|school|✍️|raɪt
play|v|يلعب|sports|⚽|pleɪ
run|v|يجري / يركض|sports|🏃|rʌn
sit|v|يجلس|actions|🪑|sɪt
stand|v|يقف|actions|🧍|stænd
eat|v|يأكل|food|🍽️|iːt
drink|v|يشرب|food|🥤|drɪŋk
sleep|v|ينام|actions|😴|sliːp
speak|v|يتحدث|actions|🗣️|spiːk
listen|v|يستمع|actions|👂|ˈlɪsn
hear|v|يسمع|actions|👂|hɪə(r)
watch|v|يشاهد|actions|📺|wɒtʃ
buy|v|يشتري|places|🛒|baɪ
pay|v|يدفع|work|💳|peɪ
live|v|يعيش / يسكن|home||lɪv
love|v|يحب|feelings|❤️|lʌv
understand|v|يفهم|school||ˌʌndəˈstænd
bring|v|يُحضِر|actions||brɪŋ
send|v|يرسل|actions|📨|send
show|v|يُظهر / يعرض|actions||ʃəʊ
move|v|يتحرك / ينقل|actions||muːv
change|v|يغيّر|actions|🔄|tʃeɪndʒ
follow|v|يتبع|actions||ˈfɒləʊ
stop|v|يتوقف|actions|🛑|stɒp
remember|v|يتذكر|actions|🧠|rɪˈmembə(r)
forget|v|ينسى|actions||fəˈget
wait|v|ينتظر|actions|⏳|weɪt
meet|v|يقابل|people|🤝|miːt
grow|v|ينمو|nature|🌱|grəʊ
win|v|يفوز|sports|🏆|wɪn
lose|v|يخسر / يفقد|sports||luːz
build|v|يبني|work|🏗️|bɪld
cut|v|يقطع|actions|✂️|kʌt
close|v|يغلق|actions||kləʊz
carry|v|يحمل|actions||ˈkæri
draw|v|يرسم|school|🖍️|drɔː
sing|v|يغني|sports|🎤|sɪŋ
swim|v|يسبح|sports|🏊|swɪm
jump|v|يقفز|sports|🤸|dʒʌmp
fly|v|يطير|travel|✈️|flaɪ
drive|v|يقود (سيارة)|travel|🚗|draɪv
cook|v|يطبخ|food|🍳|kʊk
clean|v|ينظّف|home|🧹|kliːn
wash|v|يغسل|home|🧼|wɒʃ
count|v|يعدّ|numbers|🔢|kaʊnt
answer|n|إجابة|school|✅|ˈɑːnsə(r)
question|n|سؤال|school|❓|ˈkwestʃən
teacher|n|معلم|school|🧑‍🏫|ˈtiːtʃə(r)
class|n|فصل دراسي|school|🏫|klɑːs
lesson|n|درس|school|📘|ˈlesn
test|n|اختبار|school|📝|test
homework|n|واجب منزلي|school|📓|ˈhəʊmwɜːk
pen|n|قلم|school|🖊️|pen
pencil|n|قلم رصاص|school|✏️|ˈpensl
paper|n|ورق|school|📄|ˈpeɪpə(r)
desk|n|مكتب / طاولة دراسة|school||desk
chair|n|كرسي|home|🪑|tʃeə(r)
table|n|طاولة|home||ˈteɪbl
bag|n|حقيبة|school|🎒|bæg
ruler|n|مسطرة|school|📏|ˈruːlə(r)
eraser|n|ممحاة|school||ɪˈreɪzə(r)
board|n|سبورة / لوح|school||bɔːd
computer|n|حاسوب|school|💻|kəmˈpjuːtə(r)
phone|n|هاتف|home|📱|fəʊn
library|n|مكتبة|school|📚|ˈlaɪbrəri
map|n|خريطة|school|🗺️|mæp
number|n|رقم / عدد|numbers|🔢|ˈnʌmbə(r)
letter|n|حرف / رسالة|school|✉️|ˈletə(r)
picture|n|صورة|school|🖼️|ˈpɪktʃə(r)
music|n|موسيقى|sports|🎵|ˈmjuːzɪk
art|n|فن|school|🎨|ɑːt
science|n|علوم|school|🔬|ˈsaɪəns
math|n|رياضيات|school|➗|mæθ
history|n|تاريخ|school|🏛️|ˈhɪstri
English|n|اللغة الإنجليزية|school|🔤|ˈɪŋglɪʃ
Arabic|n|اللغة العربية|school||ˈærəbɪk
brother|n|أخ|people|👦|ˈbrʌðə(r)
sister|n|أخت|people|👧|ˈsɪstə(r)
son|n|ابن|people|👦|sʌn
daughter|n|ابنة|people|👧|ˈdɔːtə(r)
baby|n|رضيع|people|👶|ˈbeɪbi
boy|n|ولد|people|👦|bɔɪ
girl|n|بنت|people|👧|gɜːl
grandfather|n|جد|people|👴|ˈgrænfɑːðə(r)
grandmother|n|جدة|people|👵|ˈgrænmʌðə(r)
uncle|n|عم / خال|people||ˈʌŋkl
aunt|n|عمة / خالة|people||ɑːnt
cousin|n|ابن العم أو الخال|people||ˈkʌzn
parent|n|والد / والدة|people||ˈpeərənt
neighbor|n|جار|people|🏘️|ˈneɪbə(r)
guest|n|ضيف|people||gest
body|n|جسم|body|🧍|ˈbɒdi
arm|n|ذراع|body|💪|ɑːm
leg|n|ساق|body|🦵|leg
foot|n|قدم|body|🦶|fʊt
nose|n|أنف|body|👃|nəʊz
mouth|n|فم|body|👄|maʊθ
ear|n|أذن|body|👂|ɪə(r)
tooth|n|سِنّ|body|🦷|tuːθ
hair|n|شعر|body|💇|heə(r)
heart|n|قلب|body|❤️|hɑːt
finger|n|إصبع|body|☝️|ˈfɪŋgə(r)
shoulder|n|كتف|body||ˈʃəʊldə(r)
knee|n|ركبة|body||niː
doctor|n|طبيب|work|🧑‍⚕️|ˈdɒktə(r)
nurse|n|ممرض / ممرضة|work|🧑‍⚕️|nɜːs
hospital|n|مستشفى|places|🏥|ˈhɒspɪtl
sick|adj|مريض|body|🤒|sɪk
healthy|adj|بصحة جيدة / صحي|body|💪|ˈhelθi
medicine|n|دواء|body|💊|ˈmedsn
pain|n|ألم|body|🤕|peɪn
tired|adj|متعب|feelings|🥱|ˈtaɪəd
hungry|adj|جائع|food|😋|ˈhʌŋgri
thirsty|adj|عطشان|food||ˈθɜːsti
food|n|طعام|food|🍲|fuːd
bread|n|خبز|food|🍞|bred
rice|n|أرز|food|🍚|raɪs
milk|n|حليب|food|🥛|mɪlk
egg|n|بيضة|food|🥚|eg
meat|n|لحم|food|🥩|miːt
chicken|n|دجاج|food|🍗|ˈtʃɪkɪn
fish|n|سمك|food|🐟|fɪʃ
apple|n|تفاحة|food|🍎|ˈæpl
banana|n|موزة|food|🍌|bəˈnɑːnə
orange|n|برتقالة|food|🍊|ˈɒrɪndʒ
grape|n|حبة عنب|food|🍇|greɪp
date|n|تمرة / تاريخ|food|🌴|deɪt
lemon|n|ليمون|food|🍋|ˈlemən
tomato|n|طماطم|food|🍅|təˈmɑːtəʊ
potato|n|بطاطس|food|🥔|pəˈteɪtəʊ
carrot|n|جزر|food|🥕|ˈkærət
salad|n|سلطة|food|🥗|ˈsæləd
soup|n|حساء|food|🍲|suːp
cheese|n|جبن|food|🧀|tʃiːz
butter|n|زبدة|food|🧈|ˈbʌtə(r)
honey|n|عسل|food|🍯|ˈhʌni
sugar|n|سكر|food||ˈʃʊgə(r)
salt|n|ملح|food|🧂|sɔːlt
tea|n|شاي|food|🍵|tiː
coffee|n|قهوة|food|☕|ˈkɒfi
juice|n|عصير|food|🧃|dʒuːs
cake|n|كعكة|food|🍰|keɪk
breakfast|n|فطور|food|🥞|ˈbrekfəst
lunch|n|غداء|food|🥪|lʌntʃ
dinner|n|عشاء|food|🍽️|ˈdɪnə(r)
kitchen|n|مطبخ|home|🍳|ˈkɪtʃɪn
plate|n|طبق|home|🍽️|pleɪt
cup|n|كوب|home|☕|kʌp
glass|n|كأس / زجاج|home|🥛|glɑːs
spoon|n|ملعقة|home|🥄|spuːn
fork|n|شوكة|home|🍴|fɔːk
knife|n|سكين|home|🔪|naɪf
bottle|n|زجاجة|home|🍼|ˈbɒtl
box|n|صندوق|home|📦|bɒks
animal|n|حيوان|animals|🐾|ˈænɪml
cat|n|قطة|animals|🐱|kæt
dog|n|كلب|animals|🐶|dɒg
bird|n|طائر|animals|🐦|bɜːd
horse|n|حصان|animals|🐴|hɔːs
camel|n|جمل|animals|🐪|ˈkæml
cow|n|بقرة|animals|🐄|kaʊ
sheep|n|خروف|animals|🐑|ʃiːp
goat|n|ماعز|animals|🐐|gəʊt
lion|n|أسد|animals|🦁|ˈlaɪən
tiger|n|نمر|animals|🐯|ˈtaɪgə(r)
elephant|n|فيل|animals|🐘|ˈelɪfənt
monkey|n|قرد|animals|🐒|ˈmʌŋki
rabbit|n|أرنب|animals|🐰|ˈræbɪt
mouse|n|فأر|animals|🐭|maʊs
bear|n|دب|animals|🐻|beə(r)
duck|n|بطة|animals|🦆|dʌk
frog|n|ضفدع|animals|🐸|frɒg
snake|n|ثعبان|animals|🐍|sneɪk
bee|n|نحلة|animals|🐝|biː
ant|n|نملة|animals|🐜|ænt
butterfly|n|فراشة|animals|🦋|ˈbʌtəflaɪ
whale|n|حوت|animals|🐋|weɪl
turtle|n|سلحفاة|animals|🐢|ˈtɜːtl
zebra|n|حمار وحشي|animals|🦓|ˈzebrə
giraffe|n|زرافة|animals|🦒|dʒəˈrɑːf
fox|n|ثعلب|animals|🦊|fɒks
wolf|n|ذئب|animals|🐺|wʊlf
owl|n|بومة|animals|🦉|aʊl
eagle|n|نسر|animals|🦅|ˈiːgl
sun|n|شمس|nature|☀️|sʌn
moon|n|قمر|nature|🌙|muːn
star|n|نجمة|nature|⭐|stɑː(r)
sky|n|سماء|nature|🌌|skaɪ
cloud|n|سحابة|nature|☁️|klaʊd
rain|n|مطر|nature|🌧️|reɪn
wind|n|رياح|nature|🌬️|wɪnd
snow|n|ثلج|nature|❄️|snəʊ
weather|n|طقس|nature|🌦️|ˈweðə(r)
hot|adj|حار|nature|🔥|hɒt
cold|adj|بارد|nature|🥶|kəʊld
warm|adj|دافئ|nature||wɔːm
tree|n|شجرة|nature|🌳|triː
flower|n|زهرة|nature|🌸|ˈflaʊə(r)
grass|n|عشب|nature|🌿|grɑːs
sea|n|بحر|nature|🌊|siː
river|n|نهر|nature|🏞️|ˈrɪvə(r)
mountain|n|جبل|nature|⛰️|ˈmaʊntən
desert|n|صحراء|nature|🏜️|ˈdezət
beach|n|شاطئ|nature|🏖️|biːtʃ
bed|n|سرير|home|🛏️|bed
bedroom|n|غرفة نوم|home|🛏️|ˈbedruːm
bathroom|n|حمّام|home|🛁|ˈbɑːθruːm
window|n|نافذة|home|🪟|ˈwɪndəʊ
wall|n|جدار|home|🧱|wɔːl
floor|n|أرضية / طابق|home||flɔː(r)
garden|n|حديقة منزل|home|🏡|ˈgɑːdn
key|n|مفتاح|home|🔑|kiː
lamp|n|مصباح|home|💡|læmp
clock|n|ساعة حائط|home|🕰️|klɒk
sofa|n|أريكة|home|🛋️|ˈsəʊfə
mirror|n|مرآة|home|🪞|ˈmɪrə(r)
television|n|تلفاز|home|📺|ˈtelɪvɪʒn
shirt|n|قميص|clothes|👕|ʃɜːt
dress|n|فستان|clothes|👗|dres
shoe|n|حذاء|clothes|👟|ʃuː
sock|n|جورب|clothes|🧦|sɒk
hat|n|قبعة|clothes|👒|hæt
coat|n|معطف|clothes|🧥|kəʊt
jacket|n|سترة|clothes|🧥|ˈdʒækɪt
trousers|n|بنطال|clothes|👖|ˈtraʊzəz
glove|n|قفاز|clothes|🧤|glʌv
scarf|n|وشاح|clothes|🧣|skɑːf
glasses|n|نظارة|clothes|👓|ˈglɑːsɪz
uniform|n|زي موحد|clothes||ˈjuːnɪfɔːm
pocket|n|جيب|clothes||ˈpɒkɪt
color|n|لون|colors|🎨|ˈkʌlə(r)
red|adj|أحمر|colors|🔴|red
blue|adj|أزرق|colors|🔵|bluː
green|adj|أخضر|colors|🟢|griːn
yellow|adj|أصفر|colors|🟡|ˈjeləʊ
black|adj|أسود|colors|⚫|blæk
white|adj|أبيض|colors|⚪|waɪt
brown|adj|بني|colors|🟤|braʊn
pink|adj|وردي|colors||pɪŋk
purple|adj|بنفسجي|colors|🟣|ˈpɜːpl
gray|adj|رمادي|colors||greɪ
circle|n|دائرة|colors|⭕|ˈsɜːkl
square|n|مربع|colors|🟥|skweə(r)
triangle|n|مثلث|colors|🔺|ˈtraɪæŋgl
shape|n|شكل|colors|🔷|ʃeɪp
four|num|أربعة|numbers|4️⃣|fɔː(r)
five|num|خمسة|numbers|5️⃣|faɪv
six|num|ستة|numbers|6️⃣|sɪks
seven|num|سبعة|numbers|7️⃣|ˈsevn
eight|num|ثمانية|numbers|8️⃣|eɪt
nine|num|تسعة|numbers|9️⃣|naɪn
ten|num|عشرة|numbers|🔟|ten
hundred|num|مئة|numbers|💯|ˈhʌndrəd
today|adv|اليوم|numbers|📅|təˈdeɪ
tomorrow|adv|غدًا|numbers||təˈmɒrəʊ
yesterday|adv|أمس|numbers||ˈjestədeɪ
morning|n|صباح|numbers|🌅|ˈmɔːnɪŋ
afternoon|n|بعد الظهر|numbers||ˌɑːftəˈnuːn
evening|n|مساء|numbers|🌆|ˈiːvnɪŋ
week|n|أسبوع|numbers|🗓️|wiːk
weekend|n|عطلة نهاية الأسبوع|numbers||ˌwiːkˈend
minute|n|دقيقة|numbers|⏱️|ˈmɪnɪt
Sunday|n|الأحد|numbers||ˈsʌndeɪ
Monday|n|الاثنين|numbers||ˈmʌndeɪ
Tuesday|n|الثلاثاء|numbers||ˈtjuːzdeɪ
Wednesday|n|الأربعاء|numbers||ˈwenzdeɪ
Thursday|n|الخميس|numbers||ˈθɜːzdeɪ
Friday|n|الجمعة|numbers||ˈfraɪdeɪ
Saturday|n|السبت|numbers||ˈsætədeɪ
summer|n|صيف|nature|🏖️|ˈsʌmə(r)
winter|n|شتاء|nature|⛄|ˈwɪntə(r)
spring|n|ربيع|nature|🌷|sprɪŋ
autumn|n|خريف|nature|🍂|ˈɔːtəm
street|n|شارع|places|🛣️|striːt
road|n|طريق|places|🛣️|rəʊd
park|n|حديقة عامة|places|🏞️|pɑːk
market|n|سوق|places|🛒|ˈmɑːkɪt
shop|n|متجر|places|🏪|ʃɒp
bank|n|بنك / مصرف|places|🏦|bæŋk
mosque|n|مسجد|places|🕌|mɒsk
museum|n|متحف|places|🏛️|mjuˈziːəm
restaurant|n|مطعم|places|🍴|ˈrestrɒnt
hotel|n|فندق|places|🏨|həʊˈtel
airport|n|مطار|travel|🛫|ˈeəpɔːt
station|n|محطة|travel|🚉|ˈsteɪʃn
village|n|قرية|places|🏘️|ˈvɪlɪdʒ
bridge|n|جسر|places|🌉|brɪdʒ
building|n|مبنى|places|🏢|ˈbɪldɪŋ
office|n|مكتب (مكان عمل)|work|🏢|ˈɒfɪs
farm|n|مزرعة|places|🚜|fɑːm
zoo|n|حديقة حيوان|places|🦁|zuː
bus|n|حافلة|travel|🚌|bʌs
train|n|قطار|travel|🚆|treɪn
plane|n|طائرة|travel|✈️|pleɪn
ship|n|سفينة|travel|🚢|ʃɪp
boat|n|قارب|travel|⛵|bəʊt
bike|n|دراجة|travel|🚲|baɪk
taxi|n|سيارة أجرة|travel|🚕|ˈtæksi
ticket|n|تذكرة|travel|🎫|ˈtɪkɪt
trip|n|رحلة|travel|🧳|trɪp
travel|v|يسافر|travel|🧳|ˈtrævl
left|n|اليسار|travel|⬅️|left
near|prep|قريب من|places||nɪə(r)
sad|adj|حزين|feelings|😢|sæd
angry|adj|غاضب|feelings|😠|ˈæŋgri
afraid|adj|خائف|feelings|😨|əˈfreɪd
excited|adj|متحمس|feelings|🤩|ɪkˈsaɪtɪd
bored|adj|ضَجِر / ملول|feelings|😑|bɔːd
surprised|adj|متفاجئ|feelings|😮|səˈpraɪzd
proud|adj|فخور|feelings||praʊd
nice|adj|لطيف|feelings|🙂|naɪs
beautiful|adj|جميل|feelings|🌺|ˈbjuːtɪfl
easy|adj|سهل|feelings||ˈiːzi
difficult|adj|صعب|feelings||ˈdɪfɪkəlt
fast|adj|سريع|feelings|⚡|fɑːst
slow|adj|بطيء|feelings|🐢|sləʊ
tall|adj|طويل القامة|feelings||tɔːl
short|adj|قصير|feelings||ʃɔːt
strong|adj|قوي|feelings|💪|strɒŋ
weak|adj|ضعيف|feelings||wiːk
rich|adj|غني|feelings||rɪtʃ
poor|adj|فقير|feelings||pɔː(r)
dirty|adj|متّسخ|feelings||ˈdɜːti
full|adj|ممتلئ|feelings||fʊl
empty|adj|فارغ|feelings||ˈempti
quiet|adj|هادئ|feelings|🤫|ˈkwaɪət
loud|adj|صاخب / عالي الصوت|feelings|📢|laʊd
heavy|adj|ثقيل|feelings|🏋️|ˈhevi
light|n|ضوء|home|💡|laɪt
safe|adj|آمن|feelings||seɪf
dangerous|adj|خطير|feelings|⚠️|ˈdeɪndʒərəs
friendly|adj|ودود|feelings|😊|ˈfrendli
funny|adj|مضحك|feelings|😂|ˈfʌni
smart|adj|ذكي|feelings|🧠|smɑːt
careful|adj|حذِر|feelings||ˈkeəfl
busy|adj|مشغول|feelings||ˈbɪzi
free|adj|حر / مجاني|feelings||friː
ready|adj|جاهز|feelings||ˈredi
favorite|adj|مفضّل|feelings|⭐|ˈfeɪvərɪt
different|adj|مختلف|grammar||ˈdɪfrənt
real|adj|حقيقي|grammar||rɪəl
true|adj|صحيح / حقيقي|grammar||truː
wrong|adj|خاطئ|grammar|❌|rɒŋ
best|adj|الأفضل|feelings|🏅|best
better|adj|أفضل|feelings||ˈbetə(r)
bad|adj|سيئ|feelings|👎|bæd
cheap|adj|رخيص|places||tʃiːp
expensive|adj|غالٍ / مرتفع الثمن|places|💎|ɪkˈspensɪv
sure|adj|متأكد|feelings||ʃʊə(r)
hard|adj|صعب / صلب|feelings||hɑːd
soft|adj|ناعم / ليّن|feelings||sɒft
dark|adj|مظلم / داكن|colors|🌑|dɑːk
engineer|n|مهندس|work|👷|ˌendʒɪˈnɪə(r)
pilot|n|طيار|work|🧑‍✈️|ˈpaɪlət
farmer|n|مزارع|work|🧑‍🌾|ˈfɑːmə(r)
police|n|شرطة|work|👮|pəˈliːs
driver|n|سائق|work||ˈdraɪvə(r)
chef|n|طاهٍ|work|🧑‍🍳|ʃef
scientist|n|عالِم|work|🧑‍🔬|ˈsaɪəntɪst
artist|n|فنان|work|🧑‍🎨|ˈɑːtɪst
writer|n|كاتب|work||ˈraɪtə(r)
dentist|n|طبيب أسنان|work|🦷|ˈdentɪst
firefighter|n|رجل إطفاء|work|🧑‍🚒|ˈfaɪəfaɪtə(r)
manager|n|مدير|work||ˈmænɪdʒə(r)
worker|n|عامل|work|👷|ˈwɜːkə(r)
company|n|شركة|work|🏢|ˈkʌmpəni
meeting|n|اجتماع|work||ˈmiːtɪŋ
problem|n|مشكلة|work||ˈprɒbləm
plan|n|خطة|work|🗒️|plæn
team|n|فريق|sports|👥|tiːm
ball|n|كرة|sports|⚽|bɔːl
football|n|كرة القدم|sports|⚽|ˈfʊtbɔːl
basketball|n|كرة السلة|sports|🏀|ˈbɑːskɪtbɔːl
tennis|n|التنس|sports|🎾|ˈtenɪs
race|n|سباق|sports|🏁|reɪs
player|n|لاعب|sports||ˈpleɪə(r)
match|n|مباراة|sports||mætʃ
goal|n|هدف|sports|🥅|gəʊl
hobby|n|هواية|sports||ˈhɒbi
camera|n|كاميرا|sports|📷|ˈkæmərə
film|n|فيلم|sports|🎬|fɪlm
song|n|أغنية|sports|🎶|sɒŋ
party|n|حفلة|people|🎉|ˈpɑːti
gift|n|هدية|people|🎁|gɪft
holiday|n|عطلة|travel|🏝️|ˈhɒlədeɪ
visit|v|يزور|travel||ˈvɪzɪt
arrive|v|يصل|travel||əˈraɪv
return|v|يعود|travel||rɪˈtɜːn
finish|v|ينهي|actions|🏁|ˈfɪnɪʃ
start|v|يبدأ|actions|🚦|stɑːt
choose|v|يختار|actions||tʃuːz
decide|v|يقرر|actions||dɪˈsaɪd
agree|v|يوافق|actions|👍|əˈgriː
explain|v|يشرح|school||ɪkˈspleɪn
practice|v|يتدرّب|school||ˈpræktɪs
spell|v|يتهجّى|school|🔤|spel
repeat|v|يكرّر|school|🔁|rɪˈpiːt
check|v|يتحقق|school|✔️|tʃek
share|v|يشارك|people||ʃeə(r)
smile|v|يبتسم|feelings|😊|smaɪl
laugh|v|يضحك|feelings|😆|lɑːf
cry|v|يبكي|feelings|😭|kraɪ
hope|v|يأمل|feelings||həʊp
believe|v|يصدّق / يؤمن|actions||bɪˈliːv
happen|v|يحدث|grammar||ˈhæpən
turn|v|يدير / ينعطف|actions|↩️|tɜːn
fall|v|يسقط|actions||fɔːl
throw|v|يرمي|sports||θrəʊ
catch|v|يلتقط / يمسك|sports||kætʃ
kick|v|يركل|sports|🦵|kɪk
climb|v|يتسلّق|sports|🧗|klaɪm
push|v|يدفع|actions||pʊʃ
pull|v|يسحب|actions||pʊl
fill|v|يملأ|actions||fɪl
break|v|يكسر|actions||breɪk
fix|v|يُصلح|work|🔧|fɪks
sell|v|يبيع|work||sel
borrow|v|يستعير|school||ˈbɒrəʊ
teach|v|يعلّم|school|🧑‍🏫|tiːtʃ
paint|v|يلوّن / يدهن|school|🖌️|peɪnt
plant|n|نبات|nature|🪴|plɑːnt
leaf|n|ورقة شجر|nature|🍃|liːf
stone|n|حجر|nature|🪨|stəʊn
fire|n|نار|nature|🔥|ˈfaɪə(r)
air|n|هواء|nature||eə(r)
earth|n|الأرض|nature|🌍|ɜːθ
island|n|جزيرة|nature|🏝️|ˈaɪlənd
lake|n|بحيرة|nature||leɪk
forest|n|غابة|nature|🌲|ˈfɒrɪst
rainbow|n|قوس قزح|nature|🌈|ˈreɪnbəʊ
storm|n|عاصفة|nature|⛈️|stɔːm
planet|n|كوكب|nature|🪐|ˈplænɪt
space|n|فضاء|nature|🚀|speɪs
energy|n|طاقة|school|⚡|ˈenədʒi
internet|n|الإنترنت|school|🌐|ˈɪntənet
email|n|بريد إلكتروني|work|📧|ˈiːmeɪl
message|n|رسالة|work|💬|ˈmesɪdʒ
news|n|أخبار|work|📰|njuːz
price|n|سعر|places|🏷️|praɪs
card|n|بطاقة|school|🃏|kɑːd
gold|n|ذهب|colors|🥇|gəʊld
silver|n|فضة|colors|🥈|ˈsɪlvə(r)
twenty|num|عشرون|numbers||ˈtwenti
thousand|num|ألف|numbers||ˈθaʊznd
half|n|نصف|numbers|🌓|hɑːf
second|adj|ثانٍ|numbers|🥈|ˈsekənd
third|adj|ثالث|numbers|🥉|θɜːd
always|adv|دائمًا|grammar||ˈɔːlweɪz
usually|adv|عادةً|grammar||ˈjuːʒuəli
sometimes|adv|أحيانًا|grammar||ˈsʌmtaɪmz
often|adv|غالبًا|grammar||ˈɒfn
again|adv|مرة أخرى|grammar|🔁|əˈgen
soon|adv|قريبًا|grammar||suːn
late|adj|متأخر|numbers||leɪt
under|prep|تحت|grammar|⬇️|ˈʌndə(r)
behind|prep|خلف|grammar||bɪˈhaɪnd
above|prep|فوق|grammar|⬆️|əˈbʌv
inside|prep|داخل|grammar||ˌɪnˈsaɪd
outside|adv|في الخارج|grammar||ˌaʊtˈsaɪd
before|prep|قبل|grammar||bɪˈfɔː(r)
please|int|من فضلك|people|🙏|pliːz
thanks|int|شكرًا|people|🙏|θæŋks
hello|int|مرحبًا|people|👋|həˈləʊ
goodbye|int|مع السلامة|people|👋|ˌgʊdˈbaɪ
sorry|adj|آسف|feelings|😔|ˈsɒri
yes|int|نعم|grammar|✔️|jes
atom|n|ذرّة|science|⚛️|ˈætəm
molecule|n|جزيء|science|🧪|ˈmɒlɪkjuːl
physics|n|فيزياء|science|🔭|ˈfɪzɪks
chemistry|n|كيمياء|science|🧪|ˈkemɪstri
biology|n|أحياء|science|🧬|baɪˈɒlədʒi
gravity|n|جاذبية|science|🍎|ˈgrævəti
magnet|n|مغناطيس|science|🧲|ˈmægnət
electricity|n|كهرباء|science|⚡|ɪˌlekˈtrɪsəti
circuit|n|دائرة كهربائية|science|🔌|ˈsɜːkɪt
telescope|n|تلسكوب / مقراب|science|🔭|ˈtelɪskəʊp
microscope|n|مجهر|science|🔬|ˈmaɪkrəskəʊp
laboratory|n|مختبر|science|🧪|ləˈbɒrətri
experiment|n|تجربة علمية|science|🔬|ɪkˈsperɪmənt
hypothesis|n|فرضية|science|💭|haɪˈpɒθəsɪs
theory|n|نظرية|science|📘|ˈθɪəri
evidence|n|دليل علمي|science|🔍|ˈevɪdəns
formula|n|صيغة / معادلة|science|📐|ˈfɔːmjələ
equation|n|معادلة رياضية|science|➗|ɪˈkweɪʒn
element|n|عنصر كيميائي|science|⚛️|ˈelɪmənt
compound|n|مركّب كيميائي|science|🧪|ˈkɒmpaʊnd
reaction|n|تفاعل|science|⚗️|riˈækʃn
acid|n|حمض|science|🧪|ˈæsɪd
oxygen|n|أكسجين|science|🫧|ˈɒksɪdʒən
hydrogen|n|هيدروجين|science|🫧|ˈhaɪdrədʒən
carbon|n|كربون|science|🪨|ˈkɑːbən
nitrogen|n|نيتروجين|science|🫧|ˈnaɪtrədʒən
metal|n|معدن / فلز|science|⚙️|ˈmetl
liquid|n|سائل|science|💧|ˈlɪkwɪd
solid|adj|صلب|science|🧱|ˈsɒlɪd
gas|n|غاز|science|💨|gæs
vapor|n|بخار|science|🌫️|ˈveɪpə(r)
crystal|n|بلورة|science|💎|ˈkrɪstl
temperature|n|درجة الحرارة|science|🌡️|ˈtemprətʃə(r)
pressure|n|ضغط|science|🧭|ˈpreʃə(r)
volume|n|حجم|science|📦|ˈvɒljuːm
density|n|كثافة|science|⚖️|ˈdensəti
mass|n|كتلة|science|⚖️|mæs
weight|n|وزن|science|🏋️|weɪt
force|n|قوة|science|💪|fɔːs
motion|n|حركة|science|🏃|ˈməʊʃn
speed|n|سرعة|science|⚡|spiːd
velocity|n|سرعة متجهة|science|🚀|vəˈlɒsəti
friction|n|احتكاك|science|🔥|ˈfrɪkʃn
wave|n|موجة|science|🌊|weɪv
sound|n|صوت|science|🔊|saʊnd
spectrum|n|طيف|science|🌈|ˈspektrəm
radiation|n|إشعاع|science|☢️|ˌreɪdiˈeɪʃn
laser|n|ليزر|science|🔦|ˈleɪzə(r)
battery|n|بطارية|science|🔋|ˈbætri
solar|adj|شمسي|science|☀️|ˈsəʊlə(r)
nuclear|adj|نووي|science|⚛️|ˈnjuːkliə(r)
fossil|n|أحفورة|science|🦴|ˈfɒsl
climate|n|مناخ|science|🌍|ˈklaɪmət
ecosystem|n|نظام بيئي|science|🌿|ˈiːkəʊsɪstəm
habitat|n|موطن بيئي|science|🏕️|ˈhæbɪtæt
species|n|نوع حيوي|science|🦋|ˈspiːʃiːz
cell|n|خلية|science|🧫|sel
tissue|n|نسيج حيوي|science|🧬|ˈtɪʃuː
organ|n|عضو حيوي|science|🫀|ˈɔːgən
gene|n|جين / مورّثة|science|🧬|dʒiːn
protein|n|بروتين|science|🧬|ˈprəʊtiːn
vitamin|n|فيتامين|science|🍊|ˈvɪtəmɪn
bacteria|n|بكتيريا|science|🦠|bækˈtɪəriə
virus|n|فيروس|science|🦠|ˈvaɪrəs
vaccine|n|لقاح|science|💉|ˈvæksiːn
skeleton|n|هيكل عظمي|science|🦴|ˈskelɪtn
muscle|n|عضلة|science|💪|ˈmʌsl
nerve|n|عصب|science|⚡|nɜːv
brain|n|دماغ|science|🧠|breɪn
lung|n|رئة|science|🫁|lʌŋ
stomach|n|معدة|science|🫀|ˈstʌmək
blood|n|دم|science|🩸|blʌd
digestion|n|هضم|science|🍽️|daɪˈdʒestʃən
photosynthesis|n|بناء ضوئي|science|🌱|ˌfəʊtəʊˈsɪnθəsɪs
pollen|n|حبوب اللقاح|science|🌼|ˈpɒlən
root|n|جذر|science|🌱|ruːt
stem|n|ساق النبات|science|🌿|stem
seed|n|بذرة|science|🌰|siːd
soil|n|تربة|science|🪴|sɔɪl
mineral|n|معدن طبيعي|science|🪨|ˈmɪnərəl
volcano|n|بركان|science|🌋|vɒlˈkeɪnəʊ
earthquake|n|زلزال|science|🌍|ˈɜːθkweɪk
glacier|n|نهر جليدي|science|🧊|ˈglæsiə(r)
tide|n|مدّ وجزر|science|🌊|taɪd
orbit|n|مدار فلكي|science|🪐|ˈɔːbɪt
galaxy|n|مجرة|science|🌌|ˈgæləksi
comet|n|مذنب|science|☄️|ˈkɒmɪt
asteroid|n|كويكب|science|☄️|ˈæstərɔɪd
eclipse|n|كسوف / خسوف|science|🌑|ɪˈklɪps
atmosphere|n|غلاف جوي|science|🌐|ˈætməsfɪə(r)
ozone|n|أوزون|science|🛡️|ˈəʊzəʊn
horizon|n|أفق|science|🌅|həˈraɪzn
compass|n|بوصلة|science|🧭|ˈkʌmpəs
thermometer|n|ميزان حرارة|science|🌡️|θəˈmɒmɪtə(r)
scale|n|ميزان / مقياس|science|⚖️|skeɪl
graph|n|رسم بياني|science|📈|grɑːf
sample|n|عيّنة|science|🧪|ˈsɑːmpl
observe|v|يلاحظ|science|👁️|əbˈzɜːv
measure|v|يقيس|science|📏|ˈmeʒə(r)
predict|v|يتنبّأ|science|🔮|prɪˈdɪkt
dissolve|v|يذوب / يُذيب|science|💧|dɪˈzɒlv
evaporate|v|يتبخّر|science|🌫️|ɪˈvæpəreɪt
freeze|v|يتجمّد|science|❄️|friːz
melt|v|ينصهر / يذوب|science|🫠|melt
boil|v|يغلي|science|♨️|bɔɪl
expand|v|يتمدّد / يتوسّع|science|↔️|ɪkˈspænd
reflect|v|يعكس|science|🪞|rɪˈflekt
absorb|v|يمتص|science|🧽|əbˈzɔːb
recycle|v|يعيد التدوير|science|♻️|ˌriːˈsaɪkl
pollute|v|يلوّث|science|🏭|pəˈluːt
conserve|v|يحافظ على|science|🌱|kənˈsɜːv
software|n|برمجيات|tech|💿|ˈsɒftweə(r)
hardware|n|عتاد حاسوبي|tech|🖥️|ˈhɑːdweə(r)
algorithm|n|خوارزمية|tech|🧩|ˈælgərɪðəm
code|n|شيفرة برمجية|tech|💻|kəʊd
program|n|برنامج|tech|🖥️|ˈprəʊgræm
developer|n|مطوّر برمجيات|tech|👨‍💻|dɪˈveləpə(r)
database|n|قاعدة بيانات|tech|🗄️|ˈdeɪtəbeɪs
server|n|خادم|tech|🖥️|ˈsɜːvə(r)
network|n|شبكة|tech|🌐|ˈnetwɜːk
browser|n|متصفح|tech|🌐|ˈbraʊzə(r)
website|n|موقع إلكتروني|tech|🌐|ˈwebsaɪt
link|n|رابط|tech|🔗|lɪŋk
search|v|يبحث|tech|🔎|sɜːtʃ
download|v|يحمّل (تنزيل)|tech|⬇️|ˌdaʊnˈləʊd
upload|v|يرفع ملفًا|tech|⬆️|ˌʌpˈləʊd
install|v|يثبّت برنامجًا|tech|📥|ɪnˈstɔːl
update|v|يحدّث|tech|🔄|ˌʌpˈdeɪt
upgrade|v|يرقّي|tech|⬆️|ˌʌpˈgreɪd
backup|n|نسخة احتياطية|tech|💾|ˈbækʌp
storage|n|تخزين|tech|💾|ˈstɔːrɪdʒ
memory|n|ذاكرة|tech|🧠|ˈmeməri
processor|n|معالج حاسوبي|tech|🖥️|ˈprəʊsesə(r)
chip|n|شريحة إلكترونية|tech|🔌|tʃɪp
screen|n|شاشة|tech|🖥️|skriːn
monitor|n|شاشة عرض|tech|🖥️|ˈmɒnɪtə(r)
keyboard|n|لوحة مفاتيح|tech|⌨️|ˈkiːbɔːd
printer|n|طابعة|tech|🖨️|ˈprɪntə(r)
scanner|n|ماسح ضوئي|tech|📠|ˈskænə(r)
speaker|n|مكبر صوت|tech|🔊|ˈspiːkə(r)
microphone|n|ميكروفون|tech|🎙️|ˈmaɪkrəfəʊn
headphone|n|سماعة رأس|tech|🎧|ˈhedfəʊn
cable|n|كابل / سلك|tech|🔌|ˈkeɪbl
charger|n|شاحن|tech|🔋|ˈtʃɑːdʒə(r)
plug|n|قابس كهربائي|tech|🔌|plʌg
wireless|adj|لاسلكي|tech|📶|ˈwaɪələs
signal|n|إشارة|tech|📶|ˈsɪgnəl
router|n|موجّه شبكة|tech|📡|ˈruːtə(r)
satellite|n|قمر صناعي|tech|🛰️|ˈsætəlaɪt
radar|n|رادار|tech|📡|ˈreɪdɑː(r)
sensor|n|مستشعر / حساس|tech|📡|ˈsensə(r)
robot|n|روبوت|tech|🤖|ˈrəʊbɒt
automation|n|أتمتة|tech|⚙️|ˌɔːtəˈmeɪʃn
artificial|adj|اصطناعي|tech|🤖|ˌɑːtɪˈfɪʃl
intelligence|n|ذكاء|tech|🧠|ɪnˈtelɪdʒəns
virtual|adj|افتراضي|tech|🥽|ˈvɜːtʃuəl
digital|adj|رقمي|tech|💻|ˈdɪdʒɪtl
cyber|adj|سيبراني / إلكتروني|tech|🛡️|ˈsaɪbə(r)
security|n|أمن|tech|🔒|sɪˈkjʊərəti
password|n|كلمة مرور|tech|🔑|ˈpɑːswɜːd
encrypt|v|يشفّر|tech|🔐|ɪnˈkrɪpt
firewall|n|جدار حماية|tech|🛡️|ˈfaɪəwɔːl
privacy|n|خصوصية|tech|🔒|ˈprɪvəsi
account|n|حساب|tech|👤|əˈkaʊnt
profile|n|ملف شخصي|tech|👤|ˈprəʊfaɪl
login|n|تسجيل دخول|tech|🔑|ˈlɒgɪn
setting|n|إعداد|tech|⚙️|ˈsetɪŋ
menu|n|قائمة|tech|📋|ˈmenjuː
button|n|زر|tech|🔘|ˈbʌtn
icon|n|أيقونة|tech|🖼️|ˈaɪkɒn
cursor|n|مؤشر|tech|🖱️|ˈkɜːsə(r)
click|v|ينقر|tech|🖱️|klɪk
scroll|v|يمرّر الصفحة|tech|📜|skrəʊl
swipe|v|يسحب باللمس|tech|👆|swaɪp
zoom|v|يكبّر / يقرّب|tech|🔍|zuːm
file|n|ملف|tech|📄|faɪl
folder|n|مجلد|tech|📁|ˈfəʊldə(r)
document|n|مستند|tech|📄|ˈdɒkjumənt
spreadsheet|n|جدول بيانات|tech|📊|ˈspredʃiːt
presentation|n|عرض تقديمي|tech|📽️|ˌpreznˈteɪʃn
chart|n|مخطط بياني|tech|📊|tʃɑːt
audio|n|صوت مسجّل|tech|🔊|ˈɔːdiəʊ
video|n|فيديو|tech|🎬|ˈvɪdiəʊ
stream|v|يبثّ مباشرًا|tech|📡|striːm
podcast|n|بودكاست|tech|🎙️|ˈpɒdkɑːst
blog|n|مدونة|tech|✍️|blɒg
forum|n|منتدى|tech|💬|ˈfɔːrəm
chat|v|يدردش|tech|💬|tʃæt
notification|n|إشعار|tech|🔔|ˌnəʊtɪfɪˈkeɪʃn
alert|n|تنبيه|tech|🚨|əˈlɜːt
comment|n|تعليق|tech|💬|ˈkɒment
post|n|منشور|tech|📝|pəʊst
tag|n|وسم|tech|🏷️|tæg
filter|n|مرشّح / فلتر|tech|🔍|ˈfɪltə(r)
platform|n|منصة|tech|🌐|ˈplætfɔːm
interface|n|واجهة مستخدم|tech|🖥️|ˈɪntəfeɪs
app|n|تطبيق|tech|📱|æp
device|n|جهاز|tech|📱|dɪˈvaɪs
gadget|n|أداة إلكترونية|tech|⌚|ˈgædʒɪt
tablet|n|جهاز لوحي|tech|📱|ˈtæblət
laptop|n|حاسوب محمول|tech|💻|ˈlæptɒp
desktop|n|حاسوب مكتبي|tech|🖥️|ˈdesktɒp
smartphone|n|هاتف ذكي|tech|📱|ˈsmɑːtfəʊn
drone|n|طائرة مسيّرة|tech|🛸|drəʊn
pixel|n|بكسل / نقطة صورة|tech|🟩|ˈpɪksl
resolution|n|دقة العرض|tech|🖼️|ˌrezəˈluːʃn
bandwidth|n|عرض النطاق|tech|📶|ˈbændwɪdθ
debug|v|يصلح أخطاء البرمجة|tech|🐛|ˌdiːˈbʌg
compile|v|يترجم الشيفرة|tech|⚙️|kəmˈpaɪl
deploy|v|ينشر التطبيق|tech|🚀|dɪˈplɔɪ
simulate|v|يحاكي|tech|🧪|ˈsɪmjuleɪt
data|n|بيانات|tech|📊|ˈdeɪtə
analyze|v|يحلّل|academic|🔍|ˈænəlaɪz
evaluate|v|يقوّم / يقيّم|academic|📋|ɪˈvæljueɪt
interpret|v|يفسّر|academic|💡|ɪnˈtɜːprɪt
summarize|v|يلخّص|academic|📝|ˈsʌməraɪz
synthesize|v|يدمج ويركّب|academic|🧩|ˈsɪnθəsaɪz
compare|v|يقارن|academic|⚖️|kəmˈpeə(r)
contrast|v|يبيّن الفروق|academic|↔️|kənˈtrɑːst
classify|v|يصنّف|academic|🗂️|ˈklæsɪfaɪ
define|v|يعرّف|academic|📖|dɪˈfaɪn
describe|v|يصف|academic|✍️|dɪˈskraɪb
illustrate|v|يوضّح بأمثلة|academic|🎨|ˈɪləstreɪt
demonstrate|v|يبرهن / يعرض|academic|📊|ˈdemənstreɪt
prove|v|يثبت|academic|✅|pruːv
justify|v|يبرّر|academic|⚖️|ˈdʒʌstɪfaɪ
argue|v|يجادل / يناقش|academic|🗣️|ˈɑːgjuː
persuade|v|يقنع|academic|💬|pəˈsweɪd
debate|n|مناظرة|academic|🎤|dɪˈbeɪt
conclude|v|يستنتج / يختم|academic|🏁|kənˈkluːd
infer|v|يستدلّ|academic|🔎|ɪnˈfɜː(r)
deduce|v|يستنبط|academic|🧠|dɪˈdjuːs
assume|v|يفترض|academic|💭|əˈsjuːm
propose|v|يقترح|academic|💡|prəˈpəʊz
recommend|v|يوصي بـ|academic|👍|ˌrekəˈmend
emphasize|v|يؤكّد على|academic|❗|ˈemfəsaɪz
highlight|v|يُبرز|academic|🖍️|ˈhaɪlaɪt
clarify|v|يوضّح|academic|💡|ˈklærəfaɪ
investigate|v|يحقق / يستقصي|academic|🔍|ɪnˈvestɪgeɪt
examine|v|يفحص|academic|🔬|ɪgˈzæmɪn
explore|v|يستكشف|academic|🧭|ɪkˈsplɔː(r)
discover|v|يكتشف|academic|🌟|dɪˈskʌvə(r)
invent|v|يخترع|academic|💡|ɪnˈvent
create|v|ينشئ / يبدع|academic|✨|kriˈeɪt
design|v|يصمّم|academic|📐|dɪˈzaɪn
develop|v|يطوّر|academic|📈|dɪˈveləp
establish|v|يؤسّس|academic|🏛️|ɪˈstæblɪʃ
maintain|v|يحافظ / يصون|academic|🔧|meɪnˈteɪn
achieve|v|يحقق إنجازًا|academic|🏆|əˈtʃiːv
accomplish|v|ينجز|academic|🎯|əˈkʌmplɪʃ
improve|v|يحسّن|academic|📈|ɪmˈpruːv
enhance|v|يعزّز|academic|✨|ɪnˈhɑːns
increase|v|يزيد|academic|⬆️|ɪnˈkriːs
decrease|v|ينقص|academic|⬇️|dɪˈkriːs
reduce|v|يقلّل|academic|📉|rɪˈdjuːs
decline|v|يتراجع / يرفض|academic|📉|dɪˈklaɪn
fluctuate|v|يتذبذب|academic|〰️|ˈflʌktʃueɪt
adapt|v|يتكيّف|academic|🦎|əˈdæpt
transform|v|يحوّل|academic|🔄|trænsˈfɔːm
evolve|v|يتطوّر تدريجيًا|academic|🌱|ɪˈvɒlv
influence|n|تأثير|academic|🌊|ˈɪnfluəns
affect|v|يؤثر في|academic|⚡|əˈfekt
impact|n|أثر قوي|academic|💥|ˈɪmpækt
contribute|v|يسهم|academic|🤝|kənˈtrɪbjuːt
participate|v|يشارك|academic|🙋|pɑːˈtɪsɪpeɪt
collaborate|v|يتعاون|academic|🤝|kəˈlæbəreɪt
cooperate|v|يتعاون معًا|academic|🤝|kəʊˈɒpəreɪt
negotiate|v|يفاوض|academic|🗣️|nɪˈgəʊʃieɪt
communicate|v|يتواصل|academic|💬|kəˈmjuːnɪkeɪt
express|v|يعبّر|academic|🗣️|ɪkˈspres
indicate|v|يشير إلى|academic|👉|ˈɪndɪkeɪt
represent|v|يمثّل|academic|🏷️|ˌreprɪˈzent
reveal|v|يكشف|academic|👁️|rɪˈviːl
confirm|v|يؤكّد|academic|✅|kənˈfɜːm
verify|v|يتحقق من صحة|academic|✔️|ˈverɪfaɪ
challenge|n|تحدٍّ|academic|🏔️|ˈtʃælɪndʒ
oppose|v|يعارض|academic|✋|əˈpəʊz
support|v|يدعم|academic|🤝|səˈpɔːt
assist|v|يساعد|academic|🙌|əˈsɪst
facilitate|v|ييسّر|academic|🛤️|fəˈsɪlɪteɪt
enable|v|يمكّن|academic|🔑|ɪˈneɪbl
prevent|v|يمنع|academic|🚫|prɪˈvent
restrict|v|يقيّد|academic|🚧|rɪˈstrɪkt
limit|n|حدّ|academic|📏|ˈlɪmɪt
eliminate|v|يزيل تمامًا|academic|🗑️|ɪˈlɪmɪneɪt
resolve|v|يحلّ (مشكلة)|academic|✅|rɪˈzɒlv
overcome|v|يتغلّب على|academic|🏆|ˌəʊvəˈkʌm
manage|v|يدير|academic|📋|ˈmænɪdʒ
organize|v|ينظّم|academic|🗂️|ˈɔːgənaɪz
coordinate|v|ينسّق|academic|🔗|kəʊˈɔːdɪneɪt
prioritize|v|يرتّب الأولويات|academic|📌|praɪˈɒrətaɪz
allocate|v|يخصّص|academic|📦|ˈæləkeɪt
distribute|v|يوزّع|academic|📬|dɪˈstrɪbjuːt
consume|v|يستهلك|academic|🍽️|kənˈsjuːm
produce|v|ينتج|academic|🏭|prəˈdjuːs
generate|v|يولّد|academic|⚡|ˈdʒenəreɪt
supply|n|إمداد / عرض|academic|📦|səˈplaɪ
demand|n|طلب|academic|📈|dɪˈmɑːnd
export|v|يصدّر|academic|🚢|ɪkˈspɔːt
import|v|يستورد|academic|🚢|ɪmˈpɔːt
invest|v|يستثمر|academic|💰|ɪnˈvest
budget|n|ميزانية|academic|💵|ˈbʌdʒɪt
profit|n|ربح|academic|📈|ˈprɒfɪt
benefit|n|فائدة|academic|🎁|ˈbenɪfɪt
advantage|n|ميزة|academic|👍|ədˈvɑːntɪdʒ
disadvantage|n|عيب / سلبية|academic|👎|ˌdɪsədˈvɑːntɪdʒ
consequence|n|نتيجة / عاقبة|academic|➡️|ˈkɒnsɪkwəns
outcome|n|مخرَج / نتيجة|academic|🎯|ˈaʊtkʌm
result|n|نتيجة|academic|📊|rɪˈzʌlt
factor|n|عامل مؤثّر|academic|🧩|ˈfæktə(r)
cause|n|سبب|academic|❓|kɔːz
effect|n|أثر / نتيجة|academic|⚡|ɪˈfekt
reason|n|سبب / منطق|academic|💡|ˈriːzn
purpose|n|غرض / هدف|academic|🎯|ˈpɜːpəs
objective|n|هدف محدد|academic|🎯|əbˈdʒektɪv
strategy|n|استراتيجية|academic|♟️|ˈstrætədʒi
method|n|طريقة / منهج|academic|📐|ˈmeθəd
approach|n|مقاربة / أسلوب|academic|🛤️|əˈprəʊtʃ
technique|n|تقنية / أسلوب|academic|🛠️|tekˈniːk
procedure|n|إجراء|academic|📋|prəˈsiːdʒə(r)
process|n|عملية|academic|⚙️|ˈprəʊses
system|n|نظام|academic|🏗️|ˈsɪstəm
structure|n|بنية / هيكل|academic|🏛️|ˈstrʌktʃə(r)
framework|n|إطار عمل|academic|🖼️|ˈfreɪmwɜːk
pattern|n|نمط|academic|🔷|ˈpætn
trend|n|اتجاه سائد|academic|📈|trend
concept|n|مفهوم|academic|💡|ˈkɒnsept
principle|n|مبدأ|academic|⚖️|ˈprɪnsəpl
criterion|n|معيار|academic|📏|kraɪˈtɪəriən
standard|n|معيار قياسي|academic|⭐|ˈstændəd
policy|n|سياسة / لائحة|academic|📜|ˈpɒləsi
regulation|n|تنظيم / لائحة|academic|⚖️|ˌregjuˈleɪʃn
law|n|قانون|academic|⚖️|lɔː
ethics|n|أخلاقيات|academic|🧭|ˈeθɪks
responsibility|n|مسؤولية|academic|🛡️|rɪˌspɒnsəˈbɪləti
authority|n|سلطة / صلاحية|academic|🏛️|ɔːˈθɒrəti
community|n|مجتمع محلي|academic|🏘️|kəˈmjuːnəti
society|n|مجتمع|academic|🌍|səˈsaɪəti
culture|n|ثقافة|academic|🏺|ˈkʌltʃə(r)
tradition|n|تقليد|academic|📜|trəˈdɪʃn
heritage|n|تراث|academic|🏛️|ˈherɪtɪdʒ
diversity|n|تنوّع|academic|🌈|daɪˈvɜːsəti
equality|n|مساواة|academic|⚖️|iˈkwɒləti
justice|n|عدالة|academic|⚖️|ˈdʒʌstɪs
freedom|n|حرية|academic|🕊️|ˈfriːdəm
progress|n|تقدّم|academic|📈|ˈprəʊgres
innovation|n|ابتكار|academic|💡|ˌɪnəˈveɪʃn
sustainability|n|استدامة|academic|♻️|səˌsteɪnəˈbɪləti
efficiency|n|كفاءة|academic|⚡|ɪˈfɪʃnsi
accuracy|n|دقة|academic|🎯|ˈækjərəsi
reliability|n|موثوقية / ثبات|academic|🛡️|rɪˌlaɪəˈbɪləti
validity|n|صدق / صلاحية|academic|✅|vəˈlɪdəti
significant|adj|مهم / ذو دلالة|academic|⭐|sɪgˈnɪfɪkənt
essential|adj|أساسي / ضروري|academic|🔑|ɪˈsenʃl
crucial|adj|حاسم / بالغ الأهمية|academic|❗|ˈkruːʃl
vital|adj|حيوي|academic|❤️|ˈvaɪtl
fundamental|adj|جوهري / أساسي|academic|🧱|ˌfʌndəˈmentl
primary|adj|رئيسي / ابتدائي|academic|1️⃣|ˈpraɪməri
secondary|adj|ثانوي|academic|2️⃣|ˈsekəndri
major|adj|رئيسي / كبير|academic|⬆️|ˈmeɪdʒə(r)
minor|adj|ثانوي / طفيف|academic|⬇️|ˈmaɪnə(r)
specific|adj|محدد|academic|🎯|spəˈsɪfɪk
general|adj|عام|academic|🌐|ˈdʒenrəl
abstract|adj|مجرّد|academic|💭|ˈæbstrækt
complex|adj|معقّد|academic|🧩|ˈkɒmpleks
simple|adj|بسيط|academic|✨|ˈsɪmpl
clear|adj|واضح|academic|🔍|klɪə(r)
obvious|adj|واضح / جلي|academic|👁️|ˈɒbviəs
accurate|adj|دقيق|academic|🎯|ˈækjərət
consistent|adj|متسق / ثابت|academic|📏|kənˈsɪstənt
logical|adj|منطقي|academic|🧠|ˈlɒdʒɪkl
positive|adj|إيجابي|academic|➕|ˈpɒzətɪv
negative|adj|سلبي|academic|➖|ˈnegətɪv
effective|adj|فعّال|academic|✅|ɪˈfektɪv
efficient|adj|كفء|academic|⚡|ɪˈfɪʃnt
creative|adj|مبدع|academic|🎨|kriˈeɪtɪv
flexible|adj|مرِن|academic|🤸|ˈfleksəbl
independent|adj|مستقل|academic|🦅|ˌɪndɪˈpendənt
reliable|adj|موثوق|academic|🛡️|rɪˈlaɪəbl
relevant|adj|ذو صلة|academic|🔗|ˈreləvənt
appropriate|adj|مناسب|academic|✔️|əˈprəʊpriət
sufficient|adj|كافٍ|academic|✅|səˈfɪʃnt
abundant|adj|وفير|academic|🌾|əˈbʌndənt
scarce|adj|نادر / شحيح|academic|⏳|skeəs
rare|adj|نادر|academic|💎|reə(r)
common|adj|شائع|academic|🌐|ˈkɒmən
frequent|adj|متكرر|academic|🔁|ˈfriːkwənt
gradual|adj|تدريجي|academic|🪜|ˈgrædʒuəl
rapid|adj|سريع جدًا|academic|⚡|ˈræpɪd
sudden|adj|مفاجئ|academic|❗|ˈsʌdn
constant|adj|ثابت / مستمر|academic|🔄|ˈkɒnstənt
temporary|adj|مؤقّت|academic|⏳|ˈtemprəri
permanent|adj|دائم|academic|♾️|ˈpɜːmənənt
initial|adj|أوّلي|academic|1️⃣|ɪˈnɪʃl
final|adj|نهائي|academic|🏁|ˈfaɪnl
previous|adj|سابق|academic|⬅️|ˈpriːviəs
subsequent|adj|لاحق|academic|➡️|ˈsʌbsɪkwənt
ancient|adj|قديم جدًا / أثري|academic|🏛️|ˈeɪnʃənt
modern|adj|حديث|academic|🏙️|ˈmɒdn
global|adj|عالمي|academic|🌍|ˈgləʊbl
local|adj|محلي|academic|📍|ˈləʊkl
urban|adj|حضري|academic|🏙️|ˈɜːbən
rural|adj|ريفي|academic|🌾|ˈrʊərəl
international|adj|دولي|academic|🌐|ˌɪntəˈnæʃnəl
economic|adj|اقتصادي|academic|💹|ˌiːkəˈnɒmɪk
financial|adj|مالي|academic|💰|faɪˈnænʃl
social|adj|اجتماعي|academic|👥|ˈsəʊʃl
scientific|adj|علمي|academic|🔬|ˌsaɪənˈtɪfɪk
professional|adj|مهني / احترافي|academic|💼|prəˈfeʃənl
practical|adj|عملي|academic|🛠️|ˈpræktɪkl
potential|adj|محتمل / كامن|academic|🌱|pəˈtenʃl
possible|adj|ممكن|academic|✔️|ˈpɒsəbl
inevitable|adj|حتمي|academic|⏳|ɪnˈevɪtəbl
however|adv|ومع ذلك|academic||haʊˈevə(r)
therefore|adv|لذلك / وبناءً عليه|academic||ˈðeəfɔː(r)
moreover|adv|علاوة على ذلك|academic||mɔːrˈəʊvə(r)
furthermore|adv|فضلًا عن ذلك|academic||ˌfɜːðəˈmɔː(r)
nevertheless|adv|ومع ذلك / رغم ذلك|academic||ˌnevəðəˈles
although|conj|على الرغم من أن|academic||ɔːlˈðəʊ
whereas|conj|بينما / في حين أن|academic||ˌweərˈæz
meanwhile|adv|في هذه الأثناء|academic||ˈmiːnwaɪl
eventually|adv|في النهاية|academic||ɪˈventʃuəli
approximately|adv|تقريبًا|academic||əˈprɒksɪmətli
oasis|n|واحة|saudi|🌴|əʊˈeɪsɪs
palm|n|نخلة / راحة اليد|saudi|🌴|pɑːm
dune|n|كثيب رملي|saudi|🏜️|djuːn
valley|n|وادٍ|saudi|🏞️|ˈvæli
canyon|n|وادي صخري عميق|saudi|🏜️|ˈkænjən
plateau|n|هضبة|saudi|⛰️|ˈplætəʊ
coast|n|ساحل|saudi|🏖️|kəʊst
harbor|n|ميناء|saudi|⚓|ˈhɑːbə(r)
port|n|ميناء تجاري|saudi|🚢|pɔːt
gulf|n|خليج|saudi|🌊|gʌlf
peninsula|n|شبه جزيرة|saudi|🗺️|pəˈnɪnsjələ
kingdom|n|مملكة|saudi|👑|ˈkɪŋdəm
capital|n|عاصمة|saudi|🏙️|ˈkæpɪtl
region|n|منطقة إدارية|saudi|🗺️|ˈriːdʒən
province|n|مقاطعة / إقليم|saudi|🗺️|ˈprɒvɪns
district|n|حيّ / مديرية|saudi|🏘️|ˈdɪstrɪkt
avenue|n|جادة / شارع واسع|saudi|🛣️|ˈævənjuː
tower|n|برج|saudi|🗼|ˈtaʊə(r)
palace|n|قصر|saudi|🏰|ˈpæləs
fortress|n|حصن / قلعة|saudi|🏯|ˈfɔːtrəs
castle|n|قلعة|saudi|🏰|ˈkɑːsl
landmark|n|مَعلم بارز|saudi|🗿|ˈlændmɑːk
monument|n|نصب تذكاري|saudi|🏛️|ˈmɒnjumənt
gallery|n|معرض فني|saudi|🖼️|ˈgæləri
festival|n|مهرجان|saudi|🎪|ˈfestɪvl
exhibition|n|معرض|saudi|🏛️|ˌeksɪˈbɪʃn
ceremony|n|حفل رسمي|saudi|🎖️|ˈserəməni
celebration|n|احتفال|saudi|🎉|ˌselɪˈbreɪʃn
hospitality|n|حسن الضيافة|saudi|☕|ˌhɒspɪˈtæləti
generosity|n|كرم|saudi|🤝|ˌdʒenəˈrɒsəti
welcome|int|أهلًا وسهلًا|saudi|👋|ˈwelkəm
greeting|n|تحية|saudi|🤝|ˈgriːtɪŋ
respect|n|احترام|saudi|🙏|rɪˈspekt
courtesy|n|أدب ولطف|saudi|🤝|ˈkɜːtəsi
custom|n|عادة مجتمعية|saudi|📜|ˈkʌstəm
proverb|n|مثل شعبي|saudi|💬|ˈprɒvɜːb
poetry|n|شعر أدبي|saudi|✒️|ˈpəʊətri
calligraphy|n|الخط العربي / فن الخط|saudi|🖋️|kəˈlɪgrəfi
craft|n|حرفة يدوية|saudi|🧶|krɑːft
pottery|n|فخّار|saudi|🏺|ˈpɒtəri
weaving|n|نسيج / سدو|saudi|🧶|ˈwiːvɪŋ
carpet|n|سجادة|saudi|🧶|ˈkɑːpɪt
lantern|n|فانوس|saudi|🏮|ˈlæntən
incense|n|بخور|saudi|🪔|ˈɪnsens
perfume|n|عطر|saudi|💐|ˈpɜːfjuːm
spice|n|بهار / تابل|saudi|🌶️|spaɪs
cardamom|n|هيل|saudi|🌿|ˈkɑːdəməm
saffron|n|زعفران|saudi|🌺|ˈsæfrən
cinnamon|n|قرفة|saudi|🪵|ˈsɪnəmən
ginger|n|زنجبيل|saudi|🫚|ˈdʒɪndʒə(r)
mint|n|نعناع|saudi|🌿|mɪnt
olive|n|زيتون|saudi|🫒|ˈɒlɪv
fig|n|تين|saudi|🍈|fɪg
pomegranate|n|رمّان|saudi|🍎|ˈpɒmɪgrænət
feast|n|وليمة / عيد|saudi|🍽️|fiːst
tray|n|صينية تقديم|saudi|🍽️|treɪ
kettle|n|إبريق غلي|saudi|🫖|ˈketl
teapot|n|إبريق شاي|saudi|🫖|ˈtiːpɒt
cushion|n|وسادة مجلس|saudi|🛋️|ˈkʊʃn
rug|n|بساط|saudi|🧶|rʌg
tent|n|خيمة|saudi|⛺|tent
camp|n|مخيّم|saudi|🏕️|kæmp
bonfire|n|نار مخيّم|saudi|🔥|ˈbɒnfaɪə(r)
adventure|n|مغامرة|saudi|🧭|ədˈventʃə(r)
journey|n|رحلة طويلة|saudi|🧳|ˈdʒɜːni
itinerary|n|مسار رحلة|saudi|🗺️|aɪˈtɪnərəri
passport|n|جواز سفر|saudi|🛂|ˈpɑːspɔːt
visa|n|تأشيرة|saudi|📄|ˈviːzə
luggage|n|أمتعة السفر|saudi|🧳|ˈlʌgɪdʒ
suitcase|n|حقيبة سفر|saudi|🧳|ˈsuːtkeɪs
backpack|n|حقيبة ظهر|saudi|🎒|ˈbækpæk
souvenir|n|تذكار سفر|saudi|🎁|ˌsuːvəˈnɪə(r)
currency|n|عملة|saudi|💵|ˈkʌrənsi
receipt|n|إيصال دفع|saudi|🧾|rɪˈsiːt
discount|n|خصم / تخفيض|saudi|🏷️|ˈdɪskaʊnt
refund|n|استرداد مبلغ|saudi|💳|ˈriːfʌnd
queue|n|طابور انتظار|saudi|🚶|kjuː
appointment|n|موعد|saudi|📅|əˈpɔɪntmənt
reservation|n|حجز|saudi|🛎️|ˌrezəˈveɪʃn
schedule|n|جدول مواعيد|saudi|🗓️|ˈʃedjuːl
calendar|n|تقويم|saudi|📅|ˈkælɪndə(r)
decade|n|عقد (١٠ سنوات)|saudi|📆|ˈdekeɪd
century|n|قرن (١٠٠ سنة)|saudi|🏛️|ˈsentʃəri
dawn|n|فجر|saudi|🌅|dɔːn
sunrise|n|شروق الشمس|saudi|🌅|ˈsʌnraɪz
noon|n|الظهر|saudi|☀️|nuːn
sunset|n|غروب الشمس|saudi|🌇|ˈsʌnset
midnight|n|منتصف الليل|saudi|🌙|ˈmɪdnaɪt
breeze|n|نسيم عليل|saudi|🍃|briːz
humidity|n|رطوبة|saudi|💧|hjuːˈmɪdəti
drought|n|جفاف|saudi|🏜️|draʊt
flood|n|فيضان / سيل|saudi|🌊|flʌd
thunder|n|رعد|saudi|⛈️|ˈθʌndə(r)
lightning|n|برق|saudi|⚡|ˈlaɪtnɪŋ
eleven|num|أحد عشر|numbers||ɪˈlevn
twelve|num|اثنا عشر|numbers||twelv
thirteen|num|ثلاثة عشر|numbers||ˌθɜːˈtiːn
fourteen|num|أربعة عشر|numbers||ˌfɔːˈtiːn
fifteen|num|خمسة عشر|numbers||ˌfɪfˈtiːn
sixteen|num|ستة عشر|numbers||ˌsɪksˈtiːn
seventeen|num|سبعة عشر|numbers||ˌsevnˈtiːn
eighteen|num|ثمانية عشر|numbers||ˌeɪˈtiːn
nineteen|num|تسعة عشر|numbers||ˌnaɪnˈtiːn
thirty|num|ثلاثون|numbers||ˈθɜːti
forty|num|أربعون|numbers||ˈfɔːti
fifty|num|خمسون|numbers||ˈfɪfti
sixty|num|ستون|numbers||ˈsɪksti
seventy|num|سبعون|numbers||ˈsevnti
eighty|num|ثمانون|numbers||ˈeɪti
ninety|num|تسعون|numbers||ˈnaɪnti
million|num|مليون|numbers||ˈmɪljən
billion|num|مليار|numbers||ˈbɪljən
zero|num|صفر|numbers|0️⃣|ˈzɪərəʊ
fourth|adj|رابع|numbers||fɔːθ
fifth|adj|خامس|numbers||fɪfθ
tenth|adj|عاشر|numbers||tenθ
quarter|n|ربع|numbers|◔|ˈkwɔːtə(r)
double|adj|مزدوج / ضعف|numbers||ˈdʌbl
dozen|n|دزينة (١٢)|numbers||ˈdʌzn
pair|n|زوج (اثنان)|numbers||peə(r)
total|n|مجموع كلي|numbers|➕|ˈtəʊtl
average|n|متوسط|numbers|📊|ˈævərɪdʒ
percent|n|بالمئة|numbers|💯|pəˈsent
ratio|n|نسبة|numbers|➗|ˈreɪʃiəʊ
January|n|يناير|numbers|📅|ˈdʒænjuəri
February|n|فبراير|numbers|📅|ˈfebruəri
March|n|مارس|numbers|📅|mɑːtʃ
April|n|أبريل|numbers|📅|ˈeɪprəl
June|n|يونيو|numbers|📅|dʒuːn
July|n|يوليو|numbers|📅|dʒuˈlaɪ
August|n|أغسطس|numbers|📅|ˈɔːgəst
September|n|سبتمبر|numbers|📅|sepˈtembə(r)
October|n|أكتوبر|numbers|📅|ɒkˈtəʊbə(r)
November|n|نوفمبر|numbers|📅|nəʊˈvembə(r)
December|n|ديسمبر|numbers|📅|dɪˈsembə(r)
moment|n|لحظة|numbers|⏱️|ˈməʊmənt
period|n|فترة زمنية|numbers|⏳|ˈpɪəriəd
season|n|فصل من السنة|numbers|🌦️|ˈsiːzn
neck|n|رقبة|body||nek
chest|n|صدر|body||tʃest
waist|n|خصر|body||weɪst
elbow|n|مِرفق|body||ˈelbəʊ
wrist|n|معصم|body||rɪst
thumb|n|إبهام|body|👍|θʌm
ankle|n|كاحل|body||ˈæŋkl
heel|n|كعب القدم|body||hiːl
forehead|n|جبهة|body||ˈfɔːhed
cheek|n|خدّ|body||tʃiːk
chin|n|ذقن|body||tʃɪn
lip|n|شفة|body|👄|lɪp
tongue|n|لسان|body|👅|tʌŋ
throat|n|حلق|body||θrəʊt
bone|n|عظم|body|🦴|bəʊn
skin|n|جلد / بشرة|body||skɪn
fever|n|حمّى / ارتفاع حرارة|body|🤒|ˈfiːvə(r)
cough|v|يسعل|body|😷|kɒf
allergy|n|حساسية|body|🤧|ˈælədʒi
injury|n|إصابة|body|🩹|ˈɪndʒəri
bandage|n|ضمادة|body|🩹|ˈbændɪdʒ
clinic|n|عيادة|body|🏥|ˈklɪnɪk
pharmacy|n|صيدلية|body|💊|ˈfɑːməsi
surgery|n|عملية جراحية|body|🩺|ˈsɜːdʒəri
fitness|n|لياقة بدنية|body|💪|ˈfɪtnəs
nutrition|n|تغذية|body|🥗|njuˈtrɪʃn
hygiene|n|نظافة شخصية|body|🧼|ˈhaɪdʒiːn
mango|n|مانجو|food|🥭|ˈmæŋgəʊ
watermelon|n|بطيخ|food|🍉|ˈwɔːtəmelən
peach|n|خوخ|food|🍑|piːtʃ
pear|n|كمثرى|food|🍐|peə(r)
strawberry|n|فراولة|food|🍓|ˈstrɔːbəri
cherry|n|كرز|food|🍒|ˈtʃeri
almond|n|لوز|food|🌰|ˈɑːmənd
walnut|n|جوز|food|🌰|ˈwɔːlnʌt
pistachio|n|فستق|food|🥜|pɪˈstæʃiəʊ
yogurt|n|زبادي / لبن|food|🥣|ˈjɒgət
cream|n|قشطة / كريمة|food|🍦|kriːm
pastry|n|معجنات|food|🥐|ˈpeɪstri
stew|n|مرق / يخنة|food|🍲|stjuː
flavor|n|نكهة|food|😋|ˈfleɪvə(r)
recipe|n|وصفة طعام|food|📖|ˈresəpi
ingredient|n|مكوّن غذائي|food|🥕|ɪnˈgriːdiənt
cucumber|n|خيار|food|🥒|ˈkjuːkʌmbə(r)
onion|n|بصل|food|🧅|ˈʌnjən
garlic|n|ثوم|food|🧄|ˈgɑːlɪk
pepper|n|فلفل|food|🌶️|ˈpepə(r)
corn|n|ذرة|food|🌽|kɔːn
bean|n|فاصوليا / فول|food|🫘|biːn
lentil|n|عدس|food|🍲|ˈlentl
flour|n|دقيق / طحين|food|🌾|ˈflaʊə(r)
pasta|n|معكرونة|food|🍝|ˈpæstə
pizza|n|بيتزا|food|🍕|ˈpɪtsə
sandwich|n|شطيرة|food|🥪|ˈsænwɪtʃ
cookie|n|بسكويت|food|🍪|ˈkʊki
chocolate|n|شوكولاتة|food|🍫|ˈtʃɒklət
jam|n|مربّى|food|🍓|dʒæm
vinegar|n|خلّ|food|🍶|ˈvɪnɪgə(r)
sweater|n|كنزة صوفية|clothes|🧶|ˈswetə(r)
hoodie|n|سترة بغطاء رأس|clothes|🧥|ˈhʊdi
vest|n|صدرية|clothes|🦺|vest
suit|n|بدلة رسمية|clothes|🤵|suːt
tie|n|ربطة عنق|clothes|👔|taɪ
belt|n|حزام|clothes||belt
jeans|n|بنطال جينز|clothes|👖|dʒiːnz
shorts|n|بنطال قصير|clothes|🩳|ʃɔːts
skirt|n|تنورة|clothes|👗|skɜːt
sandals|n|صندل|clothes|🩴|ˈsændlz
boots|n|حذاء طويل (جزمة)|clothes|🥾|buːts
sneakers|n|حذاء رياضي|clothes|👟|ˈsniːkəz
cap|n|قبعة رياضية|clothes|🧢|kæp
helmet|n|خوذة حماية|clothes|⛑️|ˈhelmɪt
apron|n|مريلة مطبخ|clothes|👩‍🍳|ˈeɪprən
zipper|n|سحّاب ملابس|clothes||ˈzɪpə(r)
collar|n|ياقة|clothes||ˈkɒlə(r)
sleeve|n|كمّ|clothes||sliːv
cotton|n|قطن|clothes||ˈkɒtn
wool|n|صوف|clothes|🧶|wʊl
silk|n|حرير|clothes||sɪlk
leather|n|جلد طبيعي|clothes||ˈleðə(r)
fabric|n|قماش|clothes|🧵|ˈfæbrɪk
ceiling|n|سقف الغرفة|home||ˈsiːlɪŋ
roof|n|سطح المنزل|home|🏠|ruːf
stair|n|درجة سلّم|home|🪜|steə(r)
balcony|n|شرفة|home|🏢|ˈbælkəni
garage|n|مرآب سيارات|home|🚗|ˈgærɑːʒ
yard|n|فناء المنزل|home|🏡|jɑːd
fence|n|سياج / سور|home||fens
gate|n|بوابة|home|🚪|geɪt
curtain|n|ستارة|home|🪟|ˈkɜːtn
blanket|n|بطانية|home|🛏️|ˈblæŋkɪt
pillow|n|وسادة نوم|home|🛏️|ˈpɪləʊ
mattress|n|مرتبة سرير|home|🛏️|ˈmætrəs
towel|n|منشفة|home|🧺|ˈtaʊəl
soap|n|صابون|home|🧼|səʊp
shampoo|n|شامبو|home|🧴|ʃæmˈpuː
toothbrush|n|فرشاة أسنان|home|🪥|ˈtuːθbrʌʃ
comb|n|مشط|home|🪮|kəʊm
broom|n|مكنسة|home|🧹|bruːm
bucket|n|دلو|home|🪣|ˈbʌkɪt
oven|n|فرن|home|🔥|ˈʌvn
stove|n|موقد طبخ|home|🍳|stəʊv
fridge|n|ثلاجة|home|🧊|frɪdʒ
microwave|n|ميكروويف|home|⚡|ˈmaɪkrəweɪv
pan|n|مقلاة|home|🍳|pæn
pot|n|قِدر طبخ|home|🍲|pɒt
bowl|n|وعاء / صحن عميق|home|🥣|bəʊl
mug|n|كوب كبير|home|☕|mʌg
napkin|n|منديل مائدة|home||ˈnæpkɪn
shelf|n|رفّ|home|📚|ʃelf
drawer|n|درج|home||drɔː(r)
closet|n|خزانة ملابس|home|🚪|ˈklɒzɪt
cabinet|n|خزانة|home||ˈkæbɪnət
dolphin|n|دلفين|animals|🐬|ˈdɒlfɪn
shark|n|قرش|animals|🦈|ʃɑːk
octopus|n|أخطبوط|animals|🐙|ˈɒktəpəs
jellyfish|n|قنديل بحر|animals|🪼|ˈdʒelifɪʃ
crab|n|سلطعون|animals|🦀|kræb
shrimp|n|روبيان / جمبري|animals|🦐|ʃrɪmp
penguin|n|بطريق|animals|🐧|ˈpeŋgwɪn
seal|n|فقمة|animals|🦭|siːl
parrot|n|ببغاء|animals|🦜|ˈpærət
pigeon|n|حمامة|animals|🕊️|ˈpɪdʒɪn
crow|n|غراب|animals|🐦‍⬛|krəʊ
falcon|n|صقر|animals|🦅|ˈfɔːlkən
hawk|n|باز|animals|🦅|hɔːk
swan|n|بجعة|animals|🦢|swɒn
peacock|n|طاووس|animals|🦚|ˈpiːkɒk
ostrich|n|نعامة|animals|🐦|ˈɒstrɪtʃ
deer|n|غزال / أيل|animals|🦌|dɪə(r)
gazelle|n|غزال عربي|animals|🦌|gəˈzel
cheetah|n|فهد صياد|animals|🐆|ˈtʃiːtə
leopard|n|نمر مرقّط|animals|🐆|ˈlepəd
panda|n|باندا|animals|🐼|ˈpændə
kangaroo|n|كنغر|animals|🦘|ˌkæŋgəˈruː
crocodile|n|تمساح|animals|🐊|ˈkrɒkədaɪl
lizard|n|سحلية|animals|🦎|ˈlɪzəd
spider|n|عنكبوت|animals|🕷️|ˈspaɪdə(r)
mosquito|n|بعوضة|animals|🦟|məˈskiːtəʊ
beetle|n|خنفساء|animals|🪲|ˈbiːtl
snail|n|حلزون|animals|🐌|sneɪl
worm|n|دودة|animals|🪱|wɜːm
cycling|n|ركوب الدراجات|sports|🚴|ˈsaɪklɪŋ
hiking|n|المشي الجبلي|sports|🥾|ˈhaɪkɪŋ
archery|n|الرماية بالقوس|sports|🏹|ˈɑːtʃəri
boxing|n|الملاكمة|sports|🥊|ˈbɒksɪŋ
karate|n|الكاراتيه|sports|🥋|kəˈrɑːti
gymnastics|n|الجمباز|sports|🤸|dʒɪmˈnæstɪks
volleyball|n|الكرة الطائرة|sports|🏐|ˈvɒlibɔːl
handball|n|كرة اليد|sports|🤾|ˈhændbɔːl
golf|n|الجولف|sports|⛳|gɒlf
hockey|n|الهوكي|sports|🏒|ˈhɒki
skating|n|التزلج|sports|⛸️|ˈskeɪtɪŋ
diving|n|الغوص|sports|🤿|ˈdaɪvɪŋ
stadium|n|ملعب رياضي كبير|sports|🏟️|ˈsteɪdiəm
court|n|ملعب (تنس/سلة) / محكمة|sports|🎾|kɔːt
medal|n|ميدالية|sports|🏅|ˈmedl
trophy|n|كأس بطولة|sports|🏆|ˈtrəʊfi
champion|n|بطل رياضي|sports|🏆|ˈtʃæmpiən
referee|n|حكم مباراة|sports|🏁|ˌrefəˈriː
coach|n|مدرب رياضي|sports|📋|kəʊtʃ
captain|n|قائد فريق|sports|©️|ˈkæptɪn
score|n|نتيجة / نقاط|sports|🔢|skɔː(r)
tournament|n|بطولة رياضية|sports|🏆|ˈtʊənəmənt
league|n|دوري رياضي|sports|⚽|liːg
exercise|n|تمرين رياضي|sports|🏋️|ˈeksəsaɪz
chess|n|شطرنج|sports|♟️|tʃes
puzzle|n|أحجية / لغز|sports|🧩|ˈpʌzl
photography|n|تصوير فوتوغرافي|sports|📷|fəˈtɒgrəfi
architect|n|مهندس معماري|work|🏛️|ˈɑːkɪtekt
lawyer|n|محامٍ|work|⚖️|ˈlɔːjə(r)
judge|n|قاضٍ|work|⚖️|dʒʌdʒ
accountant|n|محاسب|work|📊|əˈkaʊntənt
pharmacist|n|صيدلي|work|💊|ˈfɑːməsɪst
surgeon|n|طبيب جرّاح|work|🩺|ˈsɜːdʒən
mechanic|n|ميكانيكي|work|🔧|məˈkænɪk
electrician|n|فني كهرباء|work|⚡|ɪˌlekˈtrɪʃn
plumber|n|سبّاك|work|🔧|ˈplʌmə(r)
carpenter|n|نجّار|work|🪚|ˈkɑːpəntə(r)
tailor|n|خيّاط|work|🧵|ˈteɪlə(r)
baker|n|خبّاز|work|🥖|ˈbeɪkə(r)
barber|n|حلّاق|work|💈|ˈbɑːbə(r)
journalist|n|صحفي|work|📰|ˈdʒɜːnəlɪst
reporter|n|مراسل إخباري|work|🎤|rɪˈpɔːtə(r)
editor|n|محرر|work|✍️|ˈedɪtə(r)
photographer|n|مصوّر|work|📷|fəˈtɒgrəfə(r)
designer|n|مصمّم|work|🎨|dɪˈzaɪnə(r)
programmer|n|مبرمج|work|💻|ˈprəʊgræmə(r)
consultant|n|مستشار|work|💼|kənˈsʌltənt
director|n|مدير تنفيذي|work|💼|dəˈrektə(r)
supervisor|n|مشرف|work|📋|ˈsuːpəvaɪzə(r)
colleague|n|زميل عمل|work|🤝|ˈkɒliːg
client|n|عميل|work|👤|ˈklaɪənt
customer|n|زبون|work|🛒|ˈkʌstəmə(r)
partner|n|شريك|work|🤝|ˈpɑːtnə(r)
employer|n|صاحب عمل|work|🏢|ɪmˈplɔɪə(r)
employee|n|موظف|work|🧑‍💼|ɪmˈplɔɪiː
salary|n|راتب شهري|work|💰|ˈsæləri
contract|n|عقد عمل|work|📄|ˈkɒntrækt
resume|n|سيرة ذاتية|work|📄|ˈrezjumeɪ
interview|n|مقابلة شخصية|work|🎤|ˈɪntəvjuː
promotion|n|ترقية وظيفية|work|⬆️|prəˈməʊʃn
career|n|مسيرة مهنية|work|💼|kəˈrɪə(r)
industry|n|صناعة|work|🏭|ˈɪndəstri
factory|n|مصنع|work|🏭|ˈfæktri
warehouse|n|مستودع|work|📦|ˈweəhaʊs
trade|n|تجارة|work|🚢|treɪd
commerce|n|تجارة وأعمال|work|💹|ˈkɒmɜːs
calm|adj|هادئ النفس|feelings|😌|kɑːm
cheerful|adj|مبتهج / مرح|feelings|😄|ˈtʃɪəfl
grateful|adj|ممتنّ / شاكر|feelings|🙏|ˈgreɪtfl
confident|adj|واثق بنفسه|feelings|💪|ˈkɒnfɪdənt
brave|adj|شجاع|feelings|🦁|breɪv
patient|adj|صبور|feelings|⏳|ˈpeɪʃnt
polite|adj|مهذّب|feelings|🤝|pəˈlaɪt
honest|adj|صادق / أمين|feelings|✅|ˈɒnɪst
generous|adj|كريم|feelings|🎁|ˈdʒenərəs
curious|adj|فضولي للمعرفة|feelings|🔍|ˈkjʊəriəs
eager|adj|متلهّف|feelings|🤩|ˈiːgə(r)
relieved|adj|مرتاح البال|feelings|😌|rɪˈliːvd
peaceful|adj|مسالم / هادئ|feelings|🕊️|ˈpiːsfl
nervous|adj|متوتر|feelings|😬|ˈnɜːvəs
anxious|adj|قلِق|feelings|😟|ˈæŋkʃəs
worried|adj|قلقان|feelings|😟|ˈwʌrid
stressed|adj|مضغوط نفسيًا|feelings|😫|strest
confused|adj|مرتبك / محتار|feelings|😕|kənˈfjuːzd
disappointed|adj|خائب الأمل|feelings|😞|ˌdɪsəˈpɔɪntɪd
embarrassed|adj|محرَج|feelings|😳|ɪmˈbærəst
jealous|adj|غيور|feelings|😒|ˈdʒeləs
lonely|adj|وحيد|feelings|😔|ˈləʊnli
shy|adj|خجول|feelings|😊|ʃaɪ
stubborn|adj|عنيد|feelings|😤|ˈstʌbən
lazy|adj|كسول|feelings|🦥|ˈleɪzi
strict|adj|صارم / حازم|feelings|📏|strɪkt
gentle|adj|لطيف / رقيق|feelings|🌸|ˈdʒentl
humble|adj|متواضع|feelings|🙏|ˈhʌmbl
loyal|adj|مخلص / وفيّ|feelings|🤝|ˈlɔɪəl
wise|adj|حكيم|feelings|🦉|waɪz
clever|adj|فطِن / ذكي|feelings|💡|ˈklevə(r)
bright|adj|مشرق / ساطع|feelings|☀️|braɪt
shiny|adj|لامع|feelings|✨|ˈʃaɪni
rough|adj|خشن|feelings||rʌf
smooth|adj|ناعم / أملس|feelings||smuːð
sharp|adj|حادّ|feelings|🔪|ʃɑːp
tight|adj|ضيّق / محكم|feelings||taɪt
loose|adj|واسع / فضفاض|feelings||luːs
narrow|adj|ضيّق|feelings||ˈnærəʊ
wide|adj|واسع / عريض|feelings||waɪd
deep|adj|عميق|feelings|🌊|diːp
shallow|adj|ضحل|feelings||ˈʃæləʊ
thick|adj|سميك|feelings||θɪk
thin|adj|رقيق / نحيف|feelings||θɪn
flat|adj|مسطّح|feelings||flæt
steep|adj|شديد الانحدار|feelings|⛰️|stiːp
fresh|adj|طازج|feelings|🌿|freʃ
bitter|adj|مرّ المذاق|feelings||ˈbɪtə(r)
sour|adj|حامض|feelings|🍋|ˈsaʊə(r)
sweet|adj|حلو المذاق|feelings|🍯|swiːt
spicy|adj|حار بالتوابل|feelings|🌶️|ˈspaɪsi
salty|adj|مالح|feelings|🧂|ˈsɔːlti
delicious|adj|لذيذ|feelings|😋|dɪˈlɪʃəs
accept|v|يقبل|actions|✅|əkˈsept
refuse|v|يرفض|actions|🚫|rɪˈfjuːz
offer|v|يعرض / يقدّم|actions|🤝|ˈɒfə(r)
invite|v|يدعو|actions|✉️|ɪnˈvaɪt
promise|v|يَعِد|actions|🤝|ˈprɒmɪs
warn|v|يحذّر|actions|⚠️|wɔːn
advise|v|ينصح|actions|💬|ədˈvaɪz
remind|v|يذكّر|actions|🔔|rɪˈmaɪnd
suggest|v|يقترح|actions|💡|səˈdʒest
complain|v|يشكو|actions|🗣️|kəmˈpleɪn
apologize|v|يعتذر|actions|🙏|əˈpɒlədʒaɪz
forgive|v|يسامح|actions|❤️|fəˈgɪv
congratulate|v|يهنّئ|actions|🎉|kənˈgrætʃuleɪt
celebrate|v|يحتفل|actions|🎊|ˈselɪbreɪt
appreciate|v|يقدّر / يثمن|actions|🙏|əˈpriːʃieɪt
admire|v|يعجب بـ|actions|✨|ədˈmaɪə(r)
trust|v|يثق|actions|🤝|trʌst
doubt|v|يشكّ|actions|🤔|daʊt
wonder|v|يتساءل|actions|💭|ˈwʌndə(r)
imagine|v|يتخيّل|actions|🌈|ɪˈmædʒɪn
dream|v|يحلم|actions|💭|driːm
prepare|v|يحضّر / يجهّز|actions|📋|prɪˈpeə(r)
arrange|v|يرتّب|actions|🗂️|əˈreɪndʒ
collect|v|يجمع|actions|📦|kəˈlekt
gather|v|يتجمّع / يجمع|actions|👥|ˈgæðə(r)
sort|v|يفرز / يصنّف|actions|🗂️|sɔːt
separate|v|يفصل|actions|↔️|ˈsepəreɪt
combine|v|يدمج|actions|🔗|kəmˈbaɪn
connect|v|يربط / يتصل|actions|🔗|kəˈnekt
attach|v|يُرفق / يثبّت|actions|📎|əˈtætʃ
remove|v|يزيل|actions|🗑️|rɪˈmuːv
replace|v|يستبدل|actions|🔄|rɪˈpleɪs
repair|v|يُصلح|actions|🔧|rɪˈpeə(r)
protect|v|يحمي|actions|🛡️|prəˈtekt
defend|v|يدافع عن|actions|🛡️|dɪˈfend
guard|v|يحرس|actions|🛡️|gɑːd
rescue|v|ينقذ|actions|🚑|ˈreskjuː
save|v|يحفظ / يدّخر|actions|💾|seɪv
waste|v|يهدر|actions|🗑️|weɪst
spend|v|ينفق / يقضي|actions|💳|spend
earn|v|يكسب|actions|💰|ɜːn
afford|v|يتحمّل تكلفة|actions|💵|əˈfɔːd
lend|v|يُقرض|actions|🤝|lend
rent|v|يستأجر|actions|🏠|rent
hire|v|يوظّف|actions|💼|ˈhaɪə(r)
retire|v|يتقاعد|actions||rɪˈtaɪə(r)
attend|v|يحضر|actions|🙋|əˈtend
graduate|v|يتخرّج|school|🎓|ˈgrædʒueɪt
register|v|يسجّل|school|📝|ˈredʒɪstə(r)
apply|v|يتقدّم لـ / يطبّق|school|📄|əˈplaɪ
submit|v|يسلّم (عملًا)|school|📤|səbˈmɪt
review|v|يراجع|school|📖|rɪˈvjuː
edit|v|يعدّل / يحرر|actions|✏️|ˈedɪt
print|v|يطبع|actions|🖨️|prɪnt
copy|v|ينسخ|actions|📋|ˈkɒpi
paste|v|يلصق|actions|📋|peɪst
delete|v|يحذف|actions|🗑️|dɪˈliːt
cancel|v|يلغي|actions|❌|ˈkænsl
postpone|v|يؤجّل|actions|⏳|pəˈspəʊn
delay|v|يؤخّر|actions|⏰|dɪˈleɪ
hurry|v|يسرع|actions|🏃|ˈhʌri
pause|v|يتوقف مؤقتًا|actions|⏸️|pɔːz
continue|v|يستمر|actions|▶️|kənˈtɪnjuː
succeed|v|ينجح|school|🏆|səkˈsiːd
fail|v|يفشل / يرسب|school||feɪl
struggle|v|يكافح|actions|💪|ˈstrʌgl
compete|v|يتنافس|sports|🏁|kəmˈpiːt
defeat|v|يهزم|sports|🏆|dɪˈfiːt
cheer|v|يهتف مشجّعًا|sports|📣|tʃɪə(r)
clap|v|يصفّق|actions|👏|klæp
nod|v|يومئ برأسه|actions||nɒd
shake|v|يهزّ / يصافح|actions|🤝|ʃeɪk
hug|v|يعانق|people|🤗|hʌg
whisper|v|يهمس|actions|🤫|ˈwɪspə(r)
shout|v|يصيح / يرفع صوته|actions|📢|ʃaʊt
taste|v|يتذوّق|food|😋|teɪst
smell|v|يشمّ|actions|👃|smel
touch|v|يلمس|actions|👆|tʌtʃ
hold|v|يمسك|actions|✋|həʊld
drop|v|يسقط منه شيء|actions|⬇️|drɒp
lift|v|يرفع|actions|🏋️|lɪft
raise|v|يرفع / يربّي|actions|⬆️|reɪz
fold|v|يطوي|actions|📄|fəʊld
wrap|v|يغلّف|actions|🎁|ræp
unlock|v|يفتح قفلًا|actions|🔓|ʌnˈlɒk
knock|v|يطرق الباب|actions|🚪|nɒk
pour|v|يسكب|food|🫗|pɔː(r)
stir|v|يحرّك (سائلًا)|food|🥄|stɜː(r)
mix|v|يخلط|food|🥣|mɪks
chop|v|يفرم / يقطّع|food|🔪|tʃɒp
slice|v|يقطّع شرائح|food|🍞|slaɪs
peel|v|يقشّر|food|🍌|piːl
bake|v|يخبز|food|🥖|beɪk
fry|v|يقلي|food|🍳|fraɪ
grill|v|يشوي|food|🔥|grɪl
serve|v|يقدّم طعامًا / يخدم|food|🍽️|sɜːv
deliver|v|يوصّل|travel|📦|dɪˈlɪvə(r)
pack|v|يحزم أمتعته|travel|🧳|pæk
embark|v|يستقلّ وسيلة سفر|travel|🛫|ɪmˈbɑːk
land|v|تهبط الطائرة|travel|🛬|lænd
depart|v|يغادر (رحلة)|travel|🛫|dɪˈpɑːt
cross|v|يعبر|travel|🚸|krɒs
enter|v|يدخل|actions|🚪|ˈentə(r)
exit|v|يخرج|actions|🚪|ˈeksɪt
escape|v|يهرب|actions|🏃|ɪˈskeɪp
hide|v|يختبئ|actions|🙈|haɪd
seek|v|يبحث عن / يسعى|actions|🔍|siːk
chase|v|يطارد|actions|🏃|tʃeɪs
bakery|n|مخبز|places|🥖|ˈbeɪkəri
grocery|n|بقالة|places|🛒|ˈgrəʊsəri
bookstore|n|مكتبة بيع كتب|places|📚|ˈbʊkstɔː(r)
mall|n|مركز تجاري|places|🏬|mɔːl
theater|n|مسرح|places|🎭|ˈθɪətə(r)
cinema|n|سينما|places|🎬|ˈsɪnəmə
gym|n|نادي رياضي|places|🏋️|dʒɪm
pool|n|مسبح|places|🏊|puːl
playground|n|ملعب أطفال|places|🛝|ˈpleɪgraʊnd
fountain|n|نافورة|places|⛲|ˈfaʊntən
university|n|جامعة|school|🎓|ˌjuːnɪˈvɜːsəti
college|n|كلية|school|🏫|ˈkɒlɪdʒ
campus|n|حرم جامعي|school|🏫|ˈkæmpəs
kindergarten|n|روضة أطفال|school|🧸|ˈkɪndəgɑːtn
academy|n|أكاديمية|school|🎓|əˈkædəmi
embassy|n|سفارة|places|🏛️|ˈembəsi
ministry|n|وزارة|places|🏛️|ˈmɪnɪstri
tunnel|n|نفق|travel|🚇|ˈtʌnl
highway|n|طريق سريع|travel|🛣️|ˈhaɪweɪ
intersection|n|تقاطع طرق|travel|🚦|ˌɪntəˈsekʃn
roundabout|n|دوّار مروري|travel|🔄|ˈraʊndəbaʊt
sidewalk|n|رصيف مشاة|places|🚶|ˈsaɪdwɔːk
suburb|n|ضاحية|places|🏘️|ˈsʌbɜːb
downtown|n|وسط المدينة|places|🏙️|ˌdaʊnˈtaʊn
neighborhood|n|حيّ سكني|places|🏘️|ˈneɪbəhʊd
border|n|حدود|places|🗺️|ˈbɔːdə(r)
beige|adj|بيج|colors||beɪʒ
navy|adj|كحلي|colors|🔵|ˈneɪvi
turquoise|adj|فيروزي|colors|💎|ˈtɜːkwɔɪz
teal|adj|أزرق مخضرّ|colors||tiːl
indigo|adj|نيلي|colors||ˈɪndɪgəʊ
violet|adj|بنفسجي فاتح|colors|🟣|ˈvaɪələt
maroon|adj|عنّابي|colors||məˈruːn
crimson|adj|قرمزي|colors|🔴|ˈkrɪmzn
bronze|n|برونز|colors|🥉|brɒnz
copper|n|نحاس|colors||ˈkɒpə(r)
rectangle|n|مستطيل|colors|▭|ˈrektæŋgl
oval|n|شكل بيضاوي|colors|🥚|ˈəʊvl
diamond|n|معيّن / ألماس|colors|💎|ˈdaɪəmənd
cylinder|n|أسطوانة|colors||ˈsɪlɪndə(r)
cube|n|مكعّب|colors|🧊|kjuːb
sphere|n|كرة هندسية|colors|🌐|sfɪə(r)
cone|n|مخروط|colors|🍦|kəʊn
pyramid|n|هرم|colors|🔺|ˈpɪrəmɪd
hexagon|n|سداسي الأضلاع|colors|⬡|ˈheksəgən
stripe|n|خطّ / شريط|colors||straɪp
dot|n|نقطة|colors|⚫|dɒt
curve|n|منحنى|colors|〰️|kɜːv
angle|n|زاوية هندسية|colors|📐|ˈæŋgl
transparent|adj|شفّاف|colors||trænsˈpærənt
opaque|adj|معتم / غير شفاف|colors||əʊˈpeɪk
already|adv|بالفعل / قد|grammar||ɔːlˈredi
yet|adv|بعد / حتى الآن|grammar||jet
ever|adv|أبدًا / يومًا ما|grammar||ˈevə(r)
seldom|adv|نادرًا|grammar||ˈseldəm
rarely|adv|نادرًا ما|grammar||ˈreəli
hardly|adv|بالكاد|grammar||ˈhɑːdli
almost|adv|تقريبًا / كاد|grammar||ˈɔːlməʊst
nearly|adv|على وشك / تقريبًا|grammar||ˈnɪəli
quite|adv|تمامًا / إلى حدٍّ ما|grammar||kwaɪt
rather|adv|نوعًا ما / بالأحرى|grammar||ˈrɑːðə(r)
extremely|adv|للغاية / جدًا|grammar||ɪkˈstriːmli
completely|adv|تمامًا|grammar||kəmˈpliːtli
especially|adv|خصوصًا|grammar||ɪˈspeʃəli
actually|adv|في الواقع|grammar||ˈæktʃuəli
indeed|adv|حقًا / بالفعل|grammar||ɪnˈdiːd
perhaps|adv|ربما|grammar||pəˈhæps
maybe|adv|لعلّ / ربما|grammar||ˈmeɪbi
probably|adv|على الأرجح|grammar||ˈprɒbəbli
certainly|adv|بالتأكيد|grammar||ˈsɜːtnli
instead|adv|بدلًا من ذلك|grammar||ɪnˈsted
otherwise|adv|وإلا|grammar||ˈʌðəwaɪz
besides|prep|بالإضافة إلى|grammar||bɪˈsaɪdz
except|prep|باستثناء / ما عدا|grammar||ɪkˈsept
despite|prep|على الرغم من|grammar||dɪˈspaɪt
toward|prep|باتجاه / نحو|grammar||təˈwɔːd
across|prep|عبر / مقابل|grammar||əˈkrɒs
along|prep|على طول|grammar||əˈlɒŋ
around|prep|حول|grammar||əˈraʊnd
among|prep|بين (أكثر من اثنين)|grammar||əˈmʌŋ
against|prep|ضدّ|grammar||əˈgenst
beyond|prep|وراء / أبعد من|grammar||bɪˈjɒnd
beneath|prep|تحت / أسفل|grammar||bɪˈniːθ
beside|prep|بجانب|grammar||bɪˈsaɪd
throughout|prep|طوال / في أنحاء|grammar||θruːˈaʊt
within|prep|خلال / داخل|grammar||wɪˈðɪn
without|prep|بدون|grammar||wɪˈðaʊt
during|prep|أثناء|grammar||ˈdjʊərɪŋ
until|conj|حتى|grammar||ənˈtɪl
since|conj|منذ / لأن|grammar||sɪns
unless|conj|ما لم / إلا إذا|grammar||ənˈles
whether|conj|سواء / ما إذا|grammar||ˈweðə(r)
whenever|conj|كلما|grammar||wenˈevə(r)
wherever|conj|أينما|grammar||weərˈevə(r)
myself|pron|نفسي|grammar||maɪˈself
yourself|pron|نفسك|grammar||jɔːˈself
himself|pron|نفسه|grammar||hɪmˈself
herself|pron|نفسها|grammar||hɜːˈself
ourselves|pron|أنفسنا|grammar||ˌaʊəˈselvz
themselves|pron|أنفسهم|grammar||ðəmˈselvz
everyone|pron|الجميع|grammar||ˈevriwʌn
someone|pron|شخص ما|grammar||ˈsʌmwʌn
nobody|pron|لا أحد|grammar||ˈnəʊbədi
nothing|pron|لا شيء|grammar||ˈnʌθɪŋ
everything|pron|كل شيء|grammar||ˈevriθɪŋ
anything|pron|أي شيء|grammar||ˈeniθɪŋ
anywhere|adv|في أي مكان|grammar||ˈeniweə(r)
everywhere|adv|في كل مكان|grammar||ˈevriweə(r)
somewhere|adv|في مكان ما|grammar||ˈsʌmweə(r)
nowhere|adv|في لا مكان|grammar||ˈnəʊweə(r)
either|det|أحدهما / أي منهما|grammar||ˈaɪðə(r)
neither|det|لا هذا ولا ذاك|grammar||ˈnaɪðə(r)
both|det|كلاهما|grammar||bəʊθ
several|det|عدّة / عدة|grammar||ˈsevrəl
enough|det|كافٍ|grammar||ɪˈnʌf
whose|pron|لِمَن / الذي له|grammar||huːz
essay|n|مقالة|school|📝|ˈeseɪ
paragraph|n|فقرة نصية|school|📄|ˈpærəgrɑːf
sentence|n|جملة|school|💬|ˈsentəns
vocabulary|n|مفردات لغوية|school|📚|vəˈkæbjələri
grammar|n|قواعد اللغة|school|📘|ˈgræmə(r)
pronunciation|n|نطق|school|🔊|prəˌnʌnsiˈeɪʃn
dictionary|n|قاموس|school|📖|ˈdɪkʃənri
notebook|n|دفتر ملاحظات|school|📓|ˈnəʊtbʊk
textbook|n|كتاب مدرسي|school|📘|ˈtekstbʊk
exam|n|امتحان|school|📝|ɪgˈzæm
grade|n|درجة / صف دراسي|school|🎓|greɪd
certificate|n|شهادة|school|📜|səˈtɪfɪkət
diploma|n|دبلوم|school|🎓|dɪˈpləʊmə
scholarship|n|منحة دراسية|school|🏅|ˈskɒləʃɪp
lecture|n|محاضرة|school|🧑‍🏫|ˈlektʃə(r)
seminar|n|ندوة علمية|school|🗣️|ˈsemɪnɑː(r)
research|n|بحث علمي|school|🔬|rɪˈsɜːtʃ
assignment|n|مهمة دراسية|school|📋|əˈsaɪnmənt
project|n|مشروع|school|🛠️|ˈprɒdʒekt
quiz|n|اختبار قصير|school|❓|kwɪz
`;

export const CORE_WORDS = (() => {
  const seen = new Set();
  const out = [];
  for (const line of RAW.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    const [en, pos, ar, topic, emoji = '', ipa = ''] = t.split('|');
    const key = en.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({id: out.length + 1, en, pos, ar, topic, emoji, ipa});
  }
  return out;
})();
