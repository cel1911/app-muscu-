'use strict';
/* ================= Classement entre potes =================
   Base Supabase (gratuite). Un groupe = un code. Chaque téléphone a une clé secrète tirée au hasard, créée en rejoignant un groupe :
   le serveur n'accepte que des appels de fonctions avec cette clé, et ne montre que les membres du même groupe.
   La clé « publishable » ci-dessous est faite pour être publique. Ce qui part est listé dans potesData, rien d'autre. */
const POTES_URL = 'https://eiuurdlhygkajwghffpr.supabase.co/rest/v1/rpc/muscu_', POTES_KEY = 'sb_publishable_oF_PL33CQUqdX2LmzkM_Gw_YreqwLUD';
const potes = { g: null, at: 0, busy: false, err: '', sent: '', tab: 'general', t: 0 };
try { Object.assign(potes, JSON.parse(localStorage.getItem(KEY + '.potes')) || {}); } catch (e) {}
const potesKeep = () => { try { localStorage.setItem(KEY + '.potes', JSON.stringify({ g: potes.g, at: potes.at, sent: potes.sent })); } catch (e) {} };
const POTES_ERR = { code_inconnu: 'Ce code n\'existe pas, vérifie-le', pseudo_pris: 'Ce pseudo est déjà pris dans ce groupe', groupe_plein: 'Ce groupe est complet (50 personnes)', nom_vide: 'Écris un nom', trop_de_groupes: 'Trop de groupes créés aujourd\'hui, réessaie demain', pas_chef: 'Seul le chef du groupe peut faire ça', pas_membre: 'Tu ne fais plus partie du groupe', reseau: 'Pas de connexion, réessaie plus tard' };
async function potesCall(fn, body) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); let r, j;
  try { r = await fetch(POTES_URL + fn, { method: 'POST', headers: { apikey: POTES_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: c.signal, credentials: 'omit' }); j = await r.json(); }
  catch (e) { throw new Error('reseau'); } finally { clearTimeout(t); }
  if (!r.ok) throw new Error(j && POTES_ERR[j.message] || (j && j.message === 'deja_membre') ? j.message : 'reseau');
  return j;
}
const potesSay = e => toast(POTES_ERR[e.message] || POTES_ERR.reseau);

/* Ce que les autres voient : rangs, dernière séance, totaux et records. Ni poids, ni taille, ni salle, ni notes.
   Le total ne compte que les charges : avec la part du corps, on pourrait en déduire le poids de quelqu'un. */
