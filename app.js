'use strict';
/* ================= Store ================= */
const KEY = 'muscu.v1';
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const DEFAULT_SETTINGS = { unit: 'kg', rest: 90, autoRest: true, sound: true, bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], theme: 'dark', wake: true, weekGoal: 4 };

function freshState() {
  const exercises = DEFAULT_EXERCISES.map(([name, muscle, equip, kind]) => ({ id: uid(), name, muscle, equip, kind: kind || 'w' }));
  const byName = n => exercises.find(e => e.name === n).id;
  const routines = DEFAULT_ROUTINES.map(r => ({ id: uid(), name: r.name, items: r.items.map(([n, sets, reps, rest]) => ({ exId: byName(n), sets, reps, rest })) }));
  return { v: 1, exercises, routines, workouts: [], body: [], active: null, settings: { ...DEFAULT_SETTINGS } };
}
let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
if (!S || !S.exercises) S = freshState();
S.settings = { ...DEFAULT_SETTINGS, ...S.settings };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Stockage plein !'); } };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ================= Helpers ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { if (v === '' || v == null) return NaN; return parseFloat(String(v).replace(',', '.')); };
const fmtN = (x, d = 2) => (x == null || isNaN(x)) ? '–' : Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d });
const U = () => S.settings.unit;
const ex = id => S.exercises.find(e => e.id === id) || { id, name: 'Exercice supprimé', muscle: '', equip: '', kind: 'w' };
const e1rm = (w, r) => (!w || !r) ? 0 : r === 1 ? w : w * (1 + r / 30);
const DAY = 864e5;
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const startOfWeek = t => { const d = new Date(startOfDay(t)); const wd = (d.getDay() + 6) % 7; return d.getTime() - wd * DAY; };
const fmtDate = (t, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('fr-FR', o);
const fmtTime = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fmtDur = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const fmtClock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };
const fmtSec = s => s >= 60 ? fmtClock(s) : s + ' s';
const doneSets = e => e.sets.filter(s => s.done);
const workSets = e => e.sets.filter(s => s.done && s.t !== 'W');
const setVol = s => (num(s.w) || 0) * (num(s.r) || 0);
const woVolume = w => w.entries.reduce((a, e) => ex(e.exId).kind === 't' ? a : a + workSets(e).reduce((b, s) => b + setVol(s), 0), 0);
const woSets = w => w.entries.reduce((a, e) => a + workSets(e).length, 0);
const sortedWorkouts = () => [...S.workouts].sort((a, b) => b.start - a.start);
const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ================= Analytics ================= */
function exHistory(exId, excludeId) {
  // Sessions (chronologique) pour un exercice
  const out = [];
  for (const w of S.workouts) {
    if (w.id === excludeId) continue;
    for (const e of w.entries) {
      if (e.exId !== exId) continue;
      const sets = workSets(e);
      if (!sets.length) continue;
      let best1 = 0, maxW = 0, vol = 0, maxR = 0, bestSetVol = 0;
      for (const s of sets) {
        const W = num(s.w) || 0, R = num(s.r) || 0;
        best1 = Math.max(best1, e1rm(W, R)); maxW = Math.max(maxW, W); maxR = Math.max(maxR, R);
        vol += W * R; bestSetVol = Math.max(bestSetVol, W * R);
      }
      out.push({ wid: w.id, date: w.start, sets: e.sets.filter(s => s.done), best1, maxW, vol, maxR, bestSetVol });
    }
  }
  return out.sort((a, b) => a.date - b.date);
}
function exRecords(exId, excludeId) {
  const h = exHistory(exId, excludeId);
  return h.reduce((r, x) => ({ best1: Math.max(r.best1, x.best1), maxW: Math.max(r.maxW, x.maxW), maxR: Math.max(r.maxR, x.maxR), bestVol: Math.max(r.bestVol, x.vol), n: r.n + 1 }), { best1: 0, maxW: 0, maxR: 0, bestVol: 0, n: 0 });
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
  if (!weeks.has(wk)) wk -= 7 * DAY; // la semaine en cours ne casse pas la série
  while (weeks.has(wk)) { n++; wk -= 7 * DAY; }
  return n;
}

/* ================= Charts (SVG) ================= */
function niceRange(min, max) {
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.12; return [Math.max(0, min - pad), max + pad];
}
function lineChart(pts, { h = 170, fmt = v => fmtN(v, 0) } = {}) {
  if (pts.length < 2) return `<div class="empty small">${pts.length ? 'Encore une séance pour voir la courbe.' : 'Pas encore de données.'}</div>`;
  const W = 340, L = 32, R = 8, T = 10, B = 22;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const [y0, y1] = niceRange(Math.min(...ys), Math.max(...ys));
  const X = x => L + (x1 === x0 ? 0.5 : (x - x0) / (x1 - x0)) * (W - L - R);
  const Y = y => T + (1 - (y - y0) / (y1 - y0)) * (h - T - B);
  let g = '';
  for (let i = 0; i <= 3; i++) { const v = y0 + (y1 - y0) * i / 3; g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 5}" y="${Y(v) + 3}" text-anchor="end">${fmt(v)}</text>`; }
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const area = `${d}L${X(x1)},${h - B}L${X(x0)},${h - B}Z`;
  const lbl = [pts[0], pts[pts.length - 1]].map((p, i) => `<text x="${X(p.x)}" y="${h - 6}" text-anchor="${i ? 'end' : 'start'}">${fmtDate(p.x, { day: 'numeric', month: 'short' })}</text>`).join('');
  const dots = pts.length <= 40 ? pts.map(p => `<circle class="dot" cx="${X(p.x)}" cy="${Y(p.y)}" r="2.6"/>`).join('') : '';
  return `<svg class="chart" viewBox="0 0 ${W} ${h}">${g}<path class="ar" d="${area}"/><path class="ln" d="${d}"/>${dots}${lbl}</svg>`;
}
function barChart(vals, { h = 140, fmt = v => fmtN(v, 0) } = {}) {
  const W = 340, L = 4, R = 4, T = 14, B = 20, n = vals.length;
  const max = Math.max(1, ...vals.map(v => v.y));
  const bw = (W - L - R) / n;
  return `<svg class="chart" viewBox="0 0 ${W} ${h}">` + vals.map((v, i) => {
    const bh = (v.y / max) * (h - T - B), x = L + i * bw + bw * 0.18;
    return `<rect class="bar ${v.dim ? 'dim' : ''}" x="${x}" y="${h - B - bh}" width="${bw * 0.64}" height="${Math.max(bh, v.y ? 2 : 0)}" rx="3"/>` +
      `<text x="${x + bw * 0.32}" y="${h - 6}" text-anchor="middle">${esc(v.label)}</text>` +
      (v.y && v.showV ? `<text x="${x + bw * 0.32}" y="${h - B - bh - 4}" text-anchor="middle">${fmt(v.y)}</text>` : '');
  }).join('') + '</svg>';
}

/* ================= Icons ================= */
const I = {
  train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16M7 15l4-5 3 3 5-7"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
};

/* ================= Router ================= */
let R = { tab: 'train', stack: [] }; // stack: [{type, id, ...}]
const page = () => R.stack[R.stack.length - 1];
function go(p) { R.stack.push(p); render(); window.scrollTo(0, 0); }
function back() { R.stack.pop(); render(); window.scrollTo(0, 0); }
let ui = { histFilter: '', exFilter: 'Tous', exSearch: '', statMetric: 'best1', bwRange: 90 };

/* ================= Views ================= */
function topbar(title, { backBtn = false, right = '' } = {}) {
  return `<div class="top">${backBtn ? `<button class="icon-btn" data-a="back">‹</button>` : ''}<h1 class="grow ell" style="${backBtn ? 'font-size:24px' : ''}">${esc(title)}</h1>${right}</div>`;
}

