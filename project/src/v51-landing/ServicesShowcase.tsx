import React from 'react';
import { m } from 'motion/react';
import {
  ClipboardList,
  BarChart3,
  Layers,
  BookOpen,
  FileCheck2,
  Play,
  ArrowLeft,
  Check,
  Printer,
  Camera,
} from 'lucide-react';
import { WisaaLogo } from './WisaaLogo';

export type NavSectionId = 'exams' | 'analytics' | 'collections' | 'summaries' | 'reports';

interface ServicesShowcaseProps {
  activeTab: NavSectionId;
  onTabChange: (id: NavSectionId) => void;
  spotlightX: number;
  spotlightY: number;
  motionPaused: boolean;
}

const SERVICES: {
  id: NavSectionId;
  title: string;
  href: string;
  subtitle: string;
  highlights: string[];
  accent: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'exams',
    title: 'الاختبارات',
    href: '/wisaa/create',
    subtitle: 'أوراق A4 و Word بأربع صور مرتّبة للأسئلة وترويسة مدرستك.',
    highlights: ['مفتاح معلم معزول تمامًا', 'كسور عربية ومعادلات سليمة', 'جدول مواصفات متوازن'],
    accent: '#1D4ED8',
    icon: <ClipboardList className="h-5 w-5" />,
  },
  {
    id: 'analytics',
    title: 'تحليل النتائج',
    href: '/wisaa/analytics',
    subtitle: 'استيراد كشوف الدرجات وعزل الغائبين تلقائيًا مع خطط دعم علاجية.',
    highlights: ['فرز المتقنين ومن يحتاج دعمًا', 'تحديد أكثر مهارة تحتاج مراجعة', 'إصدار شهادات تفوّق جماعية'],
    accent: '#047857',
    icon: <BarChart3 className="h-5 w-5" />,
  },
  {
    id: 'collections',
    title: 'التجميعات',
    href: '/wisaa/archive',
    subtitle: 'مكتبة منظّمة حسب الصف والمادة والفصل للمعاينة والتخصيص الفوري.',
    highlights: ['نماذج بنك ١٤٤٧ وتدريب ١٤٤٨', 'تدريبات نافس والقدرات', 'حفظ مسوداتك الخاصة بإصداراتها'],
    accent: '#B47B1B',
    icon: <Layers className="h-5 w-5" />,
  },
  {
    id: 'summaries',
    title: 'ملخصات الطلاب',
    href: '/wisaa/learn',
    subtitle: 'ملخصات مراجعة مركّزة ومختبر كلمات ونطق صوتي مباشر بلا إعلانات.',
    highlights: ['دخول الطالب بالرمز فورًا', 'تغذية راجعة فورية لكل سؤال', 'دفتر أخطاء ذكي للمراجعة'],
    accent: '#0284C7',
    icon: <BookOpen className="h-5 w-5" />,
  },
  {
    id: 'reports',
    title: 'التقارير',
    href: '/wisaa/reports',
    subtitle: 'تقارير شواهد مدرسية موثّقة وروابط متابعة واضحة للأسرة وقائد المدرسة.',
    highlights: ['توثيق أثر الخطط العلاجية', 'تصدير PDF و Word جاهز للاعتماد', 'خصوصية كاملة لبيانات المدرسة'],
    accent: '#047857',
    icon: <FileCheck2 className="h-5 w-5" />,
  },
];