const potesLifted = w => w.entries.reduce((a, e) => { const x = ex(e.exId); return x.kind === 't' ? a : a + workSets(e).reduce((b, s) => b + setVol(s, 0, hands(x)), 0); }, 0);
function potesData() {
  const f = U() === 'kg' ? 1 : 0.45359237, kg = v => Math.round((num(v) || 0) * f * 10) / 10, all = sortedWorkouts(), last = all[0], r = {}, best = new Map(), d0 = new Date(), m0 = +new Date(d0.getFullYear(), d0.getMonth(), 1);
  for (const k in RANK_EX) { const x = rankOf(k); if (x) r[k] = [x.i, x.best.txt]; }
  let total = 0, month = 0, reps = 0;
  for (const w of all) {
    const v = potesLifted(w); total += v; if (w.start >= m0) month += v;
    for (const e of w.entries) { const x = ex(e.exId); for (const s of workSets(e)) { const R = num(s.r) || 0, W = kg(s.w), b = best.get(e.exId); if (x.kind !== 't') reps += R; if (!b) best.set(e.exId, { n: x.name, k: x.kind, w: W, r: R, c: 1 }); else { b.c++; if (W > b.w || (W === b.w && R > b.r)) { b.w = W; b.r = R; } } } }
  }
  return { v: 1, ex: S.rank.ex, r, n: all.length, t: Math.round(total * f), m: Math.round(month * f), mo: m0, reps,
    l: last ? { n: last.name.slice(0, 40), s: last.start, d: Math.max(0, (last.end || last.start) - last.start), v: Math.round(potesLifted(last) * f), e: last.entries.slice(0, 20).map(e => { const x = ex(e.exId); return [x.name.slice(0, 50), x.kind, workSets(e).slice(0, 12).map(s => [kg(s.w), num(s.r) || 0])]; }).filter(e => e[2].length) } : null,
    b: [...best.values()].filter(b => b.k === 'w' && b.w > 0 || b.k === 'r' && b.r > 0).sort((a, b) => b.c - a.c).slice(0, 12).map(b => [b.n.slice(0, 50), b.k, b.w, b.r]) };
}
// Appelé à chaque sauvegarde : n'envoie que si quelque chose a changé, jamais pendant une séance
function potesSync() {
  if (!S.potes) return; clearTimeout(potes.t);
  potes.t = setTimeout(async () => {
    if (!S.potes || S.active) return; const cle = S.potes.cle, d = potesData(), j = JSON.stringify(d); if (j === potes.sent) return;
    try { await potesCall('envoyer', { p_cle: cle, p_donnees: d }); potes.sent = j; potesKeep(); if (R.stack.some(x => x.type === 'potes')) potesLoad(); }
    catch (e) { if (e.message === 'pas_membre') potesOut(cle); }
  }, 2500);
}
function potesOut(cle) { if (!S.potes || S.potes.cle !== cle) return; S.potes = null; Object.assign(potes, { g: null, sent: '', at: 0 }); potesKeep(); R.stack = R.stack.filter(x => x.type !== 'pote'); save(); render(); toast('Tu ne fais plus partie du groupe'); }
async function potesLoad(say) {
  if (!S.potes || potes.busy) return; potes.busy = true; const cle = S.potes.cle;
  try { const g = await potesCall('classement', { p_cle: cle }); if (S.potes && S.potes.cle === cle) { potes.g = g; potes.at = Date.now(); potes.err = ''; potesKeep(); } }
  catch (e) { if (e.message === 'pas_membre') potesOut(cle); else { potes.err = e.message; if (say) potesSay(e); } }
  potes.busy = false; const top = R.stack[R.stack.length - 1];
  if (!document.querySelector('.sheet') && (top ? ['potes', 'pote'].includes(top.type) : ['home', 'more'].includes(R.tab)) && !(S.active && ui.focus) && !kbField()) render();
}
async function potesEnter(fn, extra, pseudo) {
  if (potes.busy) return; potes.busy = true; toast('Connexion…');
  const cle = potes.neu || [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join(''), d = potesData(); potes.neu = cle; // gardée en cas de nouvel essai
  try { await potesCall(fn, { p_cle: cle, ...extra, p_pseudo: pseudo, p_donnees: d }).catch(e => { if (e.message !== 'deja_membre') throw e; }); }
  catch (e) { potes.busy = false; return potesSay(e); }
  potes.neu = null; potes.busy = false; potes.sent = JSON.stringify(d); S.potes = { cle }; save(); await potesLoad(true);
  if (!S.potes) return; if (R.stack.every(x => x.type !== 'potes')) R.stack = [{ type: 'potes' }]; render(); if (fn === 'creer') potesShareSheet(); else toast('Bienvenue dans le groupe 💪');
}

/* Données reçues : on ne garde que des valeurs saines, tout le texte est échappé à l'affichage */
const pn = v => typeof v === 'number' && isFinite(v) ? v : 0, pa = v => Array.isArray(v) ? v : [], ps = v => esc(String(v ?? '').slice(0, 60));
const potesList = () => pa(potes.g && potes.g.membres).map(m => { const d = m.d && typeof m.d === 'object' ? m.d : {}; return { ...m, d, main: RANK_EX[d.ex] ? d.ex : null }; });
const poteRank = (m, k) => { const x = k && m.d.r && pa(m.d.r[k]); return x && x.length ? { i: Math.max(0, Math.min(RANK_MAX, Math.floor(pn(x[0])))), txt: ps(x[1]) } : null; };
const poteMonth = m => { const d = new Date(); return pn(m.d.mo) >= +new Date(d.getFullYear(), d.getMonth(), 1) - DAY ? pn(m.d.m) : 0; };
function potesOrder(tab) {
  const val = { total: m => pn(m.d.t), mois: poteMonth }[tab], i = m => { const r = poteRank(m, tab === 'general' ? m.main : tab); return r ? r.i : -1; };
  return potesList().filter(m => val || tab === 'general' || i(m) >= 0).sort((a, b) => val ? val(b) - val(a) : i(b) - i(a) || pn(b.d.t) - pn(a.d.t));
}
const poteSub = (m, tab) => { if (tab === 'total') return fmtN(pn(m.d.t), 0) + ' kg'; if (tab === 'mois') return fmtN(poteMonth(m), 0) + ' kg'; const r = poteRank(m, tab === 'general' ? m.main : tab); return r ? rankName(r.i) : 'Pas classé'; };
const poteBadge = (m, tab, size) => { const r = poteRank(m, RANK_EX[tab] ? tab : m.main); return rankBadge(r ? r.i : null, size); };

function potesWidget() {
  if (!S.potes) return `<button class="w span2 rank-w" data-a="potesOpen"><span class="ico y">${ic('trophy')}</span><div class="grow"><p class="eyebrow">Entre potes</p><h3>Classement</h3><p class="tiny muted">Compare ton rang avec tes potes</p></div><span class="chev"></span></button>`;
  const l = potesOrder('general'), p = l.findIndex(m => m.moi);
  return `<button class="w span2 rank-w" data-a="potesOpen"><span class="ico y">${ic('trophy')}</span><div class="grow"><p class="eyebrow">${potes.g ? esc(potes.g.nom) : 'Entre potes'}</p><h3>${p < 0 ? 'Classement' : `${p + 1}${p ? 'e' : 'er'} sur ${l.length}`}</h3></div><span class="potes-mini">${l.slice(0, 3).map(m => poteBadge(m, 'general', 38)).join('')}</span><span class="chev"></span></button>`;
}
function viewPotes() {
  let h = topbar('Classement', { backBtn: true });
  if (!S.potes) return h + `<div class="card center rank-hero"><div class="potes-fan">${rankBadge(5, 84)}${rankBadge(18, 120)}${rankBadge(14, 84)}</div><h2>Qui est le plus fort ?</h2><p class="small muted">Crée un groupe et donne le code à tes potes. Vous verrez vos rangs, vos dernières séances et vos kilos soulevés.</p>
      <button class="btn primary" style="margin-top:18px" data-a="potesNew">Créer un groupe</button><button class="btn" style="margin-top:10px" data-a="potesJoin">J'ai un code</button></div>
      <h2>Ce que tes potes verront</h2><div class="card small"><p><b>Oui :</b> ton pseudo, tes rangs, ta dernière séance avec les poids, tes totaux et tes records.</p><p style="margin-top:8px"><b>Non :</b> ton poids, ta taille, ta salle et tes notes. Tes rangs à la barre dépendent de ton poids, donc quelqu'un pourrait l'estimer.</p><p style="margin-top:8px" class="muted">Tu peux quitter le groupe quand tu veux : tes infos sont effacées du classement.</p></div>`;
  if (!potes.g) return h + `<div class="card center"><p class="muted">${potes.err ? POTES_ERR.reseau : 'Chargement…'}</p>${potes.err ? '<button class="btn" style="margin-top:12px" data-a="potesLook">Réessayer</button>' : ''}</div>`;
  const tabs = [['general', 'Général'], ['mois', 'Kilos du mois'], ['total', 'Kilos au total'], ...Object.entries(RANK_EX).filter(([k]) => potesList().some(m => poteRank(m, k))).map(([k, e]) => [k, e.label])];
  if (!tabs.some(t => t[0] === potes.tab)) potes.tab = 'general';
  const tab = potes.tab, l = potesOrder(tab), pod = [l[1], l[0], l[2]];
  h += `<p class="muted" style="margin:-4px 4px 12px">${esc(potes.g.nom)} · ${plural(potesList().length, 'membre')}</p><div class="chips">${tabs.map(([k, n]) => `<button class="chip ${k === tab ? 'on' : ''}" data-a="potesTab" data-k="${k}">${n}</button>`).join('')}</div>`;
  h += `<div class="podium">${pod.map((m, j) => { const pos = [2, 1, 3][j]; return m ? `<button class="pod p${pos}" data-a="poteOpen" data-id="${esc(m.id)}">${pos === 1 ? '<span class="pod-crown">👑</span>' : ''}${poteBadge(m, tab, pos === 1 ? 104 : 78)}<b class="ell">${esc(m.pseudo)}</b><small>${poteSub(m, tab)}</small><i>${pos}</i></button>` : '<span class="pod"></span>'; }).join('')}</div>`;
  if (l.length > 3) h += `<div class="list">${l.slice(3).map((m, j) => `<button class="item chev ${m.moi ? 'rank-on' : ''}" data-a="poteOpen" data-id="${esc(m.id)}"><b class="pos">${j + 4}</b>${poteBadge(m, tab, 46)}<div class="grow" style="min-width:0"><p class="ell" style="font-weight:600">${esc(m.pseudo)}${m.moi ? ' (toi)' : ''}</p><p class="tiny muted">${poteSub(m, tab)}</p></div></button>`).join('')}</div>`;
  if (potesList().length < 2) h += `<p class="small muted center" style="margin:14px">Tu es seul pour l'instant. Envoie le code à tes potes !</p>`;
  h += `<h2>Inviter</h2><div class="card center"><p class="eyebrow">Code du groupe</p><p class="potes-code">${potesCode()}</p><button class="btn primary" style="margin-top:12px" data-a="potesShare">${ic('share')} Envoyer le code</button></div>
    <div class="list" style="margin-top:14px"><button class="item" data-a="potesLook"><span class="grow">Actualiser</span><span class="tiny dim">${potes.err ? 'Hors ligne' : fmtTime(potes.at)}</span></button><button class="item" data-a="potesQuit"><span class="grow" style="color:var(--red)">Quitter le groupe</span></button></div>`;
  return h;
}
const potesCode = () => esc(String(potes.g.code).replace(/^(.{4})/, '$1-'));
function viewPote(id) {
  const m = potesList().find(x => x.id === id); if (!m) return null; const d = m.d, r = poteRank(m, m.main), l = d.l && typeof d.l === 'object' ? d.l : null, s1 = (k, s) => k === 't' ? fmtSec(pn(s[1])) : k === 'r' && !pn(s[0]) ? pn(s[1]) + ' reps' : `${fmtN(pn(s[0]), 1)} kg × ${pn(s[1])}`;
  let h = topbar(String(m.pseudo), { backBtn: true });
  h += `<div class="card center rank-hero">${rankBadge(r ? r.i : null, 160)}${m.main ? `<p class="eyebrow">${RANK_EX[m.main].label}</p>` : ''}<h2>${r ? rankName(r.i) : 'Pas encore classé'}</h2>${r ? `<p class="small muted">Record : <b>${r.txt}</b></p>` : ''}</div>
    <div class="grid3" style="margin-top:12px"><div class="stat"><b>${fmtN(pn(d.t), 0)}</b><span>Kilos au total</span></div><div class="stat"><b>${fmtN(poteMonth(m), 0)}</b><span>Kilos ce mois</span></div><div class="stat"><b>${fmtN(pn(d.n), 0)}</b><span>Séances</span></div></div>`;
  h += '<h2>Dernière séance</h2>' + (l ? `<div class="card"><div class="row between"><div style="min-width:0"><h3 class="ell">${ps(l.n)}</h3><p class="tiny muted">${pn(l.s) ? relDay(pn(l.s)) : ''}${pn(l.d) ? ' · ' + fmtDur(pn(l.d)) : ''}</p></div>${pn(l.v) ? `<p style="flex:none"><b style="font-size:22px">${fmtN(pn(l.v), 0)}</b> kg</p>` : ''}</div>
    ${pa(l.e).map(e => `<div class="pote-ex"><b>${ps(pa(e)[0])}</b><p class="small muted">${pa(pa(e)[2]).map(s => s1(pa(e)[1], pa(s))).join('  ·  ')}</p></div>`).join('')}</div>` : '<p class="muted small" style="margin:0 4px">Pas encore de séance.</p>');
  const rk = Object.keys(RANK_EX).map(k => [k, poteRank(m, k)]).filter(x => x[1]);
  if (rk.length) h += `<h2>Ses rangs</h2><div class="list">${rk.map(([k, x]) => `<div class="item">${rankBadge(x.i, 46)}<div class="grow"><p style="font-weight:600">${RANK_EX[k].label}</p><p class="tiny muted">${rankName(x.i)} · ${x.txt}</p></div></div>`).join('')}</div>`;
  if (pa(d.b).length) h += `<h2>Ses records</h2><div class="list">${pa(d.b).map(b => `<div class="item"><span class="grow" style="min-width:0">${ps(pa(b)[0])}</span><b class="small" style="flex:none">${s1(pa(b)[1], pa(b).slice(2))}</b></div>`).join('')}</div>`;
  if (potes.g.chef && !m.moi) h += `<button class="btn" style="margin-top:20px;color:var(--red)" data-a="poteKick" data-id="${esc(m.id)}">Retirer du groupe</button>`;
  return h;
}
const POTES_WEB = 'https://cel1911.github.io/app-muscu-/';
const potesMsg = () => `Rejoins mon groupe « ${potes.g.nom} » sur Muscu 💪\nCode : ${String(potes.g.code).replace(/^(.{4})/, '$1-')}\nDans l'appli : Profil, puis Classement, puis « J'ai un code ».\nSans l'appli : ${POTES_WEB}`;
function potesShareSheet() { if (potes.g) openSheet('Ton groupe est prêt 🎉', `<div class="center"><p class="muted">Envoie ce code à tes potes.</p><p class="potes-code" style="margin:16px 0">${potesCode()}</p><button class="btn primary" data-a="potesShare">${ic('share')} Envoyer le code</button><button class="btn" style="margin-top:10px" data-a="closeSheet">Plus tard</button></div>`); }
const pseudoField = () => ({ k: 'pseudo', label: 'Ton pseudo (20 lettres max)', value: (S.profile.name || '').slice(0, 20), ph: 'Léo' }), potesClean = v => String(v || '').trim();
Object.assign(A, {
  potesOpen: () => { go({ type: 'potes' }); potesLoad(); },
  potesLook: () => potesLoad(true),
  potesTab: el => { potes.tab = el.dataset.k; const x = $('.chips').scrollLeft; render(); $('.chips').scrollLeft = x; },
  poteOpen: el => go({ type: 'pote', id: el.dataset.id }),
  potesNew: () => promptSheet('Créer un groupe', [{ k: 'nom', label: 'Nom du groupe', value: '', ph: 'Les potes de la salle' }, pseudoField()], v => { if (!potesClean(v.nom) || !potesClean(v.pseudo)) return toast('Remplis les deux cases'); potesEnter('creer', { p_nom: potesClean(v.nom) }, potesClean(v.pseudo).slice(0, 20)); }),
  potesJoin: () => promptSheet('Rejoindre un groupe', [{ k: 'code', label: 'Code du groupe', value: '', ph: 'ABCD-2345' }, pseudoField()], v => { if (String(v.code).replace(/[^a-z0-9]/gi, '').length !== 8) return toast('Le code a 8 caractères'); if (!potesClean(v.pseudo)) return toast('Choisis un pseudo'); potesEnter('rejoindre', { p_code: v.code }, potesClean(v.pseudo).slice(0, 20)); }),
  potesShare: async () => {
    const txt = potesMsg(); if (navigator.share) { try { await navigator.share({ text: txt }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(txt); toast('Message copié ✓'); } catch (e) { toast('Code : ' + potes.g.code); }
  },
  potesQuit: () => confirmSheet('Quitter le groupe ?', 'Tes infos seront effacées du classement. Tes séances restent sur ton téléphone.', 'Quitter', async () => {
    try { await potesCall('quitter', { p_cle: S.potes.cle }); } catch (e) { return potesSay(e); }
    S.potes = null; Object.assign(potes, { g: null, sent: '', at: 0 }); potesKeep(); save(); render(); toast('Tu as quitté le groupe');
  }),
  poteKick: el => { const id = el.dataset.id, m = potesList().find(x => x.id === id); if (m) confirmSheet(`Retirer ${esc(m.pseudo)} ?`, 'Le code du groupe va changer, pour que cette personne ne puisse pas revenir avec l\'ancien.', 'Retirer', async () => { try { await potesCall('retirer', { p_cle: S.potes.cle, p_id: id }); } catch (e) { return potesSay(e); } R.stack = [{ type: 'potes' }]; await potesLoad(true); render(); toast('Retiré du groupe'); }); },
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { potesSync(); if (Date.now() - potes.at > 3e5) potesLoad(); } });
if (R.tab === 'home' && !R.stack.length && !(S.active && ui.focus) && !$('.sheet')) render(); // la carte de l'accueil, dessiné avant ce fichier
if (S.potes) { potesSync(); potesLoad(); }