function viewTrain() {
  if (S.active) return viewWorkout(S.active, 'active');
  const now = Date.now(), wk0 = startOfWeek(now);
  const thisWeek = S.workouts.filter(w => w.start >= wk0);
  const goal = S.settings.weekGoal;
  const last = sortedWorkouts()[0];
  let h = topbar(greeting());
  h += `<div class="grid3">
    <div class="stat"><b>${thisWeek.length}<span class="dim" style="font-size:16px">/${goal}</span></b><span>Cette semaine</span></div>
    <div class="stat"><b>${weekStreak()}</b><span>Semaines d'affilée</span></div>
    <div class="stat"><b>${fmtN(thisWeek.reduce((a, w) => a + woVolume(w), 0) / 1000, 1)}<span class="dim" style="font-size:14px"> t</span></b><span>Volume semaine</span></div>
  </div>`;
  h += `<div style="margin-top:16px"><button class="btn primary" data-a="startEmpty">Démarrer une séance libre</button></div>`;
  if (last) h += `<p class="small muted center" style="margin-top:10px">Dernière séance : ${esc(last.name)} · ${relDay(last.start)}</p>`;
  h += `<div class="row between"><h2>Routines</h2><button class="link small" data-a="newRoutine" style="margin-top:18px">+ Nouvelle</button></div>`;
  if (!S.routines.length) h += `<div class="card empty small">Crée ta première routine pour démarrer plus vite.</div>`;
  h += S.routines.map(r => {
    const lastDone = sortedWorkouts().find(w => w.routineId === r.id);
    return `<div class="card" style="margin-bottom:10px">
      <div class="row"><div class="grow"><h3 class="ell">${esc(r.name)}</h3>
        <p class="small muted ell" style="margin-top:3px">${r.items.map(i => esc(ex(i.exId).name)).join(' · ') || 'Aucun exercice'}</p>
        <p class="tiny dim" style="margin-top:4px">${plural(r.items.length, 'exercice')}${lastDone ? ' · faite ' + relDay(lastDone.start) : ''}</p></div>
        <button class="icon-btn" data-a="editRoutine" data-id="${r.id}" aria-label="Modifier">⋯</button></div>
      <button class="btn sm primary" style="width:100%;margin-top:12px" data-a="startRoutine" data-id="${r.id}">Commencer</button></div>`;
  }).join('');
  return h;
}
function greeting() { const h = new Date().getHours(); return h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir'; }
function relDay(t) { const d = Math.round((startOfDay(Date.now()) - startOfDay(t)) / DAY); return d === 0 ? "aujourd'hui" : d === 1 ? 'hier' : d < 7 ? `il y a ${d} jours` : fmtDate(t, { day: 'numeric', month: 'short' }); }

function viewWorkout(w, mode) {
  const isActive = mode === 'active';
  let h = `<div class="wk-head">
    ${isActive ? `<button class="btn sm" data-a="wkCancel">Annuler</button>` : `<button class="icon-btn" data-a="editCancel">‹</button>`}
    <div class="grow center num" id="wkclock" style="font-weight:600;color:var(--fg2)">${isActive ? fmtClock((Date.now() - w.start) / 1000) : 'Modification'}</div>
    <button class="btn sm primary" data-a="${isActive ? 'wkFinish' : 'editSave'}">${isActive ? 'Terminer' : 'Enregistrer'}</button></div>`;
  h += `<div style="margin-top:14px"><input class="wk-name" data-in="wkName" value="${esc(w.name)}" placeholder="Nom de la séance"/>`;
  h += `<p class="small muted">${fmtDate(w.start, { weekday: 'long', day: 'numeric', month: 'long' })} · ${fmtTime(w.start)} · <span id="wkstats">${wkStatsLine(w)}</span></p>`;
  if (!isActive) h += `<div class="grid2" style="margin-top:10px"><label class="field"><span>Début</span><input type="datetime-local" data-in="wkStart" value="${toLocalInput(w.start)}"/></label><label class="field"><span>Durée (min)</span><input inputmode="numeric" data-in="wkDur" value="${Math.round(((w.end || w.start) - w.start) / 60000)}"/></label></div>`;
  h += `</div>`;
  if (!w.entries.length) h += `<div class="empty"><div class="big">🏋️</div>Ajoute ton premier exercice.</div>`;
  h += w.entries.map((e, ei) => entryBlock(w, e, ei)).join('');
  h += `<div style="margin-top:22px" class="stack"><button class="btn" data-a="wkAddEx">+ Ajouter un exercice</button>
    <textarea data-in="wkNote" placeholder="Notes de séance (ressenti, énergie, sommeil…)">${esc(w.note || '')}</textarea></div>`;
  return h;
}
function toLocalInput(t) { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
function wkStatsLine(w) { return `${plural(woSets(w), 'série')} · ${fmtN(woVolume(w), 0)} ${U()}`; }

function entryBlock(w, e, ei) {
  const x = ex(e.exId), prev = lastSets(e.exId, w.id) || [];
  const isT = x.kind === 't', isR = x.kind === 'r';
  let h = `<div class="ex" data-entry="${e.id}"><div class="ex-title"><button class="grow" style="text-align:left" data-a="openEx" data-id="${x.id}"><h3 class="ell">${esc(x.name)}</h3>
    <p class="tiny dim">${esc(x.muscle)}${e.target ? ' · objectif ' + esc(e.target) : ''} · repos ${fmtSec(e.rest ?? S.settings.rest)}</p></button>
    <button class="icon-btn" data-a="exMenu" data-e="${e.id}">⋯</button></div>`;
  if (e.note) h += `<div class="ex-note muted">${esc(e.note)}</div>`;
  h += `<table class="sets"><thead><tr><th style="width:40px">Série</th><th>Précédent</th>${isT ? '' : `<th style="width:23%">${isR ? '+' + U() : U()}</th>`}<th style="width:${isT ? 30 : 19}%">${isT ? 'Secondes' : 'Reps'}</th><th style="width:44px">✓</th></tr></thead><tbody>`;
  let n = 0;
  e.sets.forEach((s, i) => {
    const label = s.t === 'W' ? 'É' : s.t === 'D' ? 'D' : s.t === 'F' ? 'F' : ++n;
    const p = prev[i];
    const phW = s.w === '' ? (p ? p.w : (e.sets[i - 1] && (e.sets[i - 1].w || e.sets[i - 1].phw)) || '') : '';
    const phR = s.r === '' ? (p ? p.r : (e.sets[i - 1] && (e.sets[i - 1].r || e.sets[i - 1].phr)) || '') : '';
    s.phw = phW; s.phr = phR;
    const prevTxt = p ? (isT ? fmtSec(num(p.r)) : `${p.w !== '' && p.w != null ? fmtN(num(p.w)) + (isR ? '+' : '×') : ''}${p.r}`) : '–';
    h += `<tr class="${s.done ? 'done' : ''}">
      <td><button class="setn ${s.t || ''}" data-a="setMenu" data-e="${e.id}" data-i="${i}">${label}</button>${s.pr ? '<div class="tiny pr">PR</div>' : ''}</td>
      <td class="prev"><button data-a="prevFill" data-e="${e.id}" data-i="${i}">${prevTxt}</button></td>
      ${isT ? '' : `<td><input inputmode="decimal" data-in="set:${e.id}:${i}:w" value="${esc(s.w)}" placeholder="${esc(phW)}"/></td>`}
      <td><input inputmode="numeric" data-in="set:${e.id}:${i}:r" value="${esc(s.r)}" placeholder="${esc(phR)}"/></td>
      <td><button class="check" data-a="check" data-e="${e.id}" data-i="${i}">✓</button></td></tr>`;
  });
  h += `</tbody></table><button class="btn sm ghost" style="width:100%;margin-top:4px;color:var(--fg2)" data-a="addSet" data-e="${e.id}">+ Série</button></div>`;
  return h;
}

function viewRoutine(r) {
  let h = topbar('Routine', { backBtn: true, right: `<button class="btn sm primary" data-a="startRoutine" data-id="${r.id}">Go</button>` });
  h += `<input data-in="rName" value="${esc(r.name)}" placeholder="Nom de la routine" style="font-size:20px;font-weight:700"/>`;
  h += `<h2>Exercices</h2>`;
  if (!r.items.length) h += `<div class="card empty small">Aucun exercice pour l'instant.</div>`;
  h += r.items.map((it, i) => `<div class="card" style="margin-bottom:8px">
    <div class="row"><h3 class="grow ell">${esc(ex(it.exId).name)}</h3>
      <button class="icon-btn" data-a="riMove" data-i="${i}" data-d="-1">↑</button><button class="icon-btn" data-a="riMove" data-i="${i}" data-d="1">↓</button><button class="icon-btn" data-a="riDel" data-i="${i}" style="color:var(--danger)">×</button></div>
    <div class="grid3" style="margin-top:10px">
      <label class="field"><span>Séries</span><input inputmode="numeric" data-in="ri:${i}:sets" value="${it.sets}"/></label>
      <label class="field"><span>${ex(it.exId).kind === 't' ? 'Durée' : 'Reps'}</span><input data-in="ri:${i}:reps" value="${esc(it.reps || '')}" placeholder="8-12"/></label>
      <label class="field"><span>Repos (s)</span><input inputmode="numeric" data-in="ri:${i}:rest" value="${it.rest ?? ''}" placeholder="${S.settings.rest}"/></label>
    </div></div>`).join('');
  h += `<div class="stack" style="margin-top:14px"><button class="btn" data-a="riAdd">+ Ajouter des exercices</button>
    <button class="btn" data-a="dupRoutine" data-id="${r.id}">Dupliquer</button>
    <button class="btn danger" data-a="delRoutine" data-id="${r.id}">Supprimer la routine</button></div>`;
  return h;
}

function viewHistory() {
  const list = sortedWorkouts();
  let h = topbar('Historique');
  // Heatmap 16 semaines
  const wk0 = startOfWeek(Date.now()) - 15 * 7 * DAY, days = {};
  for (const w of S.workouts) { const d = startOfDay(w.start); days[d] = (days[d] || 0) + 1; }
  let cells = '', today = startOfDay(Date.now());
  for (let i = 0; i < 16 * 7; i++) { const d = startOfDay(wk0 + i * DAY + DAY / 2); cells += `<i class="${days[d] ? 'l2' : ''} ${d === today ? 'today' : ''}" style="${d > today ? 'opacity:.25' : ''}"></i>`; }
  h += `<div class="card"><div class="row between small muted" style="margin-bottom:10px"><span>16 dernières semaines</span><span>${S.workouts.filter(w => w.start >= wk0).length} séances</span></div><div class="hm16">${cells}</div></div>`;
  if (!list.length) return h + `<div class="empty"><div class="big">📅</div>Tes séances terminées apparaîtront ici.</div>`;
  h += `<div style="margin-top:14px"><input data-in="histFilter" placeholder="Rechercher (séance, exercice)…" value="${esc(ui.histFilter)}"/></div><div id="histList">${historyList(list)}</div>`;
  return h;
}
function historyList(list) {
  const q = ui.histFilter.trim().toLowerCase();
  if (q) list = list.filter(w => w.name.toLowerCase().includes(q) || w.entries.some(e => ex(e.exId).name.toLowerCase().includes(q)));
  let h = '', month = '';
  for (const w of list) {
    const m = fmtDate(w.start, { month: 'long', year: 'numeric' });
    if (m !== month) { if (month) h += '</div>'; h += `<h2>${m}</h2><div class="list">`; month = m; }
    const prs = w.entries.reduce((a, e) => a + e.sets.filter(s => s.pr).length, 0);
    h += `<button class="item" data-a="openWorkout" data-id="${w.id}"><div class="grow">
      <div class="row between"><h3 class="ell">${esc(w.name)}</h3><span class="small muted">${fmtDate(w.start)}</span></div>
      <p class="small muted ell" style="margin-top:3px">${w.entries.map(e => esc(ex(e.exId).name)).join(' · ')}</p>
      <p class="tiny dim" style="margin-top:4px">${fmtDur((w.end || w.start) - w.start)} · ${plural(woSets(w), 'série')} · ${fmtN(woVolume(w), 0)} ${U()}${prs ? ` · <span class="pr">${prs} PR</span>` : ''}</p>
    </div></button>`;
  }
  return h + (month ? '</div>' : '<div class="empty small">Aucun résultat.</div>');
}

function viewWorkoutDetail(w) {
  let h = topbar(w.name, { backBtn: true, right: `<button class="icon-btn" data-a="woMenu" data-id="${w.id}">⋯</button>` });
  h += `<p class="muted small" style="margin-top:-12px;margin-bottom:16px">${fmtDate(w.start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${fmtTime(w.start)}</p>`;
  h += `<div class="grid3"><div class="stat"><b>${fmtDur((w.end || w.start) - w.start)}</b><span>Durée</span></div><div class="stat"><b>${woSets(w)}</b><span>Séries</span></div><div class="stat"><b>${fmtN(woVolume(w), 0)}</b><span>Volume (${U()})</span></div></div>`;
  if (w.note) h += `<div class="card small muted" style="margin-top:10px;white-space:pre-wrap">${esc(w.note)}</div>`;
  for (const e of w.entries) {
    const x = ex(e.exId); let n = 0;
    h += `<h2 style="text-transform:none;letter-spacing:0;font-size:16px;color:var(--fg)"><button data-a="openEx" data-id="${x.id}">${esc(x.name)} <span class="dim">›</span></button></h2><div class="list">`;
    h += doneSets(e).map(s => {
      const lbl = s.t === 'W' ? 'É' : s.t === 'D' ? 'D' : s.t === 'F' ? 'F' : ++n;
      const val = x.kind === 't' ? fmtSec(num(s.r)) : `${s.w !== '' ? fmtN(num(s.w)) + ' ' + U() + ' × ' : ''}${s.r}`;
      return `<div class="item"><span class="setn ${s.t || ''}" style="display:inline-flex;align-items:center;justify-content:center">${lbl}</span><span class="grow num">${val}</span>${x.kind !== 't' && num(s.w) ? `<span class="small dim num">1RM ${fmtN(e1rm(num(s.w), num(s.r)), 1)}</span>` : ''}${s.pr ? '<span class="pr small">PR</span>' : ''}</div>`;
    }).join('') || '<div class="item small muted">Aucune série validée</div>';
    h += `</div>${e.note ? `<p class="small muted" style="margin-top:6px">${esc(e.note)}</p>` : ''}`;
  }
  h += `<div class="stack" style="margin-top:22px"><button class="btn primary" data-a="repeatWorkout" data-id="${w.id}">Refaire cette séance</button></div>`;
  return h;
}

function viewStats() {
  let h = topbar('Progrès');
  const all = S.workouts, total = all.length;
  const vol = all.reduce((a, w) => a + woVolume(w), 0);
  const time = all.reduce((a, w) => a + ((w.end || w.start) - w.start), 0);
  h += `<div class="grid3"><div class="stat"><b>${total}</b><span>Séances</span></div><div class="stat"><b>${fmtN(vol / 1000, 1)} t</b><span>Volume total</span></div><div class="stat"><b>${Math.round(time / 36e5)} h</b><span>À la salle</span></div></div>`;
  // Volume hebdo 10 semaines
  const wk = startOfWeek(Date.now()), vals = [];
  for (let i = 9; i >= 0; i--) { const a = wk - i * 7 * DAY, b = a + 7 * DAY; const ws = all.filter(w => w.start >= a && w.start < b); vals.push({ label: fmtDate(a, { day: 'numeric', month: 'numeric' }), y: ws.reduce((s, w) => s + woVolume(w), 0) / 1000, dim: i > 0, showV: true }); }
  h += `<h2>Volume par semaine (t)</h2><div class="card">${barChart(vals, { fmt: v => fmtN(v, 1) })}</div>`;
  // Séances / semaine
  const freq = [];
  for (let i = 9; i >= 0; i--) { const a = wk - i * 7 * DAY, b = a + 7 * DAY; freq.push({ label: fmtDate(a, { day: 'numeric', month: 'numeric' }), y: all.filter(w => w.start >= a && w.start < b).length, dim: i > 0, showV: true }); }
  h += `<h2>Séances par semaine</h2><div class="card">${barChart(freq, { h: 110 })}</div>`;
  // Répartition musculaire 30j
  const since = Date.now() - 30 * DAY, mus = {};
  for (const w of all) if (w.start >= since) for (const e of w.entries) { const m = ex(e.exId).muscle; if (m) mus[m] = (mus[m] || 0) + workSets(e).length; }
  const ms = Object.entries(mus).sort((a, b) => b[1] - a[1]), mmax = Math.max(1, ...ms.map(m => m[1]));
  h += `<h2>Séries par muscle · 30 jours</h2><div class="card bars-h">${ms.length ? ms.map(([m, v]) => `<div class="b"><span>${esc(m)}</span><div class="track"><div class="fill" style="width:${v / mmax * 100}%"></div></div><span class="v">${v}</span></div>`).join('') : '<p class="small muted center">Pas de données sur 30 jours.</p>'}</div>`;
  // Records
  const used = Object.keys(exUsage());
  const recs = used.map(id => ({ id, r: exRecords(id) })).filter(x => x.r.n && ex(x.id).kind !== 't').sort((a, b) => b.r.n - a.r.n).slice(0, 8);
  h += `<div class="row between"><h2>Exercices principaux</h2><button class="link small" style="margin-top:18px" data-a="pickStatEx">Tous ›</button></div>`;
  h += recs.length ? `<div class="list">${recs.map(({ id, r }) => `<button class="item chev" data-a="openEx" data-id="${id}"><div class="grow"><h3 class="ell" style="font-size:15px">${esc(ex(id).name)}</h3><p class="tiny dim">${plural(r.n, 'séance')}</p></div><div style="text-align:right"><div class="num" style="font-weight:600">${fmtN(r.best1, 1)} ${U()}</div><div class="tiny dim">1RM est.</div></div></button>`).join('')}</div>` : `<div class="card empty small">Termine des séances pour voir tes records.</div>`;
  // Poids corporel
  const bw = [...S.body].sort((a, b) => a.date - b.date);
  const lastBw = bw[bw.length - 1];
  h += `<div class="row between"><h2>Poids corporel</h2><button class="link small" style="margin-top:18px" data-a="openBody">Détails ›</button></div>
    <button class="card" style="width:100%;text-align:left" data-a="openBody"><div class="row between"><b style="font-size:22px">${lastBw ? fmtN(lastBw.w, 1) + ' ' + U() : '–'}</b><span class="small muted">${lastBw ? relDay(lastBw.date) : 'Ajouter une pesée'}</span></div>
    ${bw.length > 1 ? lineChart(bw.slice(-30).map(b => ({ x: b.date, y: b.w })), { h: 110, fmt: v => fmtN(v, 0) }) : ''}</button>`;
  return h;
}

function viewExercise(x) {
  const hist = exHistory(x.id), rec = exRecords(x.id);
  const isT = x.kind === 't';
  let h = topbar(x.name, { backBtn: true, right: `<button class="icon-btn" data-a="editExercise" data-id="${x.id}">✎</button>` });
  h += `<p class="small muted" style="margin-top:-12px;margin-bottom:16px">${esc(x.muscle)} · ${esc(x.equip)}${x.kind === 'r' ? ' · poids du corps' : isT ? ' · durée' : ''}</p>`;
  if (isT) {
    h += `<div class="grid2"><div class="stat"><b>${fmtSec(rec.maxR)}</b><span>Meilleure durée</span></div><div class="stat"><b>${rec.n}</b><span>Séances</span></div></div>`;
    h += `<h2>Progression</h2><div class="card">${lineChart(hist.map(s => ({ x: s.date, y: s.maxR })), { fmt: v => fmtN(v, 0) + 's' })}</div>`;
  } else {
    h += `<div class="grid2"><div class="stat"><b>${fmtN(rec.best1, 1)}</b><span>1RM estimé (${U()})</span></div><div class="stat"><b>${fmtN(rec.maxW, 2)}</b><span>Charge max (${U()})</span></div>
      <div class="stat"><b>${rec.maxR || '–'}</b><span>Reps max</span></div><div class="stat"><b>${fmtN(rec.bestVol, 0)}</b><span>Meilleur volume séance</span></div></div>`;
    const metrics = { best1: '1RM est.', maxW: 'Charge max', vol: 'Volume' };
    h += `<h2>Progression</h2><div class="seg" style="margin-bottom:10px">${Object.entries(metrics).map(([k, v]) => `<button class="${ui.statMetric === k ? 'on' : ''}" data-a="statMetric" data-k="${k}">${v}</button>`).join('')}</div>
      <div class="card">${lineChart(hist.map(s => ({ x: s.date, y: s[ui.statMetric] })), { fmt: v => fmtN(v, 0) })}</div>`;
    // Rep max table
    if (rec.n) {
      const best = {};
      for (const s of hist) for (const st of s.sets) { if (st.t === 'W') continue; const r = num(st.r), w = num(st.w) || 0; if (r >= 1 && r <= 12 && (!best[r] || w > best[r])) best[r] = w; }
      const reps = Object.keys(best).map(Number).sort((a, b) => a - b);
      if (reps.length) h += `<h2>Meilleures charges par reps</h2><div class="list">${reps.map(r => `<div class="item"><span class="grow">${r} rep${r > 1 ? 's' : ''}</span><span class="num" style="font-weight:600">${fmtN(best[r])} ${U()}</span></div>`).join('')}</div>`;
      const rm = rec.best1;
      h += `<h2>Charges estimées</h2><div class="card"><div class="grid3 small">${[1, 3, 5, 8, 10, 12].map(r => `<div><span class="muted">${r} RM</span><div class="num" style="font-weight:600;font-size:16px">${fmtN(r === 1 ? rm : rm / (1 + r / 30), 1)}</div></div>`).join('')}</div></div>`;
    }
  }
  h += `<h2>Historique</h2>`;
  h += hist.length ? `<div class="list">${[...hist].reverse().map(s => `<button class="item" data-a="openWorkout" data-id="${s.wid}"><div class="grow"><p class="small muted">${fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
    <p class="num" style="margin-top:3px">${s.sets.map(st => isT ? fmtSec(num(st.r)) : (st.w !== '' ? fmtN(num(st.w)) + '×' : '') + st.r).join('  ·  ')}</p></div>${!isT ? `<span class="small dim num">${fmtN(s.best1, 1)}</span>` : ''}</button>`).join('')}</div>` : `<div class="card empty small">Jamais réalisé.</div>`;
  return h;
}

function viewBody() {
  const bw = [...S.body].sort((a, b) => a.date - b.date);
  let h = topbar('Poids corporel', { backBtn: true });
  const range = ui.bwRange, pts = bw.filter(b => !range || b.date >= Date.now() - range * DAY);
  const first = pts[0], last = bw[bw.length - 1];
  h += `<div class="grid3"><div class="stat"><b>${last ? fmtN(last.w, 1) : '–'}</b><span>Actuel (${U()})</span></div>
    <div class="stat"><b>${first && last ? (last.w - first.w >= 0 ? '+' : '') + fmtN(last.w - first.w, 1) : '–'}</b><span>Évolution</span></div>
    <div class="stat"><b>${pts.length ? fmtN(pts.reduce((a, b) => a + b.w, 0) / pts.length, 1) : '–'}</b><span>Moyenne</span></div></div>`;
  h += `<div class="seg" style="margin:14px 0 10px">${[[30, '1 mois'], [90, '3 mois'], [365, '1 an'], [0, 'Tout']].map(([k, v]) => `<button class="${range === k ? 'on' : ''}" data-a="bwRange" data-k="${k}">${v}</button>`).join('')}</div>`;
  h += `<div class="card">${lineChart(pts.map(b => ({ x: b.date, y: b.w })), { fmt: v => fmtN(v, 1) })}</div>`;
  h += `<div class="row" style="margin-top:14px"><input id="bwIn" inputmode="decimal" placeholder="Poids (${U()})" value="${last ? fmtN(last.w, 1) : ''}"/><input id="bwDate" type="date" value="${toLocalInput(Date.now()).slice(0, 10)}"/><button class="btn primary" style="width:auto" data-a="bwAdd">Ajouter</button></div>`;
  h += `<h2>Pesées</h2>`;
  h += bw.length ? `<div class="list">${[...bw].reverse().map(b => `<div class="item"><span class="grow">${fmtDate(b.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span><span class="num" style="font-weight:600">${fmtN(b.w, 1)} ${U()}</span><button class="swipe-del" data-a="bwDel" data-id="${b.id}">Suppr.</button></div>`).join('')}</div>` : `<div class="card empty small">Aucune pesée.</div>`;
  return h;
}

function viewMore() {
  let h = topbar('Plus');
  h += `<div class="list">
    <button class="item chev" data-a="go" data-p="library"><span class="grow">Bibliothèque d'exercices</span><span class="small dim">${S.exercises.length}</span></button>
    <button class="item chev" data-a="go" data-p="body"><span class="grow">Poids corporel</span></button></div>
    <h2>Outils</h2><div class="list">
    <button class="item chev" data-a="go" data-p="calc1rm"><span class="grow">Calculateur 1RM</span></button>
    <button class="item chev" data-a="go" data-p="plates"><span class="grow">Calculateur de disques</span></button>
    <button class="item chev" data-a="go" data-p="timer"><span class="grow">Chrono de repos</span></button></div>
    <h2>Réglages</h2><div class="card stack">
    <label class="field"><span>Unité</span><div class="seg">${['kg', 'lb'].map(u => `<button class="${U() === u ? 'on' : ''}" data-a="set" data-k="unit" data-v="${u}">${u}</button>`).join('')}</div></label>
    <label class="field"><span>Thème</span><div class="seg">${[['dark', 'Sombre'], ['light', 'Clair'], ['auto', 'Auto']].map(([k, v]) => `<button class="${S.settings.theme === k ? 'on' : ''}" data-a="set" data-k="theme" data-v="${k}">${v}</button>`).join('')}</div></label>
    <div class="grid2"><label class="field"><span>Repos par défaut (s)</span><input inputmode="numeric" data-in="setting:rest" value="${S.settings.rest}"/></label>
    <label class="field"><span>Objectif séances / sem.</span><input inputmode="numeric" data-in="setting:weekGoal" value="${S.settings.weekGoal}"/></label></div>
    <label class="field"><span>Poids de la barre (${U()})</span><input inputmode="decimal" data-in="setting:bar" value="${S.settings.bar}"/></label>
    ${toggle('autoRest', 'Lancer le repos après chaque série')}${toggle('sound', 'Son à la fin du repos')}${toggle('wake', "Garder l'écran allumé en séance")}
    </div>
    <h2>Données</h2><div class="list">
    <button class="item chev" data-a="export"><span class="grow">Exporter une sauvegarde</span></button>
    <button class="item chev" data-a="import"><span class="grow">Importer une sauvegarde</span></button>
    <button class="item chev" data-a="exportCsv"><span class="grow">Exporter en CSV</span></button>
    <button class="item" data-a="reset"><span class="grow" style="color:var(--danger)">Tout effacer</span></button></div>
    <p class="tiny dim center" style="margin-top:24px">Données stockées uniquement sur cet appareil.<br>Pense à exporter une sauvegarde de temps en temps.</p>`;
  return h;
}
function toggle(k, label) { return `<button class="row between" style="width:100%;padding:6px 0" data-a="toggle" data-k="${k}"><span>${label}</span><span class="tag" style="${S.settings[k] ? 'background:var(--accent);color:var(--accent-fg)' : ''}">${S.settings[k] ? 'Oui' : 'Non'}</span></button>`; }

function viewLibrary() {
  let h = topbar('Exercices', { backBtn: true, right: `<button class="icon-btn" data-a="newExercise">+</button>` });
  h += `<input data-in="exSearch" placeholder="Rechercher…" value="${esc(ui.exSearch)}"/>`;
  h += `<div class="chips" style="margin-top:10px">${['Tous', ...MUSCLES].map(m => `<button class="chip ${ui.exFilter === m ? 'on' : ''}" data-a="exFilter" data-k="${m}">${m}</button>`).join('')}</div>`;
  h += `<div id="libList" style="margin-top:10px">${libList()}</div>`;
  return h;
}
function filteredEx() {
  const q = ui.exSearch.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return S.exercises.filter(e => (ui.exFilter === 'Tous' || e.muscle === ui.exFilter) && (!q || e.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q))).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
function libList() {
  const list = filteredEx();
  return list.length ? `<div class="list">${list.map(e => `<button class="item chev" data-a="openEx" data-id="${e.id}"><div class="grow"><p class="ell">${esc(e.name)}</p><p class="tiny dim">${esc(e.muscle)} · ${esc(e.equip)}</p></div></button>`).join('')}</div>` : `<div class="empty small">Aucun exercice.</div>`;
}

function viewCalc1rm() {
  let h = topbar('Calculateur 1RM', { backBtn: true });
  h += `<div class="grid2"><label class="field"><span>Charge (${U()})</span><input id="c1w" inputmode="decimal" data-in="calc1" placeholder="100"/></label><label class="field"><span>Répétitions</span><input id="c1r" inputmode="numeric" data-in="calc1" placeholder="5"/></label></div><div id="c1out" style="margin-top:14px"></div>`;
  return h;
}
function calc1Out() {
  const w = num($('#c1w').value), r = num($('#c1r').value);
  if (!w || !r) { $('#c1out').innerHTML = '<p class="small muted center">Entre une charge et un nombre de reps.</p>'; return; }
  const epley = e1rm(w, r), brz = r < 37 ? w * 36 / (37 - r) : epley, rm = (epley + brz) / 2;
  $('#c1out').innerHTML = `<div class="card center"><p class="small muted">1RM estimé</p><b style="font-size:40px;letter-spacing:-.03em">${fmtN(rm, 1)}</b> <span class="muted">${U()}</span><p class="tiny dim">Epley ${fmtN(epley, 1)} · Brzycki ${fmtN(brz, 1)}</p></div>
  <h2>Pourcentages</h2><div class="list">${[100, 95, 90, 85, 80, 75, 70, 65, 60, 50].map(p => `<div class="item"><span class="grow muted">${p} %</span><span class="small dim" style="width:70px">~${p === 100 ? 1 : Math.max(1, Math.round(30 * (100 / p - 1)))} reps</span><span class="num" style="font-weight:600;width:70px;text-align:right">${fmtN(rm * p / 100, 1)}</span></div>`).join('')}</div>`;
}

function viewPlates() {
  let h = topbar('Disques', { backBtn: true });
  h += `<div class="grid2"><label class="field"><span>Charge totale (${U()})</span><input id="plW" inputmode="decimal" data-in="plates" placeholder="100"/></label><label class="field"><span>Barre (${U()})</span><input id="plB" inputmode="decimal" data-in="plates" value="${S.settings.bar}"/></label></div>
    <label class="field" style="margin-top:10px"><span>Disques disponibles (séparés par des espaces)</span><input id="plA" data-in="plates" value="${S.settings.plates.join(' ')}"/></label><div id="plOut" style="margin-top:14px"></div>`;
  return h;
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
  $('#plOut').innerHTML = `<div class="card"><div class="plates"><div class="barbar"></div>${used.map(p => `<div class="plate" style="height:${40 + 60 * p / maxP}px"></div>`).join('')}<div class="barbar" style="width:20px"></div></div>
    <p class="center" style="font-weight:600">${used.length ? 'Par côté : ' + used.map(p => fmtN(p)).join(' + ') : 'Barre seule'}</p>
    ${side > 1e-6 ? `<p class="center small muted" style="margin-top:6px">Reste ${fmtN(side * 2)} ${U()} impossible à charger</p>` : ''}</div>`;
}

let freeTimer = 90;
function viewTimer() {
  let h = topbar('Chrono de repos', { backBtn: true });
  h += `<div class="grid3">${[30, 45, 60, 90, 120, 150, 180, 240, 300].map(s => `<button class="btn" data-a="freeRest" data-s="${s}">${fmtSec(s)}</button>`).join('')}</div>`;
  h += `<p class="small muted center" style="margin-top:16px">Le chrono s'affiche en bas de l'écran.</p>`;
  return h;
}

/* ================= Render ================= */
function render() {
  const root = document.documentElement;
  root.className = S.settings.theme === 'light' ? 'light' : S.settings.theme === 'auto' ? 'auto' : '';
  const p = page();
  let h;
  if (S.editing) { const w = S.workouts.find(x => x.id === S.editing); h = w ? viewWorkout(w, 'edit') : (S.editing = null, viewTrain()); }
  else if (p) {
    const views = {
      routine: () => { const r = S.routines.find(x => x.id === p.id); return r ? viewRoutine(r) : (R.stack.pop(), null); },
      workout: () => { const w = S.workouts.find(x => x.id === p.id); return w ? viewWorkoutDetail(w) : (R.stack.pop(), null); },
      exercise: () => viewExercise(ex(p.id)), body: viewBody, library: viewLibrary, calc1rm: viewCalc1rm, plates: viewPlates, timer: viewTimer,
    };
    h = views[p.type]();
    if (h == null) return render();
  } else h = ({ train: viewTrain, history: viewHistory, stats: viewStats, more: viewMore })[R.tab]();
  if (S.active && !(R.tab === 'train' && !p) && !S.editing) h = `<button class="card row" style="width:100%;margin-bottom:14px;background:var(--accent);color:var(--accent-fg)" data-a="resume"><span class="grow" style="text-align:left;font-weight:600">Séance en cours · ${esc(S.active.name)}</span><span class="num" id="wkclock2">${fmtClock((Date.now() - S.active.start) / 1000)}</span></button>` + h;
  $('#app').innerHTML = h;
  $('#tabs').innerHTML = S.editing ? '' : ['train', 'history', 'stats', 'more'].map(t => `<button class="tab ${R.tab === t ? 'on' : ''}" data-a="tab" data-t="${t}">${I[t]}<span>${{ train: 'Séance', history: 'Historique', stats: 'Progrès', more: 'Plus' }[t]}</span></button>`).join('');
  if (p && p.type === 'calc1rm') calc1Out();
  if (p && p.type === 'plates') platesOut();
  renderRest();
}

/* ================= Rest timer ================= */
let rest = null; // {end, total}
try { rest = JSON.parse(localStorage.getItem(KEY + '.rest')); } catch (e) {}
let restDoneAt = 0;
function startRest(sec) {
  if (!sec || sec <= 0) return;
  rest = { end: Date.now() + sec * 1000, total: sec }; restDoneAt = 0;
  localStorage.setItem(KEY + '.rest', JSON.stringify(rest)); renderRest();
}
function stopRest() { rest = null; localStorage.removeItem(KEY + '.rest'); renderRest(); }
function renderRest() {
  let el = $('#rest');
  document.body.classList.toggle('resting', !!rest);
  if (!rest) { el.innerHTML = ''; return; }
  const left = (rest.end - Date.now()) / 1000;
  if (left <= 0) {
    if (!restDoneAt) { restDoneAt = Date.now(); beep(); }
    if (Date.now() - restDoneAt > 4000) { stopRest(); return; }
    el.innerHTML = `<div class="restbar over"><span class="t">C'est reparti 💪</span><button data-a="restSkip">OK</button></div>`; return;
  }
  const pct = (1 - left / rest.total) * 100;
  if (el.firstChild && el.querySelector('.t') && !el.querySelector('.over')) {
    el.querySelector('.t').textContent = fmtClock(Math.ceil(left)); el.querySelector('.prog').style.width = pct + '%'; return;
  }
  el.innerHTML = `<div class="restbar"><div class="prog" style="width:${pct}%"></div><span class="t">${fmtClock(Math.ceil(left))}</span>
    <button data-a="restAdd" data-s="-15">−15</button><button data-a="restAdd" data-s="15">+15</button><button data-a="restSkip">Passer</button></div>`;
}
let actx;
function unlockAudio() { try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {} }
function beep() {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!S.settings.sound || !actx) return;
  const t0 = actx.currentTime;
  [0, 0.18, 0.36].forEach((d, i) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = i === 2 ? 1320 : 880; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.4, t0 + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.15);
    o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + 0.16);
  });
}
setInterval(() => {
  if (rest) renderRest();
  if (S.active) { const t = fmtClock((Date.now() - S.active.start) / 1000); const a = $('#wkclock'); if (a && !S.editing) a.textContent = t; const b = $('#wkclock2'); if (b) b.textContent = t; }
}, 250);

let wakeLock = null;
async function updateWake() {
  try {
    if (S.active && S.settings.wake && 'wakeLock' in navigator && document.visibilityState === 'visible') { if (!wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => wakeLock = null); } }
    else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { updateWake(); if (document.visibilityState === 'visible') render(); });

/* ================= Sheet ================= */
function openSheet(title, body, mount) {
  closeSheet(true);
  const bd = document.createElement('div'); bd.className = 'backdrop'; bd.dataset.a = 'closeSheet';
  const sh = document.createElement('div'); sh.className = 'sheet';
  sh.innerHTML = `<div class="grabber"></div><div class="sheet-head"><h3>${esc(title)}</h3><button class="icon-btn" data-a="closeSheet">×</button></div><div class="sheet-body">${body}</div>`;
  document.body.append(bd, sh);
  requestAnimationFrame(() => { bd.classList.add('show'); sh.classList.add('show'); });
  if (mount) mount(sh);
  return sh;
}
function closeSheet(instant) {
  document.querySelectorAll('.sheet, .backdrop').forEach(el => { if (instant) el.remove(); else { el.classList.remove('show'); setTimeout(() => el.remove(), 250); } });
}
function menu(title, items) {
  // items: [{label, fn, danger}]
  menu._items = items;
  openSheet(title, `<div class="list">${items.map((it, i) => `<button class="item" data-a="menuItem" data-i="${i}" style="${it.danger ? 'color:var(--danger)' : ''}">${it.label}</button>`).join('')}</div>`);
}
function confirmSheet(title, msg, okLabel, fn) {
  menu._items = [{ fn }];
  openSheet(title, `<p class="muted" style="margin-bottom:16px">${msg}</p><div class="stack"><button class="btn danger" data-a="menuItem" data-i="0">${okLabel}</button><button class="btn" data-a="closeSheet">Annuler</button></div>`);
}
function promptSheet(title, fields, fn) {
  // fields: [{k,label,value,type,options}]
  promptSheet._fn = fn; promptSheet._fields = fields;
  openSheet(title, `<div class="stack">${fields.map(f => `<label class="field"><span>${f.label}</span>${f.options ? `<select id="pf_${f.k}">${f.options.map(o => `<option ${o === f.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : `<input id="pf_${f.k}" value="${esc(f.value ?? '')}" ${f.mode ? `inputmode="${f.mode}"` : ''} placeholder="${esc(f.ph || '')}"/>`}</label>`).join('')}
    <button class="btn primary" data-a="promptOk">Valider</button></div>`);
}

let picker = null; // {mode, selected:Set, fn}
function openPicker(mode, fn) {
  picker = { mode, sel: [], fn, q: '', m: 'Tous' };
  openSheet(mode === 'multi' ? 'Ajouter des exercices' : 'Choisir un exercice', `<input id="pkq" data-in="pickQ" placeholder="Rechercher…"/>
    <div class="chips" style="margin-top:10px" id="pkm"></div><div id="pkl" style="margin-top:10px"></div>
    <button class="btn" style="margin-top:12px" data-a="pickNew">+ Créer un exercice</button>
    ${mode === 'multi' ? '<div style="position:sticky;bottom:0;padding-top:10px;background:var(--bg)"><button class="btn primary" id="pkok" data-a="pickOk">Ajouter</button></div>' : ''}`);
  renderPicker();
}
function renderPicker() {
  if (!picker) return;
  const usage = exUsage();
  const q = picker.q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  let list = S.exercises.filter(e => (picker.m === 'Tous' || (picker.m === 'Fréquents' ? usage[e.id] : e.muscle === picker.m)) && (!q || e.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)));
  list.sort((a, b) => picker.m === 'Fréquents' ? (usage[b.id] || 0) - (usage[a.id] || 0) : a.name.localeCompare(b.name, 'fr'));
  $('#pkm').innerHTML = ['Tous', 'Fréquents', ...MUSCLES].map(m => `<button class="chip ${picker.m === m ? 'on' : ''}" data-a="pickM" data-k="${m}">${m}</button>`).join('');
  $('#pkl').innerHTML = list.length ? `<div class="list">${list.map(e => { const i = picker.sel.indexOf(e.id); return `<button class="item" data-a="pickEx" data-id="${e.id}"><div class="grow"><p class="ell">${esc(e.name)}</p><p class="tiny dim">${esc(e.muscle)} · ${esc(e.equip)}${usage[e.id] ? ' · ' + usage[e.id] + '×' : ''}</p></div>${i >= 0 ? `<span class="tag" style="background:var(--accent);color:var(--accent-fg)">${i + 1}</span>` : ''}</button>`; }).join('')}</div>` : '<div class="empty small">Aucun résultat.</div>';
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
  });
  if (!isNew) {
    const b = document.createElement('button'); b.className = 'btn danger'; b.style.marginTop = '10px'; b.textContent = 'Supprimer l\'exercice'; b.dataset.a = 'delExercise'; b.dataset.id = x.id;
    $('.sheet-body .stack').appendChild(b);
  }
}

