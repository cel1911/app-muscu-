'use strict';
/* ================= Import depuis une autre appli de muscu =================
   Lit les fichiers CSV (Hevy, Strong, ou tout tableau avec une ligne par série) d'après le nom des colonnes.
   Les séances s'ajoutent à celles de Muscu ; un même fichier importé deux fois ne crée pas de doublon. */
const impNorm = s => String(s ?? '').replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function impRows(text) {
  text = text.replace(/^\uFEFF/, '').replace(/^sep=.\r?\n/i, '');
  const head = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ''), sep = [',', ';', '\t'].map(c => [head.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
// Colonnes reconnues, de la plus précise à la plus vague
const IMP_COLS = {
  date: ['start time', 'date', 'workout date', 'datetime', 'start', 'started at', 'jour', 'debut'],
  end: ['end time', 'end', 'fin'], dur: ['duration', 'workout duration', 'duree'],
  name: ['workout name', 'title', 'workout title', 'workout', 'routine', 'routine name', 'seance', 'nom de la seance', 'entrainement'],
  exo: ['exercise title', 'exercise name', 'exercise', 'exercice', 'nom de l exercice', 'movement', 'mouvement'],
  type: ['set type', 'type', 'type de serie'], order: ['set order', 'set', 'set index', 'serie'],
  w: ['weight kg', 'weight kgs', 'weight lb', 'weight lbs', 'weight', 'poids', 'poids kg', 'charge', 'charge kg', 'load', 'kg', 'lbs'], unit: ['weight unit', 'unit', 'unite'],
  reps: ['reps', 'rep', 'repetitions'], secs: ['duration seconds', 'seconds', 'duration sec', 'time', 'temps', 'secondes'],
};
const IMP_MONTHS = ['jan', 'fe', 'mar', 'a[pv]r', 'ma[iy]', 'ju(ne|in)|jun', 'jul|juil', 'aug|aou', 'sep', 'oct', 'nov', 'dec'].map(m => new RegExp('^(' + m + ')'));
function impDate(s, mdy) {
  s = String(s).trim(); let m, y, mo, d;
  if (/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:?\d\d)$/.test(s)) return +new Date(s) || null;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d\d)(?!\d)/))) { [d, mo, y] = mdy ? [+m[2], +m[1], +m[3]] : [+m[1], +m[2], +m[3]]; if (y < 100) y += 2000; }
  else {
    const t = impNorm(s), a = t.match(/\b(\d{1,2}) ([a-z]{3,}) (\d{4})/), b = t.match(/\b([a-z]{3,}) (\d{1,2}) (\d{4})/), k = a ? [a[1], a[2], a[3]] : b ? [b[2], b[1], b[3]] : null;
    if (!k) return null; m = k; mo = IMP_MONTHS.findIndex(r => r.test(k[1])) + 1; d = +k[0]; y = +k[2];
  }
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  const h = s.match(/(\d{1,2})[:h](\d\d)(?::(\d\d))?(?:\.\d+)?\s*([ap]m)?/i); let H = h ? +h[1] : 12;
  if (h && h[4]) H = H % 12 + (/p/i.test(h[4]) ? 12 : 0);
  const t = new Date(y, mo - 1, d, H, h ? +h[2] : 0, h && h[3] ? +h[3] : 0);
  return t.getDate() === d ? +t : null;
}
// « 1h 5m », « 45 min », « 1:05:00 » ou un nombre de secondes
function impSecs(s) {
  s = String(s ?? '').trim(); if (!s) return 0;
  if (/^\d+(:\d+)+/.test(s)) return s.split(':').reduce((a, x) => a * 60 + (+x || 0), 0);
  if (/^[\d.,]+$/.test(s)) return num(s);
  const g = r => +((s.match(r) || [])[1] || 0); return g(/(\d+)\s*h/i) * 3600 + g(/(\d+)\s*m/i) * 60 + g(/(\d+)\s*s/i);
}

