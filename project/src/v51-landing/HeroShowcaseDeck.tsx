import React, { useState } from 'react';
import { m } from 'motion/react';
import {
  Award,
  CheckCircle2,
  RotateCw,
  ShieldCheck,
  Sparkles,
  GraduationCap,
  Users,
  ArrowLeft,
  AlertCircle,
  BookOpen,
} from 'lucide-react';

export type ComposerTabId = 'generate' | 'noor' | 'qr' | 'summaries';
export type HeaderStyleId = 'school' | 'yamal';
export type AudienceMode = 'teacher' | 'student';

interface HeroShowcaseDeckProps {
  darkMix: number;
  orbit: number;
  tiltX: number;
  tiltY: number;
  omrLaserPos: number;
  paperFlipDeg: number;
  headerStyle: HeaderStyleId;
  onHeaderStyleChange: (style: HeaderStyleId) => void;
  onToggleFlip: () => void;
  composerTab: ComposerTabId;
  livePrompt: string;
  audienceMode: AudienceMode;
  onAudienceModeChange: (mode: AudienceMode) => void;
  motionPaused: boolean;
}

const QR_BITS = [
  '111111101',
  '100000100',
  '101110101',
  '101110101',
  '101110100',
  '100000101',
  '111111101',
  '000000001',
  '101101101',
];

const OMR_MARKS = [1, 2, 0, 3, 1, 2, 0, 1, 3, 2];

function deriveExamHeadline(prompt: string): string {
  const clean = prompt.trim();
  if (!clean) return 'اختبار الرياضيات — السادس الابتدائي';
  const short = clean.length > 44 ? clean.slice(0, 44).trim() + '…' : clean;
  return short;
}