/* ================= Workout logic ================= */
const curW = () => S.editing ? S.workouts.find(w => w.id === S.editing) : S.active;
const entry = id => curW().entries.find(e => e.id === id);
function newEntry(exId, n = 3, target = '', restS) {
  return { id: uid(), exId, target, rest: restS ?? null, note: '', sets: Array.from({ length: Math.max(1, n) }, () => ({ w: '', r: '', done: false, t: '' })) };
}
function startWorkout(name, entries, routineId) {
  if (S.active) { toast('Une séance est déjà en cours'); R.tab = 'train'; R.stack = []; render(); return; }
  unlockAudio();
  S.active = { id: uid(), name, routineId: routineId || null, start: Date.now(), entries, note: '' };
  save(); R.tab = 'train'; R.stack = []; render(); updateWake(); window.scrollTo(0, 0);
}
function finishWorkout() {
  const w = S.active;
  if (!w.entries.some(e => e.sets.some(s => s.done))) return confirmSheet('Séance vide', 'Aucune série validée. Supprimer la séance ?', 'Supprimer', () => { S.active = null; stopRest(); save(); render(); updateWake(); });
  w.entries.forEach(e => e.sets = e.sets.filter(s => s.done));
  w.entries = w.entries.filter(e => e.sets.length);
  w.end = Date.now();
  let prs = 0;
  for (const e of w.entries) {
    const x = ex(e.exId); const rec = exRecords(e.exId, w.id);
    if (!rec.n) continue;
    let b1 = rec.best1, mw = rec.maxW, mr = rec.maxR;
    for (const s of e.sets) {
      s.phw = s.phr = undefined;
      if (s.t === 'W') continue;
      const W = num(s.w) || 0, Rr = num(s.r) || 0;
      if (x.kind === 'w' && (e1rm(W, Rr) > b1 + 1e-9 || W > mw + 1e-9)) { s.pr = true; prs++; b1 = Math.max(b1, e1rm(W, Rr)); mw = Math.max(mw, W); }
      else if (x.kind !== 'w' && Rr > mr && W >= 0) { s.pr = true; prs++; mr = Rr; }
    }
  }
  w.entries.forEach(e => e.sets.forEach(s => { delete s.phw; delete s.phr; }));
  S.workouts.push(w); S.active = null; stopRest(); save(); updateWake();
  const vol = woVolume(w);
  R.tab = 'history'; R.stack = [{ type: 'workout', id: w.id }]; render();
  openSheet('Séance terminée 🎉', `<div class="grid3"><div class="stat"><b>${fmtDur(w.end - w.start)}</b><span>Durée</span></div><div class="stat"><b>${woSets(w)}</b><span>Séries</span></div><div class="stat"><b>${fmtN(vol, 0)}</b><span>${U()}</span></div></div>
    ${prs ? `<div class="card center" style="margin-top:10px"><b class="pr" style="font-size:22px">${plural(prs, 'record')} battu${prs > 1 ? 's' : ''} !</b></div>` : ''}
    <p class="center muted small" style="margin-top:12px">${S.workouts.filter(x => x.start >= startOfWeek(Date.now())).length}/${S.settings.weekGoal} séances cette semaine</p>
    ${w.routineId ? '' : '<button class="btn" style="margin-top:14px" data-a="saveAsRoutine" data-id="' + w.id + '">Enregistrer comme routine</button>'}
    <button class="btn primary" style="margin-top:10px" data-a="closeSheet">Fermer</button>`);
}
function entriesFromWorkout(w) { return w.entries.map(e => { const ne = newEntry(e.exId, e.sets.filter(s => s.t !== 'W').length || 1, e.target, e.rest); return ne; }); }

