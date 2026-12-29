import React, { useRef } from 'react';
import { m } from 'motion/react';
import {
  MoveHorizontal,
  Award,
  FileSpreadsheet,
  FileText,
  Columns2,
  CheckCircle2,
} from 'lucide-react';

export type XRaySceneId = 'scan-to-word' | 'balanced-a4' | 'noor-to-cert';

interface XRayLaserStageProps {
  scene: XRaySceneId;
  onSceneChange: (scene: XRaySceneId) => void;
  position: number;
  onPositionChange: (pos: number) => void;
  certGender: 'boys' | 'girls';
  onCertGenderChange: (g: 'boys' | 'girls') => void;
  timeSec: number;
  motionPaused: boolean;
}

const SCENES: {
  id: XRaySceneId;
  label: string;
  beforeTag: string;
  afterTag: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'scan-to-word',
    label: 'ورقة مصوّرة مائلة ⇄ ورقة Word سعودية',
    beforeTag: 'قبل: صورة جوال مائلة وبظل',
    afterTag: 'بعد: ورقة Word سعودية قابلة للتعديل',
    icon: <FileText className="h-4 w-4" />,
  },
  {
    id: 'balanced-a4',
    label: 'تنسيق مبعثر ⇄ صفحة A4 أفقية متوازنة',
    beforeTag: 'قبل: فراغات وهدر في الصفحة',
    afterTag: 'بعد: توزيع عمودين متوازن للطباعة',
    icon: <Columns2 className="h-4 w-4" />,
  },
  {
    id: 'noor-to-cert',
    label: 'كشف نور خام ⇄ تحليل إتقان وشهادة تفوّق',
    beforeTag: 'قبل: جدول درجات خام مع الغائبين',
    afterTag: 'بعد: تحليل دقيق وشهادات فورية',
    icon: <Award className="h-4 w-4" />,
  },
];

const BEAM_PARTICLES = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  yBase: ((i * 8.1 + 5) % 90) + 5,
  phase: i * 1.17,
  size: i % 3 === 0 ? 5 : 3,
  drift: (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 4),
  gold: i % 2 === 0,
}));

