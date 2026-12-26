/* Case study pages: fixed background video, glass panels, smooth scrolling.
   The video's audio follows the same Sound on/off choice as the landing page.
   It plays on the opening screen and fades out as you scroll down to read. */
(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp01 = (n) => Math.min(1, Math.max(0, n));
  const $ = (s) => document.querySelector(s);

  /* ---------- Smooth scrolling ---------- */
  let lenis = null;
  if (!reduceMotion && typeof window.Lenis === 'function') {
    lenis = new window.Lenis({ lerp: 0.1 });
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }

  /* ---------- Reveals ---------- */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -10% 0px' });
  document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));

  /* ---------- Background video + sound ---------- */
  const bg = $('.bg-video');
  const video = bg.querySelector('video');
  const soundBtn = $('.sound-btn');
  const soundLabel = $('.sound-label');
  let soundPref = true;
  try { soundPref = localStorage.getItem('ashu-sound') !== 'off'; } catch (_) {}
  let unlockedAt = 0;
  let level = 0;       // current volume, eased toward the target
  let fading = false;

  const play = () => { const p = video.play(); if (p && p.catch) p.catch(() => {}); };
  const progress = () => clamp01(window.scrollY / (window.innerHeight * 0.85));
  const target = () => (soundPref && unlockedAt && !document.hidden ? 1 - progress() : 0);

  function ease() {
    const t = target();
    level += (t - level) * 0.07;
    if (Math.abs(t - level) < 0.01) level = t;
    video.muted = level === 0;
    video.volume = level;
    if (level === t) { fading = false; return; }
    requestAnimationFrame(ease);
  }
  const updateSound = () => { if (!fading) { fading = true; requestAnimationFrame(ease); } };

  function paintSound() {
    soundBtn.setAttribute('aria-pressed', String(soundPref));
    soundLabel.textContent = soundPref ? 'Sound on' : 'Sound off';
    soundBtn.title = soundPref ? 'Mute video audio' : 'Turn video audio on';
  }
  // Browsers hold audio back until the first click, tap or key press on a page
  const unlock = () => { if (!unlockedAt) { unlockedAt = performance.now(); updateSound(); } };
  ['pointerup', 'keydown', 'touchend'].forEach((t) => window.addEventListener(t, unlock, { passive: true }));
  soundBtn.addEventListener('click', () => {
    if (soundPref && performance.now() - unlockedAt < 600) return;   // that click only unlocked it
    soundPref = !soundPref;
    try { localStorage.setItem('ashu-sound', soundPref ? 'on' : 'off'); } catch (_) {}
    paintSound();
    updateSound();
  });
  paintSound();
  if (!reduceMotion) play();

  let ticking = false;
  const onScroll = () => {
    ticking = false;
    bg.style.setProperty('--read', progress().toFixed(3));
    updateSound();
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) video.pause(); else if (!reduceMotion) play();
    updateSound();
  });
  onScroll();

  /* ---------- Nav ---------- */
  const nav = $('.nav');
  const menuBtn = $('.menu-btn');
  const setMenu = (open) => { nav.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
  menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
  document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const el = $(a.getAttribute('href'));
    if (!el) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(el, { offset: -110, duration: 1.2 });
    else el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
  }));

  /* ---------- Click a picture to enlarge it ---------- */
  const zoom = $('.zoom');
  const zoomImg = zoom.querySelector('img');
  document.querySelectorAll('button.pic').forEach((b) => b.addEventListener('click', () => {
    const img = b.querySelector('img');
    zoomImg.src = img.currentSrc || img.src;
    zoomImg.alt = img.alt;
    zoomImg.classList.toggle('is-wide', img.naturalWidth > img.naturalHeight * 2.5);
    zoom.showModal();
    if (lenis) lenis.stop();
  }));
  zoom.addEventListener('click', () => zoom.close());
  zoom.addEventListener('close', () => { if (lenis) lenis.start(); });
})();
