/* Ashu portfolio — interactions
   - Card deck: every section is a card. The first scroll past the end of a card
     throws the next one down from the top of the screen. The throw is a fixed
     animation that can't be interrupted; the old card sinks into the background.
     Scrolling back up tosses the top card away and brings the last one forward.
   - Smooth scrolling (Lenis) inside tall cards, and jumps from the nav and footer
   - Scroll reveals (fade/slide in the directions noted in the Figma comments)
   - Every video autoplays muted while visible, restarts on hover,
     and fades its audio in on hover once sound is allowed
   - Case study info panel fades in when the middle of the video is hovered
*/
(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp01 = (n) => Math.min(1, Math.max(0, n));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeOutBack = (t, s) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);

  /* ---------- Tuning ---------- */
  const THROW_MS = 720;      // how long a card takes to land
  const GLASS_MS = 650;      // how long the glass Other Videos sheet takes to slide in
  const TOSS_MS = 560;       // how long scrolling back up takes
  const TRIGGER_PX = 6;      // scroll past the end of a card by this much to throw the next
  const LEEWAY_PX = 320;     // cards marked data-leeway need this much extra scrolling (~3 wheel notches)

  /* ---------- Smooth scrolling ---------- */
  let lenis = null;
  if (!reduceMotion && typeof window.Lenis === 'function') {
    lenis = new window.Lenis({ lerp: 0.1, wheelMultiplier: 0.9 });
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }

  /* ---------- Scroll reveals ---------- */
  const revealIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      revealIO.unobserve(e.target);
    });
  }, { threshold: 0.04, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('[data-reveal-group]').forEach((g) => revealIO.observe(g));
  document.querySelectorAll('[data-reveal]').forEach((el) => {
    if (!el.closest('[data-reveal-group]')) revealIO.observe(el);
  });

  /* ---------- Card deck ---------- */
  const deck = document.querySelector('.deck');
  const cards = [...deck.querySelectorAll(':scope > .card')];
  const last = cards.length - 1;
  const navLinks = [...document.querySelectorAll('[data-nav]')];
  const navIdFor = (card) =>
    card.classList.contains('card--intro') ? 'top'
    : card.classList.contains('card--about') ? 'about'
    : card.classList.contains('card--case') ? 'case-studies'
    : card.classList.contains('card--others') ? 'other-videos'
    : 'contact';

  // Every card gets its own throw, the same one each visit
  const seeded = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  cards.forEach((card, i) => {
    const side = i % 2 ? 1 : -1;
    card._throw = {
      rot: side * (14 + seeded(i, 1) * 12),     // spin while flying in (deg)
      x: -side * (8 + seeded(i, 2) * 10),       // sideways drift (vw)
      tilt: 14 + seeded(i, 3) * 14,             // tipped toward the viewer (deg)
      rest: (seeded(i, 4) - 0.5) * 7,           // crooked angle once it's knocked back (deg)
    };
    const tab = document.createElement('span');
    tab.className = 'card-tab';
    tab.setAttribute('aria-hidden', 'true');
    tab.innerHTML = `<span><b>${String(i + 1).padStart(2, '0')}</b></span><span>${card.dataset.label}</span>`;
    card.prepend(tab);
  });

  let tops = [];
  let vh = window.innerHeight;
  let cur = 0;            // the card on top of the pile
  let animating = false;
  // The card named in the address when the page loads, until the visitor moves
  let openOn = -1;
  if (location.hash.length > 1 && location.hash !== '#top') {
    const el = document.getElementById(location.hash.slice(1));
    openOn = el ? cards.indexOf(el.closest('.card')) : -1;
    if (openOn > -1 && 'scrollRestoration' in history) history.scrollRestoration = 'manual';
  }
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((t) =>
    window.addEventListener(t, () => { openOn = -1; }, { passive: true, capture: true }));
  // Leaving for a case study: remember the card, so Back returns to it
  document.querySelectorAll('.case-link').forEach((a) => a.addEventListener('click', () => {
    history.replaceState(null, '', '#' + a.closest('.case').id);
  }));
  const amp = () => (window.innerWidth < 860 ? 0.6 : 1);

  const stickOf = (i) => Math.min(0, vh - cards[i].offsetHeight);
  // Where a card sits on screen from layout alone (before any animation transform)
  const naturalTop = (i, y) => Math.max(tops[i] - y, stickOf(i));
  // Scrolling between these two points just scrolls the top card (tall cards)
  const freeStart = (i) => tops[i];
  const freeEnd = (i) => (i === last ? Infinity : Math.max(tops[i], tops[i + 1] - vh));

  function measure() {
    vh = window.innerHeight;
    let y = deck.getBoundingClientRect().top + window.scrollY;
    cards.forEach((card, i) => {
      tops[i] = Math.round(y);
      // Tall cards stick once their bottom reaches the bottom of the screen
      card.style.setProperty('--stick', `${Math.min(0, vh - card.offsetHeight)}px`);
      y += card.offsetHeight;
    });
    if (reduceMotion || animating) return;
    // Arriving with a link such as index.html#contact: open on that card, and
    // stay on it while fonts and pictures settle the layout
    if (openOn > -1) {
      cur = openOn;
      jumpTo(tops[cur]);
      revealCard(cards[cur]);
      renderStatic();
      return;
    }
    // Work out which card is on top and keep the scroll inside its range
    const sy = window.scrollY;
    cur = 0;
    cards.forEach((_, i) => { if (tops[i] <= sy + 2) cur = i; });
    const end = freeEnd(cur);
    if (sy > end) jumpTo(end);
    renderStatic();
  }

  function setHidden(card, hidden) {
    if (card._covered === hidden) return;
    card._covered = hidden;
    card.style.visibility = hidden ? 'hidden' : '';
    card.querySelectorAll('video').forEach(syncVideo);
  }

  function resetCard(card) {
    card.style.opacity = '';
    card.style.filter = '';
    card._backdrop = false;
    card.style.transform = '';
    card.style.transformOrigin = '';
    card.style.setProperty('--dim', '0');
    card.style.setProperty('--edge', '0');
    card.style.setProperty('--lift', '0');
    card.style.setProperty('--frame', '0');
  }

  // At rest only the top card is visible, except a glass card, which keeps the
  // page it was opened over showing behind it (faded, blurred, zoomed out).
  function renderStatic() {
    const y = window.scrollY;
    const bd = isGlass(cur) ? backdropOf(cur) : null;
    cards.forEach((card, i) => {
      resetCard(card);
      const isBd = bd && i === bd.idx;
      setHidden(card, i !== cur && !isBd);
      if (isBd) poseBackdrop(card, 1, naturalTop(i, y), bd.top);
      card.querySelectorAll('video').forEach(syncVideo);
    });
    paintNav(cur);
    updateCaseAudio();
  }

  function paintNav(i) {
    const id = navIdFor(cards[i]);
    navLinks.forEach((l) => {
      if (l.dataset.nav === id) l.setAttribute('aria-current', 'true');
      else l.removeAttribute('aria-current');
    });
  }

  // Start a card's reveal animations as soon as it's thrown, so it isn't a blank
  // slab mid-air. Only the part that lands on screen; the rest reveals on scroll.
  function revealCard(card) {
    if (card._revealed) return;
    card._revealed = true;
    const top = card.getBoundingClientRect().top;
    card.querySelectorAll('[data-reveal-group], [data-reveal]').forEach((el) => {
      if (el.getBoundingClientRect().top - top > vh * 0.9) return;
      el.classList.add('in');
      revealIO.unobserve(el);
    });
  }

  /* Poses ----------------------------------------------------------------- */
  // A card in the air. t: 0 = above the screen, 1 = landed flat at the top.
  function poseThrown(card, t, screenTop) {
    const p = card._throw;
    const h = card.offsetHeight;
    const a = amp();
    const big = Math.min(1, vh / h);             // tall cards spin less so their corners stay sane
    const d = 1 - t;
    const fromY = -(h + 140);
    // Slower first moments so the old card is seen being pushed back; overshoots on landing
    const fall = easeOutBack(Math.pow(t, 1.5), 0.9);
    const wobble = Math.sin(t * Math.PI * 2.2) * d;
    const rot = (p.rot * Math.pow(d, 1.15) - p.rot * 0.28 * wobble) * a * big;
    const tx = p.x * Math.pow(d, 1.3) * a;
    const tilt = p.tilt * d * d * a * big;
    const land = clamp01((t - 0.78) / 0.22);
    const scale = 1 + 0.16 * d * d - 0.03 * Math.sin(land * Math.PI);
    const ty = fromY * (1 - fall) - screenTop;
    card.style.transformOrigin = `50% ${Math.round(Math.min(h, vh) * 0.5)}px`;
    card.style.transform =
      `translateY(${ty.toFixed(1)}px) translateX(${tx.toFixed(2)}vw) perspective(1200px) ` +
      `rotateX(${tilt.toFixed(2)}deg) rotateZ(${rot.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    card.style.setProperty('--edge', Math.sin(t * Math.PI).toFixed(3));
    card.style.setProperty('--frame', clamp01(d / 0.4).toFixed(3));
    card.style.setProperty('--lift', d.toFixed(3));
    card.style.setProperty('--dim', '0');
  }

  // A card being pushed back into the pile. b: 0 = on top, 1 = in the background.
  // `hit` (0..1) adds a jolt at the moment the next card lands on it.
  function poseBack(card, b, screenTop, hit = 0) {
    const p = card._throw;
    const a = amp();
    const k = easeOut(b);
    const shake = hit > 0 ? Math.sin(hit * Math.PI * 3) * (1 - hit) : 0;
    card.style.transformOrigin = `50% ${Math.round(vh * 0.5 - screenTop)}px`;
    card.style.transform =
      `translateX(${(shake * 8 * a).toFixed(1)}px) translateY(${(k * vh * 0.06 + shake * 6).toFixed(1)}px) ` +
      `perspective(1200px) rotateX(${(k * 14 * a).toFixed(2)}deg) ` +
      `rotateZ(${(p.rest * k * a + shake).toFixed(2)}deg) scale(${(1 - 0.17 * k).toFixed(4)})`;
    card.style.setProperty('--dim', (k * 0.45).toFixed(3));
    card.style.setProperty('--edge', '0');
    card.style.setProperty('--lift', '0');
    card.style.setProperty('--frame', '0');    // Every page being pushed back also blurs and fades out of focus
    card.style.filter = k > 0.002 ? `blur(${(k * 9).toFixed(2)}px)` : '';
    card.style.opacity = (1 - 0.65 * k).toFixed(3);
  }

  // Cards marked data-glass (Other Videos, Contact) aren't thrown. They slide
  // down as a glass sheet over whatever page you were on, which fades back and
  // blurs behind them. Each remembers that page and where you were on it.
  const isGlass = (i) => i >= 0 && i <= last && cards[i].hasAttribute('data-glass');
  function backdropOf(i) {
    if (cards[i]._bd) return cards[i]._bd;
    return { idx: i - 1, top: null, y: freeEnd(i - 1) };
  }
  // Where scrolling up from card i goes back to
  function backTarget(i) {
    if (isGlass(i)) { const bd = backdropOf(i); return { idx: bd.idx, y: bd.y }; }
    return { idx: i - 1, y: freeEnd(i - 1) };
  }

  // The page behind a glass card. b: 0 = normal, 1 = 40% opacity, blurred, zoomed out.
  // holdTop keeps it where it was on screen; fade scales its opacity (0 = gone).
  function poseBackdrop(card, b, screenTop, holdTop = null, fade = 1) {
    const k = easeOut(b);
    const offset = holdTop == null ? 0 : holdTop - screenTop;
    card._backdrop = b > 0;
    card.style.transformOrigin = `50% ${Math.round(vh * 0.5 - screenTop - offset)}px`;
    card.style.transform = `translateY(${offset.toFixed(1)}px) scale(${(1 - 0.1 * k).toFixed(4)})`;
    card.style.opacity = ((1 - 0.6 * k) * fade).toFixed(3);
    card.style.filter = k > 0.002 ? `blur(${(k * 10).toFixed(2)}px)` : '';
    card.style.setProperty('--dim', '0');
    card.style.setProperty('--edge', '0');
    card.style.setProperty('--frame', '0');
  }

  // The glass sheet itself. t: 0 = above and invisible, 1 = in place at holdTop.
  function poseGlass(card, t, screenTop, holdTop = 0) {
    const k = easeOut(t);
    card.style.transformOrigin = '';
    card.style.transform = `translateY(${(holdTop - (1 - k) * vh * 0.22 - screenTop).toFixed(1)}px)`;
    card.style.opacity = k.toFixed(3);
    card.style.setProperty('--dim', '0');
    card.style.setProperty('--frame', '0');
  }

  /* Moving between cards ---------------------------------------------------- */
  function jumpTo(y) {
    if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo(0, y);
  }

  const blockInput = (e) => { if (animating) e.preventDefault(); };
  window.addEventListener('wheel', blockInput, { passive: false });
  window.addEventListener('touchmove', blockInput, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (animating && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(e.key)) e.preventDefault();
  });

  // Swap the top card for another. Plays start to finish; input is ignored meanwhile.
  function transition(to, finalY) {
    const from = cur;
    if (animating || to === from || to < 0 || to > last) return;
    animating = true;
    clearTimeout(pushTimer);
    push = 0;
    cards.forEach((c) => { c.style.transition = ''; });
    if (lenis) lenis.stop();

    const yBefore = window.scrollY;
    const fromTopBefore = naturalTop(from, yBefore);
    const forward = to > from;
    const glassIn = forward && isGlass(to);
    const glassOut = !forward && isGlass(from);
    const fromBd = isGlass(from) ? backdropOf(from) : null;

    if (glassIn) {
      // Remember the page this sheet covers, exactly where it was
      cards[to]._bd = {
        idx: from,
        top: fromTopBefore,
        y: Math.min(Math.max(yBefore, tops[from]), freeEnd(from)),
      };
    }
    jumpTo(finalY);
    const y = window.scrollY;

    const flyer = forward ? cards[to] : cards[from];   // the card moving in or out
    const under = forward ? cards[from] : cards[to];   // the card going back / coming forward
    let underHold = null;
    if (glassIn) underHold = fromTopBefore;
    if (glassOut && fromBd.idx === to) underHold = fromBd.top;
    // Second layer: the page behind a glass card that is itself going under or coming back
    let extra = null;
    let extraHold = null;
    let extraFadeIn = false;
    if (glassIn && fromBd) { extra = cards[fromBd.idx]; extraHold = fromBd.top; }
    if (glassOut && isGlass(to)) { const b = backdropOf(to); extra = cards[b.idx]; extraHold = b.top; extraFadeIn = true; }
    if (extra === flyer || extra === under) extra = null;

    const flyTop = naturalTop(cards.indexOf(flyer), y);
    const underTop = naturalTop(cards.indexOf(under), y);
    const extraTop = extra ? naturalTop(cards.indexOf(extra), y) : 0;
    const flyHold = glassOut ? fromTopBefore : 0;

    cards.forEach((c) => {
      resetCard(c);
      setHidden(c, c !== flyer && c !== under && c !== extra);
    });
    revealCard(cards[to]);
    caseVideos.forEach((v) => { if (v._active) { v._active = false; fadeVolume(v, 0, 300); } });
    const glassy = glassIn || glassOut;
    if (forward) flyer._entering = true;
    if (!glassy) {
      flyer.classList.add('is-flying');
      if (!forward) flyer.classList.add('is-leaving');
      under.classList.add('is-back');
    }
    cards.forEach((c) => c.querySelectorAll('video').forEach(syncVideo));
    paintNav(to);

    const dur = glassy ? GLASS_MS : forward ? THROW_MS : TOSS_MS;
    const t0 = performance.now();
    const step = (now) => {
      const p = clamp01((now - t0) / dur);
      if (glassIn) {
        poseGlass(flyer, p, flyTop);
        poseBackdrop(under, p, underTop, underHold);
        if (extra) poseBackdrop(extra, 1, extraTop, extraHold, 1 - p);
      } else if (glassOut) {
        poseGlass(flyer, 1 - p, flyTop, flyHold);
        poseBackdrop(under, 1 - p, underTop, underHold);
        if (extra) poseBackdrop(extra, 1, extraTop, extraHold, extraFadeIn ? p : 1);
      } else if (forward) {
        poseThrown(flyer, p, flyTop);
        // The old card gets out of the way a little ahead of the new one
        poseBack(under, p, underTop, clamp01((p - 0.8) / 0.2));
      } else {
        // Tossed back up: the throw played in reverse, speeding up as it leaves
        poseThrown(flyer, 1 - p * p, flyTop);
        poseBack(under, 1 - easeOut(p), underTop);
      }
      if (p < 1) { requestAnimationFrame(step); return; }
      flyer.classList.remove('is-flying', 'is-leaving');
      under.classList.remove('is-back');
      flyer._entering = false;
      cur = to;
      renderStatic();
      cards[to].querySelectorAll('video').forEach(syncVideo);
      animating = false;
      if (lenis) lenis.start();
    };
    requestAnimationFrame(step);
  }

  function onScroll() {
    ticking = false;
    if (animating || reduceMotion) return;
    const y = window.scrollY;
    const leeway = hasLeeway(cur);
    if (cur < last && y > freeEnd(cur) + TRIGGER_PX) {
      if (leeway) jumpTo(freeEnd(cur));       // hold at the edge; the wheel counter decides
      else transition(cur + 1, tops[cur + 1]);
    } else if (cur > 0 && y < freeStart(cur) - TRIGGER_PX) {
      if (leeway) jumpTo(freeStart(cur));
      else { const b = backTarget(cur); transition(b.idx, b.y); }
    }
  }

  /* Leeway: on the Other Videos and Contact cards, the next card only comes
     after a bit more scrolling at the edge, so nobody skips past by accident.
     The card stretches slightly while you push, and the count resets if you stop. */
  const hasLeeway = (i) => cards[i].hasAttribute('data-leeway');
  let push = 0;
  let pushDir = 0;
  let pushTimer = 0;
  function rubber(card, px) {
    card.style.transition = 'transform .28s cubic-bezier(.2,.7,.2,1)';
    card.style.transform = px ? `translateY(${px.toFixed(1)}px)` : '';
  }
  function resetPush() {
    push = 0;
    pushDir = 0;
    rubber(cards[cur], 0);
  }
  function pushEdge(amount, dir) {
    if (animating || !hasLeeway(cur) || amount <= 0) return;
    const y = window.scrollY;
    const atEnd = dir > 0 && cur < last && y >= freeEnd(cur) - 2;
    const atStart = dir < 0 && cur > 0 && y <= freeStart(cur) + 2;
    if (!atEnd && !atStart) { if (push) resetPush(); return; }
    if (dir !== pushDir) { push = 0; pushDir = dir; }
    push += amount;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(resetPush, 450);
    if (push >= LEEWAY_PX) {
      clearTimeout(pushTimer);
      push = 0;
      pushDir = 0;
      cards[cur].style.transition = '';
      if (dir > 0) transition(cur + 1, tops[cur + 1]);
      else { const b = backTarget(cur); transition(b.idx, b.y); }
    } else {
      rubber(cards[cur], -dir * Math.min(push, LEEWAY_PX) * 0.12);
    }
  }
  window.addEventListener('wheel', (e) => {
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? vh : 1);
    pushEdge(Math.abs(dy), Math.sign(dy));
  }, { passive: true });
  let touchY = null;
  window.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (touchY == null) return;
    const ny = e.touches[0].clientY;
    const dy = touchY - ny;
    touchY = ny;
    pushEdge(Math.abs(dy) * 2, Math.sign(dy));
  }, { passive: true });
  window.addEventListener('keydown', (e) => {
    const down = ['ArrowDown', 'PageDown', ' '].includes(e.key);
    const up = ['ArrowUp', 'PageUp'].includes(e.key);
    if (down || up) pushEdge(LEEWAY_PX / 2.5, down ? 1 : -1);
  });
  let ticking = false;
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });

  let measureQueued = false;
  const requestMeasure = () => {
    if (measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(() => { measureQueued = false; measure(); });
  };
  window.addEventListener('resize', requestMeasure);
  window.addEventListener('load', requestMeasure);
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(requestMeasure);
    cards.forEach((c) => ro.observe(c));
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(requestMeasure);

  // Reduced motion: no deck, just keep the nav highlight in step with the page
  if (reduceMotion) {
    window.addEventListener('scroll', () => {
      let a = 0;
      cards.forEach((c, i) => { if (c.getBoundingClientRect().top < vh * 0.5) a = i; });
      paintNav(a);
    }, { passive: true });
  }

  /* ---------- Nav menu + jumps ---------- */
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
      const el = id === '#top' ? cards[0] : document.querySelector(id);
      if (!el) return;
      e.preventDefault();
      closeMenu();
      history.replaceState(null, '', id);
      const card = el.closest('.card');
      if (reduceMotion || !card) {
        el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
        return;
      }
      const n = cards.indexOf(card);
      if (n === cur) {
        if (lenis) lenis.scrollTo(tops[n], { duration: 0.8 });
        else window.scrollTo({ top: tops[n], behavior: 'smooth' });
      } else {
        transition(n, tops[n]);
      }
    });
  });

  /* ---------- Sound ---------- */
  // Sound is on by default. Browsers still hold audio back until the visitor's
  // first click, tap or key press, so it starts the moment they do one.
  const soundBtn = document.querySelector('.sound-btn');
  const soundLabel = soundBtn.querySelector('.sound-label');
  let soundPref = true;
  try { soundPref = localStorage.getItem('ashu-sound') !== 'off'; } catch (_) {}
  let unlockedAt = 0;
  const activated = () => unlockedAt > 0 || !!(navigator.userActivation && navigator.userActivation.hasBeenActive);
  const soundOn = () => soundPref && activated();
  const paintSound = () => {
    soundBtn.setAttribute('aria-pressed', String(soundPref));
    soundLabel.textContent = soundPref ? 'Sound on' : 'Sound off';
    soundBtn.title = soundPref ? 'Mute video audio' : 'Turn video audio on';
  };
  const unlock = () => {
    if (unlockedAt) return;
    unlockedAt = performance.now();
    updateCaseAudio(true);
  };
  ['pointerdown', 'keydown', 'touchend'].forEach((t) => window.addEventListener(t, unlock, { passive: true }));
  soundBtn.addEventListener('click', () => {
    // The click that first unlocks audio keeps sound on; later clicks toggle it
    if (performance.now() - unlockedAt < 600 && soundPref) { updateCaseAudio(true); return; }
    soundPref = !soundPref;
    try { localStorage.setItem('ashu-sound', soundPref ? 'on' : 'off'); } catch (_) {}
    if (!soundPref) videos.forEach((v) => fadeVolume(v, 0, 250));
    else updateCaseAudio(true);
    paintSound();
  });
  paintSound();

  /* ---------- Videos ---------- */
  const videos = [...document.querySelectorAll('video.hover-video')];
  const caseVideos = [...document.querySelectorAll('.case-media video')];

  // The case study video on the top card plays from the start with its audio
  // faded in, loops when it ends, and goes quiet when the card leaves.
  function updateCaseAudio(soundOnly = false) {
    caseVideos.forEach((v) => {
      const onTop = !reduceMotion && v.closest('.card') === cards[cur];
      if (onTop) {
        if (!v._active && !soundOnly) { v._active = true; v.currentTime = 0; }
        v._active = true;
        safePlay(v);
        if (v.muted) { v.volume = 0; fadeVolume(v, 1, 900); }
      } else if (v._active) {
        v._active = false;
        fadeVolume(v, 0, 400);
      }
    });
  }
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

  // Play only while on screen and on a card that isn't hidden in the pile
  function syncVideo(v) {
    const card = v.closest('.card');
    // Videos wait until their card has landed
    const waiting = card && card._entering;
    if (v._inView && !waiting && !(card && card._covered)) safePlay(v);
    else if (!v.paused) { v.pause(); fadeVolume(v, 0, 1); }
  }
  const playIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => { e.target._inView = e.isIntersecting; syncVideo(e.target); });
  }, { threshold: 0.15 });
  videos.forEach((v) => { v.volume = 0; playIO.observe(v); });

  function hoverStart(v) {
    videos.forEach((o) => { if (o !== v) fadeVolume(o, 0, 300); });
    // Keeps playing from where it is; hovering only brings the audio in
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
    });
    media.addEventListener('pointerleave', () => {
      if (!inside) return;
      inside = false;
      info.classList.remove('is-hovered');
    });
  });

  if (!reduceMotion) measure();
})();