export const XRayLaserStage: React.FC<XRayLaserStageProps> = ({
  scene,
  onSceneChange,
  position,
  onPositionChange,
  certGender,
  onCertGenderChange,
  timeSec,
  motionPaused,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const currentMeta = SCENES.find((s) => s.id === scene) ?? SCENES[0];
  const pct = Math.max(8, Math.min(92, position * 100));

  const updateFromClientX = (clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const raw = (clientX - rect.left) / rect.width;
    onPositionChange(Math.max(0.08, Math.min(0.92, raw)));
  };

  const handleSliderKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.12 : 0.05;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onPositionChange(Math.min(0.92, position + step));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onPositionChange(Math.max(0.08, position - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onPositionChange(0.08);
    } else if (e.key === 'End') {
      e.preventDefault();
      onPositionChange(0.92);
    }
  };

  return (
    <section
      id="ws-xray-theater"
      aria-labelledby="ws-xray-heading"
      className="ws-scroll-reveal mx-auto max-w-[1440px] px-5 sm:px-10 py-14"
    >
      <div className="relative overflow-hidden rounded-[2.25rem] border border-white/10 bg-[#070D1B] p-6 sm:p-10 text-white shadow-[0_32px_90px_-24px_rgba(6,11,24,0.65)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 inset-e-1/4 h-72 w-72 rounded-full bg-[#1D4ED8]/20 blur-[90px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 inset-s-1/4 h-72 w-72 rounded-full bg-[#10B981]/16 blur-[90px]"
        />

        <div className="relative z-10 mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-[#D49B38]/40 bg-[#D49B38]/12 px-3.5 py-1 text-[0.78rem] font-bold text-[#F3D08B]">
              اسحب الشعاع الذهبي أو استخدم الأسهم لمعاينة الفرق الحقيقي
            </span>
            <h2
              id="ws-xray-heading"
              className="mt-3 text-[1.7rem] sm:text-[2.2rem] font-bold leading-tight text-white"
            >
              من صورة عادية أو كشف خام… إلى مخرج مدرسي يُرفع به الرأس
            </h2>
            <p className="mt-2 max-w-2xl text-[0.95rem] text-slate-200">
              حرّك المسح الضوئي لترى كيف يحوّل وِساع الورق المصوّر إلى ملف Word منظّم، وكشف الدرجات المستورد من «نور» إلى تحليل إتقان وشهادات تكريم جاهزة للطباعة.
            </p>
          </div>

          {scene === 'noor-to-cert' && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] p-1 text-[0.8rem] font-bold self-start">
              <button
                type="button"
                onClick={() => onCertGenderChange('girls')}
                aria-pressed={certGender === 'girls'}
                className={`min-h-[40px] rounded-lg px-3.5 py-1.5 transition-colors whitespace-nowrap ${
                  certGender === 'girls'
                    ? 'bg-[#10B981] text-[#061310]'
                    : 'bg-white/10 text-slate-100 border border-white/15 hover:bg-white/16'
                }`}
              >
                مدارس البنات
              </button>
              <button
                type="button"
                onClick={() => onCertGenderChange('boys')}
                aria-pressed={certGender === 'boys'}
                className={`min-h-[40px] rounded-lg px-3.5 py-1.5 transition-colors whitespace-nowrap ${
                  certGender === 'boys'
                    ? 'bg-[#D49B38] text-[#0B1324]'
                    : 'bg-white/10 text-slate-100 border border-white/15 hover:bg-white/16'
                }`}
              >
                مدارس البنين
              </button>
            </div>
          )}
        </div>

        {/* Scene Switcher Pills */}
        <div
          className="relative z-10 mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-white/12 bg-white/[0.04] p-1.5"
          role="tablist"
          aria-label="مشاهد المقارنة التفاعلية"
        >
          {SCENES.map((item) => {
            const active = item.id === scene;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSceneChange(item.id)}
                className={`relative flex-1 min-w-[220px] min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[0.84rem] font-bold transition-colors ${
                  active
                    ? 'text-slate-950'
                    : 'bg-white/10 text-slate-100 border border-white/15 hover:bg-white/16'
                }`}
              >
                {active && (
                  <m.span
                    layoutId="xray-scene-pill-v51"
                    transition={
                      motionPaused
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 360, damping: 32 }
                    }
                    className="absolute inset-0 rounded-xl bg-white shadow-md"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-2">
                  {item.icon}
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Interactive Split Comparison Viewport (LTR physical math, RTL Arabic layers inside) */}
        <div
          ref={stageRef}
          dir="ltr"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            updateFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.buttons === 1) updateFromClientX(e.clientX);
          }}
          className="relative z-10 h-[430px] w-full select-none overflow-hidden rounded-[1.6rem] border border-white/14 bg-[#0D1526] cursor-ew-resize"
        >
          {/* AFTER LAYER: POLISHED WISAA OUTPUT */}
          <div
            dir="rtl"
            className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#0F1B33] via-[#0B1426] to-[#08151D] p-5 sm:p-8"
          >
            <span className="absolute top-4 left-4 rounded-full border border-[#10B981]/40 bg-[#10B981]/18 px-3 py-1 text-[0.74rem] font-bold text-[#A7F3D0]">
              {currentMeta.afterTag}
            </span>

            {scene === 'scan-to-word' && (
              <div className="w-full max-w-[680px] rounded-2xl bg-white p-6 text-[#0B1324] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <div className="mb-4 flex items-center justify-between border-b-2 border-[#0B1324]/15 pb-3">
                  <div>
                    <strong className="block text-[0.95rem] font-bold">ابتدائية الأفق النموذجية · قسم العلوم</strong>
                    <span className="text-[0.76rem] text-[#475569]">اختبار الفترة الثانية — الصف الخامس الابتدائي</span>
                  </div>
                  <span className="rounded-lg bg-[#ECFDF5] px-3 py-1 text-[0.74rem] font-bold text-[#047857]">
                    ملف Word منسّق بالكامل
                  </span>
                </div>
                <div className="space-y-3 text-[0.86rem]">
                  {/* Question 1: Authentic Saudi Grade 5 Science */}
                  <div className="rounded-xl border border-[#0B1324]/10 bg-[#FAF9F6] p-3.5">
                    <div className="flex justify-between font-bold mb-1.5">
                      <span>١. ما العملية التي يتحوّل فيها الماء السائل إلى بخار؟</span>
                      <span className="text-[#1D4ED8]">درجتان</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[0.8rem]">
                      <span className="rounded-lg border border-[#0B1324]/10 bg-white px-3 py-1.5">أ) التكثّف</span>
                      <span className="rounded-lg border border-[#047857]/40 bg-[#ECFDF5] px-3 py-1.5 font-bold text-[#047857]">
                        ب) التبخّر ✓
                      </span>
                      <span className="rounded-lg border border-[#0B1324]/10 bg-white px-3 py-1.5">ج) التجمّد</span>
                    </div>
                  </div>
                  {/* Question 2: Authentic Saudi Grade 5 Science (non-colliding with private bank) */}
                  <div className="rounded-xl border border-[#0B1324]/10 bg-[#FAF9F6] p-3.5">
                    <div className="flex justify-between font-bold mb-1.5">
                      <span>٢. ما الجزء المسؤول عن تثبيت النبات وامتصاص الماء والأملاح المعدنية؟</span>
                      <span className="text-[#1D4ED8]">درجتان</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[0.8rem]">
                      <span className="rounded-lg border border-[#0B1324]/10 bg-white px-3 py-1.5">أ) الساق</span>
                      <span className="rounded-lg border border-[#047857]/40 bg-[#ECFDF5] px-3 py-1.5 font-bold text-[#047857]">
                        ب) الجذور ✓
                      </span>
                      <span className="rounded-lg border border-[#0B1324]/10 bg-white px-3 py-1.5">ج) الأوراق</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {scene === 'balanced-a4' && (
              <div className="w-full max-w-[740px] rounded-2xl bg-white p-5 text-[#0B1324] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                <div className="mb-3 flex items-center justify-between border-b border-[#0B1324]/12 pb-2">
                  <strong className="text-[0.9rem]">توزيع عمودين متوازن لورقة A4 أفقية</strong>
                  <span className="rounded-full bg-[#DBEAFE] px-3 py-0.5 text-[0.72rem] font-bold text-[#1D4ED8]">
                    توزيع متوازن بعمودين بلا فراغ مهدر
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-4 text-[0.78rem]">
                  <div className="space-y-2.5 border-e border-[#0B1324]/10 pe-4">
                    <div className="rounded-lg bg-[#FAF9F6] p-2.5 border border-[#0B1324]/8">
                      <strong>القسم الأول: الاختيار من متعدد</strong>
                      <p className="m-0 mt-1 text-[#334155]">١. ناتج ضرب ٧ × ٨ يساوي: أ) ٥٤ · ب) ٥٦ · ج) ٦٤</p>
                      <p className="m-0 mt-1 text-[#334155]">٢. القاسم المشترك الأكبر للعددين ١٢ و ١٨ هو: ٦</p>
                    </div>
                    <div className="rounded-lg bg-[#FAF9F6] p-2.5 border border-[#0B1324]/8">
                      <strong>القسم الثاني: الصواب والخطأ</strong>
                      <p className="m-0 mt-1 text-[#334155]">كل مربع هو مستطيل زواياه الأربع قائمة ( ✓ )</p>
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    <div className="rounded-lg bg-[#FAF9F6] p-2.5 border border-[#0B1324]/8">
                      <strong>القسم الثالث: المزاوجة</strong>
                      <p className="m-0 mt-1 text-[#334155]">الزاوية القائمة ← ٩٠° · الزاوية المستقيمة ← ١٨٠°</p>
                    </div>
                    <div className="rounded-lg bg-[#ECFDF5] p-2.5 border border-[#047857]/20">
                      <strong className="text-[#047857]">توازن مثالي عند الطباعة</strong>
                      <p className="m-0 mt-1 text-[#065F46]">لا أسئلة مقطوعة بين صفحتين ولا مساحات بيضاء مهدرة.</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {scene === 'noor-to-cert' && (
              <div className="grid w-full max-w-[780px] grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
                <div className="sm:col-span-5 flex flex-col justify-between rounded-2xl border border-white/12 bg-[#111D35] p-5 text-white">
                  <div>
                    <span className="text-[0.72rem] font-bold text-[#6EE7B7]">تحليل نتائج الفصل · بيانات توضيحية</span>
                    <div className="mt-2 flex items-baseline gap-2">
                      <strong className="text-[2.1rem] font-bold leading-none text-white">٨٤٪</strong>
                      <span className="text-[0.76rem] text-slate-200">متوسط الحاضرين (٢٤)</span>
                    </div>
                    <p className="mt-1.5 text-[0.74rem] text-amber-200">
                      تم عزل الغائبين (٢) تلقائيًا لعدم تشويه المتوسط
                    </p>
                  </div>
                  <div className="mt-4 space-y-2 text-[0.75rem]">
                    {[
                      ['متقنون (٨٥٪ فأكثر)', '١٦', '78%', '#10B981'],
                      ['يحتاجون تعزيزًا', '٥', '35%', '#3B82F6'],
                      ['خطة دعم علاجية', '٣', '20%', '#D49B38'],
                    ].map(([lbl, cnt, w, clr]) => (
                      <div key={lbl}>
                        <div className="flex justify-between mb-1">
                          <span className="text-slate-100">{lbl}</span>
                          <strong className="text-white">{cnt}</strong>
                        </div>
                        <div className="h-2 rounded-full bg-white/12 overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: w, backgroundColor: clr }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-7 flex flex-col justify-between rounded-2xl border-2 border-[#D49B38] bg-gradient-to-b from-[#FFFEFA] to-[#F7F3E7] p-5 text-center text-[#0B1324] shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
                  <div>
                    <div className="mx-auto mb-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#D49B38]/15 text-[#9A6B19]">
                      <Award className="h-5 w-5" />
                    </div>
                    <span className="block text-[0.72rem] font-bold text-[#047857]">
                      {certGender === 'girls' ? 'ابتدائية الأفق للبنات' : 'ابتدائية الأفق للبنين'}
                    </span>
                    <h3 className="mt-1 text-[1.22rem] font-bold text-[#0B1324]">شهادة تفوّق وتميّز دراسي</h3>
                    <p className="mt-2 text-[0.8rem] text-[#334155]">
                      {certGender === 'girls'
                        ? 'تتقدّم إدارة المدرسة بأجمل عبارات التهنئة للطالبة المتفوّقة:'
                        : 'تتقدّم إدارة المدرسة بأجمل عبارات التهنئة للطالب المتفوّق:'}
                    </p>
                    <strong className="mt-1.5 block text-[1.12rem] font-bold text-[#1D4ED8]">
                      {certGender === 'girls' ? 'سارة بنت فهد العتيبي' : 'فيصل بن عبدالله القحطاني'}
                    </strong>
                    <p className="mt-1.5 text-[0.75rem] text-[#334155]">
                      {certGender === 'girls'
                        ? 'لحصولها على درجة الإتقان الكامل في اختبار العلوم للفصل الثاني'
                        : 'لحصوله على درجة الإتقان الكامل في اختبار العلوم للفصل الثاني'}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-[#D49B38]/35 pt-2.5 text-[0.72rem] font-semibold text-[#475569]">
                    <span>{certGender === 'girls' ? 'معلمة المادة: أ. نورة السبيعي' : 'معلم المادة: أ. خالد الحربي'}</span>
                    <span className="inline-flex items-center gap-1 text-[#047857]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      إصدار جماعي جاهز للطباعة
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* BEFORE LAYER (CLIPPED) */}
          <div
            dir="rtl"
            style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}
            className="absolute inset-0 flex items-center justify-center bg-[#141923] p-5 sm:p-8"
          >
            <span className="absolute top-4 right-4 rounded-full border border-amber-400/35 bg-amber-500/18 px-3 py-1 text-[0.74rem] font-bold text-amber-200">
              {currentMeta.beforeTag}
            </span>

            {scene === 'scan-to-word' && (
              <div
                style={{
                  transform: 'rotate(-2.2deg) skewX(-0.8deg)',
                  backgroundColor: '#E2DDD2',
                  color: '#1E293B',
                }}
                className="relative w-full max-w-[650px] rounded-lg border border-stone-500/50 p-6 shadow-2xl"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-tr from-black/18 via-transparent to-amber-900/10"
                />
                <div className="relative" style={{ color: '#1E293B' }}>
                  <div
                    className="mb-3 flex items-center justify-between border-b border-stone-600/60 pb-2 text-[0.84rem]"
                    style={{ color: '#0F172A' }}
                  >
                    <span className="font-bold" style={{ color: '#0F172A' }}>
                      ورقة اختبار علوم مصوّرة بكاميرا الجوال
                    </span>
                    <span className="text-[0.74rem] font-semibold" style={{ color: '#334155' }}>
                      إضاءة غير متساوية · نص غير قابل للتعديل
                    </span>
                  </div>
                  <div className="space-y-3 text-[0.84rem] leading-relaxed" style={{ color: '#0F172A' }}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="m-0 font-bold" style={{ color: '#0F172A' }}>
                        س١- ما العملية التي يتحوّل فيها الماء السائل إلى بخار؟
                      </p>
                      <span className="text-[0.75rem] font-semibold" style={{ color: '#334155' }}>
                        (درجتان)
                      </span>
                    </div>
                    <p className="m-0 font-semibold" style={{ color: '#1E293B' }}>
                      أ/ التكثّف &nbsp;&nbsp;&nbsp; ب/ التبخّر &nbsp;&nbsp;&nbsp; ج/ التجمّد
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <p className="m-0 font-bold" style={{ color: '#0F172A' }}>
                        س٢- ما الجزء المسؤول عن تثبيت النبات وامتصاص الماء والأملاح المعدنية؟
                      </p>
                      <span className="text-[0.75rem] font-semibold" style={{ color: '#334155' }}>
                        (درجتان)
                      </span>
                    </div>
                    <p className="m-0 font-semibold" style={{ color: '#1E293B' }}>
                      أ/ الساق &nbsp;&nbsp;&nbsp; ب/ الجذور &nbsp;&nbsp;&nbsp; ج/ الأوراق
                    </p>
                    <p className="m-0 text-[0.74rem] font-bold" style={{ color: '#475569' }}>
                      [صورة ثابتة مائلة — تحتاج إعادة كتابة يدوية كاملة في Word]
                    </p>
                  </div>
                </div>
              </div>
            )}

            {scene === 'balanced-a4' && (
              <div
                style={{ backgroundColor: '#E2E4E8', color: '#0F172A' }}
                className="w-full max-w-[680px] rounded-lg border border-slate-600/50 p-5"
              >
                <div className="mb-3 text-[0.82rem] font-bold" style={{ color: '#9F1239' }}>
                  تنسيق تقليدي متشتت (عمود واحد مزدحم وفراغ جانبي مهدر)
                </div>
                <div className="w-[58%] space-y-2 border-e-2 border-dashed border-rose-500/70 pe-3 text-[0.78rem]" style={{ color: '#0F172A' }}>
                  <p className="m-0" style={{ color: '#0F172A' }}>١. ناتج ضرب ٧ × ٨ يساوي: أ) ٥٤ ب) ٥٦ ج) ٦٤</p>
                  <p className="m-0" style={{ color: '#0F172A' }}>٢. القاسم المشترك الأكبر للعددين ١٢ و ١٨...</p>
                  <p className="m-0 font-bold" style={{ color: '#9F1239' }}>[انقطع السؤال الثالث وانتقل للصفحة التالية!]</p>
                </div>
              </div>
            )}

            {scene === 'noor-to-cert' && (
              <div className="w-full max-w-[740px] rounded-xl border border-slate-600/40 bg-[#1B2230] p-5 text-slate-100 text-[0.78rem]">
                <div className="mb-3 flex items-center gap-2 text-amber-200 font-bold">
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>كشف درجات خام مستورد من ملف Excel صادر من نظام «نور»</span>
                </div>
                <table className="w-full border-collapse text-start text-[0.78rem]">
                  <thead>
                    <tr className="border-b border-slate-600/60 text-slate-300">
                      <th className="py-1.5 px-2">الاسم</th>
                      <th className="py-1.5 px-2">الفصل</th>
                      <th className="py-1.5 px-2">الدرجة</th>
                      <th className="py-1.5 px-2">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['سارة فهد العتيبي', '٦/أ', '٢٠ / ٢٠', 'حاضرة'],
                      ['فيصل عبدالله القحطاني', '٦/أ', '١٩ / ٢٠', 'حاضر'],
                      ['نورة سالم الدوسري', '٦/أ', '—', 'غائبة (تُحسب صفرًا بالخطأ يدويًا)'],
                      ['راشد محمد الشهري', '٦/أ', '١١ / ٢٠', 'يحتاج خطة دعم'],
                    ].map(([name, cls, score, st]) => (
                      <tr key={name} className="border-b border-slate-700/50">
                        <td className="py-2 px-2">{name}</td>
                        <td className="py-2 px-2 text-slate-300">{cls}</td>
                        <td className="py-2 px-2 font-bold">{score}</td>
                        <td className="py-2 px-2 text-amber-200">{st}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ACCESSIBLE GOLDEN-EMERALD LASER BEAM + KEYBOARD SLIDER HANDLE */}
          <div
            style={{ left: `${pct}%` }}
            className="absolute inset-y-0 z-30 -translate-x-1/2"
          >
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-10 w-20 bg-gradient-to-r from-transparent via-[#D49B38]/28 to-transparent blur-md" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-4 w-8 bg-gradient-to-r from-transparent via-[#10B981]/35 to-transparent blur-sm" />
            <div aria-hidden="true" className="pointer-events-none h-full w-[3px] bg-gradient-to-b from-[#FDE68A] via-[#D49B38] via-50% to-[#10B981] shadow-[0_0_24px_rgba(212,155,56,0.95)]" />

            {!motionPaused &&
              BEAM_PARTICLES.map((p) => (
                <span
                  key={p.id}
                  aria-hidden="true"
                  style={{
                    top: `${p.yBase}%`,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    animationDelay: `${(p.phase % 2.4).toFixed(2)}s`,
                    backgroundColor: p.gold ? '#FDE68A' : '#6EE7B7',
                    boxShadow: p.gold
                      ? '0 0 10px 2px rgba(212,155,56,0.9)'
                      : '0 0 10px 2px rgba(16,185,129,0.85)',
                  }}
                  className="ws-beam-spark pointer-events-none absolute left-0 rounded-full"
                />
              ))}

            {/* True WCAG 2.2 Keyboard-Accessible Slider Handle (>= 44x44px) */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="مقبض مقارنة قبل وبعد — استخدم سهم اليمين وسهم اليسار للتحريك"
              aria-valuemin={8}
              aria-valuemax={92}
              aria-valuenow={Math.round(pct)}
              onKeyDown={handleSliderKeyDown}
              className="absolute top-1/2 left-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#FDE68A] bg-[#0B1324] text-[#FDE68A] shadow-[0_0_24px_rgba(212,155,56,0.75)] cursor-ew-resize"
            >
              <MoveHorizontal className="h-5 w-5" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
