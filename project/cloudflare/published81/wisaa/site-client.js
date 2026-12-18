// Wisa'a public site & info pages client behavior.
// Strictly DOM-only rendering via createElement and textContent.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const page = document.body?.dataset?.wisaaPage || '';

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  // ---------- Landing page (/wisaa) ----------
  if (page === 'landing') {
    const header = $('ws-header');
    const menuBtn = $('ws-menu-btn');
    const menu = $('ws-menu');
    const navLinks = menu ? Array.from(menu.querySelectorAll('a[href^="#"]')) : [];

    const onScroll = () => {
      if (header) header.classList.toggle('is-scrolled', window.scrollY > 12);
    };
    window.addEventListener('scroll', onScroll, {passive: true});
    onScroll();

    function setMenuOpen(open) {
      if (!menu || !menuBtn) return;
      menu.classList.toggle('is-open', open);
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    menuBtn?.addEventListener('click', () => {
      setMenuOpen(!menu?.classList.contains('is-open'));
    });

    let clickLockUntil = 0;

    function setActiveLink(id) {
      for (const a of navLinks) {
        a.classList.toggle('is-active', a.getAttribute('href') === '#' + id);
      }
    }

    for (const a of navLinks) {
      a.addEventListener('click', () => {
        const targetId = (a.getAttribute('href') || '').slice(1);
        if (targetId) {
          clickLockUntil = Date.now() + 700;
          setActiveLink(targetId);
        }
        setMenuOpen(false);
      });
    }

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') setMenuOpen(false);
    });

    document.addEventListener('click', e => {
      if (!menu || !menuBtn || !menu.classList.contains('is-open')) return;
      if (!menu.contains(e.target) && !menuBtn.contains(e.target)) setMenuOpen(false);
    });

    if ('IntersectionObserver' in window && navLinks.length) {
      const sections = navLinks
        .map(a => document.getElementById((a.getAttribute('href') || '').slice(1)))
        .filter(Boolean);
      if (sections.length) {
        const io = new IntersectionObserver(entries => {
          if (Date.now() < clickLockUntil) return;
          for (const entry of entries) {
            if (entry.isIntersecting) setActiveLink(entry.target.id);
          }
        }, {rootMargin: '-25% 0px -60% 0px', threshold: 0});
        for (const sec of sections) io.observe(sec);
      }
    }
  }

  // ---------- Pro page (/wisaa/pro) ----------
  if (page === 'site-pro') {
    const box = $('sp-entitlement-box');
    const TIER_AR = {
      free: 'المجاني',
      teacher: 'المعلم',
      school: 'المدرسة',
      expired: 'بعد انتهاء الاشتراك (القراءة والتصدير متاحان دائمًا)',
    };
    const toAr = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    if (box) {
      const selSchool = (() => { try { return localStorage.getItem('wisaa_scope') || ''; } catch { return ''; } })();
      fetch('/api/wisaa/site/plan-status', {
        credentials: 'same-origin',
        headers: selSchool ? {'X-Wisaa-School': selSchool} : {},
      })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (!data || !data.signedIn || !data.entitlements) return;
          const e = data.entitlements;
          const pill = el('div', 'sp-ent-pill');
          if (e.overlapNoteAr) pill.setAttribute('title', String(e.overlapNoteAr));
          const title = el('strong', '', 'باقتك الحالية: ' + (TIER_AR[e.tier] || 'المجاني'));
          const stats = el(
            'span',
            '',
            'المساعد: ' + toAr(e.aiDailyLimit) + ' / يوم · الشهادات: حتى ' + toAr(e.maxCertBatch) + (e.canSchoolApprove ? ' · اعتماد مدرسي' : '')
          );
          pill.append(title, stats);
          box.replaceChildren(pill);
          box.hidden = false;
        })
        .catch(() => {});
    }
    const cycleBtns = Array.from(document.querySelectorAll('[data-sp-cycle]'));
    const cTitle = $('sp-teacher-cycle-title');
    const cSub = $('sp-teacher-cycle-sub');
    const cCta = $('sp-teacher-cta');
    cycleBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-sp-cycle') === 'monthly' ? 'monthly' : 'annual';
        cycleBtns.forEach(b => {
          const on = b.getAttribute('data-sp-cycle') === mode;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (cTitle) cTitle.textContent = mode === 'monthly' ? 'تفعيل شهري بالتواصل المباشر' : 'تفعيل سنوي بالتواصل المباشر';
        if (cSub) cSub.textContent = mode === 'monthly'
          ? 'مرونة شهرية لمساحتك الشخصية · يُعلن السعر الرسمي عند فتح البوابة'
          : 'تغطية ممتدة للعام الدراسي · يُعلن السعر الرسمي عند فتح البوابة';
        if (cCta) {
          const href = cCta.getAttribute(mode === 'monthly' ? 'data-href-monthly' : 'data-href-annual');
          if (href) cCta.setAttribute('href', href);
        }
      });
    });
  }

  // ---------- Contact page (/wisaa/contact) ----------
  if (page === 'site-contact') {
    const copyBtn = $('sp-copy-email');
    const status = $('sp-copy-status');
    copyBtn?.addEventListener('click', async () => {
      const value = copyBtn.getAttribute('data-copy-value') || '';
      if (!value) return;
      let copied = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(value);
          copied = true;
        }
      } catch {}
      if (!copied) {
        try {
          const ta = document.createElement('textarea');
          ta.value = value;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.append(ta);
          ta.select();
          copied = Boolean(document.execCommand('copy'));
          ta.remove();
        } catch {}
      }
      if (status) {
        status.textContent = (copied ? 'تم نسخ البريد الإلكتروني: ' : 'البريد الإلكتروني: ') + value;
      }
    });
  }

  // Register static-asset Service Worker on /wisaa landing too (wisaa-shell.js is not loaded on bare landing).
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/wisaa/sw.js', {scope: '/wisaa/'}).catch(() => {});
    }, {once: true});
  }
})();
