/* Ashu portfolio — interactions
   - Smooth scrolling (Lenis) and smooth anchor jumps
   - Scroll reveals (fade/slide in the directions noted in the Figma comments)
   - Every video autoplays muted while on screen, restarts on hover,
     and fades its audio in on hover once sound is allowed
   - Case study info panel fades in when the middle of the video is hovered
*/
(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- Smooth scrolling ---------- */
  let lenis = null;
  if (!reduceMotion && typeof window.Lenis === 'function') {
    lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 1 });
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }

  const nav = document.querySelector('.nav');
  const menuBtn = document.querySelector('.menu-btn');
  const closeMenu = () => {
    nav.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
  };
  menuBtn.addEventListener('click', () => {
    const open = !nav.classList.contains('open');
    nav.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      const target = id === '#top' ? document.body : document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      closeMenu();
      if (lenis) lenis.scrollTo(id === '#top' ? 0 : target, { offset: -100, duration: 1.4 });
      else (id === '#top' ? window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
                          : target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }));
      history.replaceState(null, '', id);
    });
  });

  /* ---------- Scroll reveals ---------- */
  const revealIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      revealIO.unobserve(e.target);
    });
  }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });

  document.querySelectorAll('[data-reveal-group]').forEach((g) => revealIO.observe(g));
  document.querySelectorAll('[data-reveal]').forEach((el) => {
    if (!el.closest('[data-reveal-group]')) revealIO.observe(el);
  });

  /* ---------- Active nav link ---------- */
  const navLinks = [...document.querySelectorAll('[data-nav]')];
  const sectionIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      navLinks.forEach((l) => l.toggleAttribute('aria-current', l.dataset.nav === e.target.id));
      navLinks.forEach((l) => { if (l.hasAttribute('aria-current')) l.setAttribute('aria-current', 'true'); });
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  ['top', 'about', 'case-studies', 'other-videos', 'contact'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) sectionIO.observe(el);
  });

  /* ---------- Sound ---------- */
  // Browsers only allow unmuted playback after the visitor has clicked or tapped
  // the page once. Until then hover still restarts videos, just silently.
  const soundBtn = document.querySelector('.sound-btn');
  const soundLabel = soundBtn.querySelector('.sound-label');
  let soundPref = true;
  try { soundPref = localStorage.getItem('ashu-sound') !== 'off'; } catch (_) {}
  let interacted = false;
  const activated = () => interacted || (navigator.userActivation && navigator.userActivation.hasBeenActive);
  const soundOn = () => soundPref && activated();
  const paintSound = () => {
    const on = soundOn();
    soundBtn.setAttribute('aria-pressed', String(on));
    soundLabel.textContent = on ? 'Sound on' : 'Sound off';
    soundBtn.title = on ? 'Mute hover audio' : 'Turn on sound for videos you hover';
  };
  ['pointerdown', 'keydown', 'touchstart'].forEach((t) =>
    window.addEventListener(t, () => { if (!interacted) { interacted = true; requestAnimationFrame(paintSound); } }, { once: true, passive: true }));
  soundBtn.addEventListener('click', () => {
    interacted = true;
    // First click turns sound on (if it was only blocked by the browser); after that it toggles.
    soundPref = soundBtn.getAttribute('aria-pressed') === 'true' ? false : true;
    try { localStorage.setItem('ashu-sound', soundPref ? 'on' : 'off'); } catch (_) {}
    if (!soundPref) videos.forEach((v) => fadeVolume(v, 0, 250));
    paintSound();
  });
  paintSound();

  /* ---------- Videos ---------- */
  const videos = [...document.querySelectorAll('video.hover-video')];

  const safePlay = (v) => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };

  function fadeVolume(v, target, ms = 700) {
    cancelAnimationFrame(v._fade);
    if (target > 0) {
      if (!soundOn()) return;
      v.muted = false;
    } else if (v.muted) return;
    const from = v.muted ? 0 : v.volume;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      v.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k < 1) v._fade = requestAnimationFrame(step);
      else if (target === 0) v.muted = true;
    };
    v._fade = requestAnimationFrame(step);
  }

  // Autoplay only while on screen to keep things smooth
  const playIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const v = e.target;
      if (e.isIntersecting) safePlay(v);
      else { v.pause(); fadeVolume(v, 0, 1); }
    });
  }, { threshold: 0.15 });
  videos.forEach((v) => { v.volume = 0; playIO.observe(v); });

  function hoverStart(v) {
    videos.forEach((o) => { if (o !== v) fadeVolume(o, 0, 300); });
    v.currentTime = 0;
    safePlay(v);
    v.volume = 0;
    fadeVolume(v, 1, 900);
  }
  function hoverEnd(v) { fadeVolume(v, 0, 450); }

  // Other videos: the whole card is the hover target
  document.querySelectorAll('.vcard').forEach((card) => {
    const v = card.querySelector('video');
    card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hoverStart(v); });
    card.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hoverEnd(v); });
    card.addEventListener('focus', () => hoverStart(v));
    card.addEventListener('blur', () => hoverEnd(v));
  });

  // Case studies: hovering the middle of the video fades the info panel in,
  // restarts the video and fades its audio in
  document.querySelectorAll('.case-media').forEach((media) => {
    const v = media.querySelector('video');
    const info = media.querySelector('.case-info');
    if (!canHover) return;
    const middle = (e) => {
      const r = media.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      return x > 0.1 && x < 0.9 && y > 0.1 && y < 0.9;
    };
    let inside = false;
    media.addEventListener('pointermove', (e) => {
      const now = middle(e);
      if (now === inside) return;
      inside = now;
      info.classList.toggle('is-hovered', now);
      if (now) hoverStart(v); else hoverEnd(v);
    });
    media.addEventListener('pointerleave', () => {
      if (!inside) return;
      inside = false;
      info.classList.remove('is-hovered');
      hoverEnd(v);
    });
  });
})();
