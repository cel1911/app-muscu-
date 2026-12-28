'use strict';
/* ================= Store ================= */
const KEY = 'muscu.v1';
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const DEFAULT_SETTINGS = { unit: 'kg', rest: 90, autoRest: true, sound: true, warm: true, bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], theme: 'dark', wake: true, weekGoal: 4, autoGym: true, waterGoal: 8, island: true, mode: 'salle' };
const WIDGET_IDS = ['today', 'rank', 'potes', 'stats3', 'week', 'music', 'recent', 'records', 'recovery', 'water', 'gym', 'weight', 'calories', 'volume', 'streak', 'quote'];

function freshState() {
  const exercises = DEFAULT_EXERCISES.map(([name, muscle, equip, kind]) => ({ id: uid(), name, muscle, equip, kind: kind || 'w' }));
  const byName = n => exercises.find(e => e.name === n).id;
  const routines = DEFAULT_ROUTINES.map(r => ({ id: uid(), name: r.name, items: r.items.map(([n, sets, reps, rest]) => ({ exId: byName(n), sets, reps, rest })) }));
  return { v: 2, exercises, routines, workouts: [], body: [], measures: [], active: null, settings: { ...DEFAULT_SETTINGS }, profile: {}, program: null, gyms: [], water: {}, bag: DEFAULT_BAG.map(l => ({ id: uid(), label: l, done: false })), widgets: WIDGET_IDS.map(id => ({ id, on: true })) };
}
let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
if (!S || !S.exercises) S = freshState();
migrate();
function migrate() {
  S.settings = { ...DEFAULT_SETTINGS, ...S.settings };
  S.profile = S.profile || {}; S.gyms = S.gyms || []; S.water = S.water || {}; S.measures = S.measures || []; S.rank = S.rank || { ex: null, tests: {} }; S.body = S.body || [];
  if (!S.bag) S.bag = DEFAULT_BAG.map(l => ({ id: uid(), label: l, done: false }));
  if (!S.widgets) S.widgets = WIDGET_IDS.map(id => ({ id, on: true }));
  WIDGET_IDS.forEach(id => { if (!S.widgets.find(w => w.id === id)) S.widgets.splice(id === 'rank' ? 1 : id === 'potes' ? S.widgets.findIndex(w => w.id === 'rank') + 1 : S.widgets.length, 0, { id, on: true }); });
  const names = new Set(S.exercises.map(e => e.name));
  DEFAULT_EXERCISES.forEach(([name, muscle, equip, kind]) => { if (!names.has(name)) S.exercises.push({ id: uid(), name, muscle, equip, kind: kind || 'w' }); });
  S.tips = S.tips || {};
  if ((S.v || 0) < 3) { const on = Object.fromEntries(S.widgets.map(w => [w.id, w.on])); S.widgets = WIDGET_IDS.map(id => ({ id, on: on[id] ?? true })); }
  if (S.program && S.program.next == null) {
    // avant : une séance par jour de la semaine ; maintenant : une rotation, dans le même ordre
    const pg = S.program;
    pg.sessions = [...pg.sessions].sort((a, b) => (a.dow ?? 0) - (b.dow ?? 0)).map(({ dow, ...x }) => x).filter(x => S.routines.some(r => r.id === x.routineId));
    const last = [...S.workouts].sort((a, b) => b.start - a.start).find(w => pg.sessions.some(x => x.routineId === w.routineId));
    pg.next = last ? (pg.sessions.findIndex(x => x.routineId === last.routineId) + 1) % pg.sessions.length : 0;
    pg.split = String(pg.split || '').replace('j/sem', 'séances/sem');
  }
  if ((S.v || 0) < 5) {
    // jamais deux fois de suite le même mouvement : les séances existantes sont réordonnées, sans rien enlever
    const get = id => S.exercises.find(e => e.id === id), sort = its => its.every(i => get(i.exId)) ? spreadMoves(its, get) : its;
    for (const r of S.routines) { r.items = sort(r.items); if (r.street) r.street = sort(r.street); }
  }
  S.v = 5;
}
const save = () => { if (typeof liveSync === 'function') liveSync(); if (typeof vaultSave === 'function' && document.readyState !== 'loading') vaultSave(); if (S.potes && typeof potesSync === 'function' && document.readyState !== 'loading') potesSync(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Stockage plein !'); } };
save();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ================= Natif (appli iOS Capacitor) ================= */
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
function nat(plugin, method, opts = {}) {
  if (!NATIVE || !window.Capacitor.nativePromise) return Promise.resolve(null);
  try { return window.Capacitor.nativePromise(plugin, method, opts).catch(() => null); } catch (e) { return Promise.resolve(null); }
}
const haptic = (style = 'MEDIUM') => nat('Haptics', 'impact', { style });
let notifAsked = false;

/* ================= Clavier =================
   La page ne change pas de taille : --kb donne la hauteur cachée par le clavier, le CSS remonte ce qui est
   accroché en bas, et le champ en cours est amené dans la partie visible. */
const kb = { h: 0, nat: 0, t: 0 };
const kbField = () => { const e = document.activeElement; return e && e.matches('input:not([type=checkbox]):not([type=range]):not([type=file]), textarea') ? e : null; };
function kbSync() {
  const vv = window.visualViewport, top = vv ? vv.offsetTop : 0;
  let h = vv && kbField() ? innerHeight - vv.height - top : 0;
  h = Math.round(Math.max(h, kb.nat - top)); if (h < 80) h = 0;
  if (h === kb.h) return;
  const closed = !h; kb.h = h;
  document.documentElement.style.setProperty('--kb', h + 'px'); document.body.classList.toggle('kb', !!h);
  footSync();
  if (closed) window.scrollTo(window.scrollX, window.scrollY); // iOS garde parfois un décalage après la fermeture
  else kbReveal();
}
function kbReveal() {
  const f = kbField(); if (!f || !kb.h) return;
  const el = f.closest('tr, .field, .bignum') || f, r = el.getBoundingClientRect(), box = f.closest('.sheet-body');
  if (box) { const b = box.getBoundingClientRect(); if (r.bottom > b.bottom - 12) box.scrollTop += r.bottom - b.bottom + 12; else if (r.top < b.top) box.scrollTop -= b.top - r.top + 8; return; }
  const bar = $('.restbar'), foot = $('.wz-foot'), head = $('.wk-head');
  const low = innerHeight - kb.h - (bar ? bar.offsetHeight + 16 : 0) - (foot ? foot.offsetHeight : 0) - 8, high = head ? head.getBoundingClientRect().bottom + 6 : 60;
  if (r.bottom > low) window.scrollBy({ top: Math.min(r.bottom - low, Math.max(0, r.top - high)), behavior: 'smooth' });
  else if (r.top < high) window.scrollBy({ top: r.top - high, behavior: 'smooth' });
}
// place exacte prise par le pied de page fixe, pour que rien ne reste caché dessous
function footSync() { const f = $('.wz-foot, .welcome-foot'); document.documentElement.style.setProperty('--foot', (f ? f.offsetHeight : 0) + 'px'); }
addEventListener('keyboardWillShow', ev => { clearTimeout(kb.t); kb.nat = ev.keyboardHeight || 0; kbSync(); });
addEventListener('keyboardWillHide', () => { clearTimeout(kb.t); kb.t = setTimeout(() => { kb.nat = 0; kbSync(); }, 40); });
if (window.visualViewport) for (const k of ['resize', 'scroll']) visualViewport.addEventListener(k, kbSync);
addEventListener('resize', () => { kbSync(); footSync(); });
document.addEventListener('focusin', () => setTimeout(() => { kbSync(); kbReveal(); }, 60));
document.addEventListener('focusout', () => setTimeout(() => { if (!NATIVE) kbSync(); }, 60));
// ces boutons ne font pas perdre la main au champ : sinon le clavier se ferme et le bouton bouge sous le doigt
document.addEventListener('mousedown', ev => { if (ev.target.closest('.wz-foot, .stepper, .restbar')) ev.preventDefault(); });
nat('Keyboard', 'setAccessoryBarVisible', { isVisible: true });
function scheduleRestNotif(end) {
  if (!NATIVE) return;
  if (S.settings.sound) nat('RestSound', 'start', { at: end }); // sonnerie de l'iPhone, même écran verrouillé
  const go = () => nat('LocalNotifications', 'cancel', { notifications: [{ id: 1 }] }).then(() => nat('LocalNotifications', 'schedule', { notifications: [{ id: 1, ...(rest && rest.warm != null ? { title: 'Étape terminée 🔥', body: 'Continue ton échauffement.' } : { title: 'Repos terminé 💪', body: 'C\'est reparti pour ta série suivante !' }), schedule: { at: new Date(end).toISOString(), allowWhileIdle: true }, ...(S.settings.sound ? { sound: 'repos.wav' } : {}) }] }));
  if (!notifAsked) { notifAsked = true; nat('LocalNotifications', 'requestPermissions').then(go); } else go();
}
const cancelRestNotif = () => nat('LocalNotifications', 'cancel', { notifications: [{ id: 1 }] });
async function shareFile(name, text, mime) {
  if (NATIVE) {
    const w = await nat('Filesystem', 'writeFile', { path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    if (w && w.uri) { await nat('Share', 'share', { title: name, files: [w.uri] }); return; }
  }
  const file = new File([text], name, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
}

/* ================= Images des exercices ================= */
const MUSCLE_EMOJI = { Pectoraux: '🫁', Dos: '🦅', 'Épaules': '🏔️', Biceps: '💪', Triceps: '💪', Quadriceps: '🦵', Ischios: '🦵', Fessiers: '🍑', Mollets: '🦶', Abdos: '🍫', 'Avant-bras': '✊', Cardio: '🫀' };
const exImgId = x => x && (x.img || (typeof EX_IMG !== 'undefined' && EX_IMG[x.name]));
const exImgSrc = (x, k = 0) => { const id = exImgId(x); return id ? `img/ex/${id}-${k}.jpg` : null; };
function exThumb(x, size = 52) {
  const src = exImgSrc(x);
  return `<span class="thumb" style="width:${size}px;height:${size}px">${src ? `<img src="${src}" loading="lazy" alt="">` : `<span>${MUSCLE_EMOJI[x.muscle] || '🏋️'}</span>`}</span>`;
}
function exAnim(x, cls = '') {
  const a = exImgSrc(x, 0), b = exImgSrc(x, 1);
  if (!a) return '';
  return `<div class="exanim ${cls}"><img src="${a}" alt=""><img class="b" src="${b}" alt=""></div>`;
}

/* ================= Helpers ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { if (v === '' || v == null) return NaN; return parseFloat(String(v).replace(',', '.')); };
const fmtN = (x, d = 2) => (x == null || isNaN(x)) ? '–' : Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d });
const U = () => S.settings.unit;
const ex = id => S.exercises.find(e => e.id === id) || { id, name: 'Exercice supprimé', muscle: '', equip: '', kind: 'w' };
const exByName = n => S.exercises.find(e => e.name === n);
const e1rm = (w, r) => (!w || !r) ? 0 : r === 1 ? w : w * (1 + r / 30);
const DAY = 864e5;
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const startOfWeek = t => { const d = new Date(startOfDay(t)); const wd = (d.getDay() + 6) % 7; return d.getTime() - wd * DAY; };
const dowOf = t => (new Date(t).getDay() + 6) % 7;
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const fmtDate = (t, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('fr-FR', o);
const fmtTime = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fmtDur = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const fmtClock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };
const fmtSec = s => isNaN(s) ? '–' : s >= 60 ? (s % 60 ? fmtClock(s) : (s / 60) + ' min') : s + ' s';
const fmtTarget = (t, kind) => { if (!t) return ''; if (kind !== 't') return t + ' reps'; const p = String(t).split('-').map(Number); return p.every(x => x >= 60 && x % 60 === 0) ? p.map(x => x / 60).join('-') + ' min' : t + ' s'; };
const doneSets = e => e.sets.filter(s => s.done);
const workSets = e => e.sets.filter(s => s.done && s.t !== 'W');
// Volume : au poids du corps, on compte la part du corps réellement soulevée (+ lest)
const bwShare = x => x.kind !== 'r' ? 0 : /^(Tractions(?! scap)|Dips$|Dips triceps|Muscle-up)/.test(x.name) ? 1 : /^(Pompes|Pike|Rowing inv)/.test(x.name) ? 0.65 : ['Quadriceps', 'Ischios', 'Fessiers'].includes(x.muscle) ? 0.6 : 0;
const bwLoad = (w, x) => { const k = bwShare(x); return k ? k * (w.bw || lastWeight() || 0) : 0; };
// Deux haltères : on note le poids d'un seul, le total compte les deux (sauf exercices à un seul haltère)
const hands = x => x.equip === 'Haltères' && x.kind === 'w' && !/haltère(?!s)|unilat|(un|1|une) (bras|main|jambe)|concentr|pull-?over|goblet|(single|one)[ -](arm|leg)/i.test(x.name) ? 2 : 1;
const setVol = (s, load = 0, n = 1) => ((num(s.w) || 0) * n + load) * (num(s.r) || 0);
const woVolume = w => w.entries.reduce((a, e) => { const x = ex(e.exId); if (x.kind === 't') return a; const load = bwLoad(w, x); return a + workSets(e).reduce((b, s) => b + setVol(s, load, hands(x)), 0); }, 0);
const woSets = w => w.entries.reduce((a, e) => a + workSets(e).length, 0);
const sortedWorkouts = () => [...S.workouts].sort((a, b) => b.start - a.start);
const plural = (n, w, p) => `${n} ${n > 1 ? (p || w + 's') : w}`;
const deaccent = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const lastWeight = () => { const b = [...S.body].sort((a, b) => b.date - a.date)[0]; return b ? b.w : num(S.profile.weight); };

function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ================= Icons ================= */
const P = {
  home: '<path d="M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
  program: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8.5 3v4M15.5 3v4M8.5 14.5l2 2 4-4"/>',
  stats: '<path d="M4 20h16"/><path d="M6.5 16v-4M11 16V8M15.5 16v-6M20 16V5"/>',
  more: '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  flame: '<path d="M12 21c-4 0-7-2.8-7-6.6 0-3.4 2.5-5.4 3.6-8.4.4 1.8 1.5 3 2.6 3.4C11 6.5 12.6 4 15 3c-.5 3 3.9 5.8 3.9 11.2C19 18 16 21 12 21z"/>',
  drop: '<path d="M12 3.5s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z"/>',
  scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M8.5 9a5 5 0 0 1 7 0M12 9l1.2-2"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5v1.5A3 3 0 0 0 8 10.5M16 6h3.5v1.5a3 3 0 0 1-3.5 3M12 13v4M8.5 20h7M10 17h4v3h-4z"/>',
  timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 2M9.5 2.5h5"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8.5 7h7M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15h.01M12 15h.01M15.5 15h.01M8.5 18h.01M12 18h.01M15.5 18h.01"/>',
  bag: '<path d="M4 9h16l-1.2 10a2 2 0 0 1-2 1.8H7.2a2 2 0 0 1-2-1.8z"/><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2"/>',
  food: '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5M17 21V3c-2 1.5-3 4-3 7v3h3"/>',
  bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  gear: '<path d="M10.3 3.6a1.8 1.8 0 0 1 3.4 0l.3.9a1.8 1.8 0 0 0 2.5 1l.9-.4a1.8 1.8 0 0 1 2.4 2.4l-.4.9a1.8 1.8 0 0 0 1 2.5l.9.3a1.8 1.8 0 0 1 0 3.4l-.9.3a1.8 1.8 0 0 0-1 2.5l.4.9a1.8 1.8 0 0 1-2.4 2.4l-.9-.4a1.8 1.8 0 0 0-2.5 1l-.3.9a1.8 1.8 0 0 1-3.4 0l-.3-.9a1.8 1.8 0 0 0-2.5-1l-.9.4a1.8 1.8 0 0 1-2.4-2.4l.4-.9a1.8 1.8 0 0 0-1-2.5l-.9-.3a1.8 1.8 0 0 1 0-3.4l.9-.3a1.8 1.8 0 0 0 1-2.5l-.4-.9a1.8 1.8 0 0 1 2.4-2.4l.9.4a1.8 1.8 0 0 0 2.5-1z"/><circle cx="12" cy="12" r="3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  dots: '<circle cx="5.5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v16H6.5A1.5 1.5 0 0 0 5 20.5z"/><path d="M5 20.5A1.5 1.5 0 0 0 6.5 22H19"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
  grid: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M4 12h16M12 4v16"/>',
  share: '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  data: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
  quote: '<path d="M9.5 7H6a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3v1.5A2.5 2.5 0 0 1 6.5 17M19 7h-3.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3v1.5A2.5 2.5 0 0 1 16 17"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 4v4.5H8M12 7.5V12l3 2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  bars: '<path d="M6 20v-6M12 20V9M18 20V4"/>',
  weights: '<path d="M7 7v10M4 9.5v5M17 7v10M20 9.5v5M7 12h10"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
};
const ic = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`;

/* ================= Analytics ================= */
function exHistory(exId, excludeId) {
  const out = [];
  for (const w of S.workouts) {
    if (w.id === excludeId) continue;
    for (const e of w.entries) {
      if (e.exId !== exId) continue;
      const sets = workSets(e);
      if (!sets.length) continue;
      let best1 = 0, maxW = 0, vol = 0, maxR = 0; const load = bwLoad(w, ex(exId)), n = hands(ex(exId));
      for (const s of sets) { const W = num(s.w) || 0, R = num(s.r) || 0; best1 = Math.max(best1, e1rm(W, R)); maxW = Math.max(maxW, W); maxR = Math.max(maxR, R); vol += setVol(s, load, n); }
      out.push({ wid: w.id, date: w.start, sets: e.sets.filter(s => s.done), best1, maxW, vol, maxR });
    }
  }
  return out.sort((a, b) => a.date - b.date);
}
function exRecords(exId, excludeId) {
  return exHistory(exId, excludeId).reduce((r, x) => ({ best1: Math.max(r.best1, x.best1), maxW: Math.max(r.maxW, x.maxW), maxR: Math.max(r.maxR, x.maxR), bestVol: Math.max(r.bestVol, x.vol), n: r.n + 1 }), { best1: 0, maxW: 0, maxR: 0, bestVol: 0, n: 0 });
}
function lastSets(exId, excludeId) {
  const w = sortedWorkouts().find(w => w.id !== excludeId && w.entries.some(e => e.exId === exId && doneSets(e).length));
  if (!w) return null;
  return doneSets(w.entries.find(e => e.exId === exId && doneSets(e).length));
}
function exUsage() { const c = {}; for (const w of S.workouts) for (const e of w.entries) c[e.exId] = (c[e.exId] || 0) + 1; return c; }
function weekStreak() {
  if (!S.workouts.length) return 0;
  const weeks = new Set(S.workouts.map(w => startOfWeek(w.start)));
  let wk = startOfWeek(Date.now()), n = 0;
  if (!weeks.has(wk)) wk -= 7 * DAY;
  while (weeks.has(wk)) { n++; wk -= 7 * DAY; }
  return n;
}
const REC_GROUPS = [['Pectoraux', ['Pectoraux'], 72], ['Dos', ['Dos'], 72], ['Épaules', ['Épaules'], 48], ['Bras', ['Biceps', 'Triceps', 'Avant-bras'], 48], ['Jambes', ['Quadriceps', 'Ischios', 'Mollets'], 72], ['Fessiers', ['Fessiers'], 72], ['Abdos', ['Abdos'], 36]];
function recovery() {
  const last = {};
  for (const w of S.workouts) for (const e of w.entries) { if (!workSets(e).length) continue; const m = ex(e.exId).muscle; const t = w.end || w.start; if (!last[m] || t > last[m]) last[m] = t; }
  return REC_GROUPS.map(([label, ms, full]) => {
    const t = Math.max(0, ...ms.map(m => last[m] || 0));
    const h = t ? (Date.now() - t) / 36e5 : 999;
    return { label, pct: Math.min(100, Math.round(h / full * 100)), h };
  });
}
function gymStatus(g) {
  if (!g || !g.open) return null;
  const now = new Date(), we = now.getDay() === 0 || now.getDay() === 6;
  const o = we ? (g.openWe || g.open) : g.open, c = we ? (g.closeWe || g.close) : g.close;
  if (!o || !c) return null;
  const m = now.getHours() * 60 + now.getMinutes(), toM = s => { const [h, mi] = s.split(':').map(Number); return h * 60 + (mi || 0); };
  const om = toM(o), cm = toM(c) <= om ? toM(c) + 1440 : toM(c);
  const isOpen = (m >= om && m < cm) || (m + 1440 >= om && m + 1440 < cm);
  return isOpen ? { open: true, txt: `Ouvert · ferme à ${c.replace(':', 'h')}` } : { open: false, txt: `Fermé · ouvre à ${o.replace(':', 'h')}` };
}
const favGym = () => S.gyms.find(g => g.fav) || S.gyms[0];
const gymById = id => S.gyms.find(g => g.id === id);
const locLabel = w => w.gymId === 'home' ? '🏠 Maison' : w.gymId === 'out' ? '🌳 Extérieur' : gymById(w.gymId) ? '📍 ' + gymById(w.gymId).name : '';
function dist(a, b) { const R = 6371e3, r = x => x * Math.PI / 180; const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }

// Rotation : la prochaine séance dépend de la dernière terminée, pas du jour
function rotation() {
  const pg = S.program; if (!pg) return [];
  return pg.sessions.map((x, i) => ({ i, r: S.routines.find(r => r.id === x.routineId) })).filter(x => x.r);
}
function nextPlan() {
  const pg = S.program; if (!pg) return null;
  const n = pg.sessions.length, at = i => S.routines.find(r => r.id === pg.sessions[i % n].routineId);
  if (!n) return { r: null };
  const doneToday = sortedWorkouts().find(w => startOfDay(w.start) === startOfDay(Date.now()) && pg.sessions.some(x => x.routineId === w.routineId));
  return { r: at(pg.next), i: pg.next, after: n > 1 ? at(pg.next + 1) : null, doneToday };
}
function advanceRotation(w) {
  const pg = S.program; if (!pg || !w.routineId || !pg.sessions.length) return;
  const n = pg.sessions.length;
  for (let k = 0; k < n; k++) {
    const i = (pg.next + k) % n;
    if (pg.sessions[i].routineId === w.routineId) { w.rot = { prog: pg.id, from: pg.next, to: (i + 1) % n }; pg.next = w.rot.to; return; }
  }
}
// Séance supprimée de l'historique : si c'était la dernière de la rotation, on revient dessus
function rewindRotation(w) {
  const pg = S.program;
  if (!pg || !w.rot || w.rot.prog !== pg.id || w.rot.to !== pg.next || w.rot.from >= pg.sessions.length) return;
  if (S.workouts.some(x => x.rot && x.rot.prog === pg.id && x.start > w.start)) return;
  pg.next = w.rot.from;
}
// Modifie la liste en gardant la même « prochaine » séance quand elle existe encore
function editRotation(fn) {
  const pg = S.program, cur = pg.sessions[pg.next], old = pg.next;
  S.workouts.forEach(w => delete w.rot);
  fn(pg.sessions);
  const i = pg.sessions.indexOf(cur);
  pg.next = i >= 0 ? i : pg.sessions.length ? old % pg.sessions.length : 0;
  save(); render();
}
function macros() {
  const p = S.profile, w = lastWeight(), h = num(p.height), a = num(p.age);
  if (!w || !h || !a) return null;
  const bmr = 10 * w + 6.25 * h - 5 * a + (p.sex === 'f' ? -161 : 5);
  const days = S.settings.weekGoal;
  const act = Math.min(1.75, 1.25 + days * 0.075);
  const goal = p.goal || (S.program && S.program.answers.goal) || 'forme';
  const tdee = bmr * act;
  const adj = { muscle: 250, force: 200, perte: -450, tonif: -250, forme: 0, endurance: 0 }[goal] || 0;
  const kcal = Math.round((tdee + adj) / 10) * 10;
  const prot = Math.round(w * (goal === 'perte' || goal === 'tonif' ? 2.2 : 1.9));
  const fat = Math.round(w * 0.9);
  const carb = Math.max(0, Math.round((kcal - prot * 4 - fat * 9) / 4));
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, prot, fat, carb, goal, water: Math.round(w * 0.035 * 10) / 10 };
}

/* ================= Charts (SVG) ================= */
const DEFS = '<defs><linearGradient id="lg" x1="0" x2="1"><stop offset="0" style="stop-color:var(--a)"/><stop offset="1" style="stop-color:var(--a)"/></linearGradient><linearGradient id="lga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--a)" stop-opacity=".35"/><stop offset="1" style="stop-color:var(--a)" stop-opacity="0"/></linearGradient><linearGradient id="bg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--a)"/><stop offset="1" style="stop-color:var(--a)"/></linearGradient></defs>';
function niceRange(min, max) { if (min === max) { min -= 1; max += 1; } const pad = (max - min) * 0.12; return [Math.max(0, min - pad), max + pad]; }
function lineChart(pts, { h = 170, fmt = v => fmtN(v, 0) } = {}) {
  if (pts.length < 2) return `<div class="empty small">${pts.length ? 'Encore une donnée pour voir la courbe.' : 'Pas encore de données.'}</div>`;
  const W = 340, L = 34, R = 8, T = 10, B = 22;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const [y0, y1] = niceRange(Math.min(...ys), Math.max(...ys));
  const X = x => L + (x1 === x0 ? 0.5 : (x - x0) / (x1 - x0)) * (W - L - R);
  const Y = y => T + (1 - (y - y0) / (y1 - y0)) * (h - T - B);
  let g = '';
  for (let i = 0; i <= 3; i++) { const v = y0 + (y1 - y0) * i / 3; g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 3}" text-anchor="end">${fmt(v)}</text>`; }
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const area = `${d}L${X(x1)},${h - B}L${X(x0)},${h - B}Z`;
  const lbl = [pts[0], pts[pts.length - 1]].map((p, i) => `<text x="${X(p.x)}" y="${h - 6}" text-anchor="${i ? 'end' : 'start'}">${fmtDate(p.x, { day: 'numeric', month: 'short' })}</text>`).join('');
  const dots = pts.length <= 30 ? pts.map(p => `<circle class="dot" cx="${X(p.x)}" cy="${Y(p.y)}" r="3"/>`).join('') : '';
  return `<svg class="chart" viewBox="0 0 ${W} ${h}">${DEFS}${g}<path class="ar" d="${area}"/><path class="ln" d="${d}"/>${dots}${lbl}</svg>`;
}
function sparkline(vals, h = 40) {
  if (vals.length < 2) return '';
  const W = 140, [y0, y1] = niceRange(Math.min(...vals), Math.max(...vals));
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${(i / (vals.length - 1) * W).toFixed(1)},${(4 + (1 - (v - y0) / (y1 - y0)) * (h - 8)).toFixed(1)}`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" style="height:${h}px">${DEFS}<path class="ar" d="${d}L${W},${h}L0,${h}Z"/><path class="ln" d="${d}"/></svg>`;
}
function barChart(vals, { h = 140, fmt = v => fmtN(v, 0) } = {}) {
  const W = 340, L = 4, R = 4, T = 14, B = 20, n = vals.length;
  const max = Math.max(1, ...vals.map(v => v.y));
  const bw = (W - L - R) / n;
  return `<svg class="chart" viewBox="0 0 ${W} ${h}">${DEFS}` + vals.map((v, i) => {
    const bh = (v.y / max) * (h - T - B), x = L + i * bw + bw * 0.2;
    return `<rect class="bar ${v.y ? '' : 'dim'}" x="${x}" y="${h - B - Math.max(bh, 3)}" width="${bw * 0.6}" height="${Math.max(bh, 3)}" rx="4"/>` +
      `<text x="${x + bw * 0.3}" y="${h - 6}" text-anchor="middle">${esc(v.label)}</text>` +
      (v.y && v.showV ? `<text x="${x + bw * 0.3}" y="${h - B - bh - 5}" text-anchor="middle">${fmt(v.y)}</text>` : '');
  }).join('') + '</svg>';
}
function ring(pct, size = 92, sw = 10, inner = '') {
  const r = (size - sw) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.min(1, Math.max(0, pct)));
  return `<div class="ring-wrap" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">${DEFS}
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--s3)" stroke-width="${sw}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#lg)" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}"/></svg><div class="lbl">${inner}</div></div>`;
}

/* ================= Router ================= */
let R = { tab: 'home', stack: [] };
const page = () => R.stack[R.stack.length - 1];
function go(p) { R.stack.push(p); render(); window.scrollTo(0, 0); }
function back() { R.stack.pop(); render(); window.scrollTo(0, 0); }
let ui = { histFilter: '', exFilter: 'Tous', exSearch: '', statMetric: 'best1', bwRange: 90, statsTab: 'hist', focus: !!S.active, measure: 'taille', wz: null, gs: { q: '', res: [], loading: false, msg: '', ctx: 'wz' } };

function topbar(title, { backBtn = false, right = '', sub = '' } = {}) {
  return `<div class="top ${backBtn ? 'page' : ''}">${backBtn ? `<button class="icon-btn" data-a="back">${ic('left')}</button>` : ''}<div class="grow">${sub ? `<p class="eyebrow ell">${esc(sub)}</p>` : ''}<h1 class="ell">${esc(title)}</h1></div>${right}</div>`;
}
function greeting() { const h = new Date().getHours(); return h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Salut' : 'Bonsoir'; }
function relDay(t) { const d = Math.round((startOfDay(Date.now()) - startOfDay(t)) / DAY); return d === 0 ? "aujourd'hui" : d === 1 ? 'hier' : d < 7 ? `il y a ${d} jours` : fmtDate(t, { day: 'numeric', month: 'short' }); }
const toggleHTML = on => `<span class="toggle ${on ? 'on' : ''}"></span>`;

/* ================= Home + widgets ================= */
function viewHome() {
  const name = S.profile.name;
  const tp = nextPlan();
  const sub = tp && tp.doneToday ? 'Séance faite, bien joué 💪' : 'On se dépasse aujourd\'hui ?';
  let h = `<div class="top home-top"><div class="grow"><h1 class="hello">${greeting()}${name ? ` <span class="accent">${esc(name)}</span>` : ''} 👋</h1><p class="muted hello-sub">${sub}</p></div>
    <button class="icon-btn sq" data-a="go" data-p="settings" aria-label="Réglages">${ic('gear')}</button></div>`;
  const ws = S.widgets.filter(w => w.on && WIDGETS[w.id]).map(w => WIDGETS[w.id].render() || '');
  ws.splice(Math.min(1, ws.length), 0, startCard() ? `<div style="grid-column:span 2">${startCard()}</div>` : '');
  if (window.majCard) h += majCard();
  h += `<div class="widgets fade-in">${ws.join('')}</div>`;
  h += `<button class="btn ghost small muted" style="margin-top:14px" data-a="editWidgets">${ic('grid')} Personnaliser l'accueil</button>`;
  return h;
}
function startCard() {
  if (S.tips.startHidden) return '';
  const standalone = NATIVE || navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  const items = [[!!S.program, 'Crée ton programme', 'redoOnb'], [S.gyms.length > 0, 'Ajoute ta salle de sport', 'newGym'], [S.workouts.length > 0, 'Fais ta première séance', 'fab'], [S.body.length > 0, 'Note ton poids', 'openBody'], [standalone, 'Installe l\'appli sur ton écran d\'accueil', 'installHelp']];
  const done = items.filter(i => i[0]).length;
  if (done === items.length) return '';
  return `<div class="card start-card fade-in"><div class="row between"><div><p class="eyebrow">Premiers pas</p><h3 style="margin-top:4px">${done}/${items.length} terminé${done > 1 ? 's' : ''}</h3></div><button class="small dim" data-a="tipOk" data-k="startHidden">Masquer</button></div>
    <div class="track" style="margin:12px 0 6px"><div class="fill" style="width:${done / items.length * 100}%"></div></div>
    ${items.map(([ok, label, act]) => `<button class="check-item start-item" ${ok ? 'disabled' : `data-a="${act}"`}><span class="cb ${ok ? 'on' : ''}">${ok ? ic('check') : ''}</span><span class="grow" style="${ok ? 'color:var(--fg3);text-decoration:line-through' : ''}">${label}</span>${ok ? '' : '<span class="dim" style="font-size:20px">›</span>'}</button>`).join('')}</div>`;
}
const HERO_ART = `<span>${ic('weights')}</span><span></span><span></span>`;
const WIDGETS = {
  rank: { label: 'Mon rang', render: () => rankWidget() },
  potes: { label: 'Classement entre potes', render: () => window.potesWidget ? potesWidget() : '' },
  today: { label: 'Prochaine séance', render() {
    const tp = nextPlan();
    const art = `<div class="hero-art">${HERO_ART}</div>`;
    const chip = (t, i = 'weights') => `<span class="hero-chip">${ic(i)} ${t}</span>`;
    if (!S.program) return `<div class="hero-v">${art}<div class="hero-in">${chip('Programme sur mesure', 'sparkle')}<h2>Crée ton programme</h2><p class="meta">Quelques questions et on prépare ta semaine.</p><div class="hero-actions"><button class="btn primary" data-a="redoOnb">${ic('sparkle')} C'est parti</button></div></div></div>`;
    if (!tp.r) return `<div class="hero-v">${art}<div class="hero-in">${chip('Ta rotation')}<h2>Aucune séance</h2><p class="meta">Ajoute des séances à ta rotation.</p><div class="hero-actions"><button class="btn primary" data-a="tab" data-t="program">${ic('plus')} Composer</button></div></div></div>`;
    const r = tp.r, its = ritems(r), est = isStreet() ? routineEst(r, its) : r.est || routineEst(r);
    return `<div class="hero-v">${art}<div class="hero-in">${chip(tp.doneToday ? 'La prochaine fois' : 'Ta prochaine séance')}<h2>${esc(r.name)}</h2>
      <p class="meta">${plural(its.length, 'exercice')} • ~${est >= 60 ? Math.floor(est / 60) + 'h' + String(est % 60).padStart(2, '0') : est + ' min'}</p>
      ${tp.after ? `<p class="hero-after">Ensuite : ${esc(tp.after.name)}</p>` : ''}
      ${modeSeg(isStreet(), 'setMode', r.loc === 'home')}
      <div class="hero-actions"><button class="btn primary" data-a="startRoutine" data-id="${r.id}">${ic('play')} Commencer la séance</button><button class="btn ghost" data-a="editRoutine" data-id="${r.id}">Voir les exercices ›</button></div></div></div>`;
  } },
  stats3: { label: 'Statistiques', render() {
    const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const month = S.workouts.filter(w => w.start >= m0).length;
    const mins = Math.round(S.workouts.reduce((a, w) => a + ((w.end || w.start) - w.start), 0) / 60000);
    const v1 = S.workouts.filter(w => w.start >= Date.now() - 30 * DAY).reduce((a, w) => a + woVolume(w), 0);
    const v0 = S.workouts.filter(w => w.start >= Date.now() - 60 * DAY && w.start < Date.now() - 30 * DAY).reduce((a, w) => a + woVolume(w), 0);
    const prog = v0 ? Math.round((v1 - v0) / v0 * 100) : null;
    return `<div class="stats3"><button class="st" data-a="tab" data-t="stats"><span class="st-ic" style="color:inherit">${ic('bars')}</span><b>${month}</b><span>Séances<br>ce mois</span></button>
      <button class="st" data-a="tab" data-t="stats"><span class="st-ic" style="color:inherit">${ic('clock')}</span><b>${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}</b><span>Entraînement<br>total</span></button>
      <button class="st" data-a="statsTabGo" data-k="prog"><span class="st-ic" >${ic('flame')}</span><b>${prog == null ? '–' : (prog >= 0 ? '+' : '') + prog + '%'}</b><span>Progression<br>${prog == null ? 'sur 30 jours' : 'vs mois dernier'}</span></button></div>`;
  } },
  week: { label: 'Semaine', render() {
    const wk0 = startOfWeek(Date.now()), today = dowOf(Date.now());
    const done = new Set(S.workouts.filter(w => w.start >= wk0).map(w => dowOf(w.start)));
    const goal = Math.max(1, S.settings.weekGoal);
    const n = S.workouts.filter(w => w.start >= wk0).length;
    return `<div class="w span2 week-v"><div class="row between"><h3>Cette semaine</h3><button class="link-v" data-a="tab" data-t="stats">Voir le calendrier ›</button></div>
      <div class="days-v">${DAY_SHORT.map((d, i) => `<div class="dv ${done.has(i) ? 'done' : ''} ${i === today ? 'today' : ''}"><i>${done.has(i) ? ic('check') : ''}</i><span>${d}</span></div>`).join('')}</div>
      <div class="track" style="margin-top:14px"><div class="fill" style="width:${Math.min(100, n / goal * 100)}%"></div></div>
      <p class="tiny muted" style="margin-top:8px">${n >= goal ? 'Objectif de la semaine atteint 🎉' : `${n}/${goal} séances · encore ${goal - n}`}</p></div>`;
  } },
  music: { label: 'Musique', render() {
    const apps = [['Spotify', 'spotify://', '#1DB954'], ['Apple Music', 'music://', '#fa2d48'], ['Deezer', 'deezer://', '#a238ff'], ['YouTube Music', 'youtubemusic://', '#ff0000']];
    return `<div class="w span2 music-v"><div class="row between"><div class="row" style="gap:12px"><span class="music-cover">${ic('music')}</span><div><h3>Ta musique</h3><p class="tiny muted">Lance ta playlist avant la séance</p></div></div><span style="color:inherit">${ic('music')}</span></div>
      <div class="music-apps">${apps.map(([n, u, c]) => `<button class="music-app" data-a="openUrl" data-u="${u}"><i style="background:${c}"></i>${n}</button>`).join('')}</div></div>`;
  } },
  recent: { label: 'Dernières séances', render() {
    const list = sortedWorkouts().slice(0, 3);
    const trend = w => {
      const same = sortedWorkouts().filter(x => x.start <= w.start && x.mode === w.mode && (w.routineId ? x.routineId === w.routineId : x.name === w.name)).slice(0, 6).reverse();
      if (same.length < 2) return '';
      const vols = same.map(woVolume), a = vols[vols.length - 2], b = vols[vols.length - 1];
      const pct = a ? (b - a) / a * 100 : 0;
      return `<div class="trend"><span class="${pct >= 0 ? 'up' : 'down'}">${pct >= 0 ? '+' : ''}${fmtN(pct, 1)}% ${pct >= 0 ? '↗' : '↘'}</span>${sparkline(vols, 26)}</div>`;
    };
    return `<div class="w span2 recent-v"><div class="row between" style="margin-bottom:6px"><h3 style="font-size:19px">Tes dernières séances</h3><button class="link-v" data-a="tab" data-t="stats">Voir tout ›</button></div>
      ${list.length ? list.map(w => `<button class="rv" data-a="openWorkout" data-id="${w.id}"><span class="rv-check">${ic('check')}</span><div class="grow"><b class="ell" style="display:block">${esc(w.name)}</b><p class="tiny muted">${fmtDate(w.start, { day: 'numeric', month: 'short', year: 'numeric' })} • ${fmtDur((w.end || w.start) - w.start).replace(' min', ' min')}</p></div>${trend(w)}</button>`).join('') : '<p class="small muted" style="padding:10px 0">Tes séances terminées apparaîtront ici.</p>'}</div>`;
  } },
  streak: { label: 'Série', render() {
    const s = weekStreak();
    return `<div class="w"><div class="w-head" style="color:var(--a)">${ic('flame')} Série</div><div><span class="big-num">${s}</span><span class="unit">sem.</span></div><div class="w-foot">${s ? 'Semaines d\'affilée avec au moins une séance' : 'Fais une séance pour lancer ta série'}</div></div>`;
  } },
  water: { label: 'Hydratation', render() {
    const n = S.water[dayKey(Date.now())] || 0, g = S.settings.waterGoal;
    return `<div class="w"><div class="w-head" style="color:var(--blue)">${ic('drop')} Eau</div><div><span class="big-num">${fmtN(n * 0.25, 2)}</span><span class="unit">L</span></div>
      <div class="water">${Array.from({ length: g }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>
      <div class="row" style="margin-top:auto;padding-top:10px;gap:6px"><button class="btn sm" style="flex:1;background:rgba(76,201,255,.15);color:var(--blue)" data-a="water" data-d="1">+ Verre</button><button class="btn sm" data-a="water" data-d="-1">−</button></div></div>`;
  } },
  recovery: { label: 'Récupération', render() {
    const col = p => p >= 90 ? 'var(--green)' : p >= 55 ? 'var(--yellow)' : 'var(--red)';
    return `<div class="w span2"><div class="w-head" style="color:var(--green)">${ic('bolt')} Récupération musculaire</div>
      ${recovery().map(r => `<div class="rec-row"><span>${r.label}</span><div class="track"><div class="fill" style="width:${r.pct}%;background:${col(r.pct)}"></div></div><span class="num" style="width:40px;text-align:right;color:var(--fg2)">${r.h > 168 ? 'frais' : r.pct + '%'}</span></div>`).join('')}</div>`;
  } },
  gym: { label: 'Ma salle', render() {
    const g = favGym();
    if (!g) return `<button class="w" data-a="newGym"><div class="w-head" style="color:var(--violet)">${ic('pin')} Ma salle</div><p class="small muted">Ajoute ta salle : horaires, code casier, itinéraire…</p><div class="w-foot link">Ajouter ›</div></button>`;
    const st = gymStatus(g), n = S.workouts.filter(w => w.gymId === g.id).length;
    return `<button class="w" data-a="openGym" data-id="${g.id}"><div class="w-head" style="color:var(--violet)">${ic('pin')} Ma salle</div><h3 class="ell" style="font-size:18px">${esc(g.name)}</h3>
      ${st ? `<p class="small" style="margin-top:4px;color:${st.open ? 'var(--green)' : 'var(--red)'}">${st.txt}</p>` : ''}
      <div class="w-foot">${plural(n, 'séance')} ici${g.code ? ' · 🔑 ' + esc(g.code) : ''}</div></button>`;
  } },
  weight: { label: 'Poids', render() {
    const bw = [...S.body].sort((a, b) => a.date - b.date);
    const last = bw[bw.length - 1], m30 = bw.filter(b => b.date >= Date.now() - 30 * DAY);
    const d = m30.length > 1 ? last.w - m30[0].w : null;
    return `<button class="w" data-a="openBody"><div class="w-head">${ic('scale')} Poids</div><div><span class="big-num">${last ? fmtN(last.w, 1) : '–'}</span><span class="unit">${U()}</span></div>
      ${bw.length > 1 ? `<div style="margin-top:8px">${sparkline(bw.slice(-20).map(b => b.w), 34)}</div>` : ''}
      <div class="w-foot">${last && num(S.profile.target) ? (Math.abs(last.w - S.profile.target) < 0.05 ? 'Objectif atteint 🎉' : `Objectif ${fmtN(S.profile.target, 1)} · ${last.w > S.profile.target ? '−' : '+'}${fmtN(Math.abs(last.w - S.profile.target), 1)} ${U()}`) : d != null ? `${d >= 0 ? '+' : ''}${fmtN(d, 1)} ${U()} sur 30 j` : last ? relDay(last.date) : 'Ajoute une pesée'}</div></button>`;
  } },
  volume: { label: 'Volume', render() {
    const wk0 = startOfWeek(Date.now()), vals = [];
    for (let i = 0; i < 7; i++) { const a = wk0 + i * DAY; vals.push(S.workouts.filter(w => w.start >= a && w.start < a + DAY).reduce((s, w) => s + woVolume(w), 0)); }
    const tot = vals.reduce((a, b) => a + b, 0), max = Math.max(1, ...vals);
    return `<div class="w"><div class="w-head">${ic('dumbbell')} Poids soulevé</div><div><span class="big-num">${fmtN(tot / 1000, 1)}</span><span class="unit">t</span></div>
      <div style="display:flex;align-items:flex-end;gap:4px;height:38px;margin-top:auto">${vals.map(v => `<div style="flex:1;border-radius:3px;height:${Math.max(4, v / max * 38)}px;background:${v ? 'var(--grad)' : 'var(--s3)'}"></div>`).join('')}</div>
      <div class="w-foot" style="padding-top:6px">soulevées cette semaine</div></div>`;
  } },
  records: { label: 'Records', render() {
    const prs = [];
    for (const w of sortedWorkouts()) { for (const e of w.entries) for (const s of e.sets) if (s.pr) prs.push({ w, e, s }); if (prs.length >= 3) break; }
    return `<div class="w span2"><div class="w-head" style="color:var(--yellow)">${ic('trophy')} Derniers records</div>
      ${prs.length ? prs.slice(0, 3).map(({ w, e, s }) => `<button class="row" style="width:100%;padding:6px 0" data-a="openEx" data-id="${e.exId}"><span class="grow ell" style="text-align:left">${esc(ex(e.exId).name)}</span><b class="num">${ex(e.exId).kind === 't' ? fmtSec(num(s.r)) : (s.w !== '' ? fmtN(num(s.w)) + ' ' + U() + ' × ' : '') + s.r}</b><span class="tiny dim" style="width:64px;text-align:right">${relDay(w.start)}</span></button>`).join('') : '<p class="small muted">Tes records battus apparaîtront ici.</p>'}</div>`;
  } },
  calories: { label: 'Calories', render() {
    const m = macros();
    if (!m) return `<button class="w" data-a="go" data-p="macros"><div class="w-head" style="color:var(--yellow)">${ic('food')} Nutrition</div><p class="small muted">Renseigne âge, taille et poids pour ton objectif calorique.</p><div class="w-foot link">Configurer ›</div></button>`;
    return `<button class="w" data-a="go" data-p="macros"><div class="w-head" style="color:var(--yellow)">${ic('food')} Objectif/jour</div><div><span class="big-num">${fmtN(m.kcal, 0)}</span><span class="unit">kcal</span></div>
      <div class="w-foot">P ${m.prot} g · G ${m.carb} g · L ${m.fat} g</div></button>`;
  } },
  quote: { label: 'Motivation', render() {
    const q = QUOTES[Math.floor(Date.now() / DAY) % QUOTES.length];
    return `<div class="w span2" style="background:var(--grad-soft)"><div class="w-head" style="color:var(--a)">${ic('quote')} Le mot du jour</div><p class="quote">${esc(q)}</p></div>`;
  } },
};

/* ================= Program ================= */
function viewProgram() {
  let h = topbar('Séances', { sub: S.program ? 'Ton programme' : 'Sur mesure' });
  h += `<button class="btn primary" style="margin-bottom:16px" data-a="fab">${ic(S.active ? 'dumbbell' : 'play')} ${S.active ? 'Reprendre la séance en cours' : 'Démarrer une séance'}</button>`;
  const pg = S.program;
  if (!pg) {
    h += `<div class="hero"><p class="eyebrow">Généré pour toi</p><h2>Ton programme personnalisé</h2><p class="meta">Objectif, expérience, fréquence, durée, salle ou maison, matériel, douleurs… L'appli construit une suite de séances avec séries, reps et temps de repos.</p>
      <button class="btn" data-a="startWizard">${ic('sparkle')} Créer mon programme</button></div>`;
  } else {
    const a = pg.answers;
    const week = Math.floor((startOfWeek(Date.now()) - startOfWeek(pg.createdAt)) / (7 * DAY)) + 1;
    h += `<div class="card"><div class="row between"><span class="tag g">Semaine ${week}</span><button class="icon-btn" style="width:36px;height:36px" data-a="programMenu">${ic('dots')}</button></div>
      <h2 style="margin:12px 0 4px;font-size:26px;font-family:var(--round);font-weight:800">${GOALS[a.goal].em} ${esc(pg.name)}</h2><p class="muted small">${esc(pg.split)}</p>
      <div class="row" style="flex-wrap:wrap;gap:6px;margin-top:12px"><span class="tag">⏱ ${a.duration} min</span><span class="tag">${LEVELS.find(l => l.k === a.exp).label}</span><span class="tag ${a.place === 'home' ? 'home' : 'gym'}">${a.place === 'gym' ? '🏋️ Salle' : a.place === 'home' ? '🏠 Maison' : '🏋️ + 🏠'}</span></div></div>`;
    h += `<h2 style="margin-bottom:4px">L'ordre de tes séances</h2><p class="small muted" style="margin-bottom:12px">Pas de jours fixes : quand tu termines une séance, on passe à la suivante.</p><div class="list">`;
    h += rotation().map(({ i, r }, k) => { const nx = i === pg.next, last = sortedWorkouts().find(w => w.routineId === r.id);
      return `<div class="plan-day ${nx ? 'today' : ''}"><div class="d">${k + 1}</div><button class="grow" style="text-align:left;min-width:0" data-a="editRoutine" data-id="${r.id}"><h3 class="ell" style="font-size:16px">${esc(r.name)}</h3><p class="tiny muted ell" style="margin-top:3px">${nx ? '<span class="next-lbl">▶ Prochaine</span> · ' : ''}${plural(r.items.length, 'exercice')} · ~${r.est || routineEst(r)} min${r.loc === 'home' ? ' · 🏠' : ''}${last ? ' · ' + relDay(last.start) : ''}</p></button><button class="icon-btn" style="width:34px;height:34px" data-a="rotMenu" data-i="${i}" aria-label="Options">${ic('dots')}</button></div>`; }).join('');
    h += `<button class="plan-day" data-a="rotAdd"><div class="d">${ic('plus')}</div><span class="grow" style="font-weight:600">Ajouter une séance</span></button>`;
    h += `</div><h2>Conseils</h2><div class="card">${pg.tips.map(([e, t]) => `<div class="tip"><span class="em">${e}</span><p class="muted">${esc(t)}</p></div>`).join('')}</div>`;
  }
  const mine = S.routines.filter(r => !r.programId);
  h += `<div class="sec-head"><h2>Mes séances perso</h2><button class="link" data-a="newRoutine">+ Nouvelle</button></div>`;
  h += mine.length ? `<div class="list">${mine.map(r => `<div class="item"><button class="grow" style="text-align:left;min-width:0" data-a="editRoutine" data-id="${r.id}"><h3 class="ell" style="font-size:16px">${esc(r.name)}</h3><p class="tiny muted ell" style="margin-top:3px">${r.items.map(i => esc(ex(i.exId).name)).join(' · ') || 'Vide'}</p></button><button class="icon-btn" style="background:var(--grad);color:#fff;border:0" data-a="startRoutine" data-id="${r.id}">${ic('play')}</button></div>`).join('')}</div>` : `<div class="card flat empty small">Crée tes propres séances en plus du programme.</div>`;
  return h;
}

/* ===== Wizard / accueil guidé ===== */
function wzSteps(a, onb) {
  const prog = ['goal', 'exp', 'days', 'duration', 'place', a.place && a.place !== 'gym' ? 'equip' : null, a.place === 'both' ? 'dayloc' : null];
  if (onb) return ['welcome', 'name', 'sex', 'age', 'height', 'weight', ...prog.slice(0, 1), 'target', ...prog.slice(1, 2), 'rankex', a.rankEx ? 'ranktest' : null, ...prog.slice(2), a.place && a.place !== 'home' ? 'gym' : null, 'prio', 'pains', 'cardio', 'summary'].filter(Boolean);
  return [...prog, 'prio', 'pains', 'cardio', 'profile', 'summary'].filter(Boolean);
}
function startWizard(prefill, onb) {
  const p = S.profile, prev = S.program ? S.program.answers : {};
  const base = { goal: null, exp: null, days: [], duration: null, place: null, dayLoc: {}, equip: [], prio: [], pains: [], cardio: null, ...(onb ? JSON.parse(JSON.stringify(prev)) : {}) };
  const a = prefill ? JSON.parse(JSON.stringify(prefill)) : base;
  Object.assign(a, { sex: p.sex || a.sex || '', age: p.age || a.age || '', height: p.height || a.height || '', weight: lastWeight() || a.weight || '', name: p.name || a.name || '', target: p.target || a.target || '' });
  const rt = S.rank.tests[S.rank.ex] || {}; Object.assign(a, { rankEx: S.rank.ex || '', rankW: rt.w || '', rankR: rt.r ?? '' });
  // anciennes réponses : jours de la semaine -> séances numérotées
  const ds = [...a.days].sort((x, y) => x - y), dl = {};
  ds.forEach((d, i) => { if (a.dayLoc[d]) dl[i] = a.dayLoc[d]; });
  a.days = ds.map((_, i) => i); a.dayLoc = dl;
  ui.wz = { step: 0, onb: !!onb, a };
  ui.gs = { q: '', res: [], loading: false, msg: '', ctx: 'wz' };
  R.stack = R.stack.filter(x => x.type !== 'wizard');
  go({ type: 'wizard' });
}
function opt(key, val, em, label, small, multi) {
  const a = ui.wz.a, on = multi ? a[key].includes(val) : a[key] == val;
  return `<button class="opt ${on ? 'on' : ''}" data-a="wzPick" data-k="${key}" data-v="${val}" data-m="${multi ? 1 : ''}">${em ? `<span class="em">${em}</span>` : ''}<span class="grow"><b>${label}</b>${small ? `<small>${small}</small>` : ''}</span>${multi ? `<span class="cb ${on ? 'on' : ''}">${on ? ic('check') : ''}</span>` : `<span class="radio"></span>`}</button>`;
}
function bigNum(key, unit, ph, step) {
  const a = ui.wz.a;
  return `<div class="bignum"><button class="stepper" data-a="wzInc" data-k="${key}" data-d="${-step}" data-ph="${ph}">−</button>
    <div class="bignum-field"><input inputmode="${step < 1 ? 'decimal' : 'numeric'}" data-in="wz:${key}" value="${esc(a[key] ? String(a[key]).replace('.', ',') : '')}" placeholder="${ph}"/><span>${unit}</span></div>
    <button class="stepper" data-a="wzInc" data-k="${key}" data-d="${step}" data-ph="${ph}">+</button></div>`;
}
function viewWizard() {
  const wz = ui.wz, a = wz.a, steps = wzSteps(a, wz.onb), st = steps[wz.step];
  if (st === 'welcome') return viewWelcome();
  const n = wz.onb ? wz.step : wz.step + 1, tot = wz.onb ? steps.length - 1 : steps.length;
  const section = !wz.onb ? 'Ton programme' : ['name', 'sex', 'age', 'height', 'weight', 'goal', 'target'].includes(st) ? '1 · Toi' : ['exp', 'rankex', 'ranktest', 'days', 'duration', 'place', 'equip', 'dayloc', 'gym'].includes(st) ? '2 · Ton entraînement' : '3 · Les détails';
  let h = `<div class="top page"><button class="icon-btn" data-a="wzBack">${ic('left')}</button><div class="grow center"><p class="eyebrow">${section}</p><p class="small muted">${n} / ${tot}</p></div><button class="icon-btn" data-a="wzClose">${ic('x')}</button></div>`;
  h += `<div class="wz-prog"><i style="width:${n / tot * 100}%"></i></div><div class="${wz.shown === wz.step ? '' : 'fade-in'}">`;
  wz.shown = wz.step;
  let canNext = true, autoNext = false, nextLabel = 'Continuer';
  const nm = a.name ? esc(a.name.trim()) : '';
  if (st === 'name') { h += `<p class="wz-em">👋</p><p class="wz-q">Comment tu t'appelles ?</p><p class="muted">Pour que l'appli te parle comme à un pote.</p><input class="big-text" data-in="wz:name" value="${esc(a.name)}" placeholder="Ton prénom" autocomplete="given-name"/>`; }
  if (st === 'sex') { h += `<p class="wz-q">${nm ? `Enchanté ${nm} !<br>` : ''}Tu es…</p><p class="muted">Ça sert à estimer tes besoins en calories.</p><div class="opts two">${opt('sex', 'm', '🙋‍♂️', 'Un homme', '')}${opt('sex', 'f', '🙋‍♀️', 'Une femme', '')}</div>`; autoNext = true; }
  if (st === 'age') { h += `<p class="wz-em">🎂</p><p class="wz-q">Quel âge as-tu ?</p>${bigNum('age', 'ans', '25', 1)}`; }
  if (st === 'height') { h += `<p class="wz-em">📏</p><p class="wz-q">Tu mesures combien ?</p>${bigNum('height', 'cm', '175', 1)}`; }
  if (st === 'weight') { h += `<p class="wz-em">⚖️</p><p class="wz-q">Et ton poids actuel ?</p><p class="muted">Tu pourras suivre son évolution dans Historique › Mon corps.</p>${bigNum('weight', U(), '70', 0.5)}`; }
  if (st === 'target') {
    h += `<p class="wz-em">🎯</p><p class="wz-q">Un poids à atteindre ?</p><p class="muted">Optionnel. Laisse vide si ce n'est pas ton objectif.</p>${bigNum('target', U(), a.weight ? String(a.weight).replace('.', ',') : '70', 0.5)}`;
    h += `<p class="center small" id="wzHint" style="margin-top:14px;color:var(--a);font-weight:600">${wzHint(a)}</p>`;
    nextLabel = a.target ? 'Continuer' : 'Passer';
  }
  if (st === 'goal') { h += `<p class="wz-q">Quel est ton objectif principal ?</p><div class="opts">${Object.entries(GOALS).map(([k, g]) => opt('goal', k, g.em, g.label, g.d)).join('')}</div>`; canNext = !!a.goal; autoNext = true; }
  if (st === 'exp') { h += `<p class="wz-q">Depuis combien de temps tu fais du sport ?</p><div class="opts">${LEVELS.map((l, i) => opt('exp', l.k, ['🐣', '🌱', '💪', '🔥', '🦍'][i], l.label, l.d)).join('')}</div>`; canNext = !!a.exp; autoNext = true; }
  if (st === 'rankex') { h += wzRank(st); nextLabel = a.rankEx ? 'Continuer' : 'Passer'; autoNext = true; }
  if (st === 'ranktest') { h += wzRank(st); nextLabel = wzRankValue(a) == null ? 'Passer' : 'Continuer'; }
  if (st === 'days') {
    h += `<p class="wz-q">Combien de séances par semaine ?</p><p class="muted">En moyenne. Pas besoin de choisir des jours : tes séances s'enchaînent dans l'ordre, quand tu y vas.</p><div class="numpick">${[1, 2, 3, 4, 5, 6, 7].map(n => `<button class="${a.days.length === n ? 'on' : ''}" data-a="wzDays" data-n="${n}">${n}</button>`).join('')}</div>`;
    canNext = a.days.length > 0;
  }
  if (st === 'duration') { h += `<p class="wz-q">Combien de temps par séance ?</p><div class="opts two">${[[30, '⚡', 'Express'], [45, '⏱', 'Efficace'], [60, '💪', 'Classique'], [75, '🔥', 'Complet'], [90, '🏆', 'Long'], [120, '🦍', 'Très long']].map(([m, e, l]) => opt('duration', m, e, m + ' min', l)).join('')}</div>`; canNext = !!a.duration; autoNext = true; }
  if (st === 'place') { h += `<p class="wz-q">Où tu t'entraînes ?</p><div class="opts">${opt('place', 'gym', '🏋️', 'En salle', 'Machines, barres, poulies')}${opt('place', 'home', '🏠', 'À la maison', 'Avec ton matériel ou au poids du corps')}${opt('place', 'both', '🔀', 'Les deux', 'Certains jours en salle, d\'autres à la maison')}</div>`; canNext = !!a.place; autoNext = true; }
  if (st === 'equip') { h += `<p class="wz-q">Ton matériel à la maison ?</p><p class="muted">Coche tout ce que tu as. Rien coché = exercices au poids du corps.</p><div class="opts">${HOME_EQUIP.map(e => opt('equip', e.k, e.em, e.label, '', true)).join('')}</div>`; }
  if (st === 'dayloc') {
    const keys = pickSplit({ ...a, lvl: LEVELS.find(l => l.k === a.exp).lvl }).keys;
    h += `<p class="wz-q">Quelles séances en salle ?</p><p class="muted">Touche une séance pour passer de salle à maison.</p><div class="list" style="margin-top:22px">${a.days.map(d => { const l = a.dayLoc[d] || 'gym'; return `<button class="item" data-a="wzLoc" data-d="${d}"><span class="grow"><b>${d + 1}. ${SESSIONS[keys[d]].name}</b></span><span class="tag ${l === 'home' ? 'home' : 'gym'}">${l === 'home' ? '🏠 Maison' : '🏋️ Salle'}</span></button>`; }).join('')}</div>`;
  }
  if (st === 'gym') {
    h += `<p class="wz-em">📍</p><p class="wz-q">Dans quelle salle tu vas ?</p><p class="muted">Tape son nom et ta ville : on cherche parmi les salles de France.</p>${gymSearchHTML()}`;
    nextLabel = S.gyms.length ? 'Continuer' : 'Passer';
  }
  if (st === 'prio') { h += `<p class="wz-q">Des muscles à travailler en priorité ?</p><p class="muted">Optionnel : ils auront un peu plus de volume.</p><div class="opts">${Object.keys(PRIO).map(m => opt('prio', m, { Pectoraux: '🫁', Dos: '🦅', 'Épaules': '🏔️', Bras: '💪', Jambes: '🦵', Fessiers: '🍑', Abdos: '🍫' }[m], m, '', true)).join('')}</div>`; nextLabel = a.prio.length ? 'Continuer' : 'Passer'; }
  if (st === 'pains') { h += `<p class="wz-q">Des douleurs ou zones fragiles ?</p><p class="muted">On évitera les exercices à risque pour ces zones.</p><div class="opts">${PAINS.map(p => opt('pains', p.k, '🩹', p.label, '', true)).join('')}</div>`; nextLabel = a.pains.length ? 'Continuer' : 'Aucune douleur'; }
  if (st === 'cardio') { h += `<p class="wz-q">Et le cardio ?</p><div class="opts">${opt('cardio', 'non', '🚫', 'Pas de cardio', 'Que de la muscu')}${opt('cardio', 'peu', '🚴', 'Un peu', '10 min en fin de séance')}${opt('cardio', 'dedie', '🏃', 'Une séance dédiée', 'Une séance cardio en plus dans ta rotation')}</div>`; canNext = !!a.cardio; autoNext = true; }
  if (st === 'profile') {
    h += `<p class="wz-q">Un peu sur toi</p><p class="muted">Optionnel : pour tes calories et ton suivi.</p><div class="stack" style="margin-top:22px">
      <label class="field"><span>Prénom</span><input data-in="wz:name" value="${esc(a.name)}" placeholder="Ton prénom"/></label>
      <div class="seg">${[['m', 'Homme'], ['f', 'Femme']].map(([k, l]) => `<button class="${a.sex === k ? 'on' : ''}" data-a="wzPick" data-k="sex" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="grid3"><label class="field"><span>Âge</span><input inputmode="numeric" data-in="wz:age" value="${esc(a.age)}" placeholder="25"/></label><label class="field"><span>Taille (cm)</span><input inputmode="numeric" data-in="wz:height" value="${esc(a.height)}" placeholder="178"/></label><label class="field"><span>Poids (${U()})</span><input inputmode="decimal" data-in="wz:weight" value="${esc(a.weight)}" placeholder="75"/></label></div></div>`;
  }
  if (st === 'summary') {
    const lvl = LEVELS.find(l => l.k === a.exp);
    h += `<p class="wz-em">✅</p><p class="wz-q">On récapitule${nm ? ', ' + nm : ''}</p><p class="muted">Vérifie, puis génère ton programme. Tu pourras tout modifier ensuite.</p><div class="list" style="margin-top:20px">
      ${[wz.onb && (a.age || a.height || a.weight) ? ['Toi', [a.age && a.age + ' ans', a.height && a.height + ' cm', a.weight && fmtN(num(a.weight), 1) + ' ' + U()].filter(Boolean).join(' · ')] : null,
        ['Objectif', GOALS[a.goal].em + ' ' + GOALS[a.goal].label + (num(a.target) ? ` (${fmtN(num(a.target), 1)} ${U()})` : '')], ['Expérience', lvl.label], wz.onb && wzRankValue(a) != null ? ['Rang', rankFrom(a.rankEx, wzRankValue(a), a.sex).name + ' · ' + RANK_EX[a.rankEx].label] : null, ['Fréquence', `${a.days.length}×/sem`], ['Durée', a.duration + ' min'], ['Lieu', { gym: 'Salle', home: 'Maison', both: 'Salle + maison' }[a.place]],
        a.place !== 'gym' ? ['Matériel', a.equip.length ? a.equip.map(k => HOME_EQUIP.find(e => e.k === k).label).join(', ') : 'Poids du corps'] : null,
        wz.onb && a.place !== 'home' ? ['Salle', favGym() ? favGym().name : 'Pas encore choisie'] : null,
        ['Priorités', a.prio.join(', ') || 'Aucune'], ['Douleurs', a.pains.map(p => PAINS.find(x => x.k === p).label).join(', ') || 'Aucune'], ['Cardio', { non: 'Non', peu: 'Fin de séance', dedie: 'Séance dédiée' }[a.cardio]]].filter(Boolean).map(([k, v]) => `<div class="item"><span class="muted grow">${k}</span><span class="small" style="text-align:right;max-width:62%">${esc(v)}</span></div>`).join('')}</div>
      ${S.program ? '<p class="small muted center" style="margin-top:12px">Ton programme actuel sera remplacé (ton historique est conservé).</p>' : ''}`;
  }
  h += `</div>`;
  ui.wzAuto = autoNext;
  h += `<div class="wz-foot">${st === 'summary' ? `<button class="btn primary" data-a="wzGenerate">${ic('sparkle')} Générer mon programme</button>` : `<button class="btn primary" data-a="wzNext" ${canNext ? '' : 'disabled style="opacity:.4"'}>${nextLabel}</button>`}</div>`;
  return h;
}
const wzHint = a => { const w = num(a.weight), t = num(a.target); return !w || !t ? '' : t < w ? `−${fmtN(w - t, 1)} ${U()} à perdre` : t > w ? `+${fmtN(t - w, 1)} ${U()} à prendre` : 'Garder ton poids'; };
// l'indication et le bouton suivent la saisie sans redessiner la page (le clavier reste ouvert)
function wzRefresh() {
  const l = $('#wzRankLive'); if (l) { l.innerHTML = wzRankLive(ui.wz.a); const b = $('.wz-foot [data-a="wzNext"]'); if (b) b.textContent = wzRankValue(ui.wz.a) == null ? 'Passer' : 'Continuer'; }
  const h = $('#wzHint'); if (!h) return; h.textContent = wzHint(ui.wz.a); const b = $('.wz-foot [data-a="wzNext"]'); if (b) b.textContent = ui.wz.a.target ? 'Continuer' : 'Passer'; }
function wzFocus() { const i = $('#app .big-text, #app .bignum input'); if (i) i.focus({ preventScroll: true }); }
function viewWelcome() {
  return `<div class="welcome fade-in">
    <div class="blob"></div>
    <div class="logo">${ic('dumbbell')}</div>
    <h1 class="welcome-title">Bienvenue sur<br><span class="grad-text">Muscu</span></h1>
    <p class="muted" style="font-size:17px;margin-top:12px;line-height:1.45">Ton coach de poche. Réponds à quelques questions (2 minutes) et on prépare tout pour toi.</p>
    <div class="feats">
      <div class="feat"><span class="ico g">${ic('sparkle')}</span><div><b>Un programme fait pour toi</b><small>Selon ton objectif et ton niveau, à ton rythme</small></div></div>
      <div class="feat"><span class="ico b">${ic('pin')}</span><div><b>Ta salle de sport</b><small>Retrouve-la parmi les salles de France</small></div></div>
      <div class="feat"><span class="ico gr">${ic('stats')}</span><div><b>Tes progrès en un coup d'œil</b><small>Records, poids, séances, récupération</small></div></div>
    </div>
    </div>
    <div class="welcome-foot"><button class="btn primary" data-a="wzNext">Commencer</button><div class="row">${NATIVE ? '<button class="btn ghost small muted" data-a="import">Importer une sauvegarde</button>' : ''}<button class="btn ghost small muted" data-a="onbSkip">Plus tard</button></div></div>`;
}
function viewReady() {
  const p = S.profile, tp = nextPlan(), m = macros(), g = favGym();
  const first = tp && tp.r;
  return `<div class="welcome fade-in" style="justify-content:flex-start;padding-top:40px"><div class="blob"></div>
    <div class="logo" style="background:linear-gradient(135deg,#1fbf73,#0e8f6a);box-shadow:0 18px 50px rgba(30,190,120,.35)">${ic('check')}</div>
    <h1 class="welcome-title" style="font-size:34px">Tout est prêt${p.name ? ',<br>' + esc(p.name) : ''} !</h1>
    <p class="muted" style="margin-top:10px">Voici ce qu'on a préparé pour toi.</p>
    <div class="list" style="margin-top:24px;text-align:left;width:100%">
      <div class="item"><span class="ico g">${ic('program')}</span><div class="grow"><b>${esc(S.program.name)}</b><p class="tiny muted">${esc(S.program.split)}</p></div></div>
      ${rankOf(S.rank.ex) ? `<div class="item">${rankBadge(rankOf(S.rank.ex).i, 42)}<div class="grow"><b>Ton rang : ${rankOf(S.rank.ex).name}</b><p class="tiny muted">${RANK_EX[S.rank.ex].label} · bats ton record pour monter</p></div></div>` : ''}
      ${first ? `<div class="item"><span class="ico r">${ic('play')}</span><div class="grow"><b>Première séance : ${esc(first.name)}</b><p class="tiny muted">~${first.est || routineEst(first)} min · quand tu veux</p></div></div>` : ''}
      ${g ? `<div class="item"><span class="ico v">${ic('pin')}</span><div class="grow"><b>${esc(g.name)}</b><p class="tiny muted">Ta salle principale</p></div></div>` : ''}
      ${m ? `<div class="item"><span class="ico y">${ic('food')}</span><div class="grow"><b>${fmtN(m.kcal, 0)} kcal / jour</b><p class="tiny muted">Protéines ${m.prot} g · Glucides ${m.carb} g · Lipides ${m.fat} g</p></div></div>` : ''}
    </div>
    <div class="card flat" style="margin-top:14px;text-align:left;width:100%"><p class="small"><b>Comment ça marche ?</b></p><p class="small muted" style="margin-top:6px;line-height:1.5">Quand tu vas à la salle, appuie sur <b>Commencer la séance</b> sur l'accueil. Une fois terminée, l'appli te prépare la suivante. Remplis ton poids et tes reps, valide chaque série avec ✓ : le chrono de repos se lance tout seul.</p></div>
    </div>
    <div class="welcome-foot"><button class="btn primary" data-a="readyGo">Découvrir mon appli</button></div>`;
}
function applyProgram(a) {
  const A = { ...a, lvl: LEVELS.find(l => l.k === a.exp).lvl };
  const gen = generateProgram(A, exByName);
  const p = S.profile;
  if (a.name) p.name = a.name.trim();
  if (a.sex) p.sex = a.sex; if (a.age) p.age = a.age; if (a.height) p.height = a.height; p.goal = a.goal;
  p.target = num(a.target) ? num(a.target) : '';
  const w = num(a.weight);
  if (w && Math.abs((lastWeight() || 0) - w) > 0.01) { S.body = S.body.filter(b => startOfDay(b.date) !== startOfDay(Date.now())); S.body.push({ id: uid(), date: Date.now(), w }); }
  if (RANK_EX[a.rankEx]) { S.rank.ex = a.rankEx; const t = S.rank.tests[a.rankEx]; if (wzRankValue(a) != null && !(t && t.r === num(a.rankR) && (t.w || 0) === (num(a.rankW) || 0))) rankSave(a.rankEx, a.rankW, a.rankR); }
  const pid = uid();
  S.routines = S.routines.filter(r => !r.programId);
  const sessions = gen.sessions.map(s => {
    const r = { id: uid(), name: s.name, sub: s.sub, items: s.items, programId: pid, loc: s.loc, est: s.est };
    S.routines.push(r);
    return { routineId: r.id };
  });
  S.program = { id: pid, createdAt: Date.now(), answers: a, name: gen.name, split: gen.split, sessions, next: 0, tips: gen.tips };
  S.settings.weekGoal = a.days.length;
  S.onboarded = true;
  save();
}

/* ===== Recherche de salles (OpenStreetMap) ===== */
const FR_BBOX = '-5.6,41.2,9.8,51.2';
function gymSearchHTML() {
  const g = ui.gs;
  return `<div class="search-box">${ic('pin')}<input id="gsq" data-in="gsQ" value="${esc(g.q)}" placeholder="Ex : Basic-Fit Lyon, Fitness Park Lille…" autocomplete="off" enterkeyhint="search"/></div>
    <button class="btn" style="margin-top:10px" data-a="gsNear">${ic('map')} Salles autour de moi</button>
    <div id="gsRes">${gymResultsHTML()}</div>`;
}
function gymResultsHTML() {
  const g = ui.gs, mine = S.gyms;
  let h = '';
  if (g.ctx === 'wz' && mine.length) h += `<p class="eyebrow" style="margin:18px 4px 8px">Tes salles</p><div class="list">${mine.map(x => `<div class="item"><span class="cb on">${ic('check')}</span><div class="grow"><b class="ell" style="display:block">${esc(x.name)}</b><p class="tiny muted ell">${esc(x.address || '')}</p></div>${x.fav ? '<span class="tag g">Principale</span>' : `<button class="tag" data-a="gsFav" data-id="${x.id}">Principale ?</button>`}<button class="dim" data-a="gsRemove" data-id="${x.id}" style="padding:4px 6px">✕</button></div>`).join('')}</div>`;
  if (g.loading) h += `<div class="empty small"><div class="spinner"></div>Recherche en cours…</div>`;
  else if (g.msg) h += `<p class="small muted center" style="margin-top:16px">${g.msg}</p>`;
  if (!g.loading && g.res.length) h += `<p class="eyebrow" style="margin:18px 4px 8px">${plural(g.res.length, 'résultat')}</p><div class="list">${g.res.map((r, i) => {
    const added = mine.some(x => x.osm && x.osm === r.osm);
    return `<button class="item" data-a="gsPick" data-i="${i}"><span class="ico v">${ic('dumbbell')}</span><div class="grow"><b class="ell" style="display:block">${esc(r.name)}</b><p class="tiny muted ell">${esc([r.address, r.city].filter(Boolean).join(', ') || 'Adresse non renseignée')}${r.d != null ? ' · ' + (r.d < 1000 ? Math.round(r.d) + ' m' : fmtN(r.d / 1000, 1) + ' km') : ''}</p></div>${added ? '<span class="tag ok">✓ Ajoutée</span>' : `<span class="tag g">+ Ajouter</span>`}</button>`;
  }).join('')}</div>`;
  if (g.q.length >= 3 || g.res.length || g.msg) h += `<button class="btn ghost small" style="margin-top:8px;color:var(--fg2)" data-a="gymManual">Je ne la trouve pas : l'ajouter à la main</button>`;
  h += `<p class="tiny dim center" style="margin-top:14px">Données © contributeurs OpenStreetMap</p>`;
  return h;
}
function gsRefresh() { const el = $('#gsRes'); if (el) el.innerHTML = gymResultsHTML(); const nb = $('.wz-foot [data-a="wzNext"]'); if (nb && ui.wz && wzSteps(ui.wz.a, ui.wz.onb)[ui.wz.step] === 'gym') nb.textContent = S.gyms.length ? 'Continuer' : 'Passer'; }
let gsTimer = null, gsSeq = 0;
function gsQueue() { clearTimeout(gsTimer); gsTimer = setTimeout(() => gsSearch(ui.gs.q), 450); }
async function gsSearch(q) {
  q = q.trim();
  if (q.length < 3) { ui.gs.res = []; ui.gs.msg = ''; ui.gs.loading = false; return gsRefresh(); }
  const seq = ++gsSeq;
  ui.gs.loading = true; ui.gs.msg = ''; gsRefresh();
  try {
    let url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=15&lang=fr&osm_tag=leisure:fitness_centre&osm_tag=leisure:sports_centre&bbox=${FR_BBOX}`;
    if (ui.gs.pos) url += `&lat=${ui.gs.pos.lat}&lon=${ui.gs.pos.lng}`;
    const r = await fetch(url); if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    if (seq !== gsSeq) return;
    ui.gs.res = (data.features || []).filter(f => f.properties && f.properties.name).map(f => {
      const p = f.properties, [lng, lat] = f.geometry.coordinates;
      return { name: p.name, address: [p.housenumber, p.street].filter(Boolean).join(' '), city: [p.postcode, p.city].filter(Boolean).join(' '), lat, lng, osm: (p.osm_type || 'N') + p.osm_id, d: ui.gs.pos ? dist(ui.gs.pos, { lat, lng }) : null };
    });
    ui.gs.msg = ui.gs.res.length ? '' : 'Aucune salle trouvée. Essaie avec la ville (ex : « Basic-Fit Nantes »).';
  } catch (e) { if (seq !== gsSeq) return; ui.gs.res = []; ui.gs.msg = 'Recherche impossible pour le moment (connexion ?). Tu peux ajouter ta salle à la main.'; }
  ui.gs.loading = false; gsRefresh();
}
function osmToGym(el) {
  const t = el.tags || {}, lat = el.lat ?? (el.center && el.center.lat), lng = el.lon ?? (el.center && el.center.lon);
  return { name: t.name || t.brand || 'Salle de sport', address: [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), city: [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' '), lat, lng, osm: el.type[0].toUpperCase() + el.id, tags: t };
}
async function overpass(q) {
  const r = await fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(`[out:json][timeout:20];${q}`));
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).elements || [];
}
function gsNear() {
  if (!navigator.geolocation) { ui.gs.msg = 'Localisation indisponible sur cet appareil.'; return gsRefresh(); }
  const seq = ++gsSeq;
  ui.gs.loading = true; ui.gs.msg = ''; gsRefresh();
  navigator.geolocation.getCurrentPosition(async pos => {
    const me = { lat: pos.coords.latitude, lng: pos.coords.longitude }; ui.gs.pos = me;
    try {
      const els = await overpass(`(nwr["leisure"="fitness_centre"](around:5000,${me.lat},${me.lng});nwr["leisure"="sports_centre"]["sport"~"fitness|crossfit|bodybuilding|weightlifting"](around:5000,${me.lat},${me.lng}););out center tags 60;`);
      if (seq !== gsSeq) return;
      ui.gs.res = els.map(osmToGym).filter(g => g.lat && g.tags.name).map(g => ({ ...g, d: dist(me, g) })).sort((a, b) => a.d - b.d).slice(0, 25);
      ui.gs.msg = ui.gs.res.length ? '' : 'Aucune salle trouvée à moins de 5 km.';
    } catch (e) { ui.gs.res = []; ui.gs.msg = 'Recherche impossible pour le moment (connexion ?).'; }
    ui.gs.loading = false; gsRefresh();
  }, () => { ui.gs.loading = false; ui.gs.msg = 'Autorise la localisation pour voir les salles autour de toi (Réglages › Confidentialité › Service de localisation).'; gsRefresh(); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 });
}
function parseHours(oh) {
  if (!oh) return {};
  if (/24\/7/.test(oh)) return { open: '00:00', close: '23:59', openWe: '00:00', closeWe: '23:59' };
  const D = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'], out = {};
  for (const rule of oh.split(';').map(s => s.trim())) {
    const m = rule.match(/^([A-Za-z,\-\s]+?)\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/); if (!m) continue;
    const days = new Set();
    m[1].split(',').forEach(part => { const [a, b] = part.trim().split('-'); const i = D.indexOf(a), j = b ? D.indexOf(b) : i; if (i < 0 || j < 0) return; for (let k = i; ; k = (k + 1) % 7) { days.add(k); if (k === j) break; } });
    const pad = s => s.padStart(5, '0');
    if ([0, 1, 2, 3, 4].some(d => days.has(d)) && !out.open) { out.open = pad(m[2]); out.close = pad(m[3]); }
    if ([5, 6].some(d => days.has(d)) && !out.openWe) { out.openWe = pad(m[2]); out.closeWe = pad(m[3]); }
  }
  return out;
}
function applyTags(g, t) {
  if (!t) return;
  Object.assign(g, Object.fromEntries(Object.entries(parseHours(t.opening_hours)).filter(([k]) => !g[k])));
  if (t.website && !g.website) g.website = t.website;
  if ((t.phone || t['contact:phone']) && !g.phone) g.phone = t.phone || t['contact:phone'];
}
async function gsPick(i) {
  const r = ui.gs.res[i]; if (!r) return;
  let g = S.gyms.find(x => x.osm && x.osm === r.osm);
  if (!g) {
    g = { id: uid(), name: r.name, address: [r.address, r.city].filter(Boolean).join(', '), lat: r.lat, lng: r.lng, osm: r.osm, fav: !S.gyms.length };
    applyTags(g, r.tags);
    S.gyms.push(g); save(); toast(`${r.name} ajoutée ✓`);
  }
  gsRefresh();
  if (ui.gs.ctx === 'sheet') { closeSheet(true); go({ type: 'gym', id: g.id }); }
  if (!r.tags && r.osm) {
    try {
      const type = { N: 'node', W: 'way', R: 'relation' }[r.osm[0]];
      const els = await overpass(`${type}(${r.osm.slice(1)});out center tags;`);
      if (els[0]) { applyTags(g, els[0].tags); save(); if (page() && page().type === 'gym') render(); }
    } catch (e) {}
  }
}
function openGymSearch() {
  ui.gs = { q: '', res: [], loading: false, msg: '', ctx: 'sheet', pos: ui.gs && ui.gs.pos };
  openSheet('Ajouter une salle', `<p class="small muted" style="margin-bottom:12px">Cherche parmi toutes les salles de France : tape le nom et la ville.</p>${gymSearchHTML()}`);
  setTimeout(() => { const i = $('#gsq'); if (i) i.focus(); }, 350);
}

/* ================= Workout views ================= */
const wkElapsed = w => ((w.pausedAt || Date.now()) - w.start - (w.pausedTotal || 0)) / 1000;
const pauseIc = paused => paused ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
function viewWorkout(w, mode) {
  const isActive = mode === 'active';
  let h = `<div class="wk-head">
    ${isActive ? `<button class="icon-btn" data-a="minimize" aria-label="Réduire">${ic('down')}</button><button class="btn sm wk-cancel" data-a="wkCancel">Annuler</button>` : `<button class="icon-btn" data-a="editCancel">${ic('left')}</button>`}
    <div class="grow center">${isActive ? `<button class="wk-clock-btn ${w.pausedAt ? 'paused' : ''}" data-a="wkPause" aria-label="${w.pausedAt ? 'Reprendre' : 'Pause'}"><span class="wk-clock" id="wkclock">${fmtClock(wkElapsed(w))}</span><span class="wk-pause-ic">${pauseIc(w.pausedAt)}</span></button>` : '<div class="wk-clock">Modification</div>'}</div>
    <button class="btn sm primary" data-a="${isActive ? 'wkFinish' : 'editSave'}">${isActive ? 'Terminer' : 'Enregistrer'}</button></div>`;
  if (isActive && w.pausedAt) h += `<div class="pause-card"><div class="pause-ic">${pauseIc(false)}</div><div class="grow"><b>Séance en pause</b><p class="tiny muted">Le chrono est arrêté depuis ${fmtClock((Date.now() - w.pausedAt) / 1000)}</p></div><button class="btn sm primary" data-a="wkPause">${pauseIc(true)} Reprendre</button></div>`;
  h += `<div style="margin-top:16px"><input class="wk-name" data-in="wkName" value="${esc(w.name)}" placeholder="Nom de la séance"/>`;
  h += `<div class="row" style="flex-wrap:wrap;gap:6px;margin-top:4px"><button class="tag ${w.gymId === 'home' ? 'home' : 'gym'}" data-a="pickLoc">${locLabel(w) || '📍 Choisir le lieu'} ▾</button>${isActive && S.routines.some(r => r.id === w.routineId) ? `<button class="tag" data-a="wkMode">${w.mode === 'street' ? '🤸 Street' : '🏋️ Avec poids'} ⇄</button>` : ''}<span class="tag" id="wkstats">${wkStatsLine(w)}</span></div>`;
  if (!isActive) h += `<div class="grid2" style="margin-top:12px"><label class="field"><span>Début</span><input type="datetime-local" data-in="wkStart" value="${toLocalInput(w.start)}"/></label><label class="field"><span>Durée (min)</span><input inputmode="numeric" data-in="wkDur" value="${Math.round(((w.end || w.start) - w.start) / 60000)}"/></label></div>`;
  h += `</div>`;
  if (isActive && !S.tips.wk) h += `<div class="card flat tipcard"><p><b>👋 Comment ça marche</b></p><ol><li>Écris le <b>poids</b> et le nombre de <b>reps</b> (les chiffres grisés sont pré-remplis : touche directement ✓ s'ils te vont).</li><li>Touche <b>✓</b> quand la série est finie : le chrono de repos démarre.</li><li>Le <b>💡</b> te dit quoi viser pour progresser. Touche <b>Terminer</b> à la fin.</li></ol><button class="btn sm primary" data-a="tipOk" data-k="wk">Compris</button></div>`;
  if (isActive && typeof musicSrc === 'function' && musicSrc()) h += `<div class="card np-wrap" data-music="mini">${typeof musicCardHTML === 'function' ? musicCardHTML(true) : ''}</div>`;
  if (!w.entries.length) h += `<div class="empty"><div class="big">🏋️</div>Ajoute ton premier exercice.</div>`;
  if (isActive) h += warmCard(w);
  h += w.entries.map(e => entryBlock(w, e)).join('');
  h += `<div style="margin-top:20px" class="stack"><button class="btn" data-a="wkAddEx">${ic('plus')} Ajouter un exercice</button>
    <textarea data-in="wkNote" placeholder="Notes de séance (ressenti, énergie, sommeil…)">${esc(w.note || '')}</textarea>
    ${isActive ? `<button class="btn ghost danger" data-a="wkCancel">Annuler la séance</button>` : ''}</div>`;
  return h;
}
function toLocalInput(t) { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
function wkStatsLine(w) { return `${plural(woSets(w), 'série')} · ${fmtN(woVolume(w), 0)} ${U()}`; }
function hintFor(w, e) {
  const x = ex(e.exId); if (x.kind === 't') return '';
  const last = (lastSets(e.exId, w.id) || []).filter(s => s.t !== 'W');
  if (!last.length) return '';
  const top = parseInt(String(e.target || '').split('-').pop()) || null;
  const maxW = Math.max(...last.map(s => num(s.w) || 0));
  const atMax = last.filter(s => (num(s.w) || 0) === maxW);
  const minR = Math.min(...atMax.map(s => num(s.r) || 0)), maxR = Math.max(...atMax.map(s => num(s.r) || 0));
  if (x.kind === 'r' && !maxW) return top && minR >= top ? 'Ajoute du lest ou une variante plus dure' : `Vise ${maxR + 1} reps`;
  const inc = (x.equip === 'Barre' || ['Quadriceps', 'Ischios', 'Fessiers'].includes(x.muscle)) ? 2.5 : x.equip === 'Haltères' ? 2 : 1;
  if (top && minR >= top) return `Monte à ${fmtN(maxW + inc)} ${U()} 🚀`;
  return `Bats ${fmtN(maxW)} ${U()} × ${maxR + 1}`;
}
const nextSet = w => { if (w !== S.active) return null; for (const e of w.entries) for (const s of e.sets) if (!s.done) return s; return null; };
function entryBlock(w, e) {
  const todo = nextSet(w);
  const x = ex(e.exId), prev = lastSets(e.exId, w.id) || [];
  const isT = x.kind === 't', isR = x.kind === 'r';
  const hint = hintFor(w, e);
  let h = `<div class="card ex" data-entry="${e.id}"><div class="ex-title"><button data-a="viewImg" data-id="${x.id}" aria-label="Voir le mouvement">${exThumb(x, 58)}</button><button class="grow" style="text-align:left;min-width:0" data-a="openEx" data-id="${x.id}"><h3>${esc(x.name)}</h3>
    <p class="tiny muted" style="margin-top:3px">${esc(x.muscle)}${e.target ? ' · ' + esc(fmtTarget(e.target, x.kind)) : ''} · repos ${fmtSec(e.rest ?? S.settings.rest)}</p>${hands(x) > 1 ? '<p class="tiny muted">Note le poids d\'un seul haltère</p>' : ''}${hint ? `<span class="hint">💡 ${esc(hint)}</span>` : ''}</button>
    <button class="icon-btn" style="width:36px;height:36px" data-a="exMenu" data-e="${e.id}">${ic('dots')}</button></div>`;
  if (e.note) h += `<div class="ex-note">${esc(e.note)}</div>`;
  h += `<table class="sets"><thead><tr><th style="width:38px">Série</th><th>Avant</th>${isT ? '' : `<th style="width:24%">${isR ? 'Lest' : U()}</th>`}<th style="width:${isT ? 30 : 20}%">${isT ? 'Sec.' : 'Reps'}</th><th style="width:44px"></th></tr></thead><tbody>`;
  let n = 0;
  e.sets.forEach((s, i) => {
    const label = s.t === 'W' ? 'É' : s.t === 'D' ? 'D' : s.t === 'F' ? 'F' : ++n;
    const p = prev[i];
    const tgt = e.target ? (isT ? String(e.target).split('-')[0] : String(e.target).split('-').pop()) : '';
    const phW = s.w === '' ? (p ? p.w : (e.sets[i - 1] && (e.sets[i - 1].w || e.sets[i - 1].phw)) || '') : '';
    const phR = s.r === '' ? (p ? p.r : (e.sets[i - 1] && (e.sets[i - 1].r || e.sets[i - 1].phr)) || tgt) : '';
    s.phw = phW; s.phr = phR;
    const prevTxt = p ? (isT ? fmtSec(num(p.r)) : `${p.w !== '' && p.w != null ? fmtN(num(p.w)) + (isR ? '+' : '×') : ''}${p.r}`) : '–';
    h += `<tr class="${s.done ? 'done' : s === todo ? 'next' : ''}">
      <td><button class="setn ${s.t || ''}" data-a="setMenu" data-e="${e.id}" data-i="${i}">${label}</button>${s.pr ? '<div class="tiny pr">PR</div>' : ''}</td>
      <td class="prev"><button data-a="prevFill" data-e="${e.id}" data-i="${i}">${prevTxt}</button></td>
      ${isT ? '' : `<td><input inputmode="decimal" data-in="set:${e.id}:${i}:w" value="${esc(s.w)}" placeholder="${esc(phW === '' ? '–' : phW)}"/></td>`}
      <td><input inputmode="numeric" data-in="set:${e.id}:${i}:r" value="${esc(s.r)}" placeholder="${esc(phR)}"/></td>
      <td><button class="check" data-a="check" data-e="${e.id}" data-i="${i}">${ic('check')}</button></td></tr>`;
  });
  h += `</tbody></table><button class="btn sm ghost" style="width:100%;margin-top:2px;color:var(--fg2)" data-a="addSet" data-e="${e.id}">+ Ajouter une série</button></div>`;
  return h;
}

/* Salle (avec poids) ou street (poids du corps) : même rotation, exercices différents */
const isStreet = () => S.settings.mode === 'street';
function streetItems(r) {
  if (r.street) return r.street; // version modifiée à la main
  const a = (S.program && S.program.answers) || {}, l = LEVELS.find(x => x.k === a.exp);
  return buildStreet(r.items, { goal: a.goal || 'muscle', lvl: l ? l.lvl : 1, pains: a.pains }, ex, exByName);
}
const ritems = (r, street = isStreet()) => street ? streetItems(r) : r.items;
const modeName = (r, street = isStreet()) => r.name + (street ? ' · Street' : '');
function editItems(r) { if (!ui.rstreet) return r.items; if (!r.street) r.street = streetItems(r); return r.street; }
function modeSeg(street, act, home) { return `<div class="seg mode-seg">${[[0, home ? '🏠 Maison' : '🏋️ Salle', 'avec poids'], [1, '🤸 Street', 'poids du corps']].map(([k, l, d]) => `<button class="${!!k === !!street ? 'on' : ''}" data-a="${act}" data-k="${k}">${l}<small>${d}</small></button>`).join('')}</div>`; }
function routineEst(r, items = r.items) { return Math.round((items.reduce((a, it) => a + workSeconds({ sets: +it.sets || 3, reps: it.reps, rest: it.rest === '' || it.rest == null ? S.settings.rest : +it.rest }, ex(it.exId).kind), 0) + 300) / 60); }
function viewRoutine(r) {
  const prog = r.programId && S.program && S.program.id === r.programId, items = ritems(r, ui.rstreet);
  let h = topbar('Séance', { backBtn: true, sub: prog ? 'Ton programme' : 'Ta séance perso', right: `<button class="btn sm primary" data-a="startRoutine" data-id="${r.id}" data-street="${ui.rstreet ? 1 : 0}">${ic('play')} Commencer</button>` });
  h += `<input data-in="rName" value="${esc(r.name)}" placeholder="Nom de la séance" style="font-size:22px;font-weight:800;font-family:var(--round)"/>`;
  h += `<div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap"><span class="tag">~${routineEst(r, items)} min</span>${ui.rstreet ? '' : `<button class="tag ${r.loc === 'home' ? 'home' : 'gym'}" data-a="routineLoc">Lieu : ${r.loc === 'home' ? 'maison' : 'salle'} ▾</button>`}${r.sub ? `<span class="tag">${esc(r.sub)}</span>` : ''}</div>`;
  h += modeSeg(ui.rstreet, 'setRMode', r.loc === 'home');
  h += `<h2>Exercices</h2>`;
  if (ui.rstreet) h += `<p class="small muted" style="margin:-6px 0 12px">${r.street ? 'Ta version street personnalisée. <button class="link small" data-a="streetReset">Revenir à l\'automatique</button>' : 'Version au poids du corps, adaptée à ton niveau. Tu peux la modifier.'}</p>`;
  if (!items.length) h += `<div class="card flat empty small">Aucun exercice pour l'instant.</div>`;
  h += items.map((it, i) => { const x = ex(it.exId); return `<div class="card flat" style="margin-bottom:10px;padding:14px">
    <div class="row">${exThumb(x, 48)}<button class="grow" style="text-align:left;min-width:0" data-a="openEx" data-id="${x.id}"><h3 class="ell" style="font-size:16px">${esc(x.name)}</h3><p class="tiny muted">${esc(x.muscle)} · ${esc(x.equip)}</p></button>
      <button class="icon-btn" style="width:34px;height:34px" data-a="riMenu" data-i="${i}">${ic('dots')}</button></div>
    <div class="grid3" style="margin-top:10px">
      <label class="field"><span>Séries</span><input inputmode="numeric" data-in="ri:${i}:sets" value="${it.sets}"/></label>
      <label class="field"><span>${x.kind === 't' ? 'Secondes' : 'Reps'}</span><input data-in="ri:${i}:reps" value="${esc(it.reps || '')}" placeholder="8-12"/></label>
      <label class="field"><span>Repos (s)</span><input inputmode="numeric" data-in="ri:${i}:rest" value="${it.rest ?? ''}" placeholder="${S.settings.rest}"/></label>
    </div></div>`; }).join('');
  h += `<div class="stack" style="margin-top:14px"><button class="btn" data-a="riAdd">${ic('plus')} Ajouter des exercices</button>
    <button class="btn" data-a="dupRoutine" data-id="${r.id}">Dupliquer</button>
    ${prog ? '' : `<button class="btn ghost danger" data-a="delRoutine" data-id="${r.id}">Supprimer la séance</button>`}</div>`;
  return h;
}

/* ================= Stats ================= */
function viewStats() {
  let h = topbar('Historique', { sub: `${plural(S.workouts.length, 'séance')} au total` });
  h += `<div class="seg" style="margin-bottom:18px">${[['hist', 'Séances'], ['prog', 'Progrès'], ['body', 'Mon corps']].map(([k, l]) => `<button class="${ui.statsTab === k ? 'on' : ''}" data-a="statsTab" data-k="${k}">${l}</button>`).join('')}</div>`;
  if (ui.statsTab === 'hist') return h + viewHistoryInner();
  if (ui.statsTab === 'body') return h + viewBodyInner();
  const all = S.workouts;
  const vol = all.reduce((a, w) => a + woVolume(w), 0), time = all.reduce((a, w) => a + ((w.end || w.start) - w.start), 0);
  h += `<div class="grid3"><div class="stat"><b>${all.length}</b><span>Séances</span></div><div class="stat"><b>${fmtN(vol / 1000, 1)}<span style="font-size:14px"> t</span></b><span>Total soulevé</span></div><div class="stat"><b>${Math.round(time / 36e5)}<span style="font-size:14px"> h</span></b><span>Entraînement</span></div></div>`;
  const wk = startOfWeek(Date.now()), vals = [], freq = [];
  for (let i = 9; i >= 0; i--) { const a = wk - i * 7 * DAY, b = a + 7 * DAY; const ws = all.filter(w => w.start >= a && w.start < b); const lbl = fmtDate(a, { day: 'numeric', month: 'numeric' }); vals.push({ label: lbl, y: ws.reduce((s, w) => s + woVolume(w), 0) / 1000, showV: true }); freq.push({ label: lbl, y: ws.length, showV: true }); }
  h += `<h2>Poids soulevé par semaine (tonnes)</h2><div class="card">${barChart(vals, { fmt: v => fmtN(v, 1) })}</div>`;
  h += `<h2>Séances par semaine</h2><div class="card">${barChart(freq, { h: 110 })}</div>`;
  const since = Date.now() - 30 * DAY, mus = {};
  for (const w of all) if (w.start >= since) for (const e of w.entries) { const m = ex(e.exId).muscle; if (m) mus[m] = (mus[m] || 0) + workSets(e).length; }
  const ms = Object.entries(mus).sort((a, b) => b[1] - a[1]), mmax = Math.max(1, ...ms.map(m => m[1]));
  h += `<h2>Séries par muscle · 30 j</h2><div class="card bars-h">${ms.length ? ms.map(([m, v]) => `<div class="b"><span>${esc(m)}</span><div class="track"><div class="fill" style="width:${v / mmax * 100}%"></div></div><span class="v">${v}</span></div>`).join('') : '<p class="small muted center">Pas de données sur 30 jours.</p>'}</div>`;
  const byGym = {}; for (const w of all) if (w.gymId) byGym[w.gymId] = (byGym[w.gymId] || 0) + 1;
  const gs = Object.entries(byGym).sort((a, b) => b[1] - a[1]);
  if (gs.length) h += `<h2>Par lieu</h2><div class="list">${gs.map(([id, n]) => `<div class="item"><span class="grow">${esc(id === 'home' ? '🏠 Maison' : id === 'out' ? '🌳 Extérieur' : '📍 ' + (gymById(id) ? gymById(id).name : 'Salle supprimée'))}</span><b class="num">${n}</b></div>`).join('')}</div>`;
  const recs = Object.keys(exUsage()).map(id => ({ id, r: exRecords(id) })).filter(x => x.r.n && ex(x.id).kind !== 't').sort((a, b) => b.r.n - a.r.n).slice(0, 8);
  h += `<div class="sec-head"><h2>Exercices principaux</h2><button class="link" data-a="pickStatEx">Tous ›</button></div>`;
  h += recs.length ? `<div class="list">${recs.map(({ id, r }) => `<button class="item chev" data-a="openEx" data-id="${id}"><div class="grow"><h3 class="ell" style="font-size:15px">${esc(ex(id).name)}</h3><p class="tiny dim">${plural(r.n, 'séance')}</p></div><div style="text-align:right"><div class="num" style="font-weight:700">${fmtN(r.best1, 1)} ${U()}</div><div class="tiny dim">1RM est.</div></div></button>`).join('')}</div>` : `<div class="card flat empty small">Termine des séances pour voir tes records.</div>`;
  return h;
}
function viewHistoryInner() {
  const list = sortedWorkouts();
  const wk0 = startOfWeek(Date.now()) - 15 * 7 * DAY, days = {}, today = startOfDay(Date.now());
  for (const w of S.workouts) days[startOfDay(w.start)] = 1;
  let cells = '';
  for (let i = 0; i < 16 * 7; i++) { const d = startOfDay(wk0 + i * DAY + DAY / 2); cells += `<i class="${days[d] ? 'l2' : ''} ${d === today ? 'today' : ''}" style="${d > today ? 'opacity:.25' : ''}"></i>`; }
  let h = `<div class="card"><div class="row between small muted" style="margin-bottom:12px"><span>16 dernières semaines</span><span>${plural(S.workouts.filter(w => w.start >= wk0).length, 'séance')}</span></div><div class="hm16">${cells}</div></div>`;
  if (!list.length) return h + `<div class="empty"><div class="big">📅</div>Tes séances terminées apparaîtront ici.</div>`;
  return h + `<div style="margin-top:14px"><input data-in="histFilter" placeholder="Rechercher (séance, exercice, salle)…" value="${esc(ui.histFilter)}"/></div><div id="histList">${historyList(list)}</div>`;
}
function historyList(list) {
  const q = deaccent(ui.histFilter.trim());
  if (q) list = list.filter(w => deaccent(w.name).includes(q) || deaccent(locLabel(w)).includes(q) || w.entries.some(e => deaccent(ex(e.exId).name).includes(q)));
  let h = '', month = '';
  for (const w of list) {
    const m = fmtDate(w.start, { month: 'long', year: 'numeric' });
    if (m !== month) { if (month) h += '</div>'; h += `<h2 style="text-transform:capitalize">${m}</h2><div class="list">`; month = m; }
    const prs = w.entries.reduce((a, e) => a + e.sets.filter(s => s.pr).length, 0);
    h += `<button class="item" data-a="openWorkout" data-id="${w.id}"><div style="width:44px;text-align:center;flex:none"><div class="tiny dim" style="text-transform:uppercase;font-weight:700">${fmtDate(w.start, { weekday: 'short' }).replace('.', '')}</div><div style="font-family:var(--round);font-weight:800;font-size:22px">${new Date(w.start).getDate()}</div></div><div class="grow">
      <h3 class="ell" style="font-size:16px">${esc(w.name)}</h3>
      <p class="tiny muted ell" style="margin-top:3px">${w.entries.map(e => esc(ex(e.exId).name)).join(' · ')}</p>
      <p class="tiny dim" style="margin-top:4px">${fmtDur((w.end || w.start) - w.start)} · ${plural(woSets(w), 'série')} · ${fmtN(woVolume(w), 0)} ${U()}${locLabel(w) ? ' · ' + esc(locLabel(w)) : ''}${prs ? ` · <span class="pr">${prs} PR</span>` : ''}</p>
    </div></button>`;
  }
  return h + (month ? '</div>' : '<div class="empty small">Aucun résultat.</div>');
}
const MEASURES = [['taille', 'Tour de taille'], ['poitrine', 'Poitrine'], ['bras', 'Bras'], ['cuisse', 'Cuisse'], ['hanches', 'Hanches'], ['mollet', 'Mollet'], ['mg', '% masse grasse']];
function viewBodyInner() {
  const bw = [...S.body].sort((a, b) => a.date - b.date);
  const range = ui.bwRange, pts = bw.filter(b => !range || b.date >= Date.now() - range * DAY);
  const first = pts[0], last = bw[bw.length - 1], ht = num(S.profile.height);
  let h = `<div class="grid3"><div class="stat"><b>${last ? fmtN(last.w, 1) : '–'}</b><span>Poids (${U()})</span></div>
    <div class="stat"><b>${first && last && pts.length > 1 ? (last.w - first.w >= 0 ? '+' : '') + fmtN(last.w - first.w, 1) : '–'}</b><span>Évolution</span></div>
    <div class="stat"><b>${last && ht ? fmtN(last.w / ((ht / 100) ** 2), 1) : '–'}</b><span>IMC</span></div></div>`;
  h += `<div class="seg" style="margin:14px 0 10px">${[[30, '1 mois'], [90, '3 mois'], [365, '1 an'], [0, 'Tout']].map(([k, v]) => `<button class="${range === k ? 'on' : ''}" data-a="bwRange" data-k="${k}">${v}</button>`).join('')}</div>`;
  h += `<div class="card">${lineChart(pts.map(b => ({ x: b.date, y: b.w })), { fmt: v => fmtN(v, 1) })}</div>`;
  h += `<div class="row" style="margin-top:12px"><input id="bwIn" inputmode="decimal" placeholder="Poids (${U()})" value="${last ? fmtN(last.w, 1) : ''}"/><input id="bwDate" type="date" value="${toLocalInput(Date.now()).slice(0, 10)}"/><button class="btn primary" style="width:auto" data-a="bwAdd">${ic('plus')}</button></div>`;
  const ms = [...S.measures].sort((a, b) => a.date - b.date);
  h += `<div class="sec-head"><h2>Mensurations</h2><button class="link" data-a="addMeasure">+ Ajouter</button></div>`;
  h += `<div class="chips">${MEASURES.map(([k, l]) => `<button class="chip ${ui.measure === k ? 'on' : ''}" data-a="measureSel" data-k="${k}">${l}</button>`).join('')}</div>`;
  const mp = ms.filter(m => !isNaN(num(m.vals[ui.measure]))).map(m => ({ x: m.date, y: num(m.vals[ui.measure]) }));
  h += `<div class="card" style="margin-top:8px">${mp.length ? `<div class="row between" style="margin-bottom:8px"><b class="display" style="font-size:24px">${fmtN(mp[mp.length - 1].y, 1)} ${ui.measure === 'mg' ? '%' : 'cm'}</b>${mp.length > 1 ? `<span class="small muted">${mp[mp.length - 1].y - mp[0].y >= 0 ? '+' : ''}${fmtN(mp[mp.length - 1].y - mp[0].y, 1)} depuis le début</span>` : ''}</div>` : ''}${lineChart(mp, { h: 140, fmt: v => fmtN(v, 0) })}</div>`;
  h += `<h2>Pesées</h2>`;
  h += bw.length ? `<div class="list">${[...bw].reverse().slice(0, 30).map(b => `<div class="item"><span class="grow">${fmtDate(b.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span><b class="num">${fmtN(b.w, 1)} ${U()}</b><button class="del" data-a="bwDel" data-id="${b.id}">Suppr.</button></div>`).join('')}</div>` : `<div class="card flat empty small">Aucune pesée.</div>`;
  return h;
}

function viewWorkoutDetail(w) {
  let h = topbar(w.name, { backBtn: true, sub: fmtDate(w.start, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + fmtTime(w.start), right: `<button class="icon-btn" data-a="woMenu" data-id="${w.id}">${ic('dots')}</button>` });
  h += `<div class="grid3"><div class="stat"><b>${fmtDur((w.end || w.start) - w.start)}</b><span>Durée</span></div><div class="stat"><b>${woSets(w)}</b><span>Séries</span></div><div class="stat"><b>${fmtN(woVolume(w), 0)}</b><span>Soulevé (${U()})</span></div></div>`;
  if (locLabel(w)) h += `<p class="small muted" style="margin-top:12px">${esc(locLabel(w))}</p>`;
  if (w.note) h += `<div class="card flat small muted" style="margin-top:10px;white-space:pre-wrap">${esc(w.note)}</div>`;
  for (const e of w.entries) {
    const x = ex(e.exId); let n = 0;
    h += `<button class="row" style="margin:24px 0 10px;width:100%" data-a="openEx" data-id="${x.id}"><h3 class="grow" style="text-align:left">${esc(x.name)}</h3><span class="dim">›</span></button><div class="list">`;
    h += doneSets(e).map(s => {
      const lbl = s.t === 'W' ? 'É' : s.t === 'D' ? 'D' : s.t === 'F' ? 'F' : ++n;
      const val = x.kind === 't' ? fmtSec(num(s.r)) : `${s.w !== '' ? fmtN(num(s.w)) + ' ' + U() + ' × ' : ''}${s.r}`;
      return `<div class="item"><span class="setn ${s.t || ''}" style="display:inline-flex;align-items:center;justify-content:center">${lbl}</span><span class="grow num" style="font-weight:600">${val}</span>${x.kind !== 't' && num(s.w) ? `<span class="small dim num">1RM ${fmtN(e1rm(num(s.w), num(s.r)), 1)}</span>` : ''}${s.pr ? '<span class="pr small">PR</span>' : ''}</div>`;
    }).join('') || '<div class="item small muted">Aucune série validée</div>';
    h += `</div>${e.note ? `<p class="small muted" style="margin-top:6px">${esc(e.note)}</p>` : ''}`;
  }
  h += `<div class="stack" style="margin-top:24px"><button class="btn primary" data-a="repeatWorkout" data-id="${w.id}">Refaire cette séance</button><button class="btn" data-a="shareWorkout" data-id="${w.id}">${ic('share')} Partager</button></div>`;
  return h;
}

function viewExercise(x) {
  const hist = exHistory(x.id), rec = exRecords(x.id), isT = x.kind === 't';
  let h = topbar(x.name, { backBtn: true, sub: `${x.muscle} · ${x.equip}`, right: `<button class="icon-btn" data-a="editExercise" data-id="${x.id}">${ic('edit')}</button>` });
  const anim = exAnim(x, 'big');
  if (anim) h += `<div class="card ex-hero">${anim}<div class="ex-hero-cap"><span class="tag">${MUSCLE_EMOJI[x.muscle] || ''} ${esc(x.muscle)}</span><span class="tag">${esc(x.equip)}</span><span class="tiny dim" style="margin-left:auto">Départ ⇄ arrivée</span></div></div>`;
  if (isT) {
    h += `<div class="grid2"><div class="stat"><b>${fmtSec(rec.maxR)}</b><span>Meilleure durée</span></div><div class="stat"><b>${rec.n}</b><span>Séances</span></div></div>`;
    h += `<h2>Progression</h2><div class="card">${lineChart(hist.map(s => ({ x: s.date, y: s.maxR })), { fmt: v => fmtN(v, 0) + 's' })}</div>`;
  } else {
    h += `<div class="grid2"><div class="stat"><b>${fmtN(rec.best1, 1)}</b><span>Max estimé (${U()})</span></div><div class="stat"><b>${fmtN(rec.maxW, 2)}</b><span>Charge max (${U()})</span></div>
      <div class="stat"><b>${rec.maxR || '–'}</b><span>Reps max</span></div><div class="stat"><b>${fmtN(rec.bestVol, 0)}</b><span>Meilleur volume</span></div></div>`;
    const metrics = { best1: 'Max estimé', maxW: 'Charge max', vol: 'Volume' };
    h += `<h2>Progression</h2><div class="seg" style="margin-bottom:10px">${Object.entries(metrics).map(([k, v]) => `<button class="${ui.statMetric === k ? 'on' : ''}" data-a="statMetric" data-k="${k}">${v}</button>`).join('')}</div>
      <div class="card">${lineChart(hist.map(s => ({ x: s.date, y: s[ui.statMetric] })), { fmt: v => fmtN(v, 0) })}</div>`;
    if (rec.n) {
      const best = {};
      for (const s of hist) for (const st of s.sets) { if (st.t === 'W') continue; const r = num(st.r), w = num(st.w) || 0; if (r >= 1 && r <= 12 && (!best[r] || w > best[r])) best[r] = w; }
      const reps = Object.keys(best).map(Number).sort((a, b) => a - b);
      if (reps.length) h += `<h2>Meilleures charges par reps</h2><div class="list">${reps.map(r => `<div class="item"><span class="grow">${plural(r, 'rep')}</span><b class="num">${fmtN(best[r])} ${U()}</b></div>`).join('')}</div>`;
      const rm = rec.best1;
      if (rm) h += `<h2>Charges estimées</h2><div class="card"><div class="grid3 small">${[1, 3, 5, 8, 10, 12].map(r => `<div><span class="muted">${r} RM</span><div class="num display" style="font-weight:800;font-size:18px">${fmtN(r === 1 ? rm : rm / (1 + r / 30), 1)}</div></div>`).join('')}</div></div>`;
    }
  }
  h += `<h2>Historique</h2>`;
  h += hist.length ? `<div class="list">${[...hist].reverse().map(s => `<button class="item" data-a="openWorkout" data-id="${s.wid}"><div class="grow"><p class="tiny muted">${fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
    <p class="num" style="margin-top:3px;font-weight:600">${s.sets.map(st => isT ? fmtSec(num(st.r)) : (st.w !== '' ? fmtN(num(st.w)) + '×' : '') + st.r).join('  ·  ')}</p></div>${!isT ? `<span class="small dim num">${fmtN(s.best1, 1)}</span>` : ''}</button>`).join('')}</div>` : `<div class="card flat empty small">Jamais réalisé.</div>`;
  return h;
}

/* ================= More ================= */
function viewMore() {
  const p = S.profile, m = macros();
  let h = topbar('Profil');
  h += `<button class="card row" style="width:100%;text-align:left;gap:14px" data-a="go" data-p="profile"><span class="avatar" style="width:54px;height:54px;font-size:22px">${p.name ? esc(p.name[0].toUpperCase()) : ic('user')}</span>
    <div class="grow"><h3>${esc(p.name || 'Mon profil')}</h3><p class="small muted">${p.goal ? GOALS[p.goal].em + ' ' + GOALS[p.goal].label : 'Renseigne ton profil'}${m ? ' · ' + fmtN(m.kcal, 0) + ' kcal/j' : ''}</p></div><span class="chev"></span></button>`;
  h += `<div style="margin-top:12px">${rankWidget()}</div><div style="margin-top:12px">${potesWidget()}</div>`;
  h += `<h2>Salles de sport</h2><div class="list">${S.gyms.map(g => { const st = gymStatus(g); return `<button class="item chev" data-a="openGym" data-id="${g.id}"><span class="ico v">${ic('pin')}</span><div class="grow"><p class="ell" style="font-weight:600">${esc(g.name)}${g.fav ? ' ⭐' : ''}</p><p class="tiny ${st ? '' : 'muted'}" style="${st ? `color:${st.open ? 'var(--green)' : 'var(--red)'}` : ''}">${st ? st.txt : esc(g.address || 'Pas d\'horaires')}</p></div></button>`; }).join('')}
    <button class="item" data-a="newGym"><span class="ico">${ic('plus')}</span><span class="grow">Ajouter une salle</span></button>
    <button class="item" data-a="findGym"><span class="ico b">${ic('map')}</span><span class="grow">Trouver une salle près de moi</span></button></div>`;
  const tools = [['interval', 'timer', 'r', 'Chrono HIIT', 'Tabata, EMOM, intervalles'], ['macros', 'food', 'y', 'Calories & macros', 'Selon ton objectif'], ['calc1rm', 'calc', 'b', 'Calcul 1RM', 'Et pourcentages'], ['plates', 'dumbbell', 'g', 'Disques', 'Quoi mettre sur la barre'], ['bag', 'bag', 'v', 'Sac de sport', 'Check-list'], ['timer', 'timer', 'gr', 'Chrono repos', 'Minuteur rapide']];
  h += `<h2>Outils</h2><div class="tools">${tools.map(([pg, i, c, l, d]) => `<button class="tool" data-a="go" data-p="${pg}"><span class="ico ${c}">${ic(i)}</span><div><b>${l}</b><small>${d}</small></div></button>`).join('')}</div>`;
  h += `<h2>Appli</h2><div class="list">
    <button class="item chev" data-a="go" data-p="library"><span class="ico">${ic('book')}</span><span class="grow">Bibliothèque d'exercices</span><span class="small dim">${S.exercises.length}</span></button>
    <button class="item chev" data-a="editWidgets"><span class="ico">${ic('grid')}</span><span class="grow">Widgets de l'accueil</span></button>
    <button class="item chev" data-a="go" data-p="music"><span class="ico gr">${ic('music')}</span><span class="grow">Musique</span><span class="small dim">${SRC_NAME[musicSrc()] || ''}</span></button>
    ${NATIVE ? `<button class="item chev" data-a="widgetHelp"><span class="ico v">${ic('home')}</span><span class="grow">Widgets de l'iPhone</span></button>` : ''}
    <button class="item chev" data-a="go" data-p="settings"><span class="ico">${ic('gear')}</span><span class="grow">Réglages</span></button>
    <button class="item chev" data-a="go" data-p="data"><span class="ico">${ic('data')}</span><span class="grow">Sauvegarde & données</span></button></div>
    <p class="tiny dim center" style="margin-top:24px">${S.potes ? 'Tes séances restent sur cet iPhone. Seul ton profil de classement est partagé avec ton groupe.' : 'Tes données restent sur cet iPhone.'}</p>`;
  return h;
}
function viewProfile() {
  const p = S.profile, m = macros();
  let h = topbar('Profil', { backBtn: true });
  h += `<div class="stack"><label class="field"><span>Prénom</span><input data-in="profile:name" value="${esc(p.name || '')}" placeholder="Ton prénom"/></label>
    <div class="seg">${[['m', 'Homme'], ['f', 'Femme']].map(([k, l]) => `<button class="${p.sex === k ? 'on' : ''}" data-a="profileSet" data-k="sex" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="grid2"><label class="field"><span>Âge</span><input inputmode="numeric" data-in="profile:age" value="${esc(p.age || '')}"/></label><label class="field"><span>Taille (cm)</span><input inputmode="numeric" data-in="profile:height" value="${esc(p.height || '')}"/></label></div>
    <label class="field"><span>Objectif</span><select data-in="profile:goal">${Object.entries(GOALS).map(([k, g]) => `<option value="${k}" ${p.goal === k ? 'selected' : ''}>${g.em} ${g.label}</option>`).join('')}</select></label></div>`;
  h += `<p class="small muted" style="margin-top:12px">Poids actuel : <b>${lastWeight() ? fmtN(lastWeight(), 1) + ' ' + U() : '–'}</b> · <button class="link small" data-a="openBody">Mettre à jour</button></p>`;
  if (m) h += `<div class="card" style="margin-top:16px"><p class="eyebrow">Besoins estimés</p><div class="grid2" style="margin-top:10px"><div><span class="small muted">Métabolisme de base</span><div class="display" style="font-weight:800;font-size:20px">${fmtN(m.bmr, 0)} kcal</div></div><div><span class="small muted">Dépense totale</span><div class="display" style="font-weight:800;font-size:20px">${fmtN(m.tdee, 0)} kcal</div></div></div></div>`;
  h += `<div class="stack" style="margin-top:16px"><button class="btn" data-a="redoOnb">${ic('sparkle')} Refaire le questionnaire complet</button></div>`;
  return h;
}
function viewSettings() {
  let h = topbar('Réglages', { backBtn: true });
  h += `<div class="card stack">
    <label class="field"><span>Unité</span><div class="seg">${['kg', 'lb'].map(u => `<button class="${U() === u ? 'on' : ''}" data-a="set" data-k="unit" data-v="${u}">${u}</button>`).join('')}</div></label>
    <label class="field"><span>Thème</span><div class="seg">${[['dark', 'Sombre'], ['light', 'Clair'], ['auto', 'Auto']].map(([k, v]) => `<button class="${S.settings.theme === k ? 'on' : ''}" data-a="set" data-k="theme" data-v="${k}">${v}</button>`).join('')}</div></label>
    <div class="grid2"><label class="field"><span>Repos par défaut (s)</span><input inputmode="numeric" data-in="setting:rest" value="${S.settings.rest}"/></label>
    <label class="field"><span>Objectif séances/sem.</span><input inputmode="numeric" data-in="setting:weekGoal" value="${S.settings.weekGoal}"/></label></div>
    <div class="grid2"><label class="field"><span>Barre (${U()})</span><input inputmode="decimal" data-in="setting:bar" value="${S.settings.bar}"/></label>
    <label class="field"><span>Verres d'eau / jour</span><input inputmode="numeric" data-in="setting:waterGoal" value="${S.settings.waterGoal}"/></label></div></div>`;
  h += `<div class="list" style="margin-top:14px">${[['autoRest', 'Lancer le repos après chaque série'], ['sound', 'Son à la fin du repos'], ['warm', 'Échauffement au début (salle)'], ['wake', "Garder l'écran allumé en séance"], ['autoGym', 'Détecter ma salle automatiquement'], ...(NATIVE ? [['island', 'Séance dans la Dynamic Island']] : [])].map(([k, l]) => `<button class="item" data-a="toggle" data-k="${k}"><span class="grow">${l}</span>${toggleHTML(S.settings[k])}</button>${k === 'sound' && S.settings.sound ? `<button class="item" data-a="testSound"><span class="grow">Écouter la sonnerie</span><span class="muted">▶</span></button>` : ''}`).join('')}</div>`;
  h += `<p class="tiny dim" style="margin:10px 4px">${NATIVE ? 'La sonnerie passe dans tes écouteurs s\'ils sont branchés, sinon par le haut-parleur, même en silencieux. Son volume suit celui de ta musique. ' : ''}La détection de salle utilise ta position (avec ton accord) au démarrage d'une séance, pour la comparer aux salles enregistrées. Rien n'est envoyé nulle part.</p>`;
  if (window.majRow) h += majCard() + majRow();
  return h;
}
function viewData() {
  return topbar('Données', { backBtn: true }) + `<div class="list"><button class="item chev" data-a="export"><span class="ico b">${ic('share')}</span><span class="grow">Exporter une sauvegarde</span></button>
    <button class="item chev" data-a="import"><span class="ico gr">${ic('data')}</span><span class="grow">Importer une sauvegarde</span></button>
    <button class="item chev" data-a="exportCsv"><span class="ico">${ic('stats')}</span><span class="grow">Exporter en CSV (Excel)</span></button></div>
    ${impRow()}
    <div class="list" style="margin-top:14px"><button class="item" data-a="reset"><span class="grow" style="color:var(--red)">Tout effacer</span></button></div>
    <p class="tiny dim center" style="margin-top:20px">Tout est stocké sur ton téléphone. Exporte une sauvegarde de temps en temps (dans Fichiers ou iCloud).</p>`;
}
function viewGym(g) {
  const ws = S.workouts.filter(w => w.gymId === g.id).sort((a, b) => b.start - a.start);
  const st = gymStatus(g);
  let h = topbar(g.name || 'Salle', { backBtn: true, sub: 'Salle de sport', right: `<button class="icon-btn" data-a="gymFav" data-id="${g.id}" style="${g.fav ? 'color:var(--yellow)' : ''}">${g.fav ? '★' : '☆'}</button>` });
  if (st) h += `<p class="small" style="margin:-10px 0 14px;color:${st.open ? 'var(--green)' : 'var(--red)'};font-weight:600">● ${st.txt}</p>`;
  h += `<div class="grid3"><div class="stat"><b>${ws.length}</b><span>Séances</span></div><div class="stat"><b style="font-size:18px">${ws[0] ? relDay(ws[0].start).replace('il y a ', '') : '–'}</b><span>Dernière</span></div><div class="stat"><b>${Math.round(ws.reduce((a, w) => a + ((w.end || w.start) - w.start), 0) / 36e5)} h</b><span>Passées ici</span></div></div>`;
  h += `<div class="grid2" style="margin-top:12px"><button class="btn" data-a="gymMaps" data-id="${g.id}">${ic('map')} Itinéraire</button><button class="btn" data-a="gymLocate" data-id="${g.id}">${ic('pin')} ${g.lat ? 'Position ✓' : 'Ma position'}</button></div>`;
  if (g.website || g.phone) h += `<div class="grid2" style="margin-top:10px">${g.website ? `<a class="btn" href="${esc(/^https?:/.test(g.website) ? g.website : 'https://' + g.website)}" target="_blank" rel="noopener" style="text-decoration:none">🌐 Site web</a>` : ''}${g.phone ? `<a class="btn" href="tel:${esc(g.phone.replace(/\s/g, ''))}" style="text-decoration:none">📞 Appeler</a>` : ''}</div>`;
  if (!g.lat) h += `<p class="tiny dim" style="margin:8px 4px 0">« Ma position » : appuie dessus quand tu es à la salle, l'appli la reconnaîtra automatiquement à tes prochaines séances.</p>`;
  else h += `<p class="tiny dim" style="margin:8px 4px 0">📍 L'appli reconnaîtra cette salle automatiquement quand tu démarres une séance sur place.</p>`;
  h += `<h2>Infos</h2><div class="card stack">
    <label class="field"><span>Nom</span><input data-in="gym:${g.id}:name" value="${esc(g.name || '')}" placeholder="Nom de la salle"/></label>
    <label class="field"><span>Adresse</span><input data-in="gym:${g.id}:address" value="${esc(g.address || '')}" placeholder="Adresse"/></label>
    <div class="grid2"><label class="field"><span>Ouverture (sem.)</span><input type="time" data-in="gym:${g.id}:open" value="${esc(g.open || '')}"/></label><label class="field"><span>Fermeture (sem.)</span><input type="time" data-in="gym:${g.id}:close" value="${esc(g.close || '')}"/></label></div>
    <div class="grid2"><label class="field"><span>Ouverture (w-e)</span><input type="time" data-in="gym:${g.id}:openWe" value="${esc(g.openWe || '')}"/></label><label class="field"><span>Fermeture (w-e)</span><input type="time" data-in="gym:${g.id}:closeWe" value="${esc(g.closeWe || '')}"/></label></div>
    <div class="grid2"><label class="field"><span>Code casier / badge</span><input data-in="gym:${g.id}:code" value="${esc(g.code || '')}" placeholder="1234"/></label><label class="field"><span>Abonnement (€/mois)</span><input inputmode="decimal" data-in="gym:${g.id}:price" value="${esc(g.price || '')}"/></label></div>
    <label class="field"><span>Notes (machines, affluence, parking…)</span><textarea data-in="gym:${g.id}:notes">${esc(g.notes || '')}</textarea></label></div>`;
  const price = num(g.price), month = ws.filter(w => w.start >= Date.now() - 30 * DAY).length;
  if (price && month) h += `<div class="card flat" style="margin-top:12px"><p class="small muted">Coût par séance (30 derniers jours)</p><b class="display" style="font-size:24px">${fmtN(price / month, 2)} €</b></div>`;
  if (ws.length) h += `<h2>Séances ici</h2><div class="list">${ws.slice(0, 8).map(w => `<button class="item chev" data-a="openWorkout" data-id="${w.id}"><span class="grow">${esc(w.name)}</span><span class="small dim">${relDay(w.start)}</span></button>`).join('')}</div>`;
  h += `<button class="btn ghost danger" style="margin-top:16px" data-a="delGym" data-id="${g.id}">Supprimer la salle</button>`;
  return h;
}
function viewLibrary(asTab) {
  let h = topbar('Exercices', { backBtn: !asTab, sub: asTab ? `${S.exercises.length} exercices` : '', right: `<button class="icon-btn" data-a="newExercise">${ic('plus')}</button>` });
  h += `<input data-in="exSearch" placeholder="Rechercher…" value="${esc(ui.exSearch)}"/>`;
  h += `<div class="chips" style="margin-top:10px">${['Tous', ...MUSCLES].map(m => `<button class="chip ${ui.exFilter === m ? 'on' : ''}" data-a="exFilter" data-k="${m}">${m}</button>`).join('')}</div>`;
  return h + `<div id="libList" style="margin-top:10px">${libList()}</div>`;
}
function libList() {
  const q = deaccent(ui.exSearch.trim());
  const list = S.exercises.filter(e => (ui.exFilter === 'Tous' || e.muscle === ui.exFilter) && (!q || deaccent(e.name).includes(q))).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return list.length ? `<div class="list">${list.map(e => `<button class="item chev" data-a="openEx" data-id="${e.id}">${exThumb(e, 56)}<div class="grow"><p class="ell" style="font-weight:600">${esc(e.name)}</p><p class="tiny dim">${esc(e.muscle)} · ${esc(e.equip)}</p></div></button>`).join('')}</div>` : `<div class="empty small">Aucun exercice.</div>`;
}
function viewCalc1rm() {
  return topbar('Calcul 1RM', { backBtn: true }) + `<div class="grid2"><label class="field"><span>Charge (${U()})</span><input id="c1w" inputmode="decimal" data-in="calc1" placeholder="100"/></label><label class="field"><span>Répétitions</span><input id="c1r" inputmode="numeric" data-in="calc1" placeholder="5"/></label></div><div id="c1out" style="margin-top:14px"></div>`;
}
function calc1Out() {
  const w = num($('#c1w').value), r = num($('#c1r').value);
  if (!w || !r) { $('#c1out').innerHTML = '<p class="small muted center">Entre une charge et un nombre de reps.</p>'; return; }
  const epley = e1rm(w, r), brz = r < 37 ? w * 36 / (37 - r) : epley, rm = (epley + brz) / 2;
  $('#c1out').innerHTML = `<div class="hero center"><p class="eyebrow">1RM estimé</p><b class="display" style="font-size:52px;letter-spacing:-.04em;display:block">${fmtN(rm, 1)}<span style="font-size:20px"> ${U()}</span></b><p class="meta">Epley ${fmtN(epley, 1)} · Brzycki ${fmtN(brz, 1)}</p></div>
  <h2>Pourcentages</h2><div class="list">${[100, 95, 90, 85, 80, 75, 70, 65, 60, 50].map(p => `<div class="item"><span class="grow muted">${p} %</span><span class="small dim" style="width:70px">~${p === 100 ? 1 : Math.max(1, Math.round(30 * (100 / p - 1)))} reps</span><b class="num" style="width:70px;text-align:right">${fmtN(rm * p / 100, 1)}</b></div>`).join('')}</div>`;
}
function viewPlates() {
  return topbar('Disques', { backBtn: true }) + `<div class="grid2"><label class="field"><span>Charge totale (${U()})</span><input id="plW" inputmode="decimal" data-in="plates" placeholder="100"/></label><label class="field"><span>Barre (${U()})</span><input id="plB" inputmode="decimal" data-in="plates" value="${S.settings.bar}"/></label></div>
    <label class="field" style="margin-top:10px"><span>Disques disponibles</span><input id="plA" data-in="plates" value="${S.settings.plates.join(' ')}"/></label><div id="plOut" style="margin-top:14px"></div>`;
}
function platesOut() {
  const total = num($('#plW').value), bar = num($('#plB').value) || 0;
  const avail = $('#plA').value.split(/[\s;]+/).map(num).filter(x => x > 0).sort((a, b) => b - a);
  if (avail.length) { S.settings.plates = avail; save(); }
  if (!total) { $('#plOut').innerHTML = ''; return; }
  let side = (total - bar) / 2; const used = [];
  if (side < 0) { $('#plOut').innerHTML = '<p class="small muted center">Charge inférieure à la barre.</p>'; return; }
  for (const p of avail) while (side >= p - 1e-9) { used.push(p); side -= p; }
  const maxP = avail[0] || 1;
  $('#plOut').innerHTML = `<div class="card"><div class="plates"><div class="barbar"></div>${used.map(p => `<div class="plate" style="height:${40 + 70 * p / maxP}px"></div>`).join('')}<div class="barbar" style="width:20px"></div></div>
    <p class="center" style="font-weight:700">${used.length ? 'Par côté : ' + used.map(p => fmtN(p)).join(' + ') : 'Barre seule'}</p>
    ${side > 1e-6 ? `<p class="center small muted" style="margin-top:6px">Reste ${fmtN(side * 2)} ${U()} impossible à charger</p>` : ''}</div>`;
}
function viewTimer() {
  return topbar('Chrono repos', { backBtn: true }) + `<div class="grid3">${[30, 45, 60, 90, 120, 150, 180, 240, 300].map(s => `<button class="btn" style="height:64px;font-family:var(--round);font-size:18px" data-a="freeRest" data-s="${s}">${fmtSec(s)}</button>`).join('')}</div><p class="small muted center" style="margin-top:16px">Le chrono s'affiche en bas de l'écran.</p>`;
}
function viewMacros() {
  const m = macros(), p = S.profile;
  let h = topbar('Calories & macros', { backBtn: true });
  h += `<div class="chips" style="margin-bottom:14px">${Object.entries(GOALS).map(([k, g]) => `<button class="chip ${(p.goal || (m && m.goal)) === k ? 'on' : ''}" data-a="profileSet" data-k="goal" data-v="${k}">${g.em} ${g.label}</button>`).join('')}</div>`;
  if (!m) return h + `<div class="card flat stack"><p class="muted small">Il me faut ton âge, ta taille et ton poids.</p><div class="grid3"><label class="field"><span>Âge</span><input inputmode="numeric" data-in="profile:age" value="${esc(p.age || '')}"/></label><label class="field"><span>Taille (cm)</span><input inputmode="numeric" data-in="profile:height" value="${esc(p.height || '')}"/></label><label class="field"><span>Poids</span><input inputmode="decimal" data-in="profile:weight" value="${esc(lastWeight() || '')}"/></label></div>
    <div class="seg">${[['m', 'Homme'], ['f', 'Femme']].map(([k, l]) => `<button class="${p.sex === k ? 'on' : ''}" data-a="profileSet" data-k="sex" data-v="${k}">${l}</button>`).join('')}</div><button class="btn primary" data-a="refresh">Calculer</button></div>`;
  const tot = m.prot * 4 + m.carb * 4 + m.fat * 9;
  h += `<div class="card center"><div style="display:flex;justify-content:center">${ring(1, 170, 14, `<b style="font-size:34px;letter-spacing:-.04em">${fmtN(m.kcal, 0)}</b><div class="small muted">kcal / jour</div>`)}</div>
    <p class="small muted" style="margin-top:10px">Dépense estimée ${fmtN(m.tdee, 0)} kcal${m.kcal !== m.tdee ? ` · ${m.kcal > m.tdee ? 'surplus +' : 'déficit '}${fmtN(m.kcal - m.tdee, 0)}` : ' · maintien'}</p></div>`;
  h += `<div class="grid3" style="margin-top:12px">${[['Protéines', m.prot, 4, 'var(--red)'], ['Glucides', m.carb, 4, 'var(--yellow)'], ['Lipides', m.fat, 9, 'var(--blue)']].map(([l, g, k, c]) => `<div class="stat"><b>${g}<span style="font-size:14px"> g</span></b><span>${l}</span><div class="track" style="margin-top:8px"><div class="fill" style="width:${g * k / tot * 100}%;background:${c}"></div></div></div>`).join('')}</div>`;
  h += `<div class="card flat" style="margin-top:12px"><div class="tip"><span class="em">💧</span><p class="muted">Eau : environ <b>${fmtN(m.water, 1)} L</b> par jour, plus 0,5 L par heure d'entraînement.</p></div><div class="tip"><span class="em">ℹ️</span><p class="muted">Estimation (formule Mifflin-St Jeor, ${S.settings.weekGoal} séances/sem). Ajuste selon l'évolution de ton poids sur 2-3 semaines.</p></div></div>`;
  return h;
}
function viewBag() {
  const done = S.bag.filter(b => b.done).length;
  let h = topbar('Sac de sport', { backBtn: true, sub: `${done}/${S.bag.length} dans le sac`, right: `<button class="btn sm" data-a="bagReset">Décocher</button>` });
  h += `<div class="list">${S.bag.map(b => `<div class="item"><button class="check-item grow" style="text-align:left" data-a="bagToggle" data-id="${b.id}"><span class="cb ${b.done ? 'on' : ''}">${b.done ? ic('check') : ''}</span><span style="${b.done ? 'text-decoration:line-through;color:var(--fg3)' : ''}">${esc(b.label)}</span></button><button class="dim" data-a="bagDel" data-id="${b.id}" style="padding:4px 8px">✕</button></div>`).join('')}</div>`;
  return h + `<div class="row" style="margin-top:12px"><input id="bagIn" placeholder="Ajouter un objet…"/><button class="btn primary" style="width:auto" data-a="bagAdd">${ic('plus')}</button></div>`;
}
let iv = null;
function viewInterval() {
  const c = S.settings.ivCustom || { work: 40, rest: 20, rounds: 10 };
  const presets = [['tabata', '🔥', 'Tabata', '20 s / 10 s × 8 · 4 min'], ['hiit', '⚡', 'HIIT 40/20', '40 s / 20 s × 10 · 10 min'], ['circuit', '🔁', 'Circuit', '45 s / 15 s × 12 · 12 min'], ['emom10', '⏱', 'EMOM 10', 'Un exercice au début de chaque minute'], ['emom20', '⏱', 'EMOM 20', '20 minutes']];
  return topbar('Chrono HIIT', { backBtn: true }) + `<div class="stack">${presets.map(([k, e, l, d]) => `<button class="opt" data-a="ivStart" data-k="${k}"><span class="em">${e}</span><span class="grow"><b>${l}</b><small>${d}</small></span>${ic('play')}</button>`).join('')}</div>
    <h2>Personnalisé</h2><div class="card flat stack"><div class="grid3"><label class="field"><span>Effort (s)</span><input inputmode="numeric" id="ivW" value="${c.work}"/></label><label class="field"><span>Repos (s)</span><input inputmode="numeric" id="ivR" value="${c.rest}"/></label><label class="field"><span>Tours</span><input inputmode="numeric" id="ivN" value="${c.rounds}"/></label></div><button class="btn primary" data-a="ivStart" data-k="custom">${ic('play')} Lancer</button></div>`;
}
function ivBuild(k) {
  let w, r, n;
  if (k === 'tabata') [w, r, n] = [20, 10, 8]; else if (k === 'hiit') [w, r, n] = [40, 20, 10]; else if (k === 'circuit') [w, r, n] = [45, 15, 12];
  else if (k === 'emom10' || k === 'emom20') { const m = k === 'emom10' ? 10 : 20; return [{ l: 'Prépare-toi', s: 10, t: 'prep' }, ...Array.from({ length: m }, (_, i) => ({ l: `Minute ${i + 1}`, s: 60, t: 'work', round: i + 1, of: m }))]; }
  else { w = parseInt($('#ivW').value) || 40; r = parseInt($('#ivR').value) || 0; n = parseInt($('#ivN').value) || 8; S.settings.ivCustom = { work: w, rest: r, rounds: n }; save(); }
  const ph = [{ l: 'Prépare-toi', s: 10, t: 'prep' }];
  for (let i = 1; i <= n; i++) { ph.push({ l: 'Effort', s: w, t: 'work', round: i, of: n }); if (r && i < n) ph.push({ l: 'Repos', s: r, t: 'rest', round: i, of: n }); }
  return ph;
}
function ivRender() {
  let el = $('#ivwrap');
  if (!iv) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'ivwrap'; document.body.appendChild(el); }
  const ph = iv.ph[iv.i];
  const left = iv.paused ? iv.remain : Math.max(0, (iv.end - Date.now()) / 1000);
  const total = iv.ph.reduce((a, p) => a + p.s, 0), done = iv.ph.slice(0, iv.i).reduce((a, p) => a + p.s, 0) + (ph.s - left);
  el.innerHTML = `<div class="iv ${ph.t === 'work' ? 'work' : ph.t === 'rest' ? 'rest' : ''}">
    <p class="eyebrow">${ph.round ? `Tour ${ph.round} / ${ph.of}` : '&nbsp;'}</p><p class="phase">${esc(ph.l)}</p>
    <div style="margin:20px 0">${ring(1 - left / ph.s, 260, 16, `<div class="count">${Math.ceil(left)}</div>`)}</div>
    <p class="small muted">Total ${fmtClock(done)} / ${fmtClock(total)}</p>
    <div class="row" style="margin-top:28px;gap:12px;width:100%;max-width:360px"><button class="btn" data-a="ivStop">Arrêter</button><button class="btn primary" data-a="ivPause">${iv.paused ? 'Reprendre' : 'Pause'}</button></div></div>`;
}
function ivTick() {
  if (!iv || iv.paused) return;
  const left = (iv.end - Date.now()) / 1000, sec = Math.ceil(left);
  if (sec <= 3 && sec > 0 && sec !== iv.lastBeep) { iv.lastBeep = sec; tone(660, 0.08); }
  if (left <= 0) {
    iv.i++; iv.lastBeep = null;
    if (iv.i >= iv.ph.length) { beep(); iv = null; ivRender(); toast('Terminé, bravo 💪'); updateWake(); return; }
    iv.end = Date.now() + iv.ph[iv.i].s * 1000; tone(iv.ph[iv.i].t === 'work' ? 1100 : 520, 0.25);
  }
  ivRender();
}

/* ================= Render ================= */
function render() {
  document.documentElement.classList.toggle('light', S.settings.theme === 'light' || (S.settings.theme === 'auto' && matchMedia('(prefers-color-scheme: light)').matches));
  if (NATIVE) { const light = S.settings.theme === 'light' || (S.settings.theme === 'auto' && matchMedia('(prefers-color-scheme: light)').matches); if (render._sb !== light) { render._sb = light; nat('StatusBar', 'setStyle', { style: light ? 'LIGHT' : 'DARK' }); nat('Keyboard', 'setStyle', { style: light ? 'LIGHT' : 'DARK' }); } }
  const p = page();
  const focus = (S.active && ui.focus) || S.editing || (p && (p.type === 'wizard' || p.type === 'ready'));
  document.body.classList.toggle('focus', !!focus);
  document.body.classList.toggle('home', !focus && !p && R.tab === 'home');
  let h;
  if (S.editing) { const w = S.workouts.find(x => x.id === S.editing); if (!w) { S.editing = null; return render(); } h = viewWorkout(w, 'edit'); }
  else if (S.active && ui.focus) h = viewWorkout(S.active, 'active');
  else if (p) {
    const views = {
      routine: () => { const r = S.routines.find(x => x.id === p.id); return r ? viewRoutine(r) : null; },
      workout: () => { const w = S.workouts.find(x => x.id === p.id); return w ? viewWorkoutDetail(w) : null; },
      gym: () => { const g = gymById(p.id); return g ? viewGym(g) : null; },
      exercise: () => viewExercise(ex(p.id)), wizard: () => ui.wz ? viewWizard() : null, ready: () => S.program ? viewReady() : null,
      music: () => viewMusic(), library: viewLibrary, calc1rm: viewCalc1rm, plates: viewPlates, timer: viewTimer, macros: viewMacros, bag: viewBag, interval: viewInterval,
      profile: viewProfile, settings: viewSettings, ranks: viewRanks, potes: () => viewPotes(), pote: () => viewPote(p.id), data: viewData,
    };
    h = views[p.type] ? views[p.type]() : null;
    if (h == null) { R.stack.pop(); return render(); }
  } else h = ({ home: viewHome, program: viewProgram, exercises: () => viewLibrary(true), stats: viewStats, more: viewMore })[R.tab]();
  if (S.active && !ui.focus && !S.editing) h = `<button class="card row" style="width:100%;margin-bottom:16px;background:var(--grad);color:#fff;border:0;padding:14px 18px" data-a="resume"><span class="grow" style="text-align:left;font-weight:700">${S.active.pausedAt ? '⏸ En pause' : '● Séance en cours'} · ${esc(S.active.name)}</span><span class="num display" style="font-weight:800" id="wkclock2">${fmtClock(wkElapsed(S.active))}</span><span class="banner-x" data-a="wkPause" role="button" aria-label="Pause">${pauseIc(S.active.pausedAt)}</span><span class="banner-x" data-a="wkCancel" role="button" aria-label="Annuler la séance">${ic('x')}</span></button>` + h;
  $('#app').innerHTML = h;
  footSync();
  // la barre reste en place d'un rendu à l'autre pour que sa goutte de verre puisse glisser
  const bar = $('#tabs');
  if (!bar.querySelector('.tab')) bar.innerHTML = [['home', 'home', 'Accueil'], ['program', 'program', 'Séances'], ['exercises', 'weights', 'Exercices'], ['stats', 'history', 'Historique'], ['more', 'user', 'Profil']].map(([t, i, l]) => `<button class="tab" data-a="tab" data-t="${t}">${ic(i)}<span>${l}</span></button>`).join('');
  bar.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.t === R.tab));
  if (window.glassTabs) glassTabs();
  if (p && p.type === 'calc1rm' && !focus) calc1Out();
  if (p && p.type === 'plates' && !focus) platesOut();
  renderRest();
}

/* ================= Rest timer & sound ================= */
let rest = null;
try { rest = JSON.parse(localStorage.getItem(KEY + '.rest')); } catch (e) {}
let restDoneAt = 0;
function startRest(sec, warm) { if (!sec || sec <= 0) return; rest = { end: Date.now() + sec * 1000, total: sec, ...(warm == null ? {} : { warm }) }; restDoneAt = 0; localStorage.setItem(KEY + '.rest', JSON.stringify(rest)); scheduleRestNotif(rest.end); renderRest(); liveSync(); }
function stopRest() { nat('RestSound', 'stop'); if (rest && rest.end > Date.now()) cancelRestNotif(); rest = null; localStorage.removeItem(KEY + '.rest'); renderRest(); liveSync(); }
function renderRest() {
  const el = $('#rest');
  document.body.classList.toggle('resting', !!rest);
  if (!rest) { el.innerHTML = ''; return; }
  const left = (rest.end - Date.now()) / 1000;
  if (left <= 0) {
    if (!restDoneAt) { restDoneAt = Date.now(); if (left > -3) restBell(); if (rest.warm != null) warmDone(rest.warm); }
    if (Date.now() - restDoneAt > 4000) { stopRest(); return; }
    if (!el.querySelector('.over')) el.innerHTML = `<div class="restbar over"><span class="t">${rest.warm != null ? 'Étape finie 🔥' : 'C\'est reparti 💪'}</span><button data-a="restSkip">OK</button></div>`;
    return;
  }
  const pct = (1 - left / rest.total) * 100;
  if (el.querySelector('.restbar:not(.over)')) { el.querySelector('.t').textContent = fmtClock(Math.ceil(left)); el.querySelector('.prog').style.width = pct + '%'; return; }
  el.innerHTML = `<div class="restbar"><div class="prog" style="width:${pct}%"></div><span class="t">${fmtClock(Math.ceil(left))}</span>
    <button data-a="restAdd" data-s="-15">−15</button><button data-a="restAdd" data-s="15">+15</button><button data-a="restSkip">Passer</button></div>`;
}
let actx;
function unlockAudio() { try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {} }
function tone(f, d, at = 0) {
  if (!S.settings.sound || !actx) return;
  const t0 = actx.currentTime + at, o = actx.createOscillator(), g = actx.createGain();
  o.frequency.value = f; o.type = 'sine';
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + d + 0.02);
}
// fin du repos : sur iPhone la sonnerie est jouée par l'appli native, ailleurs par le navigateur
function restBell() {
  if (NATIVE) return nat('Haptics', 'notification', { type: 'SUCCESS' });
  if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 500]);
  for (const r of [0, 1.25]) { tone(880, 0.3, r); tone(1108.7, 0.3, r + 0.2); tone(1318.5, 0.8, r + 0.4); }
}
function beep() { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); nat('Haptics', 'notification', { type: 'SUCCESS' }); tone(880, 0.15); tone(880, 0.15, 0.18); tone(1320, 0.2, 0.36); }
setInterval(() => {
  if (rest) renderRest();
  if (iv) ivTick();
  if (S.active) { const t = fmtClock(wkElapsed(S.active)); const a = $('#wkclock'); if (a && !S.editing) a.textContent = t; const b = $('#wkclock2'); if (b) b.textContent = t; }
}, 200);
let wakeLock = null;
async function updateWake() {
  try {
    if (((S.active && S.settings.wake) || iv) && 'wakeLock' in navigator && document.visibilityState === 'visible') { if (!wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => wakeLock = null); } }
    else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { updateWake(); if (document.visibilityState === 'visible' && !(document.activeElement && document.activeElement.matches('input,textarea'))) render(); });

/* ================= Sheets ================= */
function openSheet(title, body) {
  closeSheet(true);
  const bd = document.createElement('div'); bd.className = 'backdrop'; bd.dataset.a = 'closeSheet';
  const sh = document.createElement('div'); sh.className = 'sheet';
  sh.innerHTML = `<div class="grabber"></div><div class="sheet-head"><h3>${esc(title)}</h3><button class="icon-btn" data-a="closeSheet">${ic('x')}</button></div><div class="sheet-body">${body}</div>`;
  document.body.append(bd, sh);
  requestAnimationFrame(() => { bd.classList.add('show'); sh.classList.add('show'); });
  return sh;
}
function closeSheet(instant) { document.querySelectorAll('.sheet, .backdrop').forEach(el => { if (instant) el.remove(); else { el.classList.remove('show'); setTimeout(() => el.remove(), 280); } }); }
function menu(title, items) {
  menu._items = items;
  openSheet(title, `<div class="list">${items.map((it, i) => `<button class="item" data-a="menuItem" data-i="${i}" style="${it.danger ? 'color:var(--red)' : ''}">${it.label}</button>`).join('')}</div>`);
}
function confirmSheet(title, msg, okLabel, fn, keepLabel = 'Annuler') {
  menu._items = [{ fn }];
  openSheet(title, `<p class="muted" style="margin-bottom:16px">${msg}</p><div class="stack"><button class="btn danger" data-a="menuItem" data-i="0">${okLabel}</button><button class="btn" data-a="closeSheet">${keepLabel}</button></div>`);
}
function promptSheet(title, fields, fn, extra = '') {
  promptSheet._fn = fn; promptSheet._fields = fields;
  openSheet(title, `<div class="stack">${fields.map(f => `<label class="field"><span>${f.label}</span>${f.options ? `<select id="pf_${f.k}">${f.options.map(o => `<option ${o === f.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : `<input id="pf_${f.k}" value="${esc(f.value ?? '')}" ${f.mode ? `inputmode="${f.mode}"` : ''} placeholder="${esc(f.ph || '')}"/>`}</label>`).join('')}
    <button class="btn primary" data-a="promptOk">Valider</button>${extra}</div>`);
}
let picker = null;
function openPicker(mode, fn) {
  picker = { mode, sel: [], fn, q: '', m: 'Tous' };
  openSheet(mode === 'multi' ? 'Ajouter des exercices' : 'Choisir un exercice', `<input id="pkq" data-in="pickQ" placeholder="Rechercher…"/>
    <div class="chips" style="margin-top:10px" id="pkm"></div><div id="pkl" style="margin-top:10px"></div>
    <button class="btn" style="margin-top:12px" data-a="pickNew">${ic('plus')} Créer un exercice</button>
    ${mode === 'multi' ? '<div style="position:sticky;bottom:0;padding-top:10px;background:var(--s1)"><button class="btn primary" id="pkok" data-a="pickOk">Ajouter</button></div>' : ''}`);
  renderPicker();
}
function renderPicker() {
  if (!picker) return;
  const usage = exUsage(), q = deaccent(picker.q);
  const list = S.exercises.filter(e => (picker.m === 'Tous' || (picker.m === 'Fréquents' ? usage[e.id] : e.muscle === picker.m)) && (!q || deaccent(e.name).includes(q)));
  list.sort((a, b) => picker.m === 'Fréquents' ? (usage[b.id] || 0) - (usage[a.id] || 0) : a.name.localeCompare(b.name, 'fr'));
  $('#pkm').innerHTML = ['Tous', 'Fréquents', ...MUSCLES].map(m => `<button class="chip ${picker.m === m ? 'on' : ''}" data-a="pickM" data-k="${m}">${m}</button>`).join('');
  $('#pkl').innerHTML = list.length ? `<div class="list">${list.map(e => { const i = picker.sel.indexOf(e.id); return `<button class="item" data-a="pickEx" data-id="${e.id}">${exThumb(e, 46)}<div class="grow"><p class="ell">${esc(e.name)}</p><p class="tiny dim">${esc(e.muscle)} · ${esc(e.equip)}${usage[e.id] ? ' · ' + usage[e.id] + '×' : ''}</p></div>${i >= 0 ? `<span class="cb on" style="font-size:13px;font-weight:800">${i + 1}</span>` : ''}</button>`; }).join('')}</div>` : '<div class="empty small">Aucun résultat.</div>';
  const ok = $('#pkok'); if (ok) ok.textContent = picker.sel.length ? `Ajouter (${picker.sel.length})` : 'Ajouter';
}
function exerciseForm(x, after) {
  const isNew = !x;
  x = x || { name: picker ? picker.q : '', muscle: MUSCLES[0], equip: EQUIP[0], kind: 'w' };
  const kinds = { w: 'Poids × reps', r: 'Reps (poids du corps)', t: 'Durée' };
  promptSheet(isNew ? 'Nouvel exercice' : 'Modifier', [
    { k: 'name', label: 'Nom', value: x.name }, { k: 'muscle', label: 'Muscle', value: x.muscle, options: MUSCLES },
    { k: 'equip', label: 'Équipement', value: x.equip, options: EQUIP }, { k: 'kind', label: 'Type', value: kinds[x.kind], options: Object.values(kinds) },
  ], v => {
    if (!v.name.trim()) return toast('Nom requis');
    const kind = Object.keys(kinds).find(k => kinds[k] === v.kind) || 'w';
    if (isNew) { const n = { id: uid(), name: v.name.trim(), muscle: v.muscle, equip: v.equip, kind, custom: true }; S.exercises.push(n); save(); after && after(n); }
    else { Object.assign(x, { name: v.name.trim(), muscle: v.muscle, equip: v.equip, kind }); save(); render(); }
  }, isNew ? '' : `<button class="btn ghost danger" data-a="delExercise" data-id="${x.id}">Supprimer l'exercice</button>`);
}
function editWidgetsSheet() {
  openSheet('Widgets de l\'accueil', `<p class="small muted" style="margin-bottom:12px">Active, désactive et réordonne tes widgets.</p><div class="list">${S.widgets.map((w, i) => `<div class="item"><span class="grow">${WIDGETS[w.id].label}</span>
    <button class="icon-btn" style="width:32px;height:32px" data-a="wMove" data-i="${i}" data-d="-1">↑</button><button class="icon-btn" style="width:32px;height:32px" data-a="wMove" data-i="${i}" data-d="1">↓</button>
    <button data-a="wToggle" data-i="${i}">${toggleHTML(w.on)}</button></div>`).join('')}</div>`);
}

/* ================= Workout logic ================= */
const curW = () => S.editing ? S.workouts.find(w => w.id === S.editing) : S.active;
const entry = id => curW().entries.find(e => e.id === id);
function newEntry(exId, n = 3, target = '', restS) {
  return { id: uid(), exId, target, rest: restS ?? null, note: '', sets: Array.from({ length: Math.max(1, n) }, () => ({ w: '', r: '', done: false, t: '' })) };
}
const placeFor = (r, street) => street ? 'out' : r && r.loc === 'home' ? 'home' : favGym() ? favGym().id : null;
function startWorkout(name, entries, routine, street = false) {
  closeSheet(true);
  if (S.active) { toast('Une séance est déjà en cours'); ui.focus = true; render(); return; }
  unlockAudio();
  S.active = { id: uid(), name, routineId: routine ? routine.id : null, start: Date.now(), entries, note: '', mode: street ? 'street' : 'salle', bw: lastWeight() || null, gymId: placeFor(routine, street) };
  S.active.warm = warmPlan(S.active);
  save(); ui.focus = true; R.stack = []; render(); updateWake(); window.scrollTo(0, 0);
  autoDetectGym();
}
function autoDetectGym() {
  const withPos = S.gyms.filter(g => g.lat);
  if (!S.settings.autoGym || !withPos.length || !navigator.geolocation || (S.active && ['home', 'out'].includes(S.active.gymId))) return;
  navigator.geolocation.getCurrentPosition(pos => {
    if (!S.active || ['home', 'out'].includes(S.active.gymId)) return;
    const me = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    const best = withPos.map(g => ({ g, d: dist(me, g) })).sort((a, b) => a.d - b.d)[0];
    if (best && best.d < 400 && S.active.gymId !== best.g.id) { S.active.gymId = best.g.id; save(); render(); toast('📍 ' + best.g.name); }
  }, () => {}, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
}
// Fin de séance : le total soulevé en grand, comparé à la dernière séance du même type
const HEAVY = [[70, 'une machine à laver', 'machines à laver'], [500, 'un cheval', 'chevaux'], [1200, 'une petite voiture', 'petites voitures'], [2500, 'un rhinocéros', 'rhinocéros'], [5000, 'un éléphant', 'éléphants'], [12000, 'un bus', 'bus']];
function liftedCard(w) {
  const v = Math.round(woVolume(w)); if (!v) return '';
  const kg = U() === 'kg' ? v : v * 0.4536, big = HEAVY.filter(x => kg >= x[0]).pop(), n = big && Math.floor(kg / big[0]);
  const last = sortedWorkouts().find(x => x.id !== w.id && x.start < w.start && x.mode === w.mode && (w.routineId ? x.routineId === w.routineId : x.name === w.name));
  const diff = last && woVolume(last) ? v - Math.round(woVolume(last)) : null;
  return `<div class="card center lifted"><p class="eyebrow">Total soulevé</p><p class="lifted-n"><b data-n="${v}">${fmtN(v, 0)}</b> ${U()}</p>
    ${big ? `<p class="small muted">Au moins le poids ${n > 1 ? 'de ' + n + ' ' + big[2] : 'd\'' + big[1]} !</p>` : ''}
    ${diff == null ? '' : `<p class="small lifted-d ${diff > 0 ? 'up' : ''}">${diff > 0 ? `+${fmtN(diff, 0)} ${U()} par rapport à la dernière fois 🚀` : diff < 0 ? `${fmtN(-diff, 0)} ${U()} de moins que la dernière fois` : 'Pareil que la dernière fois'}</p>`}</div>`;
}
function countUp(el) {
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = +el.dataset.n, t0 = performance.now();
  const step = t => { if (!el.isConnected) return; const k = Math.min(1, Math.max(0, (t - t0) / 1100)); el.textContent = fmtN(Math.round(to * (1 - (1 - k) ** 3)), 0); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function finishWorkout() {
  const w = S.active;
  if (!w.entries.some(e => e.sets.some(s => s.done))) return confirmSheet('Séance vide', 'Aucune série validée. Supprimer la séance ?', 'Supprimer', () => { S.active = null; ui.focus = false; stopRest(); save(); render(); updateWake(); });
  delete w.warm;
  w.entries.forEach(e => e.sets = e.sets.filter(s => s.done));
  w.entries = w.entries.filter(e => e.sets.length);
  if (w.pausedAt) { w.pausedTotal = (w.pausedTotal || 0) + Date.now() - w.pausedAt; w.pausedAt = null; }
  w.end = Date.now() - (w.pausedTotal || 0);
  let prs = 0;
  for (const e of w.entries) {
    const x = ex(e.exId), rec = exRecords(e.exId, w.id);
    if (!rec.n) continue;
    let b1 = rec.best1, mw = rec.maxW, mr = rec.maxR;
    for (const s of e.sets) {
      if (s.t === 'W') continue;
      const W = num(s.w) || 0, Rr = num(s.r) || 0;
      if (x.kind === 'w' && (e1rm(W, Rr) > b1 + 1e-9 || W > mw + 1e-9)) { s.pr = true; prs++; b1 = Math.max(b1, e1rm(W, Rr)); mw = Math.max(mw, W); }
      else if (x.kind !== 'w' && Rr > mr) { s.pr = true; prs++; mr = Rr; }
    }
  }
  w.entries.forEach(e => e.sets.forEach(s => { delete s.phw; delete s.phr; }));
  advanceRotation(w);
  const rk = rankAll();
  S.workouts.push(w); S.active = null; ui.focus = false; stopRest(); save(); updateWake();
  const ups = rankUps(rk);
  R.tab = 'stats'; ui.statsTab = 'hist'; R.stack = [{ type: 'workout', id: w.id }]; render();
  const wk = S.workouts.filter(x => x.start >= startOfWeek(Date.now())).length, goal = Math.max(1, S.settings.weekGoal);
  openSheet('Séance terminée 🎉', `${liftedCard(w)}<div class="center" style="margin:6px 0 16px;display:flex;flex-direction:column;align-items:center">${ring(Math.min(1, wk / goal), 120, 12, `<b style="font-size:28px">${wk}</b><span class="dim">/${goal}</span>`)}<p class="small muted" style="margin-top:8px">séances cette semaine</p></div>
    <div class="grid3"><div class="stat"><b>${fmtDur(w.end - w.start)}</b><span>Durée</span></div><div class="stat"><b>${woSets(w)}</b><span>Séries</span></div><div class="stat"><b>${w.entries.reduce((a, e) => a + (ex(e.exId).kind === 't' ? 0 : workSets(e).reduce((b, s) => b + (num(s.r) || 0), 0)), 0)}</b><span>Reps</span></div></div>
    ${ups.map(rankUpCard).join('')}
    ${prs ? `<div class="hero center" style="margin-top:12px;padding:16px"><b class="display" style="font-size:22px">🏆 ${plural(prs, 'record')} battu${prs > 1 ? 's' : ''} !</b></div>` : ''}
    ${w.rot && nextPlan().r ? `<div class="card flat row" style="margin-top:12px"><span class="ico g">${ic('arrow')}</span><div class="grow"><p class="tiny muted">La prochaine fois</p><b>${esc(nextPlan().r.name)}</b></div></div>` : ''}
    ${w.routineId ? '' : `<button class="btn" style="margin-top:14px" data-a="saveAsRoutine" data-id="${w.id}">Enregistrer comme routine</button>`}
    <button class="btn primary" style="margin-top:10px" data-a="closeSheet">Fermer</button>`);
  countUp(document.querySelector('.lifted-n b'));
}
function entriesFromWorkout(w) { return w.entries.map(e => newEntry(e.exId, e.sets.filter(s => s.t !== 'W').length || 1, e.target, e.rest)); }
function entriesFromRoutine(r, street) { return ritems(r, street).map(i => newEntry(i.exId, +i.sets || 3, i.reps, i.rest === '' || i.rest == null ? null : +i.rest)); }
function addWarmup(e) {
  const first = e.sets.find(s => s.t !== 'W');
  const base = first ? (num(first.w) || num(first.phw)) : NaN;
  if (!base) return toast('Indique d\'abord ta charge de travail');
  const bar = ex(e.exId).equip === 'Barre' ? S.settings.bar : 0, r = v => Math.max(bar || 1, base < 20 ? Math.round(v) : Math.round(v / 2.5) * 2.5);
  const ws = bar && base > bar * 2 ? [[bar, 10], [r(base * 0.5), 8], [r(base * 0.7), 5], [r(base * 0.85), 3]] : [[r(base * 0.5), 10], [r(base * 0.75), 5]];
  const uniq = ws.filter((x, i) => x[0] < base && (i === 0 || x[0] !== ws[i - 1][0]));
  if (!uniq.length) { toast('Charge légère : pas besoin de séries d\'échauffement'); return true; }
  e.sets.unshift(...uniq.map(([w, reps]) => ({ w: String(w), r: String(reps), done: false, t: 'W' })));
  save(); render(); toast(`${plural(uniq.length, 'série')} d'échauffement ajoutée${uniq.length > 1 ? 's' : ''}`);
  return true;
}
/* Échauffement au début d'une séance à la salle : cardio léger, mobilité des muscles du jour, puis séries légères */
const WARM_MOVES = {
  bas: [['Balancements de jambes', '10 par jambe, d\'avant en arrière puis de côté', '🦵'], ['Squats sans poids', '15 reps, lentement', '🏋️'], ['Pont fessier au sol', '12 reps, serre 1 s en haut', '🍑']],
  pousse: [['Cercles de bras', '10 dans chaque sens', '🙆'], ['Rotations d\'épaules', '12 par bras, avec un élastique ou sans rien', '🔄'], ['Pompes faciles', '10 reps, sur les genoux ou mains surélevées', '💪']],
  tire: [['Cercles de bras', '10 dans chaque sens', '🙆'], ['Chat-vache', '8 reps à quatre pattes, dos rond puis creux', '🐈'], ['Omoplates serrées', '12 reps, bras tendus devant puis tire les coudes', '🔙']],
};
function warmPlan(w) {
  if (S.settings.warm === false || w.mode === 'street') return null;
  const zone = m => ['Quadriceps', 'Ischios', 'Fessiers', 'Mollets'].includes(m) ? 'bas' : ['Pectoraux', 'Épaules', 'Triceps'].includes(m) ? 'pousse' : ['Dos', 'Biceps', 'Avant-bras'].includes(m) ? 'tire' : null;
  const n = {}; for (const e of w.entries) { const z = zone(ex(e.exId).muscle); if (z) n[z] = (n[z] || 0) + 1; }
  const zones = Object.keys(n).sort((a, b) => n[b] - n[a]); if (!zones.length) return null; // séance cardio ou mobilité
  const cardio = w.gymId === 'home' ? ['Marche active sur place', 'Monte les genoux de plus en plus haut', null, 180] : zones[0] === 'bas' ? ['Vélo', 'Tranquille : tu dois pouvoir parler', 'Vélo', 300] : ['Rameur', 'Tranquille, ou vélo elliptique', 'Rameur', 300];
  const seen = new Set(), moves = [];
  for (let i = 0; i < 3; i++) for (const z of zones) { const m = WARM_MOVES[z][i]; if (moves.length < 4 && !seen.has(m[0])) { seen.add(m[0]); moves.push(m); } }
  const steps = [{ t: cardio[0], d: cardio[1], img: cardio[2], em: '🔥', sec: cardio[3] }, ...moves.map(([t, d, em]) => ({ t, d, em }))];
  const heavy = w.entries.find(e => ex(e.exId).kind === 'w' && zone(ex(e.exId).muscle));
  if (heavy) steps.push({ t: 'Séries légères', e: heavy.id, em: '📈' });
  return { steps };
}
const warmOpen = w => w && w.warm && !w.warm.hide && w.warm.steps.some(s => !s.done) && !w.entries.some(e => e.sets.some(s => s.done && s.t !== 'W'));
function warmDone(k) { const m = S.active && S.active.warm; if (!m || !m.steps[k]) return; m.steps[k].done = true; save(); if (!kbField()) render(); }
function warmCard(w) {
  const m = w.warm; if (!m) return '';
  const n = m.steps.filter(s => s.done).length, all = n === m.steps.length;
  if (!warmOpen(w)) return w.entries.some(e => e.sets.some(s => s.done && s.t !== 'W')) ? '' : `<div class="card flat warm-min"><span>${all ? '🔥 Échauffement terminé, à toi de jouer' : 'Échauffement passé'}</span>${all ? '' : '<button class="link small" data-a="warmHide">Afficher</button>'}</div>`;
  return `<div class="card warm"><div class="row between"><div><p class="eyebrow">Avant de commencer</p><h3 style="margin-top:4px">🔥 Échauffement</h3></div><button class="btn sm" data-a="warmHide">Passer</button></div>
    <div class="track" style="margin:12px 0 4px"><div class="fill" style="width:${n / m.steps.length * 100}%"></div></div>
    ${m.steps.map((s, i) => { const e = s.e && w.entries.find(x => x.id === s.e), x = e ? ex(e.exId) : s.img && exByName(s.img); if (s.e && !e) return '';
      const known = e && e.sets.some(q => num(q.w) || num(q.phw)), on = rest && rest.warm === i && rest.end > Date.now();
      return `<div class="warm-step ${s.done ? 'done' : ''}"><button class="cb ${s.done ? 'on' : ''}" data-a="warmTick" data-i="${i}" aria-label="${esc(s.t)} : fait">${s.done ? ic('check') : ''}</button>${x ? `<button data-a="viewImg" data-id="${x.id}" aria-label="Voir le mouvement">${exThumb(x, 44)}</button>` : `<span class="thumb warm-em">${s.em}</span>`}
        <div class="grow"><b>${esc(s.t)}</b><p class="tiny muted">${e ? `${esc(x.name)} : ${known ? 'quelques reps en montant doucement' : '10 reps très léger, puis 5 un peu plus lourd'}` : esc(s.d)}</p></div>
        ${s.done ? '' : s.sec ? `<button class="btn sm ${on ? '' : 'primary'}" data-a="warmGo" data-i="${i}" ${on ? 'disabled' : ''}>${on ? 'En cours' : `▶ ${s.sec / 60} min`}</button>` : known ? `<button class="btn sm" data-a="warmSets" data-e="${e.id}" data-i="${i}">Ajouter</button>` : ''}</div>`; }).join('')}</div>`;
}

/* ================= Actions ================= */
const A = {
  ...RANK_ACTIONS,
  tab: el => { R.tab = el.dataset.t; R.stack = []; render(); window.scrollTo(0, 0); },
  back, go: el => { closeSheet(true); go({ type: el.dataset.p }); },
  refresh: () => render(),
  viewImg: el => { const x = ex(el.dataset.id); const a = exAnim(x, 'big'); if (!a) return; openSheet(x.name, `<div class="card ex-hero" style="margin:0">${a}<div class="ex-hero-cap"><span class="tag">${esc(x.muscle)}</span><span class="tag">${esc(x.equip)}</span><span class="tiny dim" style="margin-left:auto">Départ ⇄ arrivée</span></div></div>`); },
  openUrl: el => { location.href = el.dataset.u; },
  statsTabGo: el => { R.tab = 'stats'; R.stack = []; ui.statsTab = el.dataset.k; render(); window.scrollTo(0, 0); },
  resume: () => { ui.focus = true; render(); window.scrollTo(0, 0); },
  minimize: () => { ui.focus = false; render(); },
  closeSheet: () => { picker = null; closeSheet(); },
  menuItem: el => { const it = menu._items[+el.dataset.i]; closeSheet(); picker = null; it.fn(); },
  promptOk: () => { const v = {}; promptSheet._fields.forEach(f => v[f.k] = $('#pf_' + f.k).value); closeSheet(); promptSheet._fn(v); },
  fab: () => {
    if (S.active) return A.resume();
    const tp = nextPlan();
    const prog = [...new Set(rotation().map(x => x.r))];
    const mine = S.routines.filter(r => !r.programId && !prog.includes(r));
    const row = r => `<button class="item" data-a="startRoutine" data-id="${r.id}"><div class="grow"><p class="ell" style="font-weight:600">${esc(r.name)}</p><p class="tiny dim">${plural(ritems(r).length, 'exercice')} · ${isStreet() ? 'Street' : r.loc === 'home' ? 'Maison' : 'Salle'}</p></div><span class="ico g" style="width:32px;height:32px">${ic('play')}</span></button>`;
    openSheet('Démarrer', `${modeSeg(isStreet(), 'setMode')}${tp && tp.r ? `<div class="hero" style="padding:18px"><p class="eyebrow">Ta prochaine séance</p><h2 style="font-size:22px">${esc(tp.r.name)}</h2><button class="btn" data-a="startRoutine" data-id="${tp.r.id}">${ic('play')} Démarrer</button></div>` : ''}
      <button class="btn" style="margin-top:12px" data-a="startEmpty">${ic('plus')} Séance libre</button>
      ${prog.length ? `<h2>Ou choisis une autre séance</h2><div class="list">${prog.map(row).join('')}</div>` : ''}
      ${mine.length ? `<h2>Mes séances perso</h2><div class="list">${mine.map(row).join('')}</div>` : ''}`);
  },
  startEmpty: () => startWorkout(`Séance du ${fmtDate(Date.now(), { weekday: 'long' })}${isStreet() ? ' · Street' : ''}`, [], null, isStreet()),
  startRoutine: el => { const r = S.routines.find(x => x.id === el.dataset.id), st = el.dataset.street ? el.dataset.street === '1' : isStreet(); startWorkout(modeName(r, st), entriesFromRoutine(r, st), r, st); },
  setMode: el => { S.settings.mode = el.dataset.k === '1' ? 'street' : 'salle'; haptic('LIGHT'); save(); render(); if ($('.sheet.show .mode-seg')) A.fab(); },
  setRMode: el => { ui.rstreet = el.dataset.k === '1'; render(); },
  streetReset: () => { delete S.routines.find(x => x.id === page().id).street; save(); render(); toast('Version automatique rétablie'); },
  // en séance : changer tant qu'aucune série n'est validée
  wkMode: () => {
    const w = S.active, r = S.routines.find(x => x.id === w.routineId); if (!r) return;
    if (w.entries.some(e => e.sets.some(s => s.done))) return toast('Séance déjà entamée : remplace un exercice avec le menu ⋯');
    const st = w.mode !== 'street';
    Object.assign(w, { mode: st ? 'street' : 'salle', name: modeName(r, st), entries: entriesFromRoutine(r, st), gymId: placeFor(r, st) });
    if (rest && rest.warm != null) stopRest();
    w.warm = warmPlan(w);
    S.settings.mode = w.mode; save(); render(); toast(st ? 'Au poids du corps 🤸' : 'Avec poids 🏋️');
  },
  newRoutine: () => { ui.rstreet = false; const r = { id: uid(), name: 'Nouvelle séance', items: [], loc: 'gym' }; S.routines.push(r); save(); go({ type: 'routine', id: r.id }); },
  editRoutine: el => { ui.rstreet = isStreet(); go({ type: 'routine', id: el.dataset.id }); },
  dupRoutine: el => { const r = S.routines.find(x => x.id === el.dataset.id); const n = JSON.parse(JSON.stringify(r)); n.id = uid(); n.name += ' (copie)'; delete n.programId; S.routines.push(n); save(); R.stack.pop(); go({ type: 'routine', id: n.id }); },
  delRoutine: el => confirmSheet('Supprimer cette séance ?', 'Ton historique est conservé.', 'Supprimer', () => { if (S.program) editRotation(l => { for (let i = l.length - 1; i >= 0; i--) if (l[i].routineId === el.dataset.id) l.splice(i, 1); }); S.routines = S.routines.filter(r => r.id !== el.dataset.id); save(); back(); }),
  routineLoc: () => { const r = S.routines.find(x => x.id === page().id); r.loc = r.loc === 'home' ? 'gym' : 'home'; save(); render(); },
  riAdd: () => { const r = S.routines.find(x => x.id === page().id); openPicker('multi', ids => { const l = editItems(r); ids.forEach(id => l.push({ exId: id, sets: 3, reps: ex(id).kind === 't' ? '30-45' : '8-12', rest: '' })); r.est = routineEst(r); save(); render(); }); },
  riMenu: el => {
    const r = S.routines.find(x => x.id === page().id), i = +el.dataset.i;
    const mv = d => () => { const l = editItems(r), j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; save(); render(); };
    menu(ex(ritems(r, ui.rstreet)[i].exId).name, [
      { label: 'Remplacer l\'exercice', fn: () => openPicker('single', id => { editItems(r)[i].exId = id; save(); render(); }) },
      { label: 'Monter', fn: mv(-1) }, { label: 'Descendre', fn: mv(1) },
      { label: 'Retirer', danger: true, fn: () => { editItems(r).splice(i, 1); r.est = routineEst(r); save(); render(); } },
    ]);
  },

  startWizard: () => { closeSheet(true); startWizard(); },
  redoOnb: () => { closeSheet(true); startWizard(null, true); },
  wzPick: el => {
    const a = ui.wz.a, k = el.dataset.k; let v = el.dataset.v; if (k === 'duration') v = +v;
    if (el.dataset.m) { const i = a[k].indexOf(v); i >= 0 ? a[k].splice(i, 1) : a[k].push(v); render(); return; }
    if (k === 'rankEx' && a.rankEx !== v) { const q = S.rank.tests[v] || {}; a.rankW = q.w || ''; a.rankR = q.r ?? ''; }
    a[k] = v; const auto = ui.wzAuto; render();
    if (auto) setTimeout(() => { if (ui.wz && page() && page().type === 'wizard') A.wzNext(); }, 220);
  },
  wzDays: el => { ui.wz.a.days = Array.from({ length: +el.dataset.n }, (_, i) => i); render(); },
  wzLoc: el => { const a = ui.wz.a, d = el.dataset.d; a.dayLoc[d] = (a.dayLoc[d] || 'gym') === 'gym' ? 'home' : 'gym'; render(); },
  wzNext: () => {
    const wz = ui.wz, a = wz.a, steps = wzSteps(a, wz.onb), st = steps[wz.step];
    if (st === 'place' && a.place === 'both') { [...a.days].sort().forEach((d, i) => { if (!a.dayLoc[d]) a.dayLoc[d] = i % 2 ? 'home' : 'gym'; }); }
    if (wz.step < steps.length - 1) { const typing = !!kbField(); wz.step++; render(); window.scrollTo(0, 0); if (typing) wzFocus(); }
  },
  wzBack: () => { if (ui.wz.step > 0) { ui.wz.step--; render(); window.scrollTo(0, 0); } else A.wzClose(); },
  wzClose: () => { if (ui.wz && ui.wz.onb) return A.onbSkip(); ui.wz = null; back(); },
  wzGenerate: () => { const onb = ui.wz.onb; applyProgram(ui.wz.a); ui.wz = null; R.tab = onb ? 'home' : 'program'; R.stack = onb ? [{ type: 'ready' }] : []; render(); window.scrollTo(0, 0); if (!onb) toast('Programme créé ✨'); },
  wzInc: el => { const a = ui.wz.a, k = el.dataset.k, d = +el.dataset.d; let v = num(a[k]) || num(el.dataset.ph) || 0; v = Math.max(0, Math.round((v + d) * 2) / 2); a[k] = String(v); const i = $(`[data-in="wz:${k}"]`); if (i) { i.value = a[k].replace('.', ','); wzRefresh(); } else render(); },
  onbSkip: () => { S.onboarded = true; save(); ui.wz = null; R.stack = []; R.tab = 'home'; render(); },
  readyGo: () => { R.stack = []; R.tab = 'home'; render(); window.scrollTo(0, 0); },
  gsNear: () => gsNear(),
  gsPick: el => gsPick(+el.dataset.i),
  gsFav: el => { S.gyms.forEach(g => g.fav = g.id === el.dataset.id); save(); gsRefresh(); },
  gsRemove: el => { S.gyms = S.gyms.filter(g => g.id !== el.dataset.id); if (S.gyms.length && !S.gyms.some(g => g.fav)) S.gyms[0].fav = true; save(); gsRefresh(); },
  gymManual: () => { const ctx = ui.gs.ctx; promptSheet('Ajouter ma salle', [{ k: 'name', label: 'Nom de la salle', value: ui.gs.q, ph: 'Ex. Basic-Fit République' }, { k: 'address', label: 'Adresse ou ville (optionnel)' }], v => {
    if (!v.name.trim()) return toast('Nom requis');
    const g = { id: uid(), name: v.name.trim(), address: v.address.trim(), fav: !S.gyms.length };
    S.gyms.push(g); save(); if (ctx === 'sheet') go({ type: 'gym', id: g.id }); else { render(); toast(g.name + ' ajoutée ✓'); }
  }); },
  tipOk: el => { S.tips[el.dataset.k] = true; save(); render(); },
  widgetHelp: () => openSheet('Widgets de l\'iPhone', `<div class="stack small"><div class="tip"><span class="em">1️⃣</span><p>Appuie longtemps sur un espace vide de l'écran d'accueil.</p></div><div class="tip"><span class="em">2️⃣</span><p>Touche <b>Modifier</b> en haut à gauche, puis <b>Ajouter un widget</b>.</p></div><div class="tip"><span class="em">3️⃣</span><p>Cherche <b>Muscu</b> et choisis : prochaine séance, semaine, récupération, eau ou tableau de bord.</p></div>
    <p class="muted" style="margin-top:12px">Il y en a aussi pour l'écran verrouillé.</p>
    <p class="tiny dim" style="margin-top:12px">Liaison avec les widgets : ${widgetSeen ? '<b style="color:var(--green)">active</b>. Si un widget reste vide, ouvre Muscu et attends 5 secondes.' : 'en attente. Ajoute un widget, puis rouvre Muscu.'}</p></div>`),
  installHelp: () => openSheet('Installer l\'appli', `<div class="stack small"><div class="tip"><span class="em">1️⃣</span><p>Ouvre l'appli dans <b>Safari</b>.</p></div><div class="tip"><span class="em">2️⃣</span><p>Appuie sur le bouton <b>Partager</b> (le carré avec une flèche vers le haut).</p></div><div class="tip"><span class="em">3️⃣</span><p>Choisis <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.</p></div><p class="muted" style="margin-top:12px">L'appli s'ouvrira en plein écran et marchera même sans réseau.</p></div>`),
  rotMenu: el => {
    const i = +el.dataset.i, pg = S.program, l = pg.sessions, r = S.routines.find(x => x.id === l[i].routineId);
    const mv = d => () => editRotation(l => { [l[i], l[i + d]] = [l[i + d], l[i]]; });
    menu(r.name, [
      ...(i !== pg.next ? [{ label: 'Mettre en prochaine séance', fn: () => { pg.next = i; save(); render(); toast('Prochaine : ' + r.name); } }] : l.length > 1 ? [{ label: 'Passer à la suivante', fn: () => { pg.next = (i + 1) % l.length; save(); render(); toast('Prochaine : ' + nextPlan().r.name); } }] : []),
      { label: 'Voir et modifier les exercices', fn: () => go({ type: 'routine', id: r.id }) },
      ...(i > 0 ? [{ label: 'Monter', fn: mv(-1) }] : []), ...(i < l.length - 1 ? [{ label: 'Descendre', fn: mv(1) }] : []),
      { label: 'Répéter cette séance dans la rotation', fn: () => { editRotation(l => l.push({ routineId: r.id })); toast('Ajoutée à la fin'); } },
      { label: 'Retirer de la rotation', danger: true, fn: () => {
        // rien n'est perdu : une séance générée qui n'est plus utilisée passe dans « Mes routines »
        editRotation(l => l.splice(i, 1)); if (!l.some(x => x.routineId === r.id)) delete r.programId; save(); render();
      } },
    ]);
  },
  rotAdd: () => {
    const used = [...new Set(rotation().map(x => x.r))], others = S.routines.filter(r => !used.includes(r));
    const add = r => () => { editRotation(l => l.push({ routineId: r.id })); toast(r.name + ' ajoutée ✓'); };
    const a = S.program.answers, A2 = { ...a, lvl: LEVELS.find(l => l.k === a.exp).lvl }, loc = a.place === 'home' ? 'home' : 'gym';
    const preset = (key, name) => ({ label: `✨ ${name}`, fn: () => {
      const b = buildSession(key, loc, A2, exByName);
      const r = { id: uid(), name, sub: SESSIONS[key].sub || '', items: b.items, programId: S.program.id, loc, est: b.est };
      S.routines.push(r); add(r)();
    } });
    menu('Ajouter à la rotation', [
      ...used.map(r => ({ label: `🔁 ${esc(r.name)} (encore une fois)`, fn: add(r) })),
      ...others.map(r => ({ label: `📋 ${esc(r.name)}`, fn: add(r) })),
      preset('upA', 'Haut du corps'), preset('loA', 'Jambes'), preset('abs', 'Abdos'), preset('push', 'Push'), preset('pull', 'Pull'), preset('fbA', 'Full body'), preset('cardio', 'Cardio & gainage'),
    ]);
  },
  programMenu: () => menu('Programme', [
    { label: 'Modifier mes réponses', fn: () => startWizard(S.program.answers) },
    { label: 'Nouveau questionnaire', fn: () => startWizard() },
    { label: 'Supprimer le programme', danger: true, fn: () => confirmSheet('Supprimer le programme ?', 'Les séances générées seront retirées. Tes routines et ton historique restent.', 'Supprimer', () => { S.routines = S.routines.filter(r => r.programId !== S.program.id); S.program = null; save(); render(); }) },
  ]),

  wkAddEx: () => openPicker('multi', ids => { const w = curW(); ids.forEach(id => w.entries.push(newEntry(id, 3))); save(); render(); setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 50); }),
  addSet: el => { const e = entry(el.dataset.e); const l = e.sets[e.sets.length - 1]; e.sets.push({ w: l ? l.w : '', r: l ? l.r : '', done: false, t: '' }); save(); render(); },
  check: el => {
    unlockAudio();
    const e = entry(el.dataset.e), s = e.sets[+el.dataset.i], x = ex(e.exId);
    if (!s.done) {
      if (S.active && S.active.pausedAt && !S.editing) A.wkPause();
      if (s.w === '' && s.phw) s.w = s.phw;
      if (s.r === '' && s.phr) s.r = s.phr;
      if (s.r === '' || isNaN(num(s.r))) return toast(x.kind === 't' ? 'Indique la durée' : 'Indique le nombre de reps');
      s.done = true; if (S.active && !S.editing) S.active.lastEntry = e.id;
      if (navigator.vibrate) navigator.vibrate(15); haptic('MEDIUM');
      if (S.active && !S.editing && S.settings.autoRest) startRest(s.t === 'W' ? Math.min(60, e.rest ?? S.settings.rest) : (e.rest ?? S.settings.rest));
    } else s.done = false;
    save(); render();
  },
  prevFill: el => { const e = entry(el.dataset.e), i = +el.dataset.i, p = (lastSets(e.exId, curW().id) || [])[i]; if (!p) return; e.sets[i].w = p.w; e.sets[i].r = p.r; save(); render(); },
  setMenu: el => {
    const e = entry(el.dataset.e), i = +el.dataset.i, s = e.sets[i];
    const setT = t => () => { s.t = t; save(); render(); };
    menu(`Série ${i + 1}`, [
      { label: 'Normale', fn: setT('') }, { label: '🟡 Échauffement', fn: setT('W') }, { label: '🟣 Drop set', fn: setT('D') }, { label: '🔴 Échec', fn: setT('F') },
      { label: 'Supprimer la série', danger: true, fn: () => { e.sets.splice(i, 1); if (!e.sets.length) curW().entries = curW().entries.filter(x => x !== e); save(); render(); } },
    ]);
  },
  exMenu: el => {
    const w = curW(), e = entry(el.dataset.e), idx = w.entries.indexOf(e), x = ex(e.exId);
    menu(x.name, [
      ...(x.kind === 'w' ? [{ label: '🔥 Ajouter des séries d\'échauffement', fn: () => addWarmup(e) }] : []),
      { label: e.note ? 'Modifier la note' : 'Ajouter une note', fn: () => promptSheet('Note', [{ k: 'n', label: 'Note', value: e.note }], v => { e.note = v.n.trim(); save(); render(); }) },
      { label: `Temps de repos (${fmtSec(e.rest ?? S.settings.rest)})`, fn: () => promptSheet('Temps de repos', [{ k: 's', label: 'Secondes', value: e.rest ?? S.settings.rest, mode: 'numeric' }], v => { const n = parseInt(v.s); e.rest = isNaN(n) ? null : n; save(); render(); }) },
      { label: 'Remplacer l\'exercice', fn: () => openPicker('single', id => { e.exId = id; save(); render(); }) },
      { label: 'Monter', fn: () => { if (idx > 0) { [w.entries[idx - 1], w.entries[idx]] = [w.entries[idx], w.entries[idx - 1]]; save(); render(); } } },
      { label: 'Descendre', fn: () => { if (idx < w.entries.length - 1) { [w.entries[idx + 1], w.entries[idx]] = [w.entries[idx], w.entries[idx + 1]]; save(); render(); } } },
      { label: 'Retirer l\'exercice', danger: true, fn: () => { w.entries.splice(idx, 1); save(); render(); } },
    ]);
  },
  pickLoc: () => {
    const w = curW();
    menu('Où es-tu ?', [
      ...S.gyms.map(g => ({ label: `📍 ${esc(g.name)}${w.gymId === g.id ? ' ✓' : ''}`, fn: () => { w.gymId = g.id; save(); render(); } })),
      { label: `🏠 Maison${w.gymId === 'home' ? ' ✓' : ''}`, fn: () => { w.gymId = 'home'; save(); render(); } },
      { label: `🌳 Extérieur${w.gymId === 'out' ? ' ✓' : ''}`, fn: () => { w.gymId = 'out'; save(); render(); } },
      { label: '+ Ajouter une salle', fn: () => { ui.focus = false; A.newGym(); } },
    ]);
  },
  wkCancel: () => confirmSheet('Annuler la séance ?', `La séance « ${esc(S.active.name)} » sera supprimée et ne sera pas enregistrée dans ton historique.`, 'Oui, annuler la séance', () => { S.active = null; ui.focus = false; stopRest(); save(); render(); updateWake(); toast('Séance annulée'); }, 'Non, continuer'),
  wkPause: () => {
    const w = S.active; if (!w) return;
    if (w.pausedAt) {
      w.pausedTotal = (w.pausedTotal || 0) + Date.now() - w.pausedAt; w.pausedAt = null;
      if (w.restLeft) { startRest(w.restLeft, w.restWarm); rest.total = w.restTotal || w.restLeft; w.restLeft = null; }
      toast('C\'est reparti 💪');
    } else {
      w.pausedAt = Date.now();
      if (rest && rest.end > Date.now()) { w.restLeft = Math.ceil((rest.end - Date.now()) / 1000); w.restTotal = rest.total; w.restWarm = rest.warm; } else w.restLeft = null;
      stopRest(); toast('Séance en pause ⏸');
    }
    haptic('LIGHT'); save(); render(); updateWake();
  },
  wkFinish: () => {
    const left = S.active.entries.reduce((a, e) => a + e.sets.filter(s => !s.done).length, 0);
    if (left) confirmSheet('Terminer la séance ?', `${plural(left, 'série')} non validée${left > 1 ? 's' : ''} ser${left > 1 ? 'ont' : 'a'} ignorée${left > 1 ? 's' : ''}.`, 'Terminer', finishWorkout);
    else finishWorkout();
  },
  editCancel: () => { if (A._editBackup) { const i = S.workouts.findIndex(w => w.id === S.editing); S.workouts[i] = A._editBackup; } S.editing = null; A._editBackup = null; save(); render(); },
  editSave: () => { const w = curW(); w.entries.forEach(e => e.sets = e.sets.filter(s => s.done)); w.entries = w.entries.filter(e => e.sets.length); w.entries.forEach(e => e.sets.forEach(s => { delete s.phw; delete s.phr; })); S.editing = null; A._editBackup = null; save(); render(); toast('Séance mise à jour'); },

  openWorkout: el => { closeSheet(true); go({ type: 'workout', id: el.dataset.id }); },
  woMenu: el => {
    const w = S.workouts.find(x => x.id === el.dataset.id);
    menu(w.name, [
      { label: 'Modifier la séance', fn: () => { A._editBackup = JSON.parse(JSON.stringify(w)); S.editing = w.id; render(); window.scrollTo(0, 0); } },
      { label: 'Enregistrer comme modèle', fn: () => A.saveAsRoutine({ dataset: { id: w.id } }) },
      { label: 'Supprimer la séance', danger: true, fn: () => confirmSheet('Supprimer cette séance ?', 'Action irréversible.', 'Supprimer', () => { S.workouts = S.workouts.filter(x => x.id !== w.id); rewindRotation(w); save(); back(); }) },
    ]);
  },
  repeatWorkout: el => { const w = S.workouts.find(x => x.id === el.dataset.id); startWorkout(w.name, entriesFromWorkout(w), S.routines.find(r => r.id === w.routineId), w.mode === 'street'); },
  shareWorkout: async el => {
    const w = S.workouts.find(x => x.id === el.dataset.id);
    const txt = `💪 ${w.name} — ${fmtDate(w.start, { weekday: 'long', day: 'numeric', month: 'long' })}\n⏱ ${fmtDur((w.end || w.start) - w.start)} · ${plural(woSets(w), 'série')} · ${fmtN(woVolume(w), 0)} ${U()}\n\n` +
      w.entries.map(e => `• ${ex(e.exId).name} : ${workSets(e).map(s => ex(e.exId).kind === 't' ? fmtSec(num(s.r)) : (s.w !== '' ? fmtN(num(s.w)) + '×' : '') + s.r).join(', ')}${e.sets.some(s => s.pr) ? ' 🏆' : ''}`).join('\n');
    if (navigator.share) { try { await navigator.share({ text: txt }); } catch (e) {} }
    else { try { await navigator.clipboard.writeText(txt); toast('Copié dans le presse-papier'); } catch (e) {} }
  },
  saveAsRoutine: el => {
    const w = S.workouts.find(x => x.id === el.dataset.id); closeSheet(true);
    promptSheet('Nouveau modèle', [{ k: 'n', label: 'Nom', value: w.name }], v => {
      const r = { id: uid(), name: v.n.trim() || w.name, loc: w.gymId === 'home' ? 'home' : 'gym', items: w.entries.map(e => ({ exId: e.exId, sets: e.sets.filter(s => s.t !== 'W').length || 1, reps: e.target || '', rest: e.rest ?? '' })) };
      S.routines.push(r); w.routineId = w.routineId || r.id; save(); toast('Séance enregistrée'); render();
    });
  },

  openEx: el => { if (S.editing) return; closeSheet(true); picker = null; if (S.active && ui.focus) ui.focus = false; go({ type: 'exercise', id: el.dataset.id }); },
  statMetric: el => { ui.statMetric = el.dataset.k; render(); },
  statsTab: el => { ui.statsTab = el.dataset.k; render(); },
  pickStatEx: () => openPicker('single', id => go({ type: 'exercise', id })),
  editExercise: el => exerciseForm(ex(el.dataset.id)),
  newExercise: () => exerciseForm(null, () => render()),
  delExercise: el => {
    const id = el.dataset.id, used = S.workouts.some(w => w.entries.some(e => e.exId === id));
    closeSheet(true);
    confirmSheet('Supprimer l\'exercice ?', used ? 'Il apparaît dans ton historique : les séances passées le garderont sous « Exercice supprimé ».' : 'Il sera retiré de tes routines.', 'Supprimer', () => {
      S.exercises = S.exercises.filter(e => e.id !== id); S.routines.forEach(r => { r.items = r.items.filter(i => i.exId !== id); if (r.street) r.street = r.street.filter(i => i.exId !== id); }); save(); R.stack.pop(); render();
    });
  },
  exFilter: el => { ui.exFilter = el.dataset.k; render(); },
  pickM: el => { picker.m = el.dataset.k; renderPicker(); },
  pickEx: el => {
    const id = el.dataset.id;
    if (picker.mode === 'single') { const fn = picker.fn; picker = null; closeSheet(); fn(id); return; }
    const i = picker.sel.indexOf(id); i >= 0 ? picker.sel.splice(i, 1) : picker.sel.push(id); renderPicker();
  },
  pickOk: () => { if (!picker.sel.length) return toast('Sélectionne au moins un exercice'); const { fn, sel } = picker; picker = null; closeSheet(); fn(sel); },
  pickNew: () => { const p = picker; exerciseForm(null, n => { if (p.mode === 'single') { picker = null; p.fn(n.id); return; } openPicker(p.mode, p.fn); picker.sel = [...p.sel, n.id]; renderPicker(); }); },

  bwAdd: () => {
    const w = num($('#bwIn').value); if (!w) return toast('Poids invalide');
    const d = $('#bwDate').value ? new Date($('#bwDate').value + 'T12:00').getTime() : Date.now();
    S.body = S.body.filter(b => startOfDay(b.date) !== startOfDay(d)); S.body.push({ id: uid(), date: d, w }); save(); render(); toast('Pesée enregistrée');
  },
  bwDel: el => { S.body = S.body.filter(b => b.id !== el.dataset.id); save(); render(); },
  bwRange: el => { ui.bwRange = +el.dataset.k; render(); },
  openBody: () => { closeSheet(true); R.tab = 'stats'; ui.statsTab = 'body'; R.stack = []; render(); window.scrollTo(0, 0); },
  measureSel: el => { ui.measure = el.dataset.k; render(); },
  addMeasure: () => {
    const last = [...S.measures].sort((a, b) => b.date - a.date)[0] || { vals: {} };
    promptSheet('Mensurations', MEASURES.map(([k, l]) => ({ k, label: l + (k === 'mg' ? '' : ' (cm)'), value: last.vals[k] ?? '', mode: 'decimal' })), v => {
      const vals = {}; MEASURES.forEach(([k]) => { if (!isNaN(num(v[k]))) vals[k] = num(v[k]); });
      if (!Object.keys(vals).length) return;
      S.measures = S.measures.filter(m => startOfDay(m.date) !== startOfDay(Date.now())); S.measures.push({ id: uid(), date: Date.now(), vals }); save(); render(); toast('Mensurations enregistrées');
    });
  },

  water: el => { const k = dayKey(Date.now()); S.water[k] = Math.max(0, (S.water[k] || 0) + +el.dataset.d); save(); render(); if (+el.dataset.d > 0 && S.water[k] === S.settings.waterGoal) toast('Objectif hydratation atteint 💧'); },
  editWidgets: () => editWidgetsSheet(),
  wMove: el => { const i = +el.dataset.i, j = i + +el.dataset.d; if (j < 0 || j >= S.widgets.length) return; [S.widgets[i], S.widgets[j]] = [S.widgets[j], S.widgets[i]]; save(); render(); editWidgetsSheet(); },
  wToggle: el => { const w = S.widgets[+el.dataset.i]; w.on = !w.on; save(); render(); editWidgetsSheet(); },

  profileSet: el => { S.profile[el.dataset.k] = el.dataset.v; save(); render(); },
  set: el => { S.settings[el.dataset.k] = el.dataset.v; save(); render(); },
  toggle: el => { const k = el.dataset.k; S.settings[k] = !S.settings[k]; save(); render(); updateWake(); if (k === 'sound' && rest && rest.end > Date.now()) { nat('RestSound', 'stop'); scheduleRestNotif(rest.end); } },
  testSound: () => { unlockAudio(); if (NATIVE) { nat('RestSound', 'start', { at: 0 }); setTimeout(() => { if (rest && rest.end > Date.now()) nat('RestSound', 'start', { at: rest.end }); }, 3200); } restBell(); },

  newGym: () => openGymSearch(),
  openGym: el => { closeSheet(true); go({ type: 'gym', id: el.dataset.id }); },
  gymFav: el => { S.gyms.forEach(g => g.fav = g.id === el.dataset.id); save(); render(); toast('Salle principale ⭐'); },
  gymMaps: el => { const g = gymById(el.dataset.id); location.href = g.lat ? `https://maps.apple.com/?daddr=${g.lat},${g.lng}&q=${encodeURIComponent(g.name)}` : `https://maps.apple.com/?q=${encodeURIComponent(g.address || g.name)}`; },
  gymLocate: el => {
    const g = gymById(el.dataset.id);
    if (!navigator.geolocation) return toast('Position indisponible');
    toast('Localisation…');
    navigator.geolocation.getCurrentPosition(p => { g.lat = p.coords.latitude; g.lng = p.coords.longitude; save(); render(); toast('Position de la salle enregistrée 📍'); }, () => toast('Autorise la localisation (Réglages › Confidentialité › Service de localisation)'), { enableHighAccuracy: true, timeout: 15000 });
  },
  delGym: el => confirmSheet('Supprimer la salle ?', 'Tes séances restent dans l\'historique.', 'Supprimer', () => { S.gyms = S.gyms.filter(g => g.id !== el.dataset.id); if (S.gyms.length && !S.gyms.some(g => g.fav)) S.gyms[0].fav = true; save(); back(); }),
  findGym: () => { location.href = 'https://maps.apple.com/?q=' + encodeURIComponent('salle de sport'); },

  bagToggle: el => { const b = S.bag.find(x => x.id === el.dataset.id); b.done = !b.done; save(); render(); if (S.bag.every(x => x.done)) toast('Sac prêt ! 🎒'); },
  bagDel: el => { S.bag = S.bag.filter(x => x.id !== el.dataset.id); save(); render(); },
  bagAdd: () => { const v = $('#bagIn').value.trim(); if (!v) return; S.bag.push({ id: uid(), label: v, done: false }); save(); render(); },
  bagReset: () => { S.bag.forEach(b => b.done = false); save(); render(); },

  ivStart: el => { unlockAudio(); const ph = ivBuild(el.dataset.k); iv = { ph, i: 0, end: Date.now() + ph[0].s * 1000, paused: false }; ivRender(); updateWake(); },
  ivPause: () => { if (!iv) return; if (iv.paused) { iv.end = Date.now() + iv.remain * 1000; iv.paused = false; } else { iv.remain = Math.max(0, (iv.end - Date.now()) / 1000); iv.paused = true; } ivRender(); },
  ivStop: () => { iv = null; ivRender(); updateWake(); },

  restAdd: el => { if (!rest) return; rest.end += +el.dataset.s * 1000; rest.total = Math.max(rest.total + +el.dataset.s, 1); localStorage.setItem(KEY + '.rest', JSON.stringify(rest)); scheduleRestNotif(rest.end); renderRest(); liveSync(); },
  restSkip: () => { const k = rest && rest.warm; stopRest(); if (k != null) warmDone(k); },
  warmGo: el => { const w = S.active, k = +el.dataset.i; unlockAudio(); if (w.pausedAt) A.wkPause(); startRest(w.warm.steps[k].sec, k); render(); },
  warmTick: el => { const s = S.active.warm.steps[+el.dataset.i]; if (rest && rest.warm === +el.dataset.i) stopRest(); s.done = !s.done; haptic('LIGHT'); save(); render(); },
  warmHide: () => { const m = S.active.warm; if (!m.hide && rest && rest.warm != null) stopRest(); m.hide = !m.hide; save(); render(); },
  warmSets: el => { const w = S.active, e = w.entries.find(x => x.id === el.dataset.e); if (e && addWarmup(e)) warmDone(+el.dataset.i); },
  freeRest: el => { unlockAudio(); startRest(+el.dataset.s); },

  export: () => shareFile(`muscu-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ ...S, spotify: undefined, potes: undefined }), 'application/json'),
  exportCsv: () => {
    const rows = [['date', 'seance', 'lieu', 'exercice', 'muscle', 'serie', 'type', 'poids', 'reps', 'e1rm']];
    for (const w of sortedWorkouts().reverse()) for (const e of w.entries) e.sets.forEach((s, i) => rows.push([new Date(w.start).toISOString(), w.name, locLabel(w).replace(/^\S+ /, ''), ex(e.exId).name, ex(e.exId).muscle, i + 1, s.t || 'N', s.w, s.r, fmtN(e1rm(num(s.w), num(s.r)), 1)]));
    return shareFile(`muscu-${new Date().toISOString().slice(0, 10)}.csv`, rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  },
  import: () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      try {
        const d = JSON.parse(await inp.files[0].text());
        if (!d.exercises || !d.workouts) throw new Error();
        confirmSheet('Importer cette sauvegarde ?', `${d.workouts.length} séances, ${d.exercises.length} exercices. Tes données actuelles seront remplacées.`, 'Importer', () => { d.potes = S.potes; S = d; migrate(); if (S.program || S.workouts.length) S.onboarded = true; save(); ui.wz = null; R = { tab: 'home', stack: [] }; render(); toast('Sauvegarde importée ✓'); });
      } catch (e) { toast('Fichier invalide'); }
    };
    inp.click();
  },
  reset: () => confirmSheet('Tout effacer ?', 'Séances, programme, routines, pesées, salles et exercices perso seront supprimés définitivement.', 'Tout effacer', () => { nat('Vault', 'clear'); if (S.potes) { potesCall('quitter', { p_cle: S.potes.cle }).catch(() => {}); potes.g = null; potes.sent = ''; potesKeep(); } S = freshState(); migrate(); stopRest(); save(); R = { tab: 'home', stack: [] }; ui.focus = false; render(); }),
};

/* ================= Events ================= */
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  const fn = A[el.dataset.a]; if (fn) { ev.preventDefault(); fn(el, ev); }
});
document.addEventListener('input', ev => {
  const el = ev.target, k = el.dataset.in; if (!k) return;
  const parts = k.split(':');
  if (parts[0] === 'set') { const e = entry(parts[1]); e.sets[+parts[2]][parts[3]] = el.value.trim(); save(); const st = $('#wkstats'); if (st) st.textContent = wkStatsLine(curW()); }
  else if (k === 'wkName') { curW().name = el.value; save(); }
  else if (k === 'wkNote') { curW().note = el.value; save(); }
  else if (k === 'wkStart') { const w = curW(), dur = (w.end || w.start) - w.start, t = new Date(el.value).getTime(); if (!isNaN(t)) { w.start = t; w.end = t + dur; save(); } }
  else if (k === 'wkDur') { const w = curW(), m = parseInt(el.value); if (!isNaN(m)) { w.end = w.start + m * 60000; save(); } }
  else if (k === 'rName') { S.routines.find(x => x.id === page().id).name = el.value; save(); }
  else if (parts[0] === 'ri') { const r = S.routines.find(x => x.id === page().id); const it = editItems(r)[+parts[1]]; it[parts[2]] = parts[2] === 'reps' ? el.value : (el.value === '' ? '' : parseInt(el.value) || 0); r.est = routineEst(r); save(); }
  else if (k === 'setting:spotifyId') { S.settings.spotifyId = el.value.trim(); save(); }
  else if (parts[0] === 'setting') { const v = num(el.value); if (!isNaN(v)) { S.settings[parts[1]] = v; save(); } }
  else if (parts[0] === 'profile') { if (parts[1] === 'weight') { const w = num(el.value); if (w) { S.body = S.body.filter(b => startOfDay(b.date) !== startOfDay(Date.now())); S.body.push({ id: uid(), date: Date.now(), w }); } } else S.profile[parts[1]] = el.value; save(); }
  else if (parts[0] === 'gym') { const g = gymById(parts[1]); g[parts[2]] = el.value; save(); }
  else if (parts[0] === 'wz') { ui.wz.a[parts[1]] = el.value; wzRefresh(); }
  else if (k === 'histFilter') { ui.histFilter = el.value; $('#histList').innerHTML = historyList(sortedWorkouts()); }
  else if (k === 'exSearch') { ui.exSearch = el.value; $('#libList').innerHTML = libList(); }
  else if (k === 'pickQ') { picker.q = el.value; renderPicker(); }
  else if (k === 'gsQ') { ui.gs.q = el.value; gsQueue(); }
  else if (k === 'calc1') calc1Out();
  else if (k === 'plates') platesOut();
});
document.addEventListener('change', ev => { if (ev.target.matches('select[data-in^="profile:"]')) render(); });
document.addEventListener('focusin', ev => { if (ev.target.matches('.sets input')) setTimeout(() => ev.target.select(), 0); });
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter') return;
  if (ev.target.id === 'bagIn') return A.bagAdd();
  if (ev.target.id === 'gsq') { clearTimeout(gsTimer); gsSearch(ui.gs.q); ev.target.blur(); return; }
  if (ev.target.matches('.big-text, .bignum input')) return A.wzNext();
  if (!ev.target.matches('.sets input')) return;
  ev.preventDefault(); const all = [...document.querySelectorAll('.sets input')]; const n = all[all.indexOf(ev.target) + 1]; n ? n.focus() : ev.target.blur();
});
let dragY = null;
document.addEventListener('touchstart', ev => { const h = ev.target.closest('.sheet-head, .grabber'); dragY = h ? ev.touches[0].clientY : null; }, { passive: true });
document.addEventListener('touchmove', ev => { if (dragY == null) return; const dy = ev.touches[0].clientY - dragY, sh = $('.sheet'); if (sh && dy > 0) { sh.style.transition = 'none'; sh.style.transform = `translateY(${dy}px)`; } }, { passive: true });
document.addEventListener('touchend', ev => { if (dragY == null) return; const sh = $('.sheet'); const dy = ev.changedTouches[0].clientY - dragY; dragY = null; if (!sh) return; sh.style.transition = ''; if (dy > 90) { picker = null; closeSheet(); } else sh.style.transform = ''; });

if ('serviceWorker' in navigator && !NATIVE && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
if (rest && rest.end > Date.now()) scheduleRestNotif(rest.end); // appli rouverte pendant un repos
if (!S.onboarded && !S.active) startWizard(null, true); else render();
updateWake();