export const HeroShowcaseDeck: React.FC<HeroShowcaseDeckProps> = ({
  darkMix,
  orbit,
  tiltX,
  tiltY,
  omrLaserPos,
  paperFlipDeg,
  headerStyle,
  onHeaderStyleChange,
  onToggleFlip,
  composerTab,
  livePrompt,
  audienceMode,
  onAudienceModeChange,
  motionPaused,
}) => {
  const [studentPick, setStudentPick] = useState<number | null>(null);

  const isDarkStage = darkMix >= 0.5;
  const isFlipped = paperFlipDeg >= 90;
  const floatY = motionPaused ? 0 : Math.sin(orbit * Math.PI * 6) * 4;
  const parX = motionPaused ? 0 : tiltX * 9;
  const parY = motionPaused ? 0 : tiltY * 5;
  const examHeadline = deriveExamHeadline(livePrompt);

  // Highlighting emphasis linked bidirectionally to Command Jewel tabs
  const focusExam = composerTab === 'generate' || composerTab === 'summaries';
  const focusNoor = composerTab === 'noor';
  const focusQr = composerTab === 'qr';

  return (
    <div className="relative z-20 mx-auto w-full max-w-[1380px] px-4 sm:px-8 pt-0.5 pb-5">
      {/* Live Teacher <-> Student Experience Switcher */}
      <div className="mb-2.5 flex flex-wrap items-center justify-center gap-2.5">
        <div
          role="group"
          aria-label="بدّل بين تجربة المعلم وتجربة الطالب"
          style={{
            backgroundColor: isDarkStage ? 'rgba(9, 22, 43, 0.84)' : 'rgba(255, 255, 255, 0.92)',
            borderColor: isDarkStage ? 'rgba(255, 255, 255, 0.16)' : 'rgba(11, 19, 36, 0.10)',
          }}
          className="inline-flex items-center gap-1 rounded-full border p-1 shadow-sm backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => onAudienceModeChange('teacher')}
            aria-pressed={audienceMode === 'teacher'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-1.5 text-[0.82rem] font-bold transition-colors ${
              audienceMode === 'teacher'
                ? 'bg-[#0B1324] text-white'
                : isDarkStage
                  ? 'text-slate-200 hover:text-white'
                  : 'text-[#334155] hover:text-[#0B1324]'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>تجربة المعلم والمدرسة</span>
          </button>
          <button
            type="button"
            onClick={() => onAudienceModeChange('student')}
            aria-pressed={audienceMode === 'student'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-1.5 text-[0.82rem] font-bold transition-colors ${
              audienceMode === 'student'
                ? 'bg-[#047857] text-white'
                : isDarkStage
                  ? 'text-slate-200 hover:text-white'
                  : 'text-[#334155] hover:text-[#0B1324]'
            }`}
          >
            <GraduationCap className="h-4 w-4" />
            <span>تجربة الطالب الفورية</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* STUDENT INTERACTIVE MICRO-CHALLENGE MODE                              */}
      {/* ===================================================================== */}
      {audienceMode === 'student' ? (
        <div className="mx-auto max-w-[780px] rounded-[1.75rem] border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 text-right shadow-[var(--ws-shadow-card)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-3.5 py-1 text-[0.78rem] font-bold text-[#047857]">
              <Sparkles className="h-3.5 w-3.5" />
              تحدّي نافس التفاعلي · رياضيات سادس ابتدائي
            </span>
            <a
              href="/wisaa/exam"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#047857] px-4 py-1.5 text-[0.8rem] font-bold text-white no-underline hover:bg-[#065F46]"
            >
              <span>دخول الاختبار برمز</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </a>
          </div>
          <h3 className="m-0 text-[1.15rem] font-bold text-[var(--ws-ink)]">
            خزّان ماء سعته ٦٠ لترًا، امتلأ ربعه بالماء ثم أُضيف إليه ١٥ لترًا. كم لترًا يلزم ليمتلئ بالكامل؟
          </h3>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5" role="group" aria-label="خيارات سؤال الطالب">
            {[
              ['أ', '١٥ لترًا'],
              ['ب', '٣٠ لترًا'],
              ['ج', '٤٥ لترًا'],
              ['د', '٢٠ لترًا'],
            ].map(([letter, label], idx) => {
              const picked = studentPick === idx;
              const isCorrect = idx === 1;
              return (
                <button
                  key={letter}
                  type="button"
                  onClick={() => setStudentPick(idx)}
                  aria-pressed={picked}
                  className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-[0.88rem] font-bold transition-all ${
                    picked
                      ? isCorrect
                        ? 'border-[#047857] bg-[#ECFDF5] text-[#065F46]'
                        : 'border-rose-500 bg-rose-50 text-rose-800'
                      : 'border-[var(--ws-border)] bg-[var(--ws-bg)] text-[var(--ws-ink)] hover:border-[var(--ws-sapphire)]'
                  }`}
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/5 text-[0.76rem]">
                    {letter}
                  </span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          <div aria-live="polite" className="mt-3.5 min-h-[28px] text-[0.86rem] font-semibold">
            {studentPick === null ? (
              <span className="text-[var(--ws-ink-muted)]">
                اختر إجابة لتجربة التغذية الراجعة الفورية — دون الحاجة لتسجيل حساب.
              </span>
            ) : studentPick === 1 ? (
              <span className="text-[#047857]">
                أحسنت! ربع الـ ٦٠ يساوي ١٥ لترًا، ومع إضافة ١٥ يصبح الممتلئ ٣٠ لترًا، والمتبقي ٣٠ لترًا.
              </span>
            ) : (
              <span className="text-rose-700">
                تلميح: احسب أولًا ربع سعة الخزّان (٦٠ ÷ ٤ = ١٥)، ثم أضف ١٥ لترًا واطرح الناتج من ٦٠.
              </span>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-[var(--ws-border)] pt-3 text-[0.84rem] font-bold">
            <a href="/wisaa/learn" className="inline-flex items-center gap-1 text-[var(--ws-sapphire)] no-underline">
              <span>تدرّب في مسار نافس</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </a>
            <a href="/wisaa/language-lab" className="inline-flex items-center gap-1 text-[var(--ws-emerald)] no-underline">
              <BookOpen className="h-4 w-4" />
              <span>مختبر الكلمات والنطق</span>
            </a>
            <a href="/wisaa/family" className="inline-flex items-center gap-1 text-[var(--ws-ink-secondary)] no-underline">
              <span>بوابة ولي الأمر</span>
            </a>
          </div>
        </div>
      ) : (
        <>
          {/* =================================================================== */}
          {/* CONCEPT B (DAYLIGHT): 4-LAYER OVERLAPPING Z-AXIS PRODUCT SHOWCASE   */}
          {/* =================================================================== */}
          <div
            aria-hidden={isDarkStage}
            style={{
              display: isDarkStage ? 'none' : 'flex',
            }}
            className="relative mx-auto min-h-[360px] w-full max-w-[1240px] items-end justify-center gap-3 lg:gap-4 xl:gap-5 px-2 pb-2"
          >
            {/* LAYER 1 — START (RIGHT IN RTL): Saudi OMR Sheet + Live Golden Laser Scan */}
            <div
              style={{
                transform: `translate3d(${parX * 0.4}px, ${-8 + parY * 0.35 + (focusQr ? -12 : 0)}px, 0) rotate(${focusQr ? 1 : 3.5}deg) scale(${focusQr ? 1.03 : 1})`,
              }}
              className={`ws-specular-card hidden lg:block relative w-[272px] xl:w-[296px] shrink-0 overflow-hidden rounded-2xl border bg-white p-3.5 text-[#0B1324] transition-transform duration-300 ${
                focusQr
                  ? 'z-30 border-[#D49B38] shadow-[0_32px_70px_-14px_rgba(212,155,56,0.42)]'
                  : 'z-10 border-[#0B1324]/12 shadow-[0_28px_60px_-14px_rgba(11,19,36,0.28)]'
              }`}
            >
              <div className="mb-2.5 flex items-center justify-between border-b border-[#0B1324]/10 pb-2">
                <div>
                  <strong className="block text-[0.78rem] font-bold text-[#0B1324]">
                    ورقة التصحيح الضوئي OMR
                  </strong>
                  <span className="text-[0.66rem] text-[#475569]">قراءة بالكاميرا · حتى ٦٠ فقرة</span>
                </div>
                <span className="rounded-md bg-[#ECFDF5] px-2 py-0.5 text-[0.65rem] font-bold text-[#047857]">
                  النموذج أ
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[0.64rem] font-bold text-[#475569]">
                {OMR_MARKS.map((filled, idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <span className="w-4 text-start text-[#475569]">
                      {String(idx + 1).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])}
                    </span>
                    <div className="flex items-center gap-1">
                      {['أ', 'ب', 'ج', 'د'].map((ch, bi) => (
                        <span
                          key={ch}
                          className={`inline-flex h-4.5 w-4.5 items-center justify-center rounded-full border text-[0.58rem] ${
                            bi === filled
                              ? 'border-[#0B1324] bg-[#0B1324] text-white'
                              : 'border-[#94A3B8]/80 bg-[#F8FAFC] text-[#475569]'
                          }`}
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Golden Scanner Laser Beam (compositor-only CSS animation, 0 React re-renders!) */}
              <div
                aria-hidden="true"
                className="ws-omr-laser-anim pointer-events-none absolute inset-0 z-20"
              >
                <div className="h-9 -mt-4 w-full bg-gradient-to-b from-transparent via-[#F59E0B]/30 to-transparent blur-[3px]" />
                <div className="h-[3px] -mt-5 w-full bg-gradient-to-r from-[#F59E0B] via-[#FEF08A] to-[#10B981] shadow-[0_0_18px_4px_rgba(245,158,11,0.85)]" />
              </div>
            </div>

            {/* LAYER 2 — CENTER HERO: Authentic Saudi A4 Exam Sheet (Grade 6 Math Fixed!) */}
            <div
              style={{
                transform: `translate3d(${-parX * 0.3}px, ${-floatY * 0.6 + (focusExam ? -6 : 0)}px, 0)`,
              }}
              className={`ws-card-container relative w-full max-w-[424px] xl:max-w-[436px] ws-perspective transition-transform duration-300 ${
                focusQr || focusNoor ? 'z-20' : 'z-30'
              }`}
            >
              {/* Floating Minimal Control Pill directly above center sheet */}
              <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                <div className="inline-flex items-center gap-1 rounded-full border border-[#0B1324]/10 bg-white/94 p-1 text-[0.74rem] font-bold shadow-sm backdrop-blur-md">
                  <button
                    type="button"
                    onClick={() => onHeaderStyleChange('school')}
                    aria-pressed={headerStyle === 'school'}
                    className={`min-h-[34px] rounded-full px-3 py-1 transition-colors ${
                      headerStyle === 'school'
                        ? 'bg-[#0B1324] text-white'
                        : 'text-[#334155] hover:text-[#0B1324]'
                    }`}
                  >
                    مدرسية
                  </button>
                  <button
                    type="button"
                    onClick={() => onHeaderStyleChange('yamal')}
                    aria-pressed={headerStyle === 'yamal'}
                    className={`min-h-[34px] rounded-full px-3 py-1 transition-colors ${
                      headerStyle === 'yamal'
                        ? 'bg-[#047857] text-white'
                        : 'text-[#334155] hover:text-[#0B1324]'
                    }`}
                  >
                    يا مال العز
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onToggleFlip}
                  aria-pressed={isFlipped}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#0B1324]/14 bg-white/94 px-3.5 py-1.5 text-[0.74rem] font-bold text-[#0B1324] shadow-sm backdrop-blur-md hover:bg-[#0B1324] hover:text-white transition-colors"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>{isFlipped ? 'نسخة الطالب' : 'اقلب لمفتاح المعلم'}</span>
                </button>
              </div>

              <m.div
                className="relative w-full ws-preserve-3d"
                style={{ minHeight: '340px' }}
                animate={{ rotateY: paperFlipDeg }}
                transition={
                  motionPaused
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 180, damping: 22 }
                }
              >
                {/* FRONT FACE: Saudi A4 Student Exam Paper */}
                <article
                  aria-label="نموذج توضيحي لورقة اختبار الطالب A4"
                  aria-hidden={isFlipped}
                  {...(isFlipped ? { inert: true } : {})}
                  className="ws-backface-hidden ws-specular-card absolute inset-0 flex flex-col justify-between rounded-2xl border border-[#0B1324]/12 bg-white p-4.5 text-[#0B1324] shadow-[0_32px_70px_-16px_rgba(11,19,36,0.34),0_2px_8px_rgba(11,19,36,0.08)]"
                >
                  <div>
                    {headerStyle === 'school' ? (
                      <div className="mb-3 grid grid-cols-3 items-center gap-2 rounded-xl border border-[#0B1324]/12 bg-[#FAF9F6] px-2.5 py-2 text-[0.66rem] leading-snug">
                        <div className="flex flex-col text-start">
                          <span className="font-bold">المملكة العربية السعودية</span>
                          <span className="text-[#475569]">إدارة التعليم</span>
                          <span className="font-bold text-[#1D4ED8]">ابتدائية الأفق النموذجية</span>
                        </div>
                        <div className="border-x border-[#0B1324]/10 px-1 text-center">
                          <strong className="block text-[0.7rem]">بسم الله الرحمن الرحيم</strong>
                          <span className="mt-0.5 inline-block rounded-full bg-[#1D4ED8]/10 px-2 py-0.5 text-[0.62rem] font-bold text-[#1D4ED8]">
                            نموذج توضيحي · أ
                          </span>
                        </div>
                        <div className="flex flex-col text-end">
                          <span className="font-bold">الرياضيات</span>
                          <span className="text-[#475569]">السادس الابتدائي</span>
                          <span className="text-[#475569]">الدرجة: ٢٠</span>
                        </div>
                      </div>
                    ) : (
                      <div className="mb-3 rounded-xl bg-gradient-to-l from-[#047857] via-[#065F46] to-[#0B1324] px-3.5 py-2.5 text-white flex items-center justify-between gap-2">
                        <div className="text-start">
                          <span className="block text-[0.64rem] font-semibold text-[#FDE68A]">
                            المملكة العربية السعودية · يا مال العز
                          </span>
                          <strong className="text-[0.82rem] font-bold">{examHeadline}</strong>
                        </div>
                        <span className="shrink-0 rounded-full border border-[#D49B38]/60 bg-[#D49B38]/20 px-2.5 py-0.5 text-[0.64rem] font-bold text-[#FDE68A]">
                          النموذج أ
                        </span>
                      </div>
                    )}

                    <div className="mb-2.5 flex items-center justify-between rounded-lg bg-[#F8FAFC] px-2.5 py-1 text-[0.68rem] text-[#475569]">
                      <span>اسم الطالب: ..............................</span>
                      <span className="font-bold text-[#0B1324]">الفصل: ٦/أ</span>
                    </div>

                    {/* Q1: Grade 6 Vertical Fractions */}
                    <div className="mb-2.5 rounded-xl border border-[#0B1324]/8 bg-[#FCFCFB] p-2.5">
                      <div className="mb-1.5 flex items-center justify-between text-[0.76rem] font-bold">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded bg-[#1D4ED8] text-[0.66rem] text-white">
                            ١
                          </span>
                          أوجد ناتج
                          <bdi dir="ltr" className="mx-1 text-[#1D4ED8]">
                            <span className="w-frac"><span className="w-num">١</span><span className="w-den">٢</span></span>
                            <span className="mx-0.5">+</span>
                            <span className="w-frac"><span className="w-num">٣</span><span className="w-den">٤</span></span>
                          </bdi>
                          في أبسط صورة:
                        </span>
                        <span className="text-[0.66rem] text-[#475569]">درجتان</span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 text-[0.72rem] font-bold">
                        {[
                          ['أ', '٥', '٤'],
                          ['ب', '٤', '٦'],
                          ['ج', '٣', '٨'],
                        ].map(([k, n, d]) => (
                          <span
                            key={k}
                            className="flex items-center justify-center gap-1 rounded-lg border border-[#0B1324]/10 bg-white py-1"
                          >
                            <i className="not-italic text-[0.64rem] text-[#475569]">{k}</i>
                            <span className="w-frac text-[0.72rem]">
                              <span className="w-num">{n}</span>
                              <span className="w-den">{d}</span>
                            </span>
                          </span>
                        ))}
                        <span className="flex items-center justify-center gap-1 rounded-lg border border-[#0B1324]/10 bg-white py-1">
                          <i className="not-italic text-[0.64rem] text-[#475569]">د</i>
                          <span>١</span>
                        </span>
                      </div>
                    </div>

                    {/* Q2: Authentic Grade 6 Saudi Curriculum Equation (٣س = ١٢) */}
                    <div className="rounded-xl border border-[#0B1324]/8 bg-[#FCFCFB] p-2.5">
                      <div className="mb-1.5 flex items-center justify-between text-[0.76rem] font-bold">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded bg-[#1D4ED8] text-[0.66rem] text-white">
                            ٢
                          </span>
                          ما قيمة س التي تحقق المعادلة <span className="mx-1 text-[#047857]">٣س = ١٢</span> ؟
                        </span>
                        <span className="text-[0.66rem] text-[#475569]">درجتان</span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 text-[0.72rem] font-bold">
                        {['أ) ٣', 'ب) ٤', 'ج) ٦', 'د) ٩'].map((opt) => (
                          <span
                            key={opt}
                            className="rounded-lg border border-[#0B1324]/10 bg-white py-1 text-center"
                          >
                            {opt}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between border-t border-[#0B1324]/8 pt-2 text-[0.68rem] font-semibold text-[#475569]">
                    <span>نسخة الطالب A4 · قابلة للتصدير Word و PDF</span>
                    <span>٤ نماذج مرتّبة</span>
                  </div>
                </article>

                {/* BACK FACE: Isolated Teacher Answer Key */}
                <article
                  aria-label="مفتاح المعلم وسلّم التصحيح"
                  aria-hidden={!isFlipped}
                  {...(!isFlipped ? { inert: true } : {})}
                  style={{ transform: 'rotateY(180deg)' }}
                  className="ws-backface-hidden absolute inset-0 flex flex-col justify-between rounded-2xl border-2 border-[#10B981]/50 bg-white p-4.5 text-[#0B1324] shadow-[0_32px_70px_-14px_rgba(4,120,87,0.38)]"
                >
                  <div>
                    <div className="mb-3 flex items-center justify-between rounded-xl bg-[#ECFDF5] px-3 py-2 border border-[#047857]/25">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-5 w-5 text-[#047857]" />
                        <div>
                          <strong className="block text-[0.82rem] font-bold text-[#065F46]">
                            مفتاح المعلم وسلّم التصحيح
                          </strong>
                          <span className="text-[0.66rem] text-[#047857]">معزول تمامًا عن ورقة الطالب</span>
                        </div>
                      </div>
                      <span className="rounded-lg bg-[#047857] px-2 py-0.5 text-[0.66rem] font-bold text-white">
                        ٤ نماذج
                      </span>
                    </div>
                    <div className="space-y-2 text-[0.75rem]">
                      <div className="rounded-xl border border-[#047857]/20 bg-[#F8FFFC] p-2.5">
                        <strong className="flex items-center gap-1.5 text-[#065F46]">
                          <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                          س١: الإجابة الصحيحة أ (٥/٤) — تطبيق · درجتان
                        </strong>
                        <p className="m-0 mt-1 text-[0.68rem] text-[#334155]">توحيد المقامين (درجة) + التبسيط (درجة)</p>
                      </div>
                      <div className="rounded-xl border border-[#047857]/20 bg-[#F8FFFC] p-2.5">
                        <strong className="flex items-center gap-1.5 text-[#065F46]">
                          <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                          س٢: الإجابة الصحيحة ب (٤) — استدلال · درجتان
                        </strong>
                        <p className="m-0 mt-1 text-[0.68rem] text-[#334155]">قسمة الطرفين على ٣ لإيجاد قيمة س = ٤</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#047857]/15 pt-2 text-[0.68rem] font-bold text-[#047857]">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5" />
                      مرتبط بجدول المواصفات والتصحيح الضوئي
                    </span>
                    <span>ملف مستقل</span>
                  </div>
                </article>
              </m.div>
            </div>

            {/* LAYER 3 + 4 — END (LEFT IN RTL): Dark Obsidian Noor Analytics + Gold Certificate */}
            <div
              style={{
                transform: `translate3d(${-parX * 0.4}px, ${-10 + parY * 0.35 + (focusNoor ? -12 : 0)}px, 0) scale(${focusNoor ? 1.03 : 1})`,
              }}
              className={`hidden lg:block relative w-[296px] xl:w-[324px] shrink-0 transition-transform duration-300 ${
                focusNoor ? 'z-30' : 'z-10'
              }`}
            >
              {/* Obsidian Analytics Tablet with Most-Needed Skill Indicator */}
              <div
                style={{ transform: `rotate(${focusNoor ? -1 : -3.5}deg)` }}
                className="ws-specular-card relative rounded-2xl border border-white/15 bg-[#0B1324] p-3.5 text-white shadow-[0_30px_65px_-14px_rgba(6,11,24,0.55)] transition-transform duration-300"
              >
                <div className="mb-2 flex items-center justify-between text-[0.7rem]">
                  <strong className="font-bold text-white">تحليلات نتائج نور</strong>
                  <span className="rounded-full bg-[#10B981]/20 px-2 py-0.5 text-[0.62rem] font-bold text-[#6EE7B7]">
                    بيانات توضيحية
                  </span>
                </div>
                <div className="grid grid-cols-12 items-center gap-2.5">
                  <div className="col-span-5 flex flex-col items-center justify-center rounded-xl bg-white/[0.06] p-2 text-center border border-white/10">
                    <strong className="text-[1.2rem] font-bold leading-none text-[#34D399]">٨٤٪</strong>
                    <span className="mt-1 text-[0.62rem] text-slate-200">متوسط الحاضرين</span>
                  </div>
                  <div className="col-span-7">
                    <svg viewBox="0 0 150 54" className="w-full h-11" fill="none" aria-hidden="true">
                      <defs>
                        <linearGradient id="cbGrad51" x1="0" y1="0" x2="150" y2="0" gradientUnits="userSpaceOnUse">
                          <stop offset="0" stopColor="#38BDF8" />
                          <stop offset="0.55" stopColor="#10B981" />
                          <stop offset="1" stopColor="#F59E0B" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M4 44 C 24 38, 38 24, 58 28 C 82 32, 96 14, 118 16 C 132 17, 140 10, 146 6"
                        stroke="url(#cbGrad51)"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                      <circle cx="58" cy="28" r="3" fill="#38BDF8" />
                      <circle cx="118" cy="16" r="3.5" fill="#10B981" />
                      <circle cx="146" cy="6" r="4" fill="#F59E0B" />
                    </svg>
                    <span className="block text-[0.62rem] text-amber-200 font-semibold">
                      عزل الغائبين تلقائيًا · ٢٤ حاضرًا
                    </span>
                  </div>
                </div>
                {/* Most-needed review skill insight */}
                <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-500/12 px-2.5 py-1.5 text-[0.64rem] text-amber-100">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>أكثر مهارة تحتاج مراجعة: جمع الكسور غير المتشابهة</span>
                </div>
              </div>

              {/* LAYER 4 — GOLD EXCELLENCE CERTIFICATE (nested cleanly below analytics with 100% clear seal!) */}
              <div
                style={{ transform: 'rotate(-5deg) translate(-8px, -10px)' }}
                className="relative z-30 mx-auto w-[248px] xl:w-[262px] rounded-xl border-2 border-[#D49B38] bg-gradient-to-br from-[#FFFDF7] via-[#FBF5E6] to-[#F3E6C6] p-3 text-center text-[#0B1324] shadow-[0_24px_50px_-10px_rgba(11,19,36,0.34)]"
              >
                <div className="rounded-lg border border-[#D49B38]/45 px-3 py-2">
                  <div className="mx-auto mb-1 inline-flex h-6.5 w-6.5 items-center justify-center rounded-full bg-[#D49B38]/20 text-[#9A6B19]">
                    <Award className="h-3.5 w-3.5" />
                  </div>
                  <strong className="block text-[0.82rem] font-bold text-[#8A5A10]">
                    شهادة تميّز وتفوّق
                  </strong>
                  <span className="mt-0.5 block text-[0.7rem] font-bold text-[#0B1324]">
                    سارة بنت فهد العتيبي
                  </span>
                  <span className="mt-0.5 block text-[0.62rem] text-[#334155]">
                    لإتقان مهارات الرياضيات · إصدار جماعي فوري
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* =================================================================== */}
          {/* CONCEPT C (DARK HORIZON): SCULPTURAL GLASS PLINTH + FLOATING STAGE  */}
          {/* =================================================================== */}
          <div
            aria-hidden={!isDarkStage}
            style={{
              display: isDarkStage ? 'flex' : 'none',
            }}
            className="relative mx-auto min-h-[360px] w-full max-w-[1260px] items-end justify-between px-4 sm:px-10 pt-4 pb-10"
          >
            {/* START (RIGHT IN RTL): Glowing Emerald Shield + Brushed-Gold 3D QR Tile */}
            <div
              style={{
                transform: `translate3d(${parX * 0.55}px, ${-floatY * 0.7 - 10}px, 0)`,
              }}
              className="hidden lg:flex relative items-end gap-0"
            >
              <div
                style={{ transform: 'rotate(7deg) translateY(-16px)' }}
                className="relative z-10 rounded-2xl border border-[#FDE68A]/70 bg-gradient-to-br from-[#F6D78F] via-[#D49B38] to-[#8E5E12] p-3.5 shadow-[0_24px_60px_-10px_rgba(212,155,56,0.45),inset_0_2px_4px_rgba(255,255,255,0.55)]"
              >
                <div className="grid grid-cols-9 gap-[2.5px] rounded-lg bg-[#2B1B05]/18 p-2">
                  {QR_BITS.flatMap((row, r) =>
                    row.split('').map((bit, c) => (
                      <span
                        key={`${r}-${c}`}
                        className={`h-2.5 w-2.5 rounded-[1.5px] ${
                          bit === '1' ? 'bg-[#1D1204]' : 'bg-transparent'
                        }`}
                      />
                    ))
                  )}
                </div>
                <span className="mt-2 block text-center text-[0.66rem] font-bold text-[#1D1204]">
                  دخول سريع برمز QR
                </span>
              </div>

              <div
                style={{ transform: 'translate(26px, 18px)' }}
                className="relative z-20 flex flex-col items-center justify-center rounded-[1.6rem] rounded-b-[2.5rem] border border-[#6EE7B7]/65 bg-gradient-to-b from-[#10B981]/35 via-[#047857]/60 to-[#064E3B]/75 px-5 py-4 text-center text-white backdrop-blur-xl shadow-[0_0_50px_-6px_rgba(16,185,129,0.55)]"
              >
                <ShieldCheck className="h-7 w-7 text-[#6EE7B7] mb-1.5" />
                <strong className="text-[0.82rem] font-bold leading-tight">
                  مفتاح الإجابة
                  <br />
                  المعزول
                </strong>
              </div>
            </div>

            {/* CENTER: Luminous A4 Paper Floating Above Sculptural Glass Plinth */}
            <div
              style={{
                transform: `translate3d(${-parX * 0.3}px, ${-floatY - 34}px, 0)`,
              }}
              className="relative z-20 mx-auto w-full max-w-[395px] ws-perspective"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-7 inset-x-8 h-10 rounded-full bg-gradient-to-r from-[#38BDF8]/40 via-[#10B981]/50 to-[#D49B38]/35 blur-xl"
              />
              <m.div
                className="relative w-full ws-preserve-3d"
                style={{ minHeight: '325px' }}
                animate={{ rotateY: paperFlipDeg, rotateZ: isFlipped ? 0 : -2 }}
                transition={
                  motionPaused
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 170, damping: 22 }
                }
              >
                <article
                  aria-hidden={isFlipped}
                  {...(isFlipped ? { inert: true } : {})}
                  className="ws-backface-hidden absolute inset-0 flex flex-col justify-between rounded-2xl border border-white/75 bg-gradient-to-b from-white to-[#F4F7FB] p-4.5 text-[#0B1324] shadow-[0_32px_80px_-10px_rgba(0,0,0,0.75)]"
                >
                  <div>
                    <div className="mb-3 flex items-center justify-between border-b border-[#0B1324]/10 pb-2">
                      <div>
                        <strong className="block text-[0.82rem] font-bold">{examHeadline}</strong>
                        <span className="text-[0.66rem] text-[#475569]">ابتدائية الأفق النموذجية · نموذج توضيحي</span>
                      </div>
                      <span className="rounded-full bg-[#1D4ED8]/10 px-2.5 py-0.5 text-[0.65rem] font-bold text-[#1D4ED8]">
                        النموذج أ
                      </span>
                    </div>
                    <div className="space-y-2 text-[0.75rem]">
                      <div className="rounded-xl bg-[#F8FAFC] p-2.5 border border-[#0B1324]/8">
                        <strong className="block mb-1">
                          ١. أوجد ناتج
                          <bdi dir="ltr" className="mx-1 text-[#1D4ED8]">
                            <span className="w-frac"><span className="w-num">١</span><span className="w-den">٢</span></span>
                            +
                            <span className="w-frac"><span className="w-num">٣</span><span className="w-den">٤</span></span>
                          </bdi>
                          في أبسط صورة
                        </strong>
                        <div className="grid grid-cols-4 gap-1.5 text-[0.68rem] text-[#334155] font-bold">
                          {[
                            ['أ', '٥', '٤'],
                            ['ب', '٤', '٦'],
                            ['ج', '٣', '٨'],
                          ].map(([k, n, d]) => (
                            <span
                              key={k}
                              className="flex items-center justify-center gap-1 rounded-lg border border-[#0B1324]/10 bg-white py-1"
                            >
                              <i className="not-italic text-[0.62rem] text-[#475569]">{k}</i>
                              <span className="w-frac text-[0.68rem]">
                                <span className="w-num">{n}</span>
                                <span className="w-den">{d}</span>
                              </span>
                            </span>
                          ))}
                          <span className="flex items-center justify-center gap-1 rounded-lg border border-[#0B1324]/10 bg-white py-1">
                            <i className="not-italic text-[0.62rem] text-[#475569]">د</i>
                            <span>١</span>
                          </span>
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#F8FAFC] p-2.5 border border-[#0B1324]/8">
                        <strong className="block mb-1">٢. ما قيمة س في المعادلة ٣س = ١٢؟</strong>
                        <div className="grid grid-cols-4 gap-1 text-[0.68rem] text-[#334155] font-semibold">
                          <span>أ) ٣</span><span>ب) ٤</span><span>ج) ٦</span><span>د) ٩</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[0.68rem] font-bold text-[#475569]">
                    <span>نسخة الطالب A4 · جاهزة للطباعة</span>
                    <button
                      type="button"
                      onClick={onToggleFlip}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[#0B1324] px-3 py-1 text-white text-[0.68rem]"
                    >
                      <RotateCw className="h-3 w-3" /> المفتاح
                    </button>
                  </div>
                </article>

                <article
                  aria-hidden={!isFlipped}
                  {...(!isFlipped ? { inert: true } : {})}
                  style={{ transform: 'rotateY(180deg)' }}
                  className="ws-backface-hidden absolute inset-0 flex flex-col justify-between rounded-2xl border-2 border-[#34D399]/75 bg-gradient-to-b from-[#0A2024] via-[#0B1929] to-[#081322] p-4.5 text-white shadow-[0_32px_80px_-10px_rgba(16,185,129,0.55)]"
                >
                  <div>
                    <div className="mb-3 flex items-center justify-between rounded-xl border border-[#34D399]/35 bg-[#10B981]/15 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-5 w-5 text-[#34D399]" />
                        <div>
                          <strong className="block text-[0.84rem] font-bold text-white">
                            مفتاح المعلم وسلّم التصحيح
                          </strong>
                          <span className="text-[0.66rem] text-[#6EE7B7]">معزول بالكامل عن ورقة الطالب</span>
                        </div>
                      </div>
                      <span className="rounded-lg bg-[#10B981] px-2 py-0.5 text-[0.65rem] font-bold text-[#052016]">
                        ٤ نماذج
                      </span>
                    </div>
                    <div className="space-y-2 text-[0.75rem]">
                      <div className="rounded-xl border border-[#34D399]/25 bg-white/[0.06] p-2.5">
                        <strong className="flex items-center gap-1.5 text-[#6EE7B7]">
                          <CheckCircle2 className="h-4 w-4 text-[#34D399]" />
                          س١: الإجابة أ (٥/٤) · تطبيق · درجتان
                        </strong>
                        <span className="mt-1 block text-[0.68rem] text-slate-200">
                          توحيد المقامين (درجة) + التبسيط لأبسط صورة (درجة)
                        </span>
                      </div>
                      <div className="rounded-xl border border-[#34D399]/25 bg-white/[0.06] p-2.5">
                        <strong className="flex items-center gap-1.5 text-[#6EE7B7]">
                          <CheckCircle2 className="h-4 w-4 text-[#34D399]" />
                          س٢: الإجابة ب (٤) · استدلال · درجتان
                        </strong>
                        <span className="mt-1 block text-[0.68rem] text-slate-200">
                          قسمة الطرفين على ٣ لإيجاد قيمة س = ٤
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-white/12 pt-2 text-[0.68rem] font-bold text-[#6EE7B7]">
                    <span>جاهز للتصحيح بالكاميرا OMR وملف Word</span>
                    <button
                      type="button"
                      onClick={onToggleFlip}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-white text-[0.68rem]"
                    >
                      <RotateCw className="h-3 w-3" /> نسخة الطالب
                    </button>
                  </div>
                </article>
              </m.div>
            </div>

            {/* END (LEFT IN RTL): Dark Glass Obsidian Analytics HUD Card */}
            <div
              style={{
                transform: `translate3d(${-parX * 0.55}px, ${-floatY * 0.6 - 16}px, 0) rotate(-3.5deg)`,
              }}
              className="hidden lg:block w-[325px] shrink-0 rounded-2xl border border-[#60A5FA]/28 bg-[#091529]/86 p-4 text-white backdrop-blur-xl shadow-[0_28px_70px_-14px_rgba(0,0,0,0.7)]"
            >
              <div className="mb-2.5 flex items-center justify-between text-[0.74rem]">
                <strong className="font-bold text-white">مؤشر الإتقان والتقويم</strong>
                <span className="rounded-full border border-[#34D399]/35 bg-[#10B981]/15 px-2.5 py-0.5 text-[0.64rem] font-bold text-[#6EE7B7]">
                  بيانات توضيحية
                </span>
              </div>
              <div className="grid grid-cols-12 items-center gap-3">
                <div className="col-span-5 flex flex-col items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] p-2.5 text-center">
                  <strong className="text-[1.35rem] font-bold leading-none text-[#34D399]">٨٤٪</strong>
                  <span className="mt-1 text-[0.62rem] text-slate-200">إتقان الحاضرين</span>
                </div>
                <div className="col-span-7">
                  <svg viewBox="0 0 150 56" className="w-full h-12" fill="none" aria-hidden="true">
                    <defs>
                      <linearGradient id="ccLine51" x1="0" y1="0" x2="150" y2="0" gradientUnits="userSpaceOnUse">
                        <stop offset="0" stopColor="#38BDF8" />
                        <stop offset="1" stopColor="#34D399" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M4 46 C 28 40, 42 22, 66 26 C 88 30, 108 14, 146 8"
                      stroke="url(#ccLine51)"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <circle cx="66" cy="26" r="3.5" fill="#38BDF8" />
                    <circle cx="146" cy="8" r="4" fill="#34D399" />
                  </svg>
                  <span className="block text-[0.64rem] text-slate-200">
                    عينة فصل توضيحية · ٢٤ طالبًا
                  </span>
                </div>
              </div>
              <div className="mt-2.5 rounded-lg border border-amber-400/25 bg-amber-500/12 px-2.5 py-1.5 text-[0.64rem] text-amber-100 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>أكثر مهارة تحتاج مراجعة: جمع الكسور</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
