/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · polish runtime
 *  - IntersectionObserver scroll reveals
 *  - Number counter animations
 *  - Nav shrink on scroll
 *  - Active section tracking (nav highlight)
 *  - Magnetic buttons (subtle cursor pull)
 *  - Card tilt on mouse move
 *  - Live transaction feed simulation (dashboard)
 *  - Ticking KPI numbers (dashboard)
 * ─────────────────────────────────────────────────────────────────────────── */
(() => {
  'use strict';

  /* ─── 1. Scroll reveals ─── */
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });

  function markForReveal() {
    // Auto-add .reveal to common containers
    document.querySelectorAll('section > .wrap > *, section > .wrap-sm > *, .sec-head, .feat-row, .products > *, .stats-grid, .price-wrap, .testi, .sec, .rest, .ma-map-wrap, .final .wrap-sm').forEach(el => {
      if (!el.classList.contains('reveal') && !el.classList.contains('reveal-stagger') && !el.closest('.hero')) {
        el.classList.add('reveal');
      }
    });
    document.querySelectorAll('.reveal, .reveal-stagger').forEach(el => io.observe(el));
  }

  /* ─── 2. Count-up numbers ─── */
  function animateCounter(el, target, duration = 1400, suffix = '') {
    const start = performance.now();
    const startVal = 0;
    const ease = t => 1 - Math.pow(1 - t, 3);
    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const v = startVal + (target - startVal) * ease(p);
      el.textContent = formatNumber(v, target) + suffix;
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = formatNumber(target, target) + suffix;
    }
    requestAnimationFrame(tick);
  }
  function formatNumber(v, target) {
    if (target >= 1000) return (window.KiwiNumber?.format(Math.round(v), {}) ?? Math.round(v).toLocaleString(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', {}));
    if (Number.isInteger(target)) return Math.round(v).toString();
    return (window.KiwiNumber?.number(v, target < 10 ? 2 : 1) ?? new Intl.NumberFormat(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', {minimumFractionDigits:target < 10 ? 2 : 1,maximumFractionDigits:target < 10 ? 2 : 1}).format(v));
  }
  // Trigger counters when their container reveals
  const counterIo = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.querySelectorAll('[data-count]').forEach(c => {
          if (c.dataset.counted) return;
          c.dataset.counted = '1';
          const target = parseFloat(c.dataset.count);
          const suffix = c.dataset.suffix || '';
          animateCounter(c, target, 1400, suffix);
        });
        counterIo.unobserve(e.target);
      }
    });
  }, { threshold: 0.3 });
  function observeCounters() {
    document.querySelectorAll('[data-count]').forEach(c => {
      const container = c.closest('.stat-cell') || c.closest('.ma-map-stats') || c.closest('.hero') || c.parentElement;
      if (container) counterIo.observe(container);
    });
  }

  /* ─── 3. Nav shrink on scroll + active-section tracking ─── */
  const nav = document.querySelector('.nav');
  if (nav) {
    const onScroll = () => {
      if (window.scrollY > 40) nav.classList.add('scrolled');
      else nav.classList.remove('scrolled');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
  // Active section highlighting
  const sections = ['#produits', '#tarifs', '#securite'].map(id => ({ id, el: document.querySelector(id) })).filter(x => x.el);
  const navLinks = document.querySelectorAll('.nav-links a');
  const secIo = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        const id = '#' + e.target.id;
        navLinks.forEach(a => a.classList.toggle('active-section', a.getAttribute('href') === id));
      }
    });
  }, { threshold: [0.25, 0.5], rootMargin: '-100px 0px -40% 0px' });
  sections.forEach(s => secIo.observe(s.el));

  /* ─── 4. Magnetic buttons ─── */
  function bindMagnetic() {
    document.querySelectorAll('.btn-lg, .btn-primary.btn-lg, .btn-atlas.btn-lg, .btn-mint.btn-lg').forEach(btn => {
      btn.classList.add('magnetic');
      btn.addEventListener('mousemove', (e) => {
        const r = btn.getBoundingClientRect();
        const x = e.clientX - r.left - r.width / 2;
        const y = e.clientY - r.top - r.height / 2;
        btn.style.setProperty('--mx', x);
        btn.style.setProperty('--my', y);
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.setProperty('--mx', 0);
        btn.style.setProperty('--my', 0);
      });
    });
  }

  /* ─── 5. 3D card tilt (on product tiles / testimonials / rmap-cards) ─── */
  function bindTilt() {
    document.querySelectorAll('.prod, .testi-card, .f-card, .rmap-card, .price-card, .stat-cell, .kpi-c, .kpi-m, .integ-card, .bm-card').forEach(card => {
      card.classList.add('tilt');
      card.addEventListener('mousemove', (e) => {
        const r = card.getBoundingClientRect();
        const rx = ((e.clientY - r.top) / r.height - 0.5) * -4;
        const ry = ((e.clientX - r.left) / r.width - 0.5) * 6;
        card.style.transform = `perspective(1000px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(2px)`;
      });
      card.addEventListener('mouseleave', () => {
        card.style.transform = '';
      });
    });
  }

  /* ─── 8. Current-time live badge updater ─── */
  function bindLiveBadge() {
    const el = document.querySelector('.live-badge');
    if (!el) return;
    function update() {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      el.innerHTML = `<span class="dot"></span>LIVE · ${hh}:${mm}`;
    }
    setInterval(update, 30000);
    update();
  }

  /* ─── Init ─── */
  function init() {
    markForReveal();
    observeCounters();
    bindMagnetic();
    bindTilt();
    bindLiveBadge();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.KiwiPolish = { animateCounter };

})();
