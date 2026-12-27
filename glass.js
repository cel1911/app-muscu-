'use strict';
/* ================= Dynamic Island (appli iPhone) =================
   Envoie l'état de la séance au module natif LiveActivity (ios-native/). */
function liveState() {
  const w = S.active; if (!w || S.settings.island === false) return null;
  const all = w.entries.flatMap(e => e.sets), left = w.entries.filter(e => e.sets.some(s => !s.done));
  // l'exercice en cours est celui de la dernière série validée tant qu'il lui reste des séries
  const cur = left.find(e => e.id === w.lastEntry) || left[0], next = cur && left.find(e => e !== cur);
  const st = { id: w.id, name: w.name, exercise: 'Séance bouclée 💪', detail: '', next: next ? ex(next.exId).name : '', done: all.filter(s => s.done).length, total: all.length, clockStart: w.start + (w.pausedTotal || 0) };
  if (cur) {
    const x = ex(cur.exId), i = cur.sets.findIndex(s => !s.done), s = cur.sets[i];
    const kg = num(s.w) || num(s.phw), reps = num(s.r) || num(s.phr);
    st.exercise = x.name;
    st.detail = `Série ${i + 1}/${cur.sets.length}` + (reps ? ' · ' + (x.kind === 't' ? fmtSec(reps) : (kg ? `${fmtN(kg)} ${U()} × ` : '') + reps + (kg ? '' : ' reps')) : '');
  }
  if (warmOpen(w)) { const s = w.warm.steps[rest && rest.warm] || w.warm.steps.find(x => !x.done); st.next = st.exercise; st.exercise = s.t; st.detail = 'Échauffement'; }
  if (w.pausedAt) st.pausedAt = wkElapsed(w);
  else if (rest) { st.restEnd = rest.end; st.restStart = rest.end - rest.total * 1000; }
  return st;
}
/* Widgets de l'écran d'accueil : lus par ios-native/MuscuWidgetViews.swift (struct Snapshot) */
function widgetState() {
  const n = nextPlan(), r = n && n.r, its = r ? ritems(r) : [], est = r ? (isStreet() ? routineEst(r, its) : r.est || routineEst(r)) : 0, day = dayKey(Date.now()), last = {};
  for (const w of S.workouts) for (const e of w.entries) if (workSets(e).length) { const m = ex(e.exId).muscle; last[m] = Math.max(last[m] || 0, w.end || w.start); }
  return {
    ...(S.active ? { active: S.active.name } : {}),
    ...(r ? { next: { name: modeName(r), count: its.length, time: est >= 60 ? `~${Math.floor(est / 60)}h${String(est % 60).padStart(2, '0')}` : `~${est} min`, exercises: its.slice(0, 3).map(i => ex(i.exId).name) } } : {}),
    ...(n && n.after ? { after: n.after.name } : {}),
    goal: Math.max(1, Math.round(S.settings.weekGoal) || 1),
    workouts: S.workouts.map(w => w.start).filter(t => t > Date.now() - 370 * DAY),
    muscles: REC_GROUPS.map(([label, ms, full]) => ({ label, last: Math.max(0, ...ms.map(m => last[m] || 0)), full })),
    water: { day, n: S.water[day] || 0, goal: Math.max(1, Math.round(S.settings.waterGoal) || 1) },
  };
}
let widgetSent = null, widgetTimer = null, widgetSeen = false;
function widgetSync() {
  clearTimeout(widgetTimer);
  widgetTimer = setTimeout(() => {
    const json = JSON.stringify(widgetState()); if (json === widgetSent) return;
    widgetSent = json; nat('LiveActivity', 'widgets', { json }).then(r => { widgetSeen = !!(r && r.seen); });
  }, 400);
}
// Verres d'eau ajoutés depuis le widget
async function takeWater() {
  const r = await nat('LiveActivity', 'takeWater'), taps = (r && r.taps) || {}, days = Object.keys(taps).filter(d => taps[d] > 0);
  if (!days.length) return;
  days.forEach(d => S.water[d] = (S.water[d] || 0) + taps[d]); save();
  if (!document.activeElement.matches('input, textarea')) render();
}
// Liens fr.muscu.app:// ouverts par les widgets
function openLink(url) {
  if (!S.onboarded) return;
  closeSheet(true);
  if (S.active) return A.resume();
  const n = nextPlan();
  if (url.startsWith('fr.muscu.app://start') && n && n.r) return A.startRoutine({ dataset: { id: n.r.id } });
  R.tab = 'home'; R.stack = []; render();
}
if (NATIVE && window.Capacitor.nativeCallback) window.Capacitor.nativeCallback('LiveActivity', 'addListener', { eventName: 'water' }, takeWater);
if (NATIVE) { takeWater(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') takeWater(); }); }

let liveSent = null, liveTimer = null;
function liveSync() {
  if (!NATIVE) return;
  widgetSync();
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    const st = liveState(), key = JSON.stringify(st);
    if (key === liveSent) return;
    liveSent = key;
    if (st) nat('LiveActivity', 'sync', st); else nat('LiveActivity', 'end');
  }, 150);
}

