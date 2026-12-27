'use strict';
/* ================= Mises à jour dans l'appli et copie de secours (iPhone) =================
   MajPlugin.swift compare avec le site, télécharge et bascule ; ici : l'affichage. */
const maj = { info: null, busy: false, pct: 0, at: 0, looking: false };
const RELEASES = 'https://github.com/cel1911/app-muscu-/releases/latest';
async function majCheck(manual) {
  if (!NATIVE || maj.busy || maj.looking) return;
  maj.looking = true; if (manual) toast('Recherche…');
  const r = await nat('Maj', 'check'); maj.looking = false; maj.at = Date.now();
  if (r && r.latest) maj.info = r; else if (r && !maj.info) maj.info = { version: r.version };
  if (manual) toast(!r || r.error || !r.latest ? 'Pas de connexion, réessaie plus tard' : r.available ? 'Mise à jour trouvée ✨' : r.reinstall ? 'Une version à installer par le PC est sortie' : 'Ton appli est à jour ✓');
  if ((manual || (r && (r.available || r.reinstall))) && !kbField() && !$('.sheet') && ((!page() && R.tab === 'home') || (page() && page().type === 'settings'))) render();
}
function majCard() {
  const i = maj.info; if (!i || (!i.available && !i.reinstall)) return '';
  if (i.available) return `<div class="card maj-card"><div class="row"><span class="ico">${ic('sparkle')}</span><div class="grow"><h3>Mise à jour disponible</h3><p class="small muted" style="margin-top:4px">${esc(i.news || '')}</p></div></div>
    <button class="btn primary" style="margin-top:14px" data-a="majGo" ${maj.busy ? 'disabled' : ''}><span id="majPct">${maj.busy ? `Téléchargement… ${maj.pct} %` : 'Mettre à jour'}</span></button><p class="tiny dim center" style="margin-top:8px">Tes séances et tes réglages sont gardés.</p></div>`;
  return `<div class="card maj-card"><h3>Nouvelle version de l'appli iPhone</h3><p class="small muted" style="margin-top:4px">Cette fois, il faut l'installer avec Sideloadly, par-dessus celle-ci, sans la supprimer.</p><button class="btn" style="margin-top:14px" data-a="majPC">Voir le fichier</button></div>`;
}
function majRow() { return NATIVE ? `<div class="list" style="margin-top:14px"><button class="item" data-a="majLook"><span class="grow">Rechercher une mise à jour</span><span class="small dim">${maj.info && maj.info.version ? 'Version ' + maj.info.version : ''}</span></button></div>` : ''; }

/* Copie de secours : le trousseau de l'iPhone reste en place quand l'appli est supprimée */
const vault = { ready: false, t: 0 };
const vaultWorth = d => !!(d && d.exercises && ((d.workouts || []).length || d.program || (d.body || []).length));
function vaultSave(now) {
  if (!NATIVE || !vault.ready) return;
  clearTimeout(vault.t); vault.t = setTimeout(() => { if (vaultWorth(S)) nat('Vault', 'save', { json: JSON.stringify(S) }).then(r => { if (r && r.ok) vault.at = Date.now(); }); }, now ? 0 : 3000);
}
async function vaultStart() {
  if (!vaultWorth(S)) {
    const r = await nat('Vault', 'load'); let d = null; try { d = JSON.parse(r.json); } catch (e) {}
    if (vaultWorth(d) && !vaultWorth(S)) {
      await nat('Vault', 'save', { slot: 'ancienne', json: r.json });
      const n = d.workouts.length;
      confirmSheet('Tes données sont là 🎉', `J'ai retrouvé ta copie de secours${n ? ` avec ${n} séance${n > 1 ? 's' : ''}` : ''}. Tu veux tout récupérer ?`, 'Tout récupérer', () => { S = d; migrate(); S.onboarded = true; save(); ui.wz = null; R = { tab: 'home', stack: [] }; ui.focus = !!S.active; render(); toast('Données récupérées ✓'); }, 'Repartir de zéro');
      const b = $('.sheet .btn.danger'); if (b) b.classList.replace('danger', 'primary');
    }
  }
  vault.ready = true; vaultSave();
}

Object.assign(A, {
  majLook: () => majCheck(true),
  majPC: () => window.open(RELEASES, '_blank'),
  majGo: async () => {
    if (maj.busy) return; maj.busy = true; maj.pct = 0; save(); vaultSave(true); render();
    let err = ''; try { await window.Capacitor.nativePromise('Maj', 'install', {}); } catch (e) { err = (e && e.message) || 'Mise à jour impossible'; }
    maj.busy = false; if (err) { render(); toast(err); } // sinon la nouvelle version se charge toute seule
  },
});
if (NATIVE) {
  if (window.Capacitor.nativeCallback) window.Capacitor.nativeCallback('Maj', 'addListener', { eventName: 'progress' }, d => { maj.pct = (d && d.pct) || 0; const e = $('#majPct'); if (e) e.textContent = `Téléchargement… ${maj.pct} %`; });
  if ($('#app').children.length) nat('Maj', 'ready');
  vaultStart(); setTimeout(majCheck, 1500);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') vaultSave(true); else if (Date.now() - maj.at > 6e5) majCheck(); });
}