/* Noms anglais des applis courantes → exercices de Muscu */
const IMP_NAMES = Object.entries({
  'Développé couché': 'bench press barbell|barbell bench press|bench press|flat bench press|flat barbell bench press',
  'Développé incliné': 'incline bench press barbell|incline barbell bench press|incline bench press', 'Développé décliné': 'decline bench press barbell|decline barbell bench press|decline bench press',
  'Développé couché haltères': 'bench press dumbbell|dumbbell bench press|flat dumbbell bench press', 'Développé incliné haltères': 'incline bench press dumbbell|incline dumbbell bench press|incline dumbbell press',
  'Écarté haltères': 'chest fly dumbbell|dumbbell fly|dumbbell flyes', 'Écarté poulie (vis-à-vis)': 'cable fly crossovers|cable crossover|cable fly|chest fly cable|seated cable fly crossovers', 'Pec deck': 'pec deck machine|butterfly pec deck|chest fly machine|chest fly|machine fly|butterfly',
  'Chest press': 'chest press machine|machine chest press', 'Pompes': 'push up|push ups|pushup|pushups|push up bodyweight|push up weighted', 'Dips': 'chest dip|dip|dips|parallel bar dips|chest dip weighted|dips weighted|triceps dip|triceps dip weighted',
  'Tractions': 'pull up|pull ups|pullup|pullups|pull up weighted', 'Tractions supination': 'chin up|chin ups|chin up weighted', 'Tractions prise large': 'wide pull up|wide grip pull up', 'Tractions neutres': 'neutral grip pull up|neutral pull up', 'Muscle-up': 'muscle up|muscle up bar',
  'Soulevé de terre': 'deadlift barbell|deadlift|barbell deadlift|conventional deadlift', 'Rowing barre': 'bent over row barbell|barbell row|bent over barbell row|bent over row|barbell bent over row', 'Rowing haltère': 'dumbbell row|bent over one arm row dumbbell|bent over row dumbbell|one arm dumbbell row|single arm dumbbell row',
  'Rowing T-bar': 't bar row', 'Tirage vertical': 'lat pulldown cable|lat pulldown|lat pulldown machine|wide grip lat pulldown|lat pull down', 'Tirage horizontal': 'seated cable row|seated row cable|seated row|cable row|seated cable row v grip cable|seated cable row bar grip', 'Pullover poulie': 'straight arm lat pulldown cable|straight arm pulldown|rope straight arm pulldown|lat pullover cable',
  'Rowing machine': 'seated row machine|machine row|iso lateral row machine', 'Shrugs': 'shrug dumbbell|dumbbell shrug|shrugs dumbbell', 'Hyperextensions': 'back extension|back extension hyperextension|hyperextension|back extension weighted hyperextension',
  'Développé militaire': 'overhead press barbell|overhead press|military press|standing military press barbell|shoulder press barbell|strict military press barbell|ohp', 'Développé haltères assis': 'shoulder press dumbbell|seated dumbbell shoulder press|dumbbell shoulder press|overhead press dumbbell|seated shoulder press dumbbell|seated overhead press dumbbell',
  'Élévations latérales': 'lateral raise dumbbell|lateral raise|dumbbell lateral raise|side lateral raise', 'Élévations latérales poulie': 'lateral raise cable|cable lateral raise|single arm lateral raise cable', 'Oiseau': 'rear delt reverse fly dumbbell|reverse fly dumbbell|rear delt fly dumbbell|dumbbell reverse fly|dumbbell rear delt fly', 'Face pull': 'face pull|face pull cable|cable face pull',
  'Reverse pec deck': 'rear delt reverse fly machine|reverse fly machine|reverse pec deck|rear delt machine', 'Shoulder press': 'shoulder press machine plates|seated shoulder press machine|shoulder press machine|machine shoulder press', 'Arnold press': 'arnold press dumbbell|arnold press',
  'Curl barre': 'bicep curl barbell|barbell curl|biceps curl barbell', 'Curl barre EZ': 'ez bar biceps curl|ez bar curl|bicep curl ez bar', 'Curl haltères': 'bicep curl dumbbell|dumbbell curl|biceps curl dumbbell|bicep curl', 'Curl marteau': 'hammer curl dumbbell|hammer curl|dumbbell hammer curl', 'Curl incliné': 'seated incline curl dumbbell|incline curl dumbbell|incline dumbbell curl', 'Curl pupitre': 'preacher curl machine|preacher curl', 'Curl poulie': 'bicep curl cable|cable curl|biceps curl cable',
  'Extension poulie corde': 'triceps rope pushdown|tricep rope pushdown|triceps pushdown rope|triceps pushdown cable rope', 'Extension poulie barre': 'triceps pushdown|tricep pushdown|triceps pushdown cable straight bar|triceps pushdown cable', 'Barre au front': 'skullcrusher barbell|skullcrusher|skull crusher|triceps extension barbell', 'Développé couché prise serrée': 'bench press close grip barbell|close grip bench press|bench press close grip',
  'Extension nuque haltère': 'triceps extension dumbbell|overhead triceps extension dumbbell', 'Extension overhead poulie': 'overhead triceps extension cable|triceps extension cable', 'Dips banc': 'bench dip|bench dips',
  'Squat': 'squat barbell|barbell squat|squat|back squat|barbell back squat|full squat', 'Front squat': 'front squat barbell|front squat', 'Presse à cuisses': 'leg press machine|leg press|leg press horizontal machine|seated leg press machine', 'Hack squat': 'hack squat machine|hack squat', 'Leg extension': 'leg extension machine|leg extension|leg extensions', 'Fentes': 'lunge dumbbell|dumbbell lunge|walking lunge dumbbell|lunges dumbbell|lunge', 'Squat bulgare': 'bulgarian split squat|bulgarian split squat dumbbell', 'Goblet squat': 'goblet squat kettlebell|goblet squat', 'Squat poids du corps': 'squat bodyweight|bodyweight squat|air squat',
  'Soulevé de terre roumain': 'romanian deadlift barbell|romanian deadlift|rdl', 'Soulevé de terre roumain haltères': 'romanian deadlift dumbbell|dumbbell romanian deadlift', 'Leg curl allongé': 'lying leg curl machine|lying leg curl|leg curl', 'Leg curl assis': 'seated leg curl machine|seated leg curl', 'Good morning': 'good morning barbell|good morning',
  'Hip thrust': 'hip thrust barbell|hip thrust|barbell hip thrust', 'Hip thrust haltère': 'hip thrust dumbbell', 'Abducteurs machine': 'hip abduction machine|hip abductor machine', 'Pont fessier': 'glute bridge', 'Swing kettlebell': 'kettlebell swing', 'Mollets debout': 'standing calf raise machine|standing calf raise|calf raise machine', 'Mollets assis': 'seated calf raise|seated calf raise machine|seated calf raise plate loaded', 'Mollets presse': 'calf press machine|calf press on leg press|calf press on seated leg press',
  'Crunch': 'crunch|crunches', 'Crunch poulie': 'cable crunch|crunch cable', 'Relevés de jambes suspendu': 'hanging leg raise|hanging knee raise', 'Gainage': 'plank|planche', 'Gainage latéral': 'side plank', 'Roue abdominale': 'ab wheel|ab wheel rollout', 'Russian twist': 'russian twist|russian twist bodyweight', 'Curl poignets': 'wrist curl barbell|seated palms up wrist curl', 'Farmer walk': 'farmers walk|farmer s walk|farmers carry',
  'Course': 'running|treadmill|run|running treadmill', 'Vélo': 'cycling|cycling indoor|stationary bike', 'Rameur': 'rowing machine|rowing', 'Corde à sauter': 'jump rope', 'Vélo elliptique': 'elliptical trainer|elliptical machine|elliptical', 'Escaliers (stairmaster)': 'stair machine|stair machine steps|climbing', 'Burpees': 'burpee|burpees', 'Mountain climbers': 'mountain climber|mountain climbers', 'Jumping jacks': 'jumping jack|jumping jacks',
}).reduce((m, [fr, en]) => { en.split('|').forEach(n => m.set(n, fr)); return m; }, new Map());
const IMP_MUSCLE = [[/run|cycl|treadmill|cardio|tapis|velo|elliptic|stair/, 'Cardio'], [/calf|calves|mollet/, 'Mollets'], [/leg curl|hamstring|romanian|ischio|stiff/, 'Ischios'], [/glute|hip|fessier|abduct/, 'Fessiers'], [/squat|lunge|leg|quad|fente|step up|cuisse/, 'Quadriceps'], [/wrist|forearm|grip|poignet/, 'Avant-bras'], [/tricep|pushdown|skull|dip/, 'Triceps'], [/\bab\b|abs|crunch|plank|sit up|twist|gainage|core|knee raise/, 'Abdos'], [/shoulder|lateral|delt|overhead|epaule|military|front raise|elevation/, 'Épaules'], [/curl|bicep/, 'Biceps'], [/row|pull|deadlift|\blat\b|back|dos|shrug|tirage|traction|chin/, 'Dos'], [/chest|bench|fly|pec|push|couche|ecarte|incline/, 'Pectoraux']];
const IMP_EQUIP = [[/dumbbell|haltere/, 'Haltères'], [/kettlebell/, 'Kettlebell'], [/cable|poulie/, 'Poulie'], [/machine|plate loaded|smith/, 'Machine'], [/\bband|elastique/, 'Élastiques'], [/barbell|\bbar\b|barre/, 'Barre']];

