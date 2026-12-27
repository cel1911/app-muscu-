'use strict';
/* ================= Rangs =================
   Un exercice au choix donne ton rang, comme dans un jeu. Au poids du corps on compte les reps d'une série ;
   à la barre, la charge maximale estimée sur 1 rep, comparée au poids de corps. Repères indicatifs, faits pour l'appli. */
const TIERS = [['Bronze', '#f0b27a', '#8a4b22'], ['Argent', '#f1f5fa', '#7d8a9c'], ['Or', '#ffe27a', '#c98a12'], ['Platine', '#b8fff0', '#1f9d8c'], ['Diamant', '#bfe9ff', '#1f7ae0'], ['Maître', '#ffb199', '#d4263e'], ['Légende', '#ffffff', '#f0a500']];
// t : valeur à atteindre pour Argent, Or, Platine, Diamant, Maître et Légende (homme) ; f : coefficient femme ; ex : exercices de l'appli pris en compte
const RANK_EX = {
  pompes: { label: 'Pompes', em: '🫸', d: 'Max de reps d\'affilée', t: [12, 25, 40, 55, 75, 100], f: 0.5, ex: ['Pompes', 'Pompes larges', 'Pompes pieds surélevés', 'Pompes diamant', 'Pompes explosives'] },
  tractions: { label: 'Tractions', em: '🧗', d: 'Max de reps d\'affilée', t: [3, 7, 12, 17, 23, 30], f: 0.4, ex: ['Tractions', 'Tractions supination', 'Tractions neutres', 'Tractions prise large'] },
  couche: { label: 'Développé couché', em: '🏋️', d: 'À la barre, selon ton poids', bar: 1, t: [0.6, 0.85, 1.1, 1.4, 1.7, 2], f: 0.6, ex: ['Développé couché'] },
  squat: { label: 'Squat à la barre', em: '🦵', d: 'Selon ton poids', bar: 1, t: [0.8, 1.15, 1.5, 1.9, 2.3, 2.75], f: 0.72, ex: ['Squat'] },
  squatpdc: { label: 'Squats sans poids', em: '🔥', d: 'Max de reps d\'affilée', t: [25, 45, 70, 100, 150, 220], f: 0.8, ex: ['Squat poids du corps', 'Squat sauté'] },
  dips: { label: 'Dips', em: '💪', d: 'Max de reps d\'affilée', t: [5, 12, 20, 30, 42, 55], f: 0.4, ex: ['Dips', 'Dips triceps'] },
  terre: { label: 'Soulevé de terre', em: '🪨', d: 'À la barre, selon ton poids', bar: 1, t: [1, 1.4, 1.8, 2.25, 2.7, 3.2], f: 0.75, ex: ['Soulevé de terre'] },
};
const RANK_MAX = 18; // 6 rangs × 3 divisions, puis Légende
const rankBar = (w, r) => e1rm(num(w) || 0, Math.min(num(r) || 0, 12)); // au-delà de 12 reps, l'estimation n'a plus de sens
/* Valeur demandée pour chaque échelon (0 = Bronze III … 17 = Maître I, 18 = Légende) ; les reps sont des nombres entiers */
function rankStep(k, i, sex) {
  const e = RANK_EX[k], q = sex === 'f' ? e.f : 1; if (i <= 0) return 0;
  const at = n => n ? e.t[n - 1] * q : 0, n = Math.floor(i / 3), lo = at(n), v = i >= RANK_MAX ? at(6) : lo + (at(n + 1) - lo) * (i % 3) / 3;
  return e.bar ? v : Math.max(1, Math.ceil(v - 1e-9));
}
function rankFrom(k, v, sex) {
  let i = 0; while (i < RANK_MAX && v + 1e-9 >= rankStep(k, i + 1, sex)) i++;
  const lo = rankStep(k, i, sex), hi = i < RANK_MAX ? rankStep(k, i + 1, sex) : null;
  let j = i + 1; while (hi != null && j < RANK_MAX && rankStep(k, j + 1, sex) === hi) j++; // peu de reps : un record peut faire sauter un niveau
  return { k, v, i, tier: Math.min(6, Math.floor(i / 3)), name: rankName(i), next: hi, nextName: hi == null ? '' : rankName(j), pct: hi == null ? 1 : Math.max(0, Math.min(1, (v - lo) / (hi - lo))) };
}
const rankName = i => i >= RANK_MAX ? 'Légende' : TIERS[Math.floor(i / 3)][0] + ' ' + ['III', 'II', 'I'][i % 3];
/* Meilleure performance : les séances enregistrées et les tests saisis à la main */
function rankBest(k) {
  const e = RANK_EX[k], ids = new Set(e.ex.map(n => (exByName(n) || {}).id)), bwNow = lastWeight(); let best = null;
  const add = (w, r, bw, d) => {
    if (e.bar ? !(num(w) > 0 && num(r) > 0 && bw > 0) : !(num(r) >= 0)) return;
    const v = e.bar ? rankBar(w, r) / bw : num(r);
    if (!best || v > best.v) best = { v, d, txt: e.bar ? `${fmtN(num(w))} ${U()} × ${num(r)}` : plural(num(r), 'rep') };
  };
  const t = S.rank.tests[k]; if (t) add(t.w, t.r, t.bw || bwNow, t.d);
  for (const w of S.workouts) for (const en of w.entries) if (ids.has(en.exId)) for (const s of workSets(en)) if (num(s.r) > 0) add(s.w, s.r, w.bw || bwNow, w.start);
  return best;
}
function rankOf(k) { const b = k && RANK_EX[k] && rankBest(k); return b ? { ...rankFrom(k, b.v, S.profile.sex), best: b } : null; }
const rankAll = () => Object.fromEntries(Object.keys(RANK_EX).map(k => { const r = rankOf(k); return [k, r ? r.i : -1]; }));
/* Ce qu'il manque pour l'échelon suivant */
function rankGoal(r) {
  if (r.next == null) return 'Tu es tout en haut 👑';
  const bw = lastWeight();
  if (RANK_EX[r.k].bar) return bw ? `${fmtN(Math.ceil(r.next * bw * 2 - 1e-9) / 2, 1)} ${U()} × 1 pour ${r.nextName}` : `Prochain : ${r.nextName}`;
  const n = r.next - r.v; return `Encore ${plural(n, 'rep')} pour ${r.nextName}`;
}
function rankBadge(i, size = 64) {
  const t = i == null || i < 0 ? ['', '#6b7688', '#39424f'] : TIERS[Math.min(6, Math.floor(i / 3))], id = 'rk' + (rankBadge.n = (rankBadge.n || 0) + 1), pips = i == null || i < 0 ? 0 : i >= RANK_MAX ? 0 : i % 3 + 1;
  const star = 'M32 17l4 8.4 9.2 1.2-6.7 6.4 1.7 9.1L32 37.6l-8.2 4.5 1.7-9.1-6.7-6.4 9.2-1.2z';
  return `<svg class="rank-badge" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t[1]}"/><stop offset="1" stop-color="${t[2]}"/></linearGradient></defs>
    <path d="M32 3 56 12v19c0 14-9.5 24-24 30C17.5 55 8 45 8 31V12z" fill="url(#${id})" stroke="${t[1]}" stroke-width="2" stroke-linejoin="round"/><path d="M32 8.5 51 15.500V31c0 11-7.2 19-19 24.300z" fill="#fff" opacity=".16"/>
    ${i == null || i < 0 ? '<text x="32" y="41" text-anchor="middle" font-size="26" font-weight="800" fill="#fff" opacity=".75">?</text>' : `<path d="${star}" fill="#fff" stroke="${t[2]}" stroke-width="1.5" stroke-linejoin="round"${i >= RANK_MAX ? ' transform="translate(-6.4 -3) scale(1.2)"' : ''}/>${Array.from({ length: pips }, (_, j) => `<circle cx="${32 + (j - (pips - 1) / 2) * 7}" cy="47" r="2.4" fill="#fff"/>`).join('')}`}</svg>`;
}
const rankLine = r => `<div class="track" style="margin:10px 0 7px"><div class="fill" style="width:${Math.round(r.pct * 100)}%"></div></div><p class="tiny muted">${rankGoal(r)}</p>`;
function rankWidget() {
  const k = S.rank.ex, r = rankOf(k);
  if (!r) return `<button class="w span2 rank-w" data-a="go" data-p="ranks">${rankBadge(null, 58)}<div class="grow"><p class="eyebrow">Ton rang</p><h3>${k ? 'Fais ton premier test' : 'Découvre ton rang'}</h3><p class="tiny muted">${k ? esc(RANK_EX[k].label) : 'Pompes, tractions, squat, développé couché… tu choisis'}</p></div><span class="chev"></span></button>`;
  return `<button class="w span2 rank-w" data-a="go" data-p="ranks">${rankBadge(r.i, 66)}<div class="grow"><p class="eyebrow">${esc(RANK_EX[k].label)}</p><h3>${r.name}</h3>${rankLine(r)}</div><span class="chev"></span></button>`;
}
function viewRanks() {
  const k = S.rank.ex, r = rankOf(k); let h = topbar('Mon rang', { backBtn: true });
  if (!k) h += `<div class="card center rank-hero">${rankBadge(null, 108)}<h2>Choisis ton exercice</h2><p class="small muted">C'est lui qui te donnera ton rang. Tu pourras en changer quand tu veux.</p></div>`;
  else {
    h += `<div class="card center rank-hero">${rankBadge(r ? r.i : null, 120)}<p class="eyebrow">${esc(RANK_EX[k].label)}</p><h2>${r ? r.name : 'Pas encore classé'}</h2>
      ${r ? `<p class="small muted">Ton record : <b>${r.best.txt}</b> · ${relDay(r.best.d)}</p>${rankLine(r)}` : `<p class="small muted">${RANK_EX[k].bar && !lastWeight() ? 'Note d\'abord ton poids, il sert au calcul.' : 'Entre ta meilleure série pour être classé.'}</p>`}
      <button class="btn primary" style="margin-top:16px" data-a="rankTest" data-k="${k}">${r ? 'Entrer un nouveau record' : 'Me classer'}</button></div>
      <p class="tiny dim center" style="margin:10px 6px 0">Tes séances comptent aussi : ton rang monte tout seul quand tu bats ton record.</p>`;
  }
  h += `<h2>L'exercice qui te note</h2><div class="list">${Object.entries(RANK_EX).map(([q, e]) => { const x = rankOf(q); return `<button class="item" data-a="rankPick" data-k="${q}">${rankBadge(x ? x.i : null, 38)}<div class="grow"><p style="font-weight:600">${e.label}</p><p class="tiny muted">${x ? `${x.name} · ${x.best.txt}` : e.d}</p></div><span class="cb ${q === k ? 'on' : ''}">${q === k ? ic('check') : ''}</span></button>`; }).join('')}</div>`;
  if (k) {
    const e = RANK_EX[k], bw = lastWeight(), sex = S.profile.sex;
    h += `<h2>Les rangs</h2><div class="list">${TIERS.map(([n], i) => { const v = rankStep(k, i * 3, sex); return `<div class="item ${r && r.tier === i ? 'rank-on' : ''}">${rankBadge(i * 3 + (i < 6 ? 2 : 0), 36)}<b class="grow">${n}</b><span class="small muted">${!i ? 'Départ' : e.bar ? (bw ? `${fmtN(Math.ceil(v * bw * 2 - 1e-9) / 2, 1)} ${U()} × 1` : `${fmtN(v, 2)} × ton poids`) : plural(v, 'rep')}</span></div>`; }).join('')}</div>
      <p class="tiny dim" style="margin:10px 4px">Chaque rang a trois niveaux : III, II puis I. Repères indicatifs${e.bar ? ', selon ton poids' : ''}${sex ? (e.bar ? ' et ton sexe' : ', selon ton sexe') : ''}. À la barre, une série de plusieurs reps est convertie en charge maximale sur 1 rep.</p>`;
  }
  return h;
}
/* Questions du début : choix de l'exercice puis meilleure série, avec le rang en direct */
function wzRank(st) {
  const a = ui.wz.a;
  if (st === 'rankex') return `<p class="wz-em">🏆</p><p class="wz-q">Quel exercice va te noter ?</p><p class="muted">Il te donne ton rang, de Bronze à Légende.</p><div class="opts">${Object.entries(RANK_EX).map(([k, e]) => opt('rankEx', k, e.em, e.label, e.d)).join('')}</div>`;
  const e = RANK_EX[a.rankEx];
  return `<p class="wz-q">${e.bar ? 'Ta meilleure série ?' : `Combien de ${e.label.toLowerCase()} d'affilée ?`}</p><p class="muted">${e.label}. Une estimation suffit, tu pourras refaire le test.</p>
    <div class="${e.bar ? 'rank-two' : ''}">${e.bar ? bigNum('rankW', U(), '40', 2.5) : ''}${bigNum('rankR', 'reps', e.bar ? '8' : '10', 1)}</div><div class="rank-live" id="wzRankLive">${wzRankLive(a)}</div>`;
}
function wzRankValue(a) {
  const e = RANK_EX[a.rankEx]; if (!e || a.rankR === '' || a.rankR == null || isNaN(num(a.rankR))) return null;
  if (!e.bar) return num(a.rankR);
  const bw = num(a.weight) || lastWeight(); return num(a.rankW) > 0 && num(a.rankR) > 0 && bw ? rankBar(a.rankW, a.rankR) / bw : null;
}
function wzRankLive(a) {
  const v = wzRankValue(a), r = v == null ? null : rankFrom(a.rankEx, v, a.sex);
  return `${rankBadge(r ? r.i : null, 64)}<div><p class="tiny muted">Ton rang</p><b>${r ? r.name : RANK_EX[a.rankEx].bar && !(num(a.weight) || lastWeight()) ? 'Il manque ton poids' : 'À toi de jouer'}</b></div>`;
}
function rankSave(k, w, r) { S.rank.ex = k; S.rank.tests[k] = { w: num(w) || 0, r: num(r), bw: lastWeight() || null, d: Date.now() }; }
/* Rangs gagnés entre deux relevés de rankAll(), l'exercice choisi d'abord */
function rankUps(before) {
  const now = rankAll();
  return Object.keys(now).filter(k => now[k] > before[k] && (before[k] >= 0 || k === S.rank.ex)).sort((a, b) => (b === S.rank.ex) - (a === S.rank.ex)).map(k => ({ k, i: now[k] }));
}
const rankUpCard = u => `<div class="card flat row rank-up">${rankBadge(u.i, 54)}<div class="grow"><p class="tiny muted">Nouveau rang · ${esc(RANK_EX[u.k].label)}</p><b>${rankName(u.i)} 🎉</b></div></div>`;
const RANK_ACTIONS = {
  rankPick: el => { S.rank.ex = el.dataset.k; save(); render(); window.scrollTo(0, 0); if (!rankOf(S.rank.ex)) A.rankTest(el); },
  rankTest: el => {
    const k = el.dataset.k, e = RANK_EX[k], bw = lastWeight();
    const fields = [...(e.bar && !bw ? [{ k: 'bw', label: `Ton poids (${U()})`, value: '', mode: 'decimal', ph: '75' }] : []), ...(e.bar ? [{ k: 'w', label: `Charge totale, barre comprise (${U()})`, value: '', mode: 'decimal', ph: '60' }] : []), { k: 'r', label: e.bar ? 'Nombre de reps' : 'Reps d\'affilée, sans pause', value: '', mode: 'numeric', ph: e.bar ? '5' : '20' }];
    promptSheet(e.label, fields, v => {
      const r = num(v.r), w = num(v.w), b = num(v.bw);
      if (isNaN(r) || r < (e.bar ? 1 : 0) || r > 1000 || (e.bar && !(w > 0 && w < 2000)) || ('bw' in v && !(b > 20 && b < 700))) return toast('Vérifie les chiffres');
      if (b) S.body.push({ id: uid(), date: Date.now(), w: b });
      const old = rankOf(k); rankSave(k, w, r); save(); render();
      const now = rankOf(k); haptic('HEAVY');
      openSheet(!old || now.i > old.i ? 'Nouveau rang 🎉' : 'Test enregistré', `<div class="center rank-hero">${rankBadge(now.i, 120)}<h2>${now.name}</h2><p class="small muted">${rankGoal(now)}</p><button class="btn primary" style="margin-top:18px" data-a="closeSheet">Super</button></div>`);
    });
  },
};
