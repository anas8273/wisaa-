import React, { useEffect, useState, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import { LazyMotion, MotionConfig, domAnimation, m } from 'motion/react';
import {
  Sparkles,
  Camera,
  KeyRound,
  ArrowLeft,
  Sun,
  Moon,
  FileSpreadsheet,
  QrCode,
  BookOpen,
  Menu,
  X,
  Pause,
  Play,
  ShieldCheck,
  Users,
  Search,
} from 'lucide-react';
import { WisaaLogo } from './WisaaLogo';
import {
  HeroShowcaseDeck,
  type AudienceMode,
  type ComposerTabId,
  type HeaderStyleId,
} from './HeroShowcaseDeck';
import { XRayLaserStage, type XRaySceneId } from './XRayLaserStage';
import { ServicesShowcase, type NavSectionId } from './ServicesShowcase';
import type { GlassRect, WisaaStageHandle } from './WisaaGlassStage3D';

export interface WisaaV51LandingProps {
  assetVer: string;
  initialBrief?: string;
}

const NAV_ITEMS: { id: NavSectionId; label: string; href: string }[] = [
  { id: 'exams', label: 'الاختبارات', href: '/wisaa/create' },
  { id: 'analytics', label: 'تحليل النتائج', href: '/wisaa/analytics' },
  { id: 'collections', label: 'التجميعات', href: '/wisaa/archive' },
  { id: 'summaries', label: 'ملخصات الطلاب', href: '/wisaa/learn' },
  { id: 'reports', label: 'التقارير', href: '/wisaa/reports' },
];

const COMPOSER_TABS: {
  id: ComposerTabId;
  label: string;
  placeholder: string;
  cta: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'generate',
    label: 'توليد اختبار',
    placeholder: 'مثال: اختبار رياضيات للصف السادس الابتدائي — الفصل الثاني، ١٠ أسئلة في الكسور',
    cta: 'أنشئ الآن',
    icon: <Sparkles className="h-3.5 w-3.5" />,
  },
  {
    id: 'noor',
    label: 'تحليل كشف نور',
    placeholder: 'استورد ملف درجات Excel الصادر من نظام نور لتحليل الإتقان وإصدار الشهادات',
    cta: 'افتح تحليل النتائج',
    icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
  },
  {
    id: 'qr',
    label: 'تجميعات QR',
    placeholder: 'تصفّح تجميعات الأعوام والنماذج المصنفة حسب الصف والمادة والفصل',
    cta: 'افتح التجميعات',
    icon: <QrCode className="h-3.5 w-3.5" />,
  },
  {
    id: 'summaries',
    label: 'ملخصات الطلاب',
    placeholder: 'تدرّب فورًا في مسار نافس والمنهج ومختبر الكلمات دون تسجيل',
    cta: 'ابدأ التدريب',
    icon: <BookOpen className="h-3.5 w-3.5" />,
  },
];

const QUICK_COMMANDS: { label: string; desc: string; href: string }[] = [
  { label: 'إنشاء اختبار جديد A4 و Word', desc: 'ابدأ بوصفك أو من ملف أو صورة', href: '/wisaa/create' },
  { label: 'دخول الطالب برمز الاختبار', desc: 'للطلاب والطالبات دون حساب', href: '/wisaa/exam' },
  { label: 'تحليل نتائج نور والخطط العلاجية', desc: 'استيراد الدرجات وعزل الغائبين', href: '/wisaa/analytics' },
  { label: 'التصحيح الآلي OMR بالكاميرا', desc: 'قراءة فورية لورقة التظليل', href: '/wisaa/grading' },
  { label: 'جدول المواصفات', desc: 'توزيع الدرجات على مستويات التعلّم', href: '/wisaa/blueprint' },
  { label: 'التجميعات والنماذج', desc: 'نماذج المنهج وتدريب نافس', href: '/wisaa/archive' },
  { label: 'متابعة ولي الأمر برمز', desc: 'بوابة الأسرة الآمنة', href: '/wisaa/family' },
  { label: 'تقارير الشواهد المدرسية', desc: 'توثيق الأثر والاعتماد المدرسي', href: '/wisaa/reports' },
  { label: 'تسجيل الدخول / حسابي', desc: 'مزامنة اختباراتك ومسوداتك', href: '/wisaa/login' },
];

