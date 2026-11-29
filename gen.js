'use strict';
/* ===== Générateur de programme personnalisé =====
   Chaque "pattern" liste des exercices candidats par ordre de préférence.
   req : 'gym' = salle uniquement ; sinon équipement maison nécessaire (none, db, bar, band, kb, bench, barbell), combinables avec '+'. */
const PATTERNS = {
  chestH: { iso: 0, c: [['Développé couché', 'gym'], ['Développé couché haltères', 'gym'], ['Chest press', 'gym'], ['Développé couché haltères', 'db+bench'], ['Développé couché', 'barbell+bench'], ['Floor press haltères', 'db'], ['Pompes', 'none']] },
  chestI: { iso: 0, c: [['Développé incliné haltères', 'gym'], ['Développé incliné', 'gym'], ['Développé incliné haltères', 'db+bench'], ['Pompes pieds surélevés', 'none']] },
  chestFly: { iso: 1, c: [['Écarté poulie (vis-à-vis)', 'gym'], ['Pec deck', 'gym'], ['Écarté haltères', 'db'], ['Écarté élastique', 'band'], ['Pompes larges', 'none']] },
  vPull: { iso: 0, c: [['Tractions', 'gym'], ['Tirage vertical', 'gym'], ['Tractions', 'bar'], ['Tirage élastique', 'band'], ['Rowing inversé (table)', 'none']] },
  hPull: { iso: 0, c: [['Rowing barre', 'gym'], ['Tirage horizontal', 'gym'], ['Rowing haltère', 'gym'], ['Rowing machine', 'gym'], ['Rowing haltère', 'db'], ['Rowing élastique', 'band'], ['Rowing inversé (table)', 'none'], ['Superman', 'none']] },
  vPush: { iso: 0, c: [['Développé militaire', 'gym'], ['Développé haltères assis', 'gym'], ['Shoulder press', 'gym'], ['Développé haltères assis', 'db'], ['Développé épaules élastique', 'band'], ['Pike push-up', 'none']] },
  lat: { iso: 1, c: [['Élévations latérales', 'gym'], ['Élévations latérales poulie', 'gym'], ['Élévations latérales', 'db'], ['Élévations latérales élastique', 'band'], ['Y-raises au sol', 'none']] },
  rear: { iso: 1, c: [['Face pull', 'gym'], ['Reverse pec deck', 'gym'], ['Oiseau', 'db'], ['Face pull élastique', 'band'], ['Y-raises au sol', 'none']] },
  bi: { iso: 1, c: [['Curl barre EZ', 'gym'], ['Curl haltères', 'gym'], ['Curl incliné', 'gym'], ['Curl poulie', 'gym'], ['Curl haltères', 'db'], ['Curl marteau', 'db'], ['Curl élastique', 'band'], ['Tractions supination', 'bar']] },
  tri: { iso: 1, c: [['Extension poulie corde', 'gym'], ['Barre au front', 'gym'], ['Extension overhead poulie', 'gym'], ['Extension nuque haltère', 'db'], ['Extension triceps élastique', 'band'], ['Pompes diamant', 'none'], ['Dips banc', 'none']] },
  squat: { iso: 0, c: [['Squat', 'gym'], ['Presse à cuisses', 'gym'], ['Hack squat', 'gym'], ['Front squat', 'gym'], ['Squat', 'barbell'], ['Goblet squat', 'db'], ['Goblet squat', 'kb'], ['Squat bulgare', 'none'], ['Squat poids du corps', 'none']] },
  quadIso: { iso: 1, c: [['Leg extension', 'gym'], ['Fentes', 'gym'], ['Squat bulgare', 'gym'], ['Fentes', 'db'], ['Squat bulgare', 'none'], ['Fentes', 'none'], ['Chaise (wall sit)', 'none']] },
  hinge: { iso: 0, c: [['Soulevé de terre roumain', 'gym'], ['Soulevé de terre', 'gym'], ['Good morning', 'gym'], ['Soulevé de terre roumain', 'barbell'], ['Soulevé de terre roumain haltères', 'db'], ['Swing kettlebell', 'kb'], ['Soulevé de terre roumain unijambe', 'none']] },
  ham: { iso: 1, c: [['Leg curl assis', 'gym'], ['Leg curl allongé', 'gym'], ['Leg curl glissé', 'none']] },
  glute: { iso: 1, c: [['Hip thrust', 'gym'], ['Kickback poulie', 'gym'], ['Abducteurs machine', 'gym'], ['Hip thrust haltère', 'db'], ['Pont fessier', 'none']] },
  calf: { iso: 1, c: [['Mollets debout', 'gym'], ['Mollets assis', 'gym'], ['Mollets presse', 'gym'], ['Mollets debout poids du corps', 'none']] },
  core: { iso: 1, c: [['Relevés de jambes suspendu', 'gym'], ['Crunch poulie', 'gym'], ['Roue abdominale', 'gym'], ['Gainage', 'none'], ['Relevés de jambes au sol', 'none'], ['Dead bug', 'none'], ['Crunch', 'none'], ['Gainage latéral', 'none']] },
  cond: { iso: 1, c: [['Burpees', 'none'], ['Swing kettlebell', 'kb'], ['Mountain climbers', 'none'], ['Jumping jacks', 'none']] },
};

