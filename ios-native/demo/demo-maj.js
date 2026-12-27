// Compilation d'essai uniquement : remplace demo.js dans la version téléchargée, puis tente la version suivante (cassée exprès)
nat('Maj', 'check').then(r => console.log('DEMO version active ' + r.version + ' seances=' + S.workouts.length + ' prenom=' + S.profile.name));
{ let fait = false; setInterval(async () => { if (fait) return; const r = await nat('Maj', 'check'); if (r && r.available && !fait) { fait = true; console.log('DEMO essai version ' + r.latest); maj.busy = false; A.majGo(); } }, 4000); }
