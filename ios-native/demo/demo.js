// Compilation d'essai uniquement : données fictives, puis une séance démarrée avec un repos en cours.
// D'abord le premier lancement avec le clavier (une étape toutes les 20 s, annoncée dans la console), puis le reste.
{
  const etape = n => requestAnimationFrame(() => setTimeout(() => console.log('DEMO etape ' + n + ' kb=' + kb.h + ' vue=' + innerHeight + ' vv=' + Math.round(visualViewport.height) + '+' + Math.round(visualViewport.offsetTop)), 2500));
  const aller = s => { ui.wz.step = wzSteps(ui.wz.a, true).indexOf(s); render(); scrollTo(0, 0); wzFocus(); };
  etape('bienvenue');
  setTimeout(() => { aller('name'); etape('nom'); }, 20000);
  setTimeout(() => { aller('weight'); etape('poids'); }, 40000);
  setTimeout(() => { document.activeElement.blur(); etape('ferme'); }, 60000);
  setTimeout(demoSuite, 80000);
}
function demoSuite() {
notifAsked = true; S.settings.autoGym = false; S.tips = { startHidden: true, wk: true };
applyProgram({ goal: 'muscle', exp: '2a', days: [0, 1, 2, 3], duration: 60, place: 'gym', dayLoc: {}, equip: [], prio: [], pains: [], cardio: 'non', name: 'Célian', weight: '76', age: '20', height: '180', sex: 'm' });
[9, 7, 2, 1].forEach((d, k) => { const r = S.routines.find(x => x.id === S.program.sessions[k].routineId), start = Date.now() - d * DAY;
  const w = { id: uid(), name: r.name, routineId: r.id, start, end: start + 36e5, note: '', entries: r.items.map(i => ({ id: uid(), exId: i.exId, sets: [{ w: '50', r: '10', done: true, t: '' }] })) }; advanceRotation(w); S.workouts.push(w); });
S.water[dayKey(Date.now())] = 4; ui.wz = null; R.stack = []; R.tab = 'home'; save(); render();
setTimeout(() => openLink('fr.muscu.app://start'), 75000);
setTimeout(() => { document.querySelector('.sets input').value = '60'; document.querySelector('.sets input').dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.check').click(); rest.end = Date.now() + 100000; scheduleRestNotif(rest.end); }, 78000);
}
// Après la sonnerie, l'appli revient au premier plan : on installe la mise à jour servie par le Mac
// (l'heure de fin est retenue ici : l'appli, éveillée par la musique, efface le repos 4 s après la sonnerie)
{ let fait = false, fin = 0; setInterval(async () => {
  if (rest) fin = rest.end;
  if (fait || document.visibilityState !== 'visible' || !fin || Date.now() < fin + 3000) return;
  fait = true; await majCheck(true); console.log('DEMO maj proposee ' + JSON.stringify(maj.info)); A.majGo();
}, 2000); }
nat('Vault', 'load').then(r => { let n = -1; try { n = JSON.parse(r.json).workouts.length; } catch (e) {} console.log('DEMO coffre seances=' + n); });