export const ServicesShowcase: React.FC<ServicesShowcaseProps> = ({
  activeTab,
  onTabChange,
  spotlightX,
  spotlightY,
  motionPaused,
}) => {
  return (
    <section
      id="ws-services"
      aria-labelledby="ws-services-heading"
      className="ws-scroll-reveal mx-auto max-w-[1440px] px-5 sm:px-10 py-12"
    >
      <div className="mb-8 flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--ws-border)] bg-[var(--ws-surface)] px-3.5 py-1 text-[0.78rem] font-bold text-[var(--ws-emerald)] shadow-xs">
            مساحة متكاملة لكل يوم دراسي · بلا إعلانات
          </span>
          <h2
            id="ws-services-heading"
            className="mt-3 text-[1.75rem] sm:text-[2.1rem] font-bold leading-tight text-[var(--ws-ink)]"
          >
            خمسة أقسام واضحة… تبدأ من فكرتك وتصل إلى تقرير الشواهد
          </h2>
        </div>

        <div
          className="inline-flex flex-wrap sm:flex-nowrap shrink-0 items-center gap-1 rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface-soft)] p-1.5 self-start xl:self-end"
          role="tablist"
          aria-label="أقسام منصة وِساع الخمسة"
        >
          {SERVICES.map((srv) => {
            const active = srv.id === activeTab;
            return (
              <button
                key={srv.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(srv.id)}
                className={`relative min-h-[40px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-[0.83rem] font-bold transition-colors ${
                  active ? 'text-[var(--ws-ink)]' : 'text-[var(--ws-ink-secondary)] hover:text-[var(--ws-ink)]'
                }`}
              >
                {active && (
                  <m.span
                    layoutId="services-tab-indicator-v51"
                    transition={
                      motionPaused
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 380, damping: 30 }
                    }
                    className="absolute inset-0 rounded-xl bg-[var(--ws-surface)] shadow-sm border border-[var(--ws-border)]"
                  />
                )}
                <span className="relative z-10">{srv.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5 Spotlight Cards with Real Navigation Links */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
        {SERVICES.map((srv) => {
          const isSelected = srv.id === activeTab;
          return (
            <article
              key={srv.id}
              onMouseEnter={() => onTabChange(srv.id)}
              className={`group relative overflow-hidden rounded-[1.5rem] border p-5 transition-all ${
                isSelected
                  ? 'border-[var(--ws-sapphire)]/45 bg-[var(--ws-surface)] shadow-[var(--ws-shadow-card)] -translate-y-1'
                  : 'border-[var(--ws-border)] bg-[var(--ws-surface)]/92 shadow-[var(--ws-shadow-soft)] hover:border-[var(--ws-sapphire)]/30'
              }`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                style={{
                  opacity: isSelected ? 1 : 0.2,
                  background: `radial-gradient(240px circle at ${spotlightX}% ${spotlightY}%, rgba(29,78,216,0.10), transparent 70%)`,
                }}
              />
              <div className="relative z-10 flex h-full flex-col justify-between">
                <div>
                  <div
                    className="mb-3.5 inline-flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-sm"
                    style={{ backgroundColor: srv.accent }}
                  >
                    {srv.icon}
                  </div>
                  <h3 className="text-[1.06rem] font-bold text-[var(--ws-ink)]">{srv.title}</h3>
                  <p className="mt-1.5 text-[0.83rem] leading-relaxed text-[var(--ws-ink-secondary)]">
                    {srv.subtitle}
                  </p>
                  <ul className="mt-3.5 space-y-1.5 p-0 list-none text-[0.78rem] text-[var(--ws-ink-secondary)]">
                    {srv.highlights.map((h) => (
                      <li key={h} className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ws-emerald)]" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <a
                  href={srv.href}
                  className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 text-[0.82rem] font-bold text-[var(--ws-sapphire)] no-underline"
                >
                  <span>افتح {srv.title}</span>
                  <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-1" />
                </a>
              </div>
            </article>
          );
        })}
      </div>

      {/* Bottom Editorial Row: Calm Ivory Workroom + Official Intro Video */}
      <div className="mt-7 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 flex flex-col justify-between rounded-[1.75rem] border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 shadow-[var(--ws-shadow-soft)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-border)] pb-4">
            <div>
              <span className="text-[0.76rem] font-bold text-[var(--ws-emerald)]">
                غرفة الإعداد اليومية — هادئة وبلا تشتيت
              </span>
              <h3 className="mt-0.5 text-[1.18rem] font-bold text-[var(--ws-ink)]">
                عند بدء العمل الفعلي، تهدأ الشاشة تمامًا لتنجز اختبارك في دقائق
              </h3>
            </div>
            <a
              href="/wisaa/create"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B1324] px-4 py-2 text-[0.8rem] font-bold text-white no-underline hover:bg-[#1D4ED8]"
            >
              <span>افتح المعالج الهادئ</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[0.82rem]">
            <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-bg)] p-3.5">
              <strong className="block text-[var(--ws-ink)]">١. اختيار النطاق</strong>
              <span className="mt-1 block text-[var(--ws-ink-secondary)]">
                المادة · الصف · الفصل · أو رفع مرجعك مباشرة
              </span>
            </div>
            <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-bg)] p-3.5">
              <strong className="block text-[var(--ws-ink)]">٢. مراجعة الأسئلة</strong>
              <span className="mt-1 block text-[var(--ws-ink-secondary)]">
                تعديل فوري، توازن الدرجات، وعزل المفتاح
              </span>
            </div>
            <div className="rounded-2xl border border-[var(--ws-emerald)]/25 bg-[#ECFDF5]/70 dark:bg-emerald-950/30 p-3.5">
              <strong className="block text-[var(--ws-emerald)]">٣. تصدير فوري</strong>
              <div className="mt-1.5 flex items-center gap-2 text-[0.74rem] font-bold text-[var(--ws-ink)]">
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ws-surface)] px-2 py-0.5 border border-[var(--ws-border)]">
                  <Printer className="h-3 w-3 text-[#1D4ED8]" /> Word / PDF
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ws-surface)] px-2 py-0.5 border border-[var(--ws-border)]">
                  <Camera className="h-3 w-3 text-[#047857]" /> OMR
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 relative overflow-hidden rounded-[1.75rem] border border-[var(--ws-border)] bg-gradient-to-br from-[#0B1324] via-[#102042] to-[#0B2A26] p-6 text-white shadow-[var(--ws-shadow-card)] flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <WisaaLogo uid="vid51" size={28} showWordmark={false} />
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[0.74rem] font-bold text-emerald-200">
              الشرح الرسمي · ٢:٠٠ د
            </span>
          </div>

          <div className="my-5 flex items-center gap-4">
            <a
              href="/wisaa/about"
              aria-label="شاهد جولة التعريف بمنصة وِساع"
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white text-[#0B1324] shadow-[0_0_0_8px_rgba(255,255,255,0.14)] no-underline transition-transform hover:scale-105"
            >
              <Play className="h-6 w-6 fill-current me-0.5" />
            </a>
            <div>
              <h3 className="text-[1.12rem] font-bold text-white">شاهد كيف تعمل وِساع خطوة بخطوة</h3>
              <p className="mt-1 text-[0.82rem] text-slate-200">
                من إعداد ورقة الاختبار وطباعتها وحتى التصحيح بالكاميرا وإصدار تقارير الشواهد.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-[0.74rem] font-semibold text-slate-100">
            <a href="/wisaa/blueprint" className="rounded-lg bg-white/12 px-2.5 py-1 text-white no-underline hover:bg-white/20">جدول المواصفات</a>
            <a href="/wisaa/grading" className="rounded-lg bg-white/12 px-2.5 py-1 text-white no-underline hover:bg-white/20">تصحيح الكاميرا</a>
            <a href="/wisaa/family" className="rounded-lg bg-white/12 px-2.5 py-1 text-white no-underline hover:bg-white/20">متابعة ولي الأمر</a>
          </div>
        </div>
      </div>
    </section>
  );
};