const SESSIONS = {
  fbA: { name: 'Full body A', p: ['squat', 'chestH', 'vPull', 'hinge', 'vPush', 'lat', 'bi', 'tri', 'core'] },
  fbB: { name: 'Full body B', p: ['hinge', 'chestI', 'hPull', 'quadIso', 'lat', 'rear', 'tri', 'bi', 'core'] },
  fbC: { name: 'Full body C', p: ['squat', 'vPush', 'hPull', 'glute', 'chestFly', 'ham', 'bi', 'core'], v: 1 },
  push: { name: 'Push', sub: 'Pecs · épaules · triceps', p: ['chestH', 'chestI', 'vPush', 'lat', 'tri', 'chestFly', 'tri', 'core'] },
  pull: { name: 'Pull', sub: 'Dos · biceps', p: ['vPull', 'hPull', 'hPull', 'rear', 'bi', 'bi', 'core'] },
  legs: { name: 'Legs', sub: 'Jambes · fessiers', p: ['squat', 'hinge', 'quadIso', 'ham', 'glute', 'calf', 'core'] },
  upA: { name: 'Haut du corps A', p: ['chestH', 'hPull', 'vPush', 'vPull', 'lat', 'bi', 'tri', 'rear'] },
  upB: { name: 'Haut du corps B', p: ['vPull', 'chestI', 'hPull', 'lat', 'chestFly', 'tri', 'bi', 'rear'], v: 1 },
  loA: { name: 'Bas du corps A', p: ['squat', 'hinge', 'quadIso', 'ham', 'calf', 'core', 'glute'] },
  loB: { name: 'Bas du corps B', p: ['hinge', 'squat', 'glute', 'ham', 'quadIso', 'calf', 'core'], v: 1 },
  mob: { name: 'Mobilité & cardio léger', p: [], special: 'mob' },
  cardio: { name: 'Cardio & gainage', p: [], special: 'cardio' },
};