/* ================= Liquid Glass =================
   1. Barre d'onglets : une goutte de verre suit le doigt, s'étire, grossit les icônes et choisit l'onglet au relâchement.
   2. Boutons : ils s'étirent vers le doigt. Toutes les surfaces : un reflet suit le doigt.
   3. Une bulle éclate à l'endroit touché. */
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---- 1. Goutte de la barre d'onglets ---- */
  const bar = document.getElementById('tabs');
  const lens = document.createElement('span'); lens.className = 'lens'; lens.setAttribute('aria-hidden', 'true');
  let x = null, v = 0, w = 0, big = 0, bigV = 0, held = false, finger = 0, over = null, raf = 0, last = 0, skipClick = 0;
  const tabs = () => [...bar.querySelectorAll('.tab')];
  const mid = t => t.offsetLeft + t.offsetWidth / 2;
  const nearest = px => tabs().reduce((a, t) => Math.abs(mid(t) - px) < Math.abs(mid(a) - px) ? t : a);
  function frame(now) {
    raf = 0;
    const ts = tabs(), on = bar.querySelector('.tab.on'); if (!ts.length || !on || !bar.offsetWidth) { last = 0; return; }
    if (!lens.isConnected) bar.prepend(lens);
    w = on.offsetWidth;
    const goal = held ? clamp(finger, mid(ts[0]), mid(ts[ts.length - 1])) : mid(on), size = held ? 1 : 0;
    if (x == null || calm.matches) { x = goal; v = 0; big = size; bigV = 0; }
    else {
      // ressort, par petits pas pour rester stable quel que soit l'écran (60 ou 120 Hz)
      let dt = clamp((now - (last || now - 16)) / 1000, 0.001, 0.05);
      while (dt > 0) {
        const h = Math.min(dt, 0.004); dt -= h;
        v += ((goal - x) * (held ? 620 : 300) - v * (held ? 38 : 21)) * h; x += v * h;
        bigV += ((size - big) * 340 - bigV * 20) * h; big += bigV * h;
      }
    }
    last = now;
    const stretch = clamp(Math.abs(v) / 2600, 0, 0.32), s = 1 + big * 0.2;
    lens.style.width = w + 'px';
    lens.style.transform = `translate3d(${x - w / 2}px,0,0) scale(${s * (1 + stretch)},${s * (1 - stretch * 0.55)})`;
    lens.style.setProperty('--big', clamp(big, 0, 1));
    ts.forEach(t => { const k = clamp(1 - Math.abs(mid(t) - x) / w, 0, 1) * clamp(big, 0, 1.2); t.style.transform = k > 0.01 ? `scale(${1 + k * 0.22})` : ''; });
    if (held || Math.abs(goal - x) > 0.2 || Math.abs(v) > 2 || Math.abs(size - big) > 0.004 || Math.abs(bigV) > 0.02) raf = requestAnimationFrame(frame); else last = 0;
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  window.glassTabs = wake; // appelé après chaque rendu
  addEventListener('resize', () => { x = null; wake(); });
  const barX = ev => ev.clientX - bar.getBoundingClientRect().left - bar.clientLeft;
  bar.addEventListener('pointerdown', ev => {
    if (!ev.isPrimary || ev.button) return;
    held = true; finger = barX(ev); over = nearest(finger);
    try { bar.setPointerCapture(ev.pointerId); } catch (e) {}
    bar.classList.add('held'); wake();
  });
  bar.addEventListener('pointermove', ev => {
    if (!held || !ev.isPrimary) return;
    finger = barX(ev);
    const n = nearest(finger); if (n !== over) { over = n; haptic('LIGHT'); }
    tabs().forEach(t => t.classList.toggle('hover', t === over));
  });
  const release = pick => ev => {
    if (!held || !ev.isPrimary) return;
    held = false; bar.classList.remove('held'); tabs().forEach(t => t.classList.remove('hover'));
    if (pick) { skipClick = performance.now(); const t = nearest(barX(ev)); A.tab(t); }
    wake();
  };
  bar.addEventListener('pointerup', release(true));
  bar.addEventListener('pointercancel', release(false));
  // le doigt a déjà choisi : on ignore le « click » qui suit (clavier et lecteur d'écran passent toujours par click)
  bar.addEventListener('click', ev => { if (performance.now() - skipClick < 500) { ev.stopPropagation(); ev.preventDefault(); } }, true);

  /* ---- 2. Reflet et étirement ---- */
  const SOFT = '.btn, .icon-btn, .chip, .tool, .st, .opt, .stepper, .music-app, .check, .wk-clock-btn, .seg button, .np-ctrl button';
  const SURFACE = '.hero-v, .hero, .w, .card, .list, .stat, .restbar, .search-box';
  const light = document.createElement('span'); light.className = 'glass-light'; light.setAttribute('aria-hidden', 'true');
  document.body.append(light);
  let hold = null;
  function shine(px, py) {
    const r = hold.r; light.style.setProperty('--gx', px - r.left + 'px'); light.style.setProperty('--gy', py - r.top + 'px');
    if (!hold.soft || calm.matches) return;
    const dx = px - hold.x, dy = py - hold.y, pull = n => Math.sign(n) * Math.min(14, Math.sqrt(Math.abs(n)) * 1.5);
    const tx = pull(dx), ty = pull(dy), sx = Math.abs(tx) / Math.max(60, r.width), sy = Math.abs(ty) / Math.max(44, r.height);
    const grow = 1 + 5 / Math.max(60, r.width);
    const t = `translate(${tx}px,${ty}px) scale(${grow + sx - sy * 0.3},${grow + sy - sx * 0.3})`;
    hold.el.style.transform = t; light.style.transform = t;
  }
  addEventListener('pointerdown', ev => {
    if (!ev.isPrimary || ev.button || bar.contains(ev.target)) return;
    drop();
    const soft = ev.target.closest(SOFT), el = (soft && !soft.disabled && soft) || ev.target.closest(SURFACE);
    if (!el || ev.target.closest('input, textarea, select')) return;
    const r = el.getBoundingClientRect();
    hold = { el, soft: el === soft, r, x: ev.clientX, y: ev.clientY };
    Object.assign(light.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: getComputedStyle(el).borderRadius, transform: '' });
    light.classList.add('on');
    if (hold.soft) el.classList.add('jelly');
    shine(ev.clientX, ev.clientY);
  }, { passive: true });
  addEventListener('pointermove', ev => { if (hold && ev.isPrimary) shine(ev.clientX, ev.clientY); }, { passive: true });
  function drop() {
    light.classList.remove('on'); light.style.transform = '';
    if (!hold) return;
    const { el, soft } = hold; hold = null;
    if (soft) { el.classList.remove('jelly'); el.classList.add('jelly-back'); el.style.transform = ''; setTimeout(() => el.classList.remove('jelly-back'), 520); }
  }
  addEventListener('scroll', () => { if (hold && !hold.soft) drop(); }, { passive: true, capture: true });
  addEventListener('pointercancel', drop); addEventListener('blur', drop);

  /* ---- 3. Bulle ---- */
  addEventListener('pointerup', ev => {
    const h = hold; drop();
    if (!h || !h.soft || !ev.isPrimary || calm.matches || Math.hypot(ev.clientX - h.x, ev.clientY - h.y) > 24) return;
    const b = document.createElement('span'); b.className = 'bubble'; b.setAttribute('aria-hidden', 'true');
    b.style.left = ev.clientX + 'px'; b.style.top = ev.clientY + 'px';
    document.body.append(b); setTimeout(() => b.remove(), 620);
  });
  wake();
})();
liveSync();