/* ================= Actions ================= */
const A = {
  tab: el => { R.tab = el.dataset.t; R.stack = []; render(); window.scrollTo(0, 0); },
  back, go: el => go({ type: el.dataset.p }),
  resume: () => { R.tab = 'train'; R.stack = []; render(); },
  closeSheet: () => { picker = null; closeSheet(); },
  menuItem: el => { const it = menu._items[+el.dataset.i]; closeSheet(); picker = null; it.fn(); },
  promptOk: () => { const v = {}; promptSheet._fields.forEach(f => v[f.k] = $('#pf_' + f.k).value); closeSheet(); promptSheet._fn(v); },

  startEmpty: () => startWorkout(`Séance du ${fmtDate(Date.now(), { weekday: 'long' })}`, []),
  startRoutine: el => { const r = S.routines.find(x => x.id === el.dataset.id); startWorkout(r.name, r.items.map(i => newEntry(i.exId, +i.sets || 3, i.reps, i.rest === '' || i.rest == null ? null : +i.rest)), r.id); },
  newRoutine: () => { const r = { id: uid(), name: 'Nouvelle routine', items: [] }; S.routines.push(r); save(); go({ type: 'routine', id: r.id }); },
  editRoutine: el => go({ type: 'routine', id: el.dataset.id }),
  dupRoutine: el => { const r = S.routines.find(x => x.id === el.dataset.id); const n = JSON.parse(JSON.stringify(r)); n.id = uid(); n.name += ' (copie)'; S.routines.push(n); save(); R.stack.pop(); go({ type: 'routine', id: n.id }); },
  delRoutine: el => confirmSheet('Supprimer la routine ?', 'Ton historique est conservé.', 'Supprimer', () => { S.routines = S.routines.filter(r => r.id !== el.dataset.id); save(); back(); }),
  riAdd: () => { const r = S.routines.find(x => x.id === page().id); openPicker('multi', ids => { ids.forEach(id => r.items.push({ exId: id, sets: 3, reps: ex(id).kind === 't' ? '60' : '8-12', rest: '' })); save(); render(); }); },
  riMove: el => { const r = S.routines.find(x => x.id === page().id), i = +el.dataset.i, j = i + +el.dataset.d; if (j < 0 || j >= r.items.length) return; [r.items[i], r.items[j]] = [r.items[j], r.items[i]]; save(); render(); },
  riDel: el => { const r = S.routines.find(x => x.id === page().id); r.items.splice(+el.dataset.i, 1); save(); render(); },

  wkAddEx: () => openPicker('multi', ids => { const w = curW(); ids.forEach(id => w.entries.push(newEntry(id, 3))); save(); render(); setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 50); }),
  addSet: el => { const e = entry(el.dataset.e); const l = e.sets[e.sets.length - 1]; e.sets.push({ w: l ? l.w : '', r: l ? l.r : '', done: false, t: '' }); save(); render(); },
  check: el => {
    unlockAudio();
    const e = entry(el.dataset.e), s = e.sets[+el.dataset.i], x = ex(e.exId);
    if (!s.done) {
      if (s.w === '' && s.phw) s.w = s.phw;
      if (s.r === '' && s.phr) s.r = s.phr;
      if (s.r === '' || isNaN(num(s.r))) return toast(x.kind === 't' ? 'Indique la durée' : 'Indique le nombre de reps');
      s.done = true;
      if (S.active && !S.editing && S.settings.autoRest) startRest(s.t === 'W' ? Math.min(60, e.rest ?? S.settings.rest) : (e.rest ?? S.settings.rest));
    } else s.done = false;
    save(); render();
  },
  prevFill: el => { const e = entry(el.dataset.e), i = +el.dataset.i, p = (lastSets(e.exId, curW().id) || [])[i]; if (!p) return; e.sets[i].w = p.w; e.sets[i].r = p.r; save(); render(); },
  setMenu: el => {
    const e = entry(el.dataset.e), i = +el.dataset.i, s = e.sets[i];
    const setT = t => () => { s.t = t; save(); render(); };
    menu(`Série ${i + 1}`, [
      { label: 'Normale', fn: setT('') }, { label: 'Échauffement', fn: setT('W') }, { label: 'Drop set', fn: setT('D') }, { label: 'Échec', fn: setT('F') },
      { label: 'Supprimer la série', danger: true, fn: () => { e.sets.splice(i, 1); if (!e.sets.length) curW().entries = curW().entries.filter(x => x !== e); save(); render(); } },
    ]);
  },
  exMenu: el => {
    const w = curW(), e = entry(el.dataset.e), idx = w.entries.indexOf(e);
    menu(ex(e.exId).name, [
      { label: e.note ? 'Modifier la note' : 'Ajouter une note', fn: () => promptSheet('Note', [{ k: 'n', label: 'Note', value: e.note }], v => { e.note = v.n.trim(); save(); render(); }) },
      { label: `Temps de repos (${fmtSec(e.rest ?? S.settings.rest)})`, fn: () => promptSheet('Temps de repos', [{ k: 's', label: 'Secondes', value: e.rest ?? S.settings.rest, mode: 'numeric' }], v => { const n = parseInt(v.s); e.rest = isNaN(n) ? null : n; save(); render(); }) },
      { label: 'Remplacer l\'exercice', fn: () => openPicker('single', id => { e.exId = id; save(); render(); }) },
      { label: 'Monter', fn: () => { if (idx > 0) { [w.entries[idx - 1], w.entries[idx]] = [w.entries[idx], w.entries[idx - 1]]; save(); render(); } } },
      { label: 'Descendre', fn: () => { if (idx < w.entries.length - 1) { [w.entries[idx + 1], w.entries[idx]] = [w.entries[idx], w.entries[idx + 1]]; save(); render(); } } },
      { label: 'Voir la progression', fn: () => { if (S.editing) return; go({ type: 'exercise', id: e.exId }); } },
      { label: 'Retirer l\'exercice', danger: true, fn: () => { w.entries.splice(idx, 1); save(); render(); } },
    ]);
  },
  wkCancel: () => confirmSheet('Annuler la séance ?', 'Toutes les séries de cette séance seront perdues.', 'Abandonner la séance', () => { S.active = null; stopRest(); save(); render(); updateWake(); }),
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
      { label: 'Enregistrer comme routine', fn: () => A.saveAsRoutine({ dataset: { id: w.id } }) },
      { label: 'Supprimer la séance', danger: true, fn: () => confirmSheet('Supprimer cette séance ?', 'Action irréversible.', 'Supprimer', () => { S.workouts = S.workouts.filter(x => x.id !== w.id); save(); back(); }) },
    ]);
  },
  repeatWorkout: el => { const w = S.workouts.find(x => x.id === el.dataset.id); startWorkout(w.name, entriesFromWorkout(w), w.routineId); },
  saveAsRoutine: el => {
    const w = S.workouts.find(x => x.id === el.dataset.id); closeSheet(true);
    promptSheet('Nouvelle routine', [{ k: 'n', label: 'Nom', value: w.name }], v => {
      const r = { id: uid(), name: v.n.trim() || w.name, items: w.entries.map(e => ({ exId: e.exId, sets: e.sets.filter(s => s.t !== 'W').length || 1, reps: e.target || '', rest: e.rest ?? '' })) };
      S.routines.push(r); w.routineId = w.routineId || r.id; save(); toast('Routine créée'); render();
    });
  },

  openEx: el => { if (S.editing) return; closeSheet(true); picker = null; go({ type: 'exercise', id: el.dataset.id }); },
  statMetric: el => { ui.statMetric = el.dataset.k; render(); },
  pickStatEx: () => openPicker('single', id => go({ type: 'exercise', id })),
  editExercise: el => exerciseForm(ex(el.dataset.id)),
  newExercise: () => exerciseForm(null, () => render()),
  delExercise: el => {
    const id = el.dataset.id, used = S.workouts.some(w => w.entries.some(e => e.exId === id));
    closeSheet(true);
    confirmSheet('Supprimer l\'exercice ?', used ? 'Il apparaît dans ton historique : les séances passées le garderont sous « Exercice supprimé ».' : 'Il sera retiré de tes routines.', 'Supprimer', () => {
      S.exercises = S.exercises.filter(e => e.id !== id); S.routines.forEach(r => r.items = r.items.filter(i => i.exId !== id)); save(); R.stack.pop(); render();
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
  pickNew: () => { const p = picker; exerciseForm(null, n => { picker = p; openPickerRestore(p, n.id); }); },

  bwAdd: () => {
    const w = num($('#bwIn').value); if (!w) return toast('Poids invalide');
    const d = $('#bwDate').value ? new Date($('#bwDate').value + 'T12:00').getTime() : Date.now();
    S.body = S.body.filter(b => startOfDay(b.date) !== startOfDay(d)); S.body.push({ id: uid(), date: d, w }); save(); render(); toast('Pesée enregistrée');
  },
  bwDel: el => { S.body = S.body.filter(b => b.id !== el.dataset.id); save(); render(); },
  bwRange: el => { ui.bwRange = +el.dataset.k; render(); },
  openBody: () => go({ type: 'body' }),

  set: el => { S.settings[el.dataset.k] = el.dataset.v; save(); render(); },
  toggle: el => { S.settings[el.dataset.k] = !S.settings[el.dataset.k]; save(); render(); updateWake(); },
  restAdd: el => { if (!rest) return; rest.end += +el.dataset.s * 1000; rest.total = Math.max(rest.total + +el.dataset.s, 1); localStorage.setItem(KEY + '.rest', JSON.stringify(rest)); renderRest(); },
  restSkip: () => stopRest(),
  freeRest: el => { unlockAudio(); startRest(+el.dataset.s); },

  export: async () => {
    const data = JSON.stringify(S), name = `muscu-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([data], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Sauvegarde muscu' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  },
  exportCsv: async () => {
    const rows = [['date', 'seance', 'exercice', 'muscle', 'serie', 'type', 'poids', 'reps', 'e1rm']];
    for (const w of sortedWorkouts().reverse()) for (const e of w.entries) e.sets.forEach((s, i) => rows.push([new Date(w.start).toISOString(), w.name, ex(e.exId).name, ex(e.exId).muscle, i + 1, s.t || 'N', s.w, s.r, fmtN(e1rm(num(s.w), num(s.r)), 1)]));
    const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const file = new File([csv], `muscu-${new Date().toISOString().slice(0, 10)}.csv`, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  },
  import: () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      try {
        const d = JSON.parse(await inp.files[0].text());
        if (!d.exercises || !d.workouts) throw new Error();
        confirmSheet('Importer cette sauvegarde ?', `${d.workouts.length} séances, ${d.exercises.length} exercices. Tes données actuelles seront remplacées.`, 'Importer', () => { S = d; S.settings = { ...DEFAULT_SETTINGS, ...S.settings }; save(); R.stack = []; render(); toast('Sauvegarde importée'); });
      } catch (e) { toast('Fichier invalide'); }
    };
    inp.click();
  },
  reset: () => confirmSheet('Tout effacer ?', 'Séances, routines, pesées et exercices perso seront supprimés définitivement.', 'Tout effacer', () => { S = freshState(); stopRest(); save(); R = { tab: 'train', stack: [] }; render(); }),
};
function openPickerRestore(p, newId) {
  openPicker(p.mode, p.fn); picker.sel = p.sel; picker.m = 'Tous';
  if (p.mode === 'single') { const fn = picker.fn; picker = null; closeSheet(); fn(newId); return; }
  picker.sel.push(newId); renderPicker();
}

/* ================= Events ================= */
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el) return;
  const fn = A[el.dataset.a]; if (fn) { ev.preventDefault(); fn(el, ev); }
});
document.addEventListener('input', ev => {
  const el = ev.target, k = el.dataset.in; if (!k) return;
  const parts = k.split(':');
  if (parts[0] === 'set') {
    const e = entry(parts[1]); const s = e.sets[+parts[2]]; s[parts[3]] = el.value.trim(); save();
    const st = $('#wkstats'); if (st) st.textContent = wkStatsLine(curW());
  } else if (k === 'wkName') { curW().name = el.value; save(); }
  else if (k === 'wkNote') { curW().note = el.value; save(); }
  else if (k === 'wkStart') { const w = curW(), dur = (w.end || w.start) - w.start, t = new Date(el.value).getTime(); if (!isNaN(t)) { w.start = t; w.end = t + dur; save(); } }
  else if (k === 'wkDur') { const w = curW(), m = parseInt(el.value); if (!isNaN(m)) { w.end = w.start + m * 60000; save(); } }
  else if (k === 'rName') { S.routines.find(x => x.id === page().id).name = el.value; save(); }
  else if (parts[0] === 'ri') { const r = S.routines.find(x => x.id === page().id); const it = r.items[+parts[1]]; it[parts[2]] = parts[2] === 'reps' ? el.value : (el.value === '' ? '' : parseInt(el.value) || 0); save(); }
  else if (parts[0] === 'setting') { const v = num(el.value); if (!isNaN(v)) { S.settings[parts[1]] = v; save(); } }
  else if (k === 'histFilter') { ui.histFilter = el.value; $('#histList').innerHTML = historyList(sortedWorkouts()); }
  else if (k === 'exSearch') { ui.exSearch = el.value; $('#libList').innerHTML = libList(); }
  else if (k === 'pickQ') { picker.q = el.value; renderPicker(); }
  else if (k === 'calc1') calc1Out();
  else if (k === 'plates') platesOut();
});
// Sélectionner le contenu d'un champ au focus (saisie rapide)
document.addEventListener('focusin', ev => { if (ev.target.matches('.sets input')) setTimeout(() => ev.target.select(), 0); });
// Entrée = passer au champ suivant
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter' || !ev.target.matches('.sets input')) return;
  ev.preventDefault(); const all = [...document.querySelectorAll('.sets input')]; const n = all[all.indexOf(ev.target) + 1]; n ? n.focus() : ev.target.blur();
});
// Glisser vers le bas pour fermer la feuille
let dragY = null;
document.addEventListener('touchstart', ev => { const h = ev.target.closest('.sheet-head, .grabber'); dragY = h ? ev.touches[0].clientY : null; }, { passive: true });
document.addEventListener('touchmove', ev => { if (dragY == null) return; const dy = ev.touches[0].clientY - dragY, sh = $('.sheet'); if (sh && dy > 0) { sh.style.transition = 'none'; sh.style.transform = `translateY(${dy}px)`; } }, { passive: true });
document.addEventListener('touchend', ev => { if (dragY == null) return; const sh = $('.sheet'); const dy = ev.changedTouches[0].clientY - dragY; dragY = null; if (!sh) return; sh.style.transition = ''; if (dy > 90) { picker = null; closeSheet(); } else sh.style.transform = ''; });

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
render(); updateWake();