const GOALS = {
  muscle: { label: 'Prise de muscle', em: '💪', d: 'Gagner du volume musculaire' },
  force: { label: 'Force', em: '🏋️', d: 'Soulever plus lourd' },
  perte: { label: 'Perte de poids', em: '🔥', d: 'Perdre du gras, garder le muscle' },
  tonif: { label: 'Tonifier / se dessiner', em: '✨', d: 'Un physique sec et athlétique' },
  forme: { label: 'Remise en forme', em: '🌱', d: 'Reprendre et se sentir bien' },
  endurance: { label: 'Endurance', em: '🫀', d: 'Cardio et résistance' },
};
const LEVELS = [
  { k: 'jamais', label: 'Jamais ou presque', d: 'Je débute', lvl: 0 },
  { k: '6m', label: 'Moins de 6 mois', d: 'Les bases arrivent', lvl: 0 },
  { k: '2a', label: '6 mois à 2 ans', d: 'Je connais les mouvements', lvl: 1 },
  { k: '5a', label: '2 à 5 ans', d: 'Expérimenté', lvl: 2 },
  { k: '5p', label: 'Plus de 5 ans', d: 'Vétéran', lvl: 2 },
];
const HOME_EQUIP = [
  { k: 'db', label: 'Haltères', em: '🏋️' }, { k: 'bar', label: 'Barre de traction', em: '🪜' }, { k: 'band', label: 'Élastiques', em: '🎗️' },
  { k: 'kb', label: 'Kettlebell', em: '🔔' }, { k: 'bench', label: 'Banc', em: '🛋️' }, { k: 'barbell', label: 'Barre + disques', em: '⚙️' },
];
const PAINS = [
  { k: 'epaules', label: 'Épaules' }, { k: 'genoux', label: 'Genoux' }, { k: 'dos', label: 'Bas du dos' }, { k: 'poignets', label: 'Poignets' },
];
const AVOID = {
  epaules: ['Développé militaire', 'Dips', 'Développé décliné', 'Barre au front', 'Pike push-up', 'Développé couché'],
  genoux: ['Squat', 'Front squat', 'Hack squat', 'Leg extension', 'Fentes', 'Squat bulgare', 'Burpees', 'Squat poids du corps', 'Jumping jacks'],
  dos: ['Soulevé de terre', 'Rowing barre', 'Good morning', 'Squat', 'Front squat', 'Rowing T-bar', 'Soulevé de terre roumain', 'Superman', 'Relevés de jambes suspendu'],
  poignets: ['Pompes', 'Pompes larges', 'Pompes diamant', 'Pompes pieds surélevés', 'Barre au front', 'Curl barre EZ', 'Pike push-up', 'Dips banc'],
};
const PRIO = { Pectoraux: ['chestI', 'chestFly'], Dos: ['hPull', 'vPull'], 'Épaules': ['lat', 'rear'], Bras: ['bi', 'tri'], Jambes: ['quadIso', 'ham'], Fessiers: ['glute'], Abdos: ['core'] };
const DAY_SHORT = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const DAY_LONG = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const DEFAULT_DAYS = { 1: [2], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

function scheme(goal, lvl, iso, kind) {
  if (kind === 't') {
    const t = { endurance: '45-60', perte: '40-50', force: '30-40' }[goal] || '30-45';
    return { sets: 3, reps: t, rest: goal === 'endurance' || goal === 'perte' ? 30 : 45 };
  }
  const T = {
    muscle: iso ? [3, '10-15', 75] : [lvl === 2 ? 4 : 3, '6-10', 120],
    force: iso ? [3, '8-12', 90] : [lvl === 0 ? 4 : 5, lvl === 0 ? '5-6' : '3-5', 180],
    perte: iso ? [3, '12-15', 45] : [3, '10-12', 75],
    tonif: iso ? [3, '12-15', 60] : [3, '10-12', 75],
    forme: iso ? [2, '12-15', 60] : [3, '10-12', 90],
    endurance: iso ? [3, '15-20', 40] : [3, '12-15', 60],
  }[goal];
  let [sets, reps, rest] = T;
  if (kind === 'r') reps = { force: '6-10', muscle: '8-15', perte: '12-20', endurance: '15-25' }[goal] || '10-15';
  if (lvl === 0 && sets > 3) sets = 3;
  return { sets, reps, rest };
}

function workSeconds(item, kind) {
  const per = kind === 't' ? (parseInt(item.reps) || 40) : 40;
  return item.sets * (per + (item.rest || 60)) + 60;
}

function pickExercise(pat, loc, equip, avoid, used, variant) {
  const P = PATTERNS[pat]; if (!P) return null;
  const have = new Set(['none', ...equip]);
  const ok = P.c.filter(([name, req]) => {
    if (avoid.has(name) || used.has(name)) return false;
    if (loc === 'gym') return true;
    return req !== 'gym' && req.split('+').every(r => have.has(r));
  });
  // en salle, garder les exos "gym" en priorité (les exos maison arrivent après dans la liste)
  if (!ok.length) return null;
  return ok[Math.min(variant, ok.length - 1)];
}

function buildSession(key, loc, A, lookup) {
  const S0 = SESSIONS[key], goal = A.goal, lvl = A.lvl;
  const avoid = new Set((A.pains || []).flatMap(p => AVOID[p] || []));
  const budget = A.duration * 60 - 300; // 5 min d'échauffement
  const items = [], used = new Set();
  let total = 0;
  let cardioMin = 0;
  if (S0.special === 'mob') {
    ['Mobilité / étirements', 'Gainage', 'Dead bug', 'Pont fessier'].forEach(n => { const ex = lookup(n); if (ex) items.push({ exId: ex.id, sets: n === 'Mobilité / étirements' ? 1 : 3, reps: n === 'Mobilité / étirements' ? '600' : (ex.kind === 't' ? '30-45' : '12-15'), rest: 30 }); });
    const c = lookup(loc === 'gym' ? 'Vélo' : 'Jumping jacks'); if (c) items.unshift({ exId: c.id, sets: 1, reps: loc === 'gym' ? '1200' : '300', rest: 60 });
    return { items, est: 40 };
  }
  if (S0.special === 'cardio') {
    const main = lookup(loc === 'gym' ? 'Rameur' : 'Course'); const zone = lookup(loc === 'gym' ? 'Marche inclinée tapis' : 'Corde à sauter');
    const mins = Math.max(20, A.duration - 15);
    if (main) items.push({ exId: main.id, sets: 1, reps: String(Math.round(mins * 0.6) * 60), rest: 60 });
    if (zone) items.push({ exId: zone.id, sets: 1, reps: String(Math.round(mins * 0.4) * 60), rest: 60 });
    ['Gainage', 'Gainage latéral', 'Relevés de jambes au sol'].forEach(n => { const ex = lookup(n); if (ex) items.push({ exId: ex.id, sets: 3, reps: ex.kind === 't' ? '30-45' : '12-15', rest: 30 }); });
    return { items, est: A.duration };
  }
  if (A.cardio === 'peu' || goal === 'perte' || goal === 'endurance') { cardioMin = goal === 'endurance' ? 15 : 10; }
  const realBudget = budget - cardioMin * 60;
  // Priorités musculaires : remonter les patterns concernés
  let pats = [...S0.p];
  const prioPats = new Set((A.prio || []).flatMap(m => PRIO[m] || []));
  if (prioPats.size) {
    const comp = pats.filter(p => !PATTERNS[p].iso), iso = pats.filter(p => PATTERNS[p].iso);
    iso.sort((a, b) => (prioPats.has(b) ? 1 : 0) - (prioPats.has(a) ? 1 : 0));
    pats = [...comp, ...iso];
  }
  if (goal === 'perte' && loc !== 'gym') pats.push('cond');
  const variant = S0.v || 0;
  for (const pat of pats) {
    const pick = pickExercise(pat, loc, A.equip || [], avoid, used, variant);
    if (!pick) continue;
    const [name, req] = pick;
    const ex = lookup(name); if (!ex) continue;
    const kind = ex.kind === 'w' && loc !== 'gym' && req === 'none' ? 'r' : ex.kind;
    const sc = scheme(goal, lvl, PATTERNS[pat].iso, kind);
    const it = { exId: ex.id, sets: sc.sets + (prioPats.has(pat) ? 1 : 0), reps: sc.reps, rest: sc.rest };
    const cost = workSeconds(it, kind);
    if (total + cost > realBudget && items.length >= 3) continue;
    items.push(it); used.add(name); total += cost;
  }
  if (cardioMin) {
    const c = lookup(loc === 'gym' ? (goal === 'endurance' ? 'Rameur' : 'Vélo') : 'Corde à sauter') || lookup('Course');
    if (c) { items.push({ exId: c.id, sets: 1, reps: String(cardioMin * 60), rest: 60 }); total += cardioMin * 60; }
  }
  return { items, est: Math.round((total + 300) / 60) };
}

function pickSplit(A) {
  const n = Math.min(A.days.length, 7);
  const light = A.lvl === 0 || ['perte', 'forme', 'endurance', 'tonif'].includes(A.goal);
  const map = {
    1: [['fbA', 'Full body']],
    2: [['fbA', 'Full body'], ['fbB']],
    3: light ? [['fbA', 'Full body'], ['fbB'], ['fbC']] : [['push', 'Push / Pull / Legs'], ['pull'], ['legs']],
    4: [['upA', 'Haut / Bas'], ['loA'], ['upB'], ['loB']],
    5: light ? [['upA', 'Haut / Bas + Full'], ['loA'], ['fbC'], ['upB'], ['loB']] : [['push', 'PPL + Haut / Bas'], ['pull'], ['legs'], ['upB'], ['loB']],
    6: [['push', 'Push / Pull / Legs ×2'], ['pull'], ['legs'], ['push'], ['pull'], ['legs']],
    7: [['push', 'PPL ×2 + récup'], ['pull'], ['legs'], ['push'], ['pull'], ['legs'], ['mob']],
  }[n];
  // Deuxième passage PPL : variantes
  return { label: map[0][1], keys: map.map(m => m[0]), variants: map.map((m, i) => (n >= 6 && i >= 3) ? 1 : 0) };
}

function generateProgram(A, lookup) {
  const split = pickSplit(A);
  const days = [...A.days].sort((a, b) => a - b);
  const sessions = days.map((dow, i) => {
    const key = split.keys[i];
    const loc = A.place === 'both' ? (A.dayLoc[dow] || 'gym') : A.place;
    const base = SESSIONS[key];
    const sess = split.variants[i] ? buildSessionVariant(key, loc, A, lookup) : buildSession(key, loc, A, lookup);
    const name = base.name + (split.variants[i] ? ' B' : '') + (A.place === 'both' && loc === 'home' ? ' · Maison' : '');
    return { dow, key, loc, name, sub: base.sub || '', items: sess.items, est: sess.est };
  });
  if (A.cardio === 'dedie') {
    const free = [0, 1, 2, 3, 4, 5, 6].filter(d => !days.includes(d));
    if (free.length) {
      const dow = free[Math.floor(free.length / 2)];
      const loc = A.place === 'home' ? 'home' : 'gym';
      const c = buildSession('cardio', loc, A, lookup);
      sessions.push({ dow, key: 'cardio', loc, name: SESSIONS.cardio.name, sub: 'Zone 2', items: c.items, est: c.est, extra: true });
    }
  }
  return {
    name: `${GOALS[A.goal].label}`,
    split: `${split.label} · ${A.days.length} j/sem`,
    sessions: sessions.sort((a, b) => a.dow - b.dow),
    tips: buildTips(A),
  };
}
function buildSessionVariant(key, loc, A, lookup) {
  const S0 = SESSIONS[key];
  const saved = S0.v; S0.v = 1;
  const r = buildSession(key, loc, A, lookup);
  S0.v = saved; return r;
}

function buildTips(A) {
  const t = [];
  t.push(['📈', 'Double progression : quand tu atteins le haut de la fourchette de reps sur toutes les séries, augmente la charge (+2,5 kg sur les gros exercices, +1 kg sur l\'isolation). L\'appli te le suggère pendant la séance.']);
  t.push(['🎯', A.lvl === 0 ? 'Priorité à la technique : garde 2-3 reps en réserve à chaque série les premières semaines.' : 'Termine tes séries à 1-2 reps de l\'échec. Sur la dernière série d\'isolation, tu peux aller à l\'échec.']);
  const g = {
    muscle: ['🍗', 'Protéines : 1,6 à 2,2 g par kg de poids de corps par jour, et un léger surplus calorique (+200 à 300 kcal).'],
    force: ['🔥', 'Échauffe-toi par paliers avant chaque gros exercice (barre à vide, 50 %, 70 %, 85 %). Utilise le bouton « Échauffement » dans la séance.'],
    perte: ['🚶', 'Vise 8 000 à 10  000 pas par jour et un déficit modéré (−300 à −500 kcal). Garde des charges lourdes pour conserver le muscle.'],
    tonif: ['🥗', 'Le « dessin » vient surtout de l\'alimentation : léger déficit et beaucoup de protéines. Garde l\'intensité à l\'entraînement.'],
    forme: ['🌱', 'La régularité compte plus que l\'intensité. Si tu rates une séance, reprends simplement la suivante.'],
    endurance: ['🫀', 'Fais la majorité de ton cardio en zone 2 (tu peux encore parler), et une séance plus intense par semaine.'],
  }[A.goal];
  t.push(g);
  if (A.lvl >= 1) t.push(['🔄', 'Toutes les 6 à 8 semaines, fais une semaine allégée (−40 % de séries) pour récupérer et repartir plus fort.']);
  if ((A.pains || []).length) t.push(['🩹', 'Exercices adaptés à tes douleurs (' + A.pains.map(p => PAINS.find(x => x.k === p).label.toLowerCase()).join(', ') + '). Si un mouvement fait mal, remplace-le via le menu ⋯ de l\'exercice.']);
  if (A.place !== 'gym') t.push(['🏠', 'À la maison, rends les exercices plus durs en ralentissant la descente (3-4 s), en ajoutant une pause ou en passant en unilatéral.']);
  t.push(['😴', 'Dors 7 à 9 h : c\'est là que tu progresses vraiment.']);
  return t;
}