function impRead(text) {
  const rows = impRows(text), head = (rows.shift() || []).map(impNorm), col = {}, bad = m => { throw new Error(m); };
  for (const k in IMP_COLS) { const n = IMP_COLS[k].find(x => head.includes(x)); col[k] = n ? head.indexOf(n) : -1; }
  if (col.exo < 0 || col.date < 0 || (col.reps < 0 && col.secs < 0)) bad('Je ne reconnais pas ce fichier. Il faut au moins la date, l\'exercice et les reps.');
  const at = (r, k) => col[k] < 0 ? '' : (r[col[k]] ?? '').trim();
  const mdy = rows.some(r => { const m = at(r, 'date').match(/^\d{1,2}[-/.](\d{1,2})[-/.]\d/); return m && +m[1] > 12; });
  const hw = col.w < 0 ? '' : head[col.w], u0 = rows.map(r => at(r, 'unit')).find(Boolean) || hw, unit = /lb/.test(impNorm(u0)) ? 'lb' : /kg/.test(impNorm(u0)) ? 'kg' : null;
  const byKey = new Map(); let skipped = 0;
  for (const r of rows) {
    const exo = at(r, 'exo'), start = impDate(at(r, 'date'), mdy), order = impNorm(at(r, 'order')), type = impNorm(at(r, 'type'));
    if (/^(rest timer|note)/.test(order)) continue; // lignes de Strong qui ne sont pas des séries
    const reps = num(at(r, 'reps')) || 0, secs = Math.round(impSecs(at(r, 'secs'))) || 0;
    if (!exo || !start || start > Date.now() + DAY || (!(reps > 0) && !(secs > 0))) { skipped++; continue; }
    const name = at(r, 'name') || 'Séance importée', key = at(r, 'date') + '|' + name;
    if (!byKey.has(key)) { const e = impDate(at(r, 'end'), mdy), d = impSecs(at(r, 'dur')) * 1000; byKey.set(key, { name, start, end: e && e > start && e - start < DAY ? e : start + (d > 0 && d < DAY ? d : 0), entries: [] }); }
    const w = byKey.get(key); let en = w.entries.find(x => x.exo === exo); if (!en) w.entries.push(en = { exo, sets: [] });
    const t = type + ' ' + (/^\d/.test(order) ? '' : order);
    en.sets.push({ w: Math.abs(num(at(r, 'w'))) || 0, reps, secs, t: /warm|echauff|\bw\b/.test(t) ? 'W' : /drop|\bd\b/.test(t) ? 'D' : /fail|echec|\bf\b/.test(t) ? 'F' : '' });
  }
  const list = [...byKey.values()].sort((a, b) => a.start - b.start); if (!list.length) bad('Aucune séance trouvée dans ce fichier.');
  // exercice de Muscu pour chaque nom, sinon un exercice perso
  const exos = new Map(), all = new Map(S.exercises.map(e => [impNorm(e.name), e]));
  for (const w of list) for (const e of w.entries) { const x = exos.get(e.exo) || exos.set(e.exo, { reps: false, w: false }).get(e.exo); e.sets.forEach(s => { if (s.reps) x.reps = true; if (s.w) x.w = true; }); }
  for (const [n, x] of exos) {
    const k = impNorm(n), hit = all.get(k) || all.get(impNorm(IMP_NAMES.get(k)));
    if (hit && (hit.kind === 't') === !x.reps) { x.id = hit.id; x.kind = hit.kind; }
    else { x.kind = !x.reps ? 't' : x.w && !/assist/.test(k) ? 'w' : 'r'; x.help = /assist/.test(k); x.isNew = true; x.muscle = (IMP_MUSCLE.find(m => m[0].test(k)) || [0, 'Dos'])[1]; x.equip = (IMP_EQUIP.find(m => m[0].test(k)) || [0, x.kind === 'w' ? 'Autre' : 'Poids du corps'])[1]; }
  }
  const known = w => S.workouts.some(o => Math.abs(o.start - w.start) < 60000);
  return { fresh: list.filter(w => !known(w)), dup: list.filter(known).length, exos, unit, asked: !unit && [...exos.values()].some(x => x.w), skipped };
}
function impAdd(d, unit) {
  const batch = uid(), f = unit === U() ? 1 : unit === 'lb' ? 0.45359237 : 2.20462262, kg = w => w ? String(Math.round(w * f * 100) / 100) : '';
  for (const w of d.fresh) {
    const entries = w.entries.map(e => {
      const x = d.exos.get(e.exo);
      if (!x.id) { x.id = uid(); S.exercises.push({ id: x.id, name: e.exo, muscle: x.muscle, equip: x.equip, kind: x.kind, custom: true, imp: batch }); }
      return { id: uid(), exId: x.id, target: '', sets: e.sets.map(s => ({ w: x.kind === 't' || x.help ? '' : kg(s.w), r: String(x.kind === 't' ? s.secs : s.reps), done: true, t: s.t })).filter(s => num(s.r) > 0) };
    }).filter(e => e.sets.length);
    if (entries.length) S.workouts.push({ id: uid(), name: w.name, routineId: null, start: w.start, end: w.end, entries, note: '', mode: 'salle', imp: batch });
  }
  S.workouts.sort((a, b) => a.start - b.start); save();
}
function impUndo() {
  const last = S.workouts.filter(w => w.imp).map(w => w.imp).pop(); if (!last) return;
  S.workouts = S.workouts.filter(w => w.imp !== last);
  const used = new Set([...S.workouts, ...(S.active ? [S.active] : [])].flatMap(w => w.entries.map(e => e.exId)).concat(S.routines.flatMap(r => [...r.items, ...(r.street || [])].map(i => i.exId))));
  S.exercises = S.exercises.filter(e => !e.imp || used.has(e.id)); save();
}
let imp = null;
function impPreview() {
  const { d, unit } = imp, f = d.fresh, news = [...d.exos].filter(([n, x]) => x.isNew && f.some(w => w.entries.some(e => e.exo === n))).map(x => x[0]), sets = f.reduce((a, w) => a + w.entries.reduce((b, e) => b + e.sets.length, 0), 0), dt = t => fmtDate(t, { day: 'numeric', month: 'short', year: 'numeric' });
  if (!f.length) return openSheet('Déjà importé', `<p class="muted">Les ${d.dup} séances de ce fichier sont déjà dans Muscu.</p><button class="btn primary" style="margin-top:14px" data-a="closeSheet">Fermer</button>`);
  openSheet('Voilà ce que j\'ai trouvé', `<div class="grid2"><div class="stat"><b>${f.length}</b><span>Séance${f.length > 1 ? 's' : ''}</span></div><div class="stat"><b>${sets}</b><span>Séries</span></div></div>
    <p class="small muted center" style="margin:12px 0">Du ${dt(f[0].start)} au ${dt(f[f.length - 1].start)}</p>
    ${d.asked ? `<p class="small" style="margin:14px 4px 8px">Dans ton ancienne appli, les poids étaient en :</p><div class="seg">${['kg', 'lb'].map(u => `<button class="${u === unit ? 'on' : ''}" data-a="impUnit" data-u="${u}">${u === 'kg' ? 'Kilos' : 'Livres (lb)'}</button>`).join('')}</div>` : ''}
    ${news.length ? `<p class="small muted" style="margin:14px 4px 0">${news.length > 1 ? `${news.length} exercices inconnus seront ajoutés` : '1 exercice inconnu sera ajouté'} à ta liste : ${esc(news.slice(0, 6).join(', '))}${news.length > 6 ? '…' : ''}</p>` : ''}
    ${d.dup ? `<p class="small muted" style="margin:10px 4px 0">${plural(d.dup, 'séance')} déjà présente${d.dup > 1 ? 's' : ''}, laissée${d.dup > 1 ? 's' : ''} de côté.</p>` : ''}
    ${d.skipped ? `<p class="small muted" style="margin:10px 4px 0">${plural(d.skipped, 'ligne')} sans reps ni durée, ignorée${d.skipped > 1 ? 's' : ''}.</p>` : ''}
    <button class="btn primary" style="margin-top:16px" data-a="impOk">Ajouter à Muscu</button><p class="tiny dim center" style="margin-top:10px">Tes séances actuelles sont gardées.</p>`);
}
const impRow = () => `<div class="list" style="margin-top:14px"><button class="item chev" data-a="impHelp"><span class="ico g">${ic('arrow')}</span><span class="grow">Venir d'une autre appli</span></button>${S.workouts.some(w => w.imp) ? '<button class="item" data-a="impUndo"><span class="grow">Annuler le dernier import</span></button>' : ''}</div>`;
Object.assign(A, {
  impHelp: () => openSheet('Venir d\'une autre appli', `<p class="muted">Récupère tes anciennes séances en 2 étapes.</p>
    <div class="list" style="margin:14px 0"><div class="item"><span class="ico">1</span><div class="grow"><b>Dans ton ancienne appli</b><p class="tiny muted">Cherche « Exporter » dans les réglages et choisis CSV. Hevy et Strong le proposent. Enregistre le fichier dans Fichiers.</p></div></div>
    <div class="item"><span class="ico">2</span><div class="grow"><b>Ici</b><p class="tiny muted">Choisis ce fichier. Tu verras ce qu'il contient avant de l'ajouter.</p></div></div></div>
    <button class="btn primary" data-a="impPick">Choisir le fichier</button><p class="tiny dim center" style="margin-top:10px">Le fichier reste sur ton téléphone.</p>`),
  impPick: () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv,.txt,text/csv,text/plain,text/comma-separated-values';
    inp.onchange = async () => { const f = inp.files[0]; if (f) impOpen(await f.text()); };
    inp.click();
  },
  impUnit: el => { imp.unit = el.dataset.u; document.querySelectorAll('[data-a="impUnit"]').forEach(b => b.classList.toggle('on', b === el)); },
  impOk: () => { if (!imp) return; const { d, unit } = imp; imp = null; impAdd(d, unit); closeSheet(); R.tab = 'stats'; ui.statsTab = 'hist'; R.stack = []; render(); toast(`${plural(d.fresh.length, 'séance')} ajoutée${d.fresh.length > 1 ? 's' : ''} ✓`); },
  impUndo: () => { const last = S.workouts.filter(w => w.imp).map(w => w.imp).pop(), n = S.workouts.filter(w => w.imp === last).length; confirmSheet('Annuler le dernier import ?', `${plural(n, 'séance importée', 'séances importées')} seront retirées. Celles faites dans Muscu restent.`, 'Retirer', () => { impUndo(); render(); toast('Import annulé'); }); },
});
function impOpen(text) {
  try { const d = impRead(text); imp = { d, unit: d.unit || U() }; closeSheet(true); impPreview(); }
  catch (e) { closeSheet(true); openSheet('Fichier non reconnu', `<p class="muted">${esc(e.message)}</p><button class="btn primary" style="margin-top:14px" data-a="closeSheet">OK</button>`); }
}