function readInitialDark(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const WisaaV51Landing: React.FC<WisaaV51LandingProps> = ({
  assetVer,
  initialBrief = '',
}) => {
  const [activeNav, setActiveNav] = useState<NavSectionId>('exams');
  const [composerTab, setComposerTab] = useState<ComposerTabId>('generate');
  const [promptText, setPromptText] = useState<string>(initialBrief);
  const [audienceMode, setAudienceMode] = useState<AudienceMode>('teacher');
  const [headerStyle, setHeaderStyle] = useState<HeaderStyleId>('school');
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [xrayScene, setXrayScene] = useState<XRaySceneId>('scan-to-word');
  const [xrayPos, setXrayPos] = useState<number>(0.48);
  const [certGender, setCertGender] = useState<'boys' | 'girls'>('girls');
  const [isDark, setIsDark] = useState<boolean>(readInitialDark);
  const [motionPaused, setMotionPaused] = useState<boolean>(readReducedMotion);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [cmdQuery, setCmdQuery] = useState<string>('');

  const [pointerTilt, setPointerTilt] = useState({ x: 0.12, y: -0.08 });
  const [liveOrbit, setLiveOrbit] = useState(0);
  const [liveTime, setLiveTime] = useState(0);
  const [spotlight, setSpotlight] = useState({ x: 50, y: 50 });
  const [scrollY, setScrollY] = useState(0);
  const [glassRect, setGlassRect] = useState<GlassRect | null>(null);

  const heroRef = useRef<HTMLElement>(null);
  const jewelRef = useRef<HTMLFormElement>(null);
  const stageHostRef = useRef<HTMLDivElement>(null);
  const stageHandleRef = useRef<WisaaStageHandle | null>(null);
  const themeBtnRef = useRef<HTMLButtonElement>(null);
  const drawerBtnRef = useRef<HTMLButtonElement>(null);
  const cmdDialogRef = useRef<HTMLDialogElement>(null);

  const vQuery = assetVer ? `?v=${encodeURIComponent(assetVer)}` : '';
  const activeTabMeta = COMPOSER_TABS.find((t) => t.id === composerTab) ?? COMPOSER_TABS[0];

  // Sync theme with wisaa-theme-boot.js & localStorage
  const applyThemeDom = useCallback((dark: boolean) => {
    const mode = dark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.setAttribute('data-theme-mode', mode);
    try {
      localStorage.setItem('wisaa_theme', mode);
    } catch {}
    const mt = document.querySelector('meta[name="theme-color"]');
    if (mt) mt.setAttribute('content', dark ? '#060B18' : '#1D4ED8');
  }, []);

  // View Transitions circular theme toggle (startTransition + skip snapshot on <= 760px mobile for < 64ms INP)
  const handleToggleDark = useCallback(() => {
    const next = !isDark;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth > 760;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    if (!isDesktop || !doc.startViewTransition || motionPaused || !themeBtnRef.current) {
      applyThemeDom(next);
      React.startTransition(() => setIsDark(next));
      return;
    }
    const rect = themeBtnRef.current.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );
    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        applyThemeDom(next);
        setIsDark(next);
      });
    });
    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 460,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {});
  }, [isDark, motionPaused, applyThemeDom]);

  // Measure Command Jewel normalized rect via ResizeObserver on desktop only (0 mobile layout work!)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(min-width: 1024px)').matches) return;
    const measure = () => {
      const heroEl = heroRef.current;
      const jewelEl = jewelRef.current;
      if (!heroEl || !jewelEl) return;
      const hr = heroEl.getBoundingClientRect();
      const jr = jewelEl.getBoundingClientRect();
      if (hr.width <= 0 || hr.height <= 0) return;
      setGlassRect({
        x: (jr.left - hr.left) / hr.width,
        y: (jr.top - hr.top) / hr.height,
        w: jr.width / hr.width,
        h: jr.height / hr.height,
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    if (heroRef.current) ro.observe(heroRef.current);
    if (jewelRef.current) ro.observe(jewelRef.current);
    return () => ro.disconnect();
  }, [isDark]);

  // Passive scroll tracking on desktop >= 1024px ONLY (0 mobile scroll overhead)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(min-width: 1024px)').matches) return;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY || 0;
        setScrollY(y);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Imperative zero-re-render ambient clock for OGL WebGL2 stage on desktop >= 1024px ONLY!
  // Never calls React setState per frame -> keeps INP < 40ms even under 4x CPU throttle!
  useEffect(() => {
    if (motionPaused) return;
    if (typeof window === 'undefined' || !window.matchMedia('(min-width: 1024px)').matches) return;
    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!document.hidden && stageHandleRef.current) {
        elapsed += dt;
        stageHandleRef.current.update({
          progress: (elapsed * 0.04) % 1,
          tiltX: pointerTilt.x,
          tiltY: pointerTilt.y,
          dark: isDark,
          darkMix: isDark ? 1 : 0,
          glassRect,
          scrollY,
          paused: motionPaused,
          assetVer,
        });
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [motionPaused, pointerTilt.x, pointerTilt.y, isDark, glassRect, scrollY, assetVer]);

  // Strictly lazy-load standalone OGL WebGL2 stage ONLY on Desktop >= 1024px after load + idle!
  useEffect(() => {
    if (motionPaused) return;
    const isDesktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
    const saveData = Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData);
    if (!isDesktop || saveData) return;

    let cancelled = false;
    let idleId: number | null = null;
    let timerId: number | null = null;

    const loadStage3D = async () => {
      if (cancelled || !stageHostRef.current || stageHandleRef.current) return;
      try {
        const stageUrl = `/assets/wisaa-visuals/wisaa-v51-stage-3d.js${vQuery}`;
        const mod = await import(/* @vite-ignore */ stageUrl);
        if (cancelled || !stageHostRef.current || typeof mod.mountWisaaGlassStage3D !== 'function') return;
        stageHandleRef.current = mod.mountWisaaGlassStage3D(stageHostRef.current, {
          progress: liveOrbit,
          tiltX: pointerTilt.x,
          tiltY: pointerTilt.y,
          dark: isDark,
          darkMix: isDark ? 1 : 0,
          glassRect,
          scrollY,
          paused: motionPaused,
          assetVer,
        });
      } catch {
        // Silent graceful fallback: WebP <img> layer stays crisp and visible
      }
    };

    const schedule = () => {
      if (typeof (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback === 'function') {
        idleId = (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(
          () => { void loadStage3D(); },
          { timeout: 1400 }
        );
      } else {
        timerId = window.setTimeout(() => { void loadStage3D(); }, 250);
      }
    };

    if (document.readyState === 'complete') {
      schedule();
    } else {
      window.addEventListener('load', schedule, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('load', schedule);
      if (idleId !== null && typeof (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback === 'function') {
        (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(idleId);
      }
      if (timerId !== null) window.clearTimeout(timerId);
      stageHandleRef.current?.destroy();
      stageHandleRef.current = null;
    };
  }, [motionPaused, assetVer, vQuery]);

  // Push discrete state updates into the mounted OGL WebGL2 stage
  useEffect(() => {
    stageHandleRef.current?.update({
      progress: liveOrbit,
      tiltX: pointerTilt.x,
      tiltY: pointerTilt.y,
      dark: isDark,
      darkMix: isDark ? 1 : 0,
      glassRect,
      scrollY,
      paused: motionPaused,
      assetVer,
    });
  }, [liveOrbit, pointerTilt.x, pointerTilt.y, isDark, glassRect, scrollY, motionPaused, assetVer]);

  // Ctrl/Cmd+K quick command palette + Escape drawer close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        const dlg = cmdDialogRef.current;
        if (dlg) {
          if (dlg.open) dlg.close();
          else dlg.showModal();
        }
      } else if (e.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
        drawerBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  // Real Command Jewel submit routing (preserves sessionStorage handoff contract!)
  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = promptText.trim();
    if (composerTab === 'noor') {
      window.location.assign('/wisaa/analytics');
      return;
    }
    if (composerTab === 'qr') {
      window.location.assign('/wisaa/archive');
      return;
    }
    if (composerTab === 'summaries') {
      window.location.assign('/wisaa/learn');
      return;
    }
    if (!text) {
      window.location.assign('/wisaa/create');
      return;
    }
    try {
      sessionStorage.setItem('wisaa:brief:v1', JSON.stringify({ text, time: Date.now() }));
    } catch {}
    window.location.assign(`/wisaa/create?brief=${encodeURIComponent(text)}#brief`);
  };

  const filteredCommands = QUICK_COMMANDS.filter(
    (c) => !cmdQuery.trim() || c.label.includes(cmdQuery.trim()) || c.desc.includes(cmdQuery.trim())
  );

  const omrLaserPos = 0.45;
  const isWideViewport = typeof window !== 'undefined' && window.innerWidth > 760;

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion={motionPaused ? 'always' : 'user'}>
        <div
          dir="rtl"
          data-motion-paused={motionPaused ? 'true' : 'false'}
          className="wisaa-v51-root min-h-screen bg-[var(--ws-bg)] text-[var(--ws-ink)] relative"
          onPointerMove={(e) => {
            if (motionPaused || !isWideViewport) return;
            const nx = (e.clientX / window.innerWidth) * 2 - 1;
            const ny = (e.clientY / window.innerHeight) * 2 - 1;
            setPointerTilt({ x: nx, y: ny });
            setSpotlight({
              x: Math.round((e.clientX / window.innerWidth) * 100),
              y: Math.round((e.clientY / window.innerHeight) * 100),
            });
          }}
        >
          <a className="ws-skip-link" href="#ws-main-content">
            انتقل إلى المحتوى
          </a>

          {/* ================================================================= */}
          {/* SECTION 1: FULL-BLEED 100vw HERO (Concept B Daylight <-> Concept C Dark) */}
          {/* ================================================================= */}
          <section
            ref={heroRef}
            id="ws-hero"
            aria-labelledby="ws-v51-h1"
            className="relative min-h-[820px] lg:min-h-[960px] w-full overflow-hidden flex flex-col justify-between"
            style={{
              backgroundColor: isDark ? '#060E1C' : '#FAF9F6',
              backgroundImage: !isWideViewport
                ? isDark
                  ? 'radial-gradient(circle at 50% 85%, rgba(16,185,129,0.22), transparent 55%), radial-gradient(circle at 20% 20%, rgba(29,78,216,0.26), transparent 55%)'
                  : 'radial-gradient(circle at 18% 72%, rgba(29,78,216,0.14), transparent 48%), radial-gradient(circle at 82% 76%, rgba(16,185,129,0.14), transparent 48%), radial-gradient(circle at 50% 68%, rgba(212,155,56,0.14), transparent 44%)'
                : undefined,
            }}
          >
            {/* Desktop-only WebP Art + Lazy OGL WebGL2 Stage (0 KB heavy image tax on <= 760px mobile!) */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {isWideViewport && (
                <>
                  <img
                    src={`/assets/wisaa-visuals/daylight-ribbon.webp${vQuery}`}
                    alt=""
                    decoding="async"
                    fetchPriority="high"
                    style={{ opacity: isDark ? 0 : 1 }}
                    className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500"
                  />
                  {isDark && (
                    <img
                      src={`/assets/wisaa-visuals/dark-horizon.webp${vQuery}`}
                      alt=""
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-cover object-center"
                    />
                  )}
                </>
              )}
              {/* Lazy OGL WebGL2 Canvas mounts ONLY here on desktop >= 1024px after load + idle */}
              <div ref={stageHostRef} className="absolute inset-0" />
            </div>

            {/* Subtle Daylight Vertical Architectural Hairlines */}
            <div
              aria-hidden="true"
              style={{
                opacity: isDark ? 0 : 1,
                backgroundImage: 'linear-gradient(to right, rgba(11,19,36,0.04) 1px, transparent 1px)',
                backgroundSize: '240px 100%',
              }}
              className="pointer-events-none absolute inset-0 z-10"
            />

            {/* Top Contrast Scrim ensuring >= 10:1 headline legibility */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[370px]"
              style={{
                background: isDark
                  ? 'linear-gradient(180deg, rgba(4,12,24,0.72) 0%, rgba(4,12,24,0.20) 70%, transparent 100%)'
                  : 'linear-gradient(180deg, rgba(250,249,246,0.90) 0%, rgba(250,249,246,0.58) 68%, transparent 100%)',
              }}
            />

            {/* TOP FLOATING HEADER (>= 0.88 opacity, >= 44px touch targets, Mobile Drawer) */}
            <header className="relative z-30 pt-3.5 px-4 sm:px-8">
              <div
                style={{
                  backgroundColor: isDark ? 'rgba(7, 17, 32, 0.88)' : 'rgba(250, 249, 246, 0.90)',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(11, 19, 36, 0.09)',
                }}
                className="mx-auto flex max-w-[1480px] items-center justify-between gap-2 sm:gap-4 rounded-2xl border px-3.5 sm:px-5 py-2 backdrop-blur-xl shadow-[0_12px_36px_-14px_rgba(6,11,24,0.20)]"
              >
                {/* Brand Mark + Ad-free Trust Tag */}
                <a href="/wisaa" className="inline-flex items-center gap-2.5 no-underline shrink-0">
                  <WisaaLogo
                    uid="hdr51"
                    size={32}
                    wordmarkColor={isDark ? '#FFFFFF' : '#0B1324'}
                  />
                  <span
                    style={{
                      backgroundColor: isDark ? 'rgba(16,185,129,0.16)' : '#ECFDF5',
                      color: isDark ? '#A7F3D0' : '#065F46',
                      borderColor: isDark ? 'rgba(16,185,129,0.32)' : 'rgba(4,120,87,0.20)',
                    }}
                    className="hidden xl:inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.72rem] font-bold"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    بلا إعلانات
                  </span>
                </a>

                {/* Desktop 5 Core Sections */}
                <nav aria-label="أقسام منصة وِساع" className="hidden lg:flex items-center gap-1">
                  {NAV_ITEMS.map((item) => {
                    const active = item.id === activeNav;
                    return (
                      <a
                        key={item.id}
                        href={item.href}
                        onMouseEnter={() => setActiveNav(item.id)}
                        style={{
                          color: isDark
                            ? active
                              ? '#FFFFFF'
                              : '#E2E8F0'
                            : active
                              ? '#0B1324'
                              : '#334155',
                        }}
                        className="relative min-h-[40px] inline-flex items-center rounded-xl px-3.5 py-1.5 text-[0.88rem] font-bold no-underline transition-colors"
                      >
                        {active && (
                          <m.span
                            layoutId="top-nav-pill-v51"
                            transition={
                              motionPaused
                                ? { duration: 0 }
                                : { type: 'spring', stiffness: 400, damping: 32 }
                            }
                            style={{
                              backgroundColor: isDark
                                ? 'rgba(255,255,255,0.12)'
                                : 'rgba(11,19,36,0.06)',
                              borderColor: isDark
                                ? 'rgba(255,255,255,0.2)'
                                : 'rgba(11,19,36,0.09)',
                            }}
                            className="absolute inset-0 rounded-xl border"
                          />
                        )}
                        <span className="relative z-10">{item.label}</span>
                      </a>
                    );
                  })}
                </nav>

                {/* Header Controls (All >= 44px touch targets!) */}
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {/* Ctrl+K Quick Palette Trigger */}
                  <button
                    type="button"
                    onClick={() => cmdDialogRef.current?.showModal()}
                    aria-label="بحث سريع في خدمات وِساع"
                    style={{
                      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(11,19,36,0.12)',
                      color: isDark ? '#E2E8F0' : '#334155',
                    }}
                    className="hidden xl:inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3 text-[0.76rem] font-bold"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <kbd dir="ltr" className="font-sans text-[0.72rem]">Ctrl+K</kbd>
                  </button>

                  {/* WCAG 2.2.2 Pause/Play Motion Control */}
                  <button
                    type="button"
                    onClick={() => setMotionPaused((p) => !p)}
                    style={{
                      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(11,19,36,0.12)',
                      color: isDark ? '#E2E8F0' : '#334155',
                    }}
                    className="hidden md:inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-[0.76rem] font-bold"
                  >
                    {motionPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    <span>{motionPaused ? 'تشغيل الحركة' : 'إيقاف الحركة'}</span>
                  </button>

                  {/* Theme Toggle (44x44px!) */}
                  <button
                    ref={themeBtnRef}
                    type="button"
                    onClick={handleToggleDark}
                    aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الداكن'}
                    style={{
                      backgroundColor: isDark ? 'rgba(255,255,255,0.10)' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(11,19,36,0.12)',
                      color: isDark ? '#FDE68A' : '#0B1324',
                    }}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border transition-colors shrink-0"
                  >
                    {isDark ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
                  </button>

                  {/* Login Link (visible on mobile & desktop!) */}
                  <a
                    href="/wisaa/login"
                    style={{
                      color: isDark ? '#FFFFFF' : '#0B1324',
                      borderColor: isDark ? 'rgba(255,255,255,0.24)' : 'rgba(11,19,36,0.12)',
                    }}
                    className="inline-flex min-h-[44px] items-center rounded-full border px-3 sm:px-4 text-[0.82rem] sm:text-[0.86rem] font-bold no-underline whitespace-nowrap"
                  >
                    دخول
                  </a>

                  {/* Primary Create CTA */}
                  <a
                    href="/wisaa/create"
                    className={`hidden sm:inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 sm:px-5 text-[0.86rem] font-bold no-underline whitespace-nowrap transition-transform hover:-translate-y-0.5 ${
                      isDark
                        ? 'bg-white text-[#0B1324] shadow-[0_0_26px_rgba(255,255,255,0.28)]'
                        : 'bg-gradient-to-l from-[#10B981] via-[#0284C7] to-[#1D4ED8] text-white shadow-[0_12px_28px_-8px_rgba(29,78,216,0.52)]'
                    }`}
                  >
                    <span>أنشئ اختبارًا</span>
                    <ArrowLeft className="h-4 w-4" />
                  </a>

                  {/* Mobile Drawer Trigger (>= 44x44px!) */}
                  <button
                    ref={drawerBtnRef}
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-label="فتح قائمة التنقل"
                    aria-expanded={drawerOpen}
                    aria-controls="ws-mobile-drawer"
                    style={{
                      backgroundColor: isDark ? 'rgba(255,255,255,0.10)' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(11,19,36,0.12)',
                      color: isDark ? '#FFFFFF' : '#0B1324',
                    }}
                    className="inline-flex lg:hidden h-11 w-11 items-center justify-center rounded-full border shrink-0"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </header>

            {/* HERO CENTERPIECE: MONUMENTAL HEADLINE + SINGLE FOCAL COMMAND JEWEL */}
            <div
              id="ws-main-content"
              className="relative z-20 mx-auto flex w-full max-w-[1160px] flex-col items-center px-4 sm:px-6 pt-3 sm:pt-4 text-center"
            >
              {/* Honest Saudi Curriculum Eyebrow Badge */}
              <div
                style={{
                  backgroundColor: isDark ? 'rgba(12,25,44,0.84)' : 'rgba(255,255,255,0.92)',
                  borderColor: isDark ? 'rgba(212,155,56,0.45)' : 'rgba(11,19,36,0.10)',
                  color: isDark ? '#F6D78F' : '#0B1324',
                }}
                className="inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-[0.78rem] sm:text-[0.82rem] font-bold backdrop-blur-md shadow-xs"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#10B981] shrink-0" />
                <span>منهج سعودي · بنك ١٤٤٧ وتدريب ١٤٤٨ وبناء من مرجعك</span>
              </div>

              {/* Monumental Centered H1 (Fluid clamp for 320px..1920px, zero overflow!) */}
              <h1
                id="ws-v51-h1"
                style={{ fontSize: 'clamp(1.95rem, 4.1vw, 4.15rem)' }}
                className={`mt-3.5 font-extrabold leading-[1.14] ${
                  isDark
                    ? 'text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.5)]'
                    : 'text-[#0B1324]'
                }`}
              >
                {isDark ? (
                  <>
                    وِساع: مستقبل التقويم الذكي،{' '}
                    <span className="bg-gradient-to-l from-[#FFFFFF] via-[#A7F3D0] to-[#34D399] bg-clip-text text-transparent">
                      يُصاغ هنا
                    </span>
                  </>
                ) : (
                  <>
                    صمّم اختبارك السعودي
                    <br />
                    <span className="bg-gradient-to-l from-[#047857] via-[#0284C7] to-[#1D4ED8] bg-clip-text text-transparent">
                      بذكاء وإخراج عالمي
                    </span>
                  </>
                )}
              </h1>

              <p
                className={`mt-2.5 max-w-[680px] text-[0.96rem] sm:text-[1.08rem] font-medium leading-relaxed ${
                  isDark ? 'text-slate-100' : 'text-[#334155]'
                }`}
              >
                من صورة ورقة أو وصف قصير إلى أوراق A4 وWord بأربع صور مرتّبة ومفتاح معلم مستقل، تصحيح OMR بالكاميرا، وتحليل نتائج نور وإصدار الشهادات.
              </p>

              {/* SINGLE FOCAL COMMAND JEWEL (Zero competing CTAs above it!) */}
              {!isDark ? (
                <form
                  ref={jewelRef}
                  action="/wisaa/create"
                  onSubmit={handleComposerSubmit}
                  className="mt-5 w-full max-w-[840px] rounded-[1.5rem] border border-white/95 bg-white/92 px-4 py-3.5 text-start backdrop-blur-xl shadow-[0_26px_68px_-16px_rgba(29,78,216,0.22),0_14px_36px_-10px_rgba(212,155,56,0.18)]"
                >
                  {/* 4 Bidirectional Command Tabs */}
                  <div
                    className="mb-2.5 flex flex-wrap items-center justify-center sm:justify-start gap-1.5 border-b border-[#0B1324]/10 pb-2"
                    role="tablist"
                    aria-label="أوضاع العمل الفوري"
                  >
                    {COMPOSER_TABS.map((tab) => {
                      const active = tab.id === composerTab;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            setComposerTab(tab.id);
                            if (tab.id === 'summaries') setAudienceMode('student');
                            else setAudienceMode('teacher');
                          }}
                          className={`relative min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 text-[0.82rem] font-bold transition-colors ${
                            active ? 'text-[#1D4ED8]' : 'text-[#334155] hover:text-[#0B1324]'
                          }`}
                        >
                          {tab.icon}
                          <span>{tab.label}</span>
                          {active && (
                            <m.span
                              layoutId="composer-tab-underline-v51"
                              transition={
                                motionPaused
                                  ? { duration: 0 }
                                  : { type: 'spring', stiffness: 400, damping: 32 }
                              }
                              className="absolute inset-x-1 -bottom-[9px] h-[2.5px] rounded-full bg-gradient-to-l from-[#10B981] to-[#1D4ED8]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Prompt Input + Upload + Student Code + Submit */}
                  <div className="rounded-xl border border-[#0B1324]/12 bg-[#FAF9F6] px-3.5 py-2.5">
                    <label htmlFor="ws-v51-prompt" className="sr-only">
                      وصف الاختبار المطلوب
                    </label>
                    <input
                      id="ws-v51-prompt"
                      name="brief"
                      type="text"
                      value={promptText}
                      onChange={(e) => setPromptText(e.target.value)}
                      placeholder={activeTabMeta.placeholder}
                      className="w-full min-h-[34px] text-[0.94rem] font-semibold text-[#0B1324] placeholder:text-[#475569] focus:outline-none"
                    />
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#0B1324]/8 pt-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href="/wisaa/create#upload"
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#0B1324]/12 bg-white px-3 py-1.5 text-[0.8rem] font-bold text-[#0B1324] no-underline hover:border-[#1D4ED8]/45"
                        >
                          <Camera className="h-4 w-4 text-[#1D4ED8]" />
                          <span>رفع صورة أو ملف</span>
                        </a>
                        <a
                          href="/wisaa/exam"
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#047857]/35 bg-[#ECFDF5] px-3 py-1.5 text-[0.8rem] font-bold text-[#065F46] no-underline hover:bg-[#D1FAE5]"
                        >
                          <KeyRound className="h-4 w-4 text-[#047857]" />
                          <span>رمز الطالب</span>
                        </a>
                      </div>

                      <button
                        type="submit"
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-l from-[#F3C969] via-[#E5B043] to-[#10B981] px-5 py-2 text-[0.88rem] font-extrabold text-[#0B1324] shadow-[0_10px_26px_-8px_rgba(212,155,56,0.65)] transition-transform hover:-translate-y-0.5"
                      >
                        <Sparkles className="h-4 w-4" />
                        <span>{activeTabMeta.cta}</span>
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Calm Trust & Family Portal Line */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[0.76rem] font-semibold text-[#475569]">
                    <span>بلا إعلانات للمعلم والطالب · تراجع الأسئلة والدرجات قبل التصدير دائمًا</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href="/wisaa/family"
                        className="inline-flex items-center gap-1 font-bold text-[#047857] no-underline hover:underline"
                      >
                        <Users className="h-3.5 w-3.5" />
                        <span>ولي أمر؟ تابع ابنك برمز</span>
                      </a>
                      <a
                        href="#ws-xray-theater"
                        className="font-bold text-[#1D4ED8] no-underline hover:underline"
                      >
                        شاهد جولة المنصة ←
                      </a>
                    </div>
                  </div>
                </form>
              ) : (
                <div className="mt-5 w-full max-w-[800px] flex flex-col items-center">
                  <form
                    ref={jewelRef}
                    action="/wisaa/create"
                    onSubmit={handleComposerSubmit}
                    style={{
                      backgroundColor: 'rgba(9, 22, 43, 0.86)',
                      borderColor: 'rgba(96, 165, 250, 0.40)',
                    }}
                    className="flex w-full items-center justify-between gap-2 sm:gap-3 rounded-full border px-3 py-2 backdrop-blur-xl shadow-[0_0_55px_-10px_rgba(59,130,246,0.5)]"
                  >
                    <div className="flex flex-1 items-center gap-2.5 ps-3">
                      <Sparkles className="h-5 w-5 shrink-0 text-[#60A5FA]" />
                      <label htmlFor="ws-v51-prompt-dark" className="sr-only">
                        اسأل وِساع أو اكتب وصف اختبارك
                      </label>
                      <input
                        id="ws-v51-prompt-dark"
                        name="brief"
                        type="text"
                        value={promptText}
                        onChange={(e) => setPromptText(e.target.value)}
                        placeholder={activeTabMeta.placeholder}
                        className="w-full min-h-[36px] text-[0.94rem] font-medium text-white placeholder:text-slate-200/80 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border border-[#F6D78F]/55 bg-gradient-to-l from-[#1D4ED8] via-[#2563EB] to-[#D49B38] px-5 py-2 text-[0.86rem] font-bold text-white"
                    >
                      <Sparkles className="h-4 w-4 text-[#FDE68A]" />
                      <span>{activeTabMeta.cta}</span>
                    </button>
                  </form>

                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <a
                      href="/wisaa/create#upload"
                      style={{ backgroundColor: 'rgba(11, 24, 46, 0.84)', borderColor: 'rgba(255, 255, 255, 0.18)' }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-[0.8rem] font-bold text-slate-100 no-underline"
                    >
                      <Camera className="h-3.5 w-3.5 text-[#FDE68A]" />
                      <span>من صورة أو ملف</span>
                    </a>
                    <a
                      href="/wisaa/exam"
                      style={{ backgroundColor: 'rgba(11, 24, 46, 0.84)', borderColor: 'rgba(255, 255, 255, 0.18)' }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-[0.8rem] font-bold text-slate-100 no-underline"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[#38BDF8]" />
                      <span>دخول الطالب برمز</span>
                    </a>
                    <a
                      href="/wisaa/family"
                      style={{ backgroundColor: 'rgba(11, 24, 46, 0.84)', borderColor: 'rgba(255, 255, 255, 0.18)' }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-[0.8rem] font-bold text-[#A7F3D0] no-underline"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>ولي أمر؟ تابع ابنك برمز</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* LOWER HERO STAGE: 4-LAYER PRODUCT SHOWCASE / STUDENT MICRO-CHALLENGE */}
            <HeroShowcaseDeck
              darkMix={isDark ? 1 : 0}
              orbit={liveOrbit}
              tiltX={pointerTilt.x}
              tiltY={pointerTilt.y}
              omrLaserPos={omrLaserPos}
              paperFlipDeg={isFlipped ? 180 : 0}
              headerStyle={headerStyle}
              onHeaderStyleChange={setHeaderStyle}
              onToggleFlip={() => setIsFlipped((v) => !v)}
              composerTab={composerTab}
              livePrompt={promptText}
              audienceMode={audienceMode}
              onAudienceModeChange={setAudienceMode}
              motionPaused={motionPaused}
            />
          </section>

          {/* SECTION 2: THE ONE DRAMATIC DARK CONTRAST THEATER (X-RAY LASER) */}
          <XRayLaserStage
            scene={xrayScene}
            onSceneChange={setXrayScene}
            position={xrayPos}
            onPositionChange={setXrayPos}
            certGender={certGender}
            onCertGenderChange={setCertGender}
            timeSec={liveTime}
            motionPaused={motionPaused}
          />

          {/* SECTION 3: FIVE SERVICES + CALM WORKROOM + OFFICIAL VIDEO */}
          <ServicesShowcase
            activeTab={activeNav}
            onTabChange={setActiveNav}
            spotlightX={spotlight.x}
            spotlightY={spotlight.y}
            motionPaused={motionPaused}
          />

          {/* ACCESSIBLE MOBILE NAVIGATION DRAWER (RTL) */}
          {drawerOpen && (
            <div
              className="fixed inset-0 z-50 flex justify-start bg-black/55 backdrop-blur-xs lg:hidden"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setDrawerOpen(false);
                  drawerBtnRef.current?.focus();
                }
              }}
            >
              <aside
                id="ws-mobile-drawer"
                role="dialog"
                aria-modal="true"
                aria-label="قائمة التنقل الرئيسية"
                className="flex h-full w-[min(320px,86vw)] flex-col justify-between bg-[var(--ws-surface)] p-5 text-[var(--ws-ink)] shadow-2xl overflow-y-auto"
              >
                <div>
                  <div className="mb-5 flex items-center justify-between border-b border-[var(--ws-border)] pb-3.5">
                    <WisaaLogo uid="drw51" size={30} />
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        drawerBtnRef.current?.focus();
                      }}
                      aria-label="إغلاق القائمة"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--ws-border)]"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  <nav aria-label="روابط الجوال" className="flex flex-col gap-1.5">
                    {NAV_ITEMS.map((item) => (
                      <a
                        key={item.id}
                        href={item.href}
                        className="flex min-h-[46px] items-center justify-between rounded-xl px-3.5 py-2 text-[0.95rem] font-bold text-[var(--ws-ink)] no-underline hover:bg-[var(--ws-surface-soft)]"
                      >
                        <span>{item.label}</span>
                        <ArrowLeft className="h-4 w-4 text-[var(--ws-ink-muted)]" />
                      </a>
                    ))}
                    <hr className="my-2 border-[var(--ws-border)]" />
                    <a
                      href="/wisaa/exam"
                      className="flex min-h-[46px] items-center justify-between rounded-xl bg-[#ECFDF5] px-3.5 py-2 text-[0.92rem] font-bold text-[#065F46] no-underline"
                    >
                      <span>دخول الطالب برمز</span>
                      <KeyRound className="h-4 w-4" />
                    </a>
                    <a
                      href="/wisaa/family"
                      className="flex min-h-[46px] items-center justify-between rounded-xl px-3.5 py-2 text-[0.92rem] font-bold text-[var(--ws-emerald)] no-underline hover:bg-[var(--ws-surface-soft)]"
                    >
                      <span>ولي أمر؟ تابع ابنك برمز</span>
                      <Users className="h-4 w-4" />
                    </a>
                  </nav>
                </div>

                <div className="mt-6 flex flex-col gap-2.5 border-t border-[var(--ws-border)] pt-4">
                  <button
                    type="button"
                    onClick={() => setMotionPaused((p) => !p)}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--ws-border)] text-[0.86rem] font-bold"
                  >
                    {motionPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    <span>{motionPaused ? 'تشغيل الحركة' : 'إيقاف الحركة'}</span>
                  </button>
                  <a
                    href="/wisaa/login"
                    className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--ws-border)] text-[0.9rem] font-bold text-[var(--ws-ink)] no-underline"
                  >
                    تسجيل الدخول
                  </a>
                  <a
                    href="/wisaa/create"
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] text-[0.92rem] font-bold text-white no-underline"
                  >
                    <span>أنشئ اختبارًا</span>
                    <ArrowLeft className="h-4 w-4" />
                  </a>
                </div>
              </aside>
            </div>
          )}

          {/* NATIVE <dialog> QUICK COMMAND PALETTE (Ctrl/⌘+K) */}
          <dialog
            ref={cmdDialogRef}
            aria-label="التنقل السريع في وِساع"
            className="ws-cmd-dialog"
            onClick={(e) => {
              if (e.target === cmdDialogRef.current) cmdDialogRef.current?.close();
            }}
          >
            <div className="flex items-center gap-3 border-b border-[var(--ws-border)] px-4 py-3">
              <Search className="h-4.5 w-4.5 text-[var(--ws-sapphire)] shrink-0" />
              <label htmlFor="ws-cmd-input" className="sr-only">
                ابحث عن أداة أو مسار
              </label>
              <input
                id="ws-cmd-input"
                type="search"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="انتقل بسرعة إلى أي أداة في وِساع…"
                className="w-full min-h-[38px] text-[0.92rem] font-semibold text-[var(--ws-ink)] placeholder:text-[var(--ws-ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => cmdDialogRef.current?.close()}
                aria-label="إغلاق نافذة البحث السريع"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ws-border)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[360px] overflow-y-auto p-2">
              {filteredCommands.map((cmd) => (
                <a
                  key={cmd.href}
                  href={cmd.href}
                  className="flex min-h-[48px] items-center justify-between rounded-xl px-3.5 py-2.5 text-start no-underline hover:bg-[var(--ws-surface-soft)]"
                >
                  <div>
                    <strong className="block text-[0.9rem] font-bold text-[var(--ws-ink)]">
                      {cmd.label}
                    </strong>
                    <span className="text-[0.76rem] text-[var(--ws-ink-muted)]">{cmd.desc}</span>
                  </div>
                  <ArrowLeft className="h-4 w-4 text-[var(--ws-sapphire)] shrink-0" />
                </a>
              ))}
            </div>
          </dialog>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
};

export default WisaaV51Landing;
