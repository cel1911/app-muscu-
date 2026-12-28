'use strict';
/* ================= Musique : Spotify et Apple Music =================
   Appli iPhone récente : tout passe par ios-native/MusicPlugin.swift (connexion, titre en cours, Dynamic Island).
   Site web et anciennes applis : Spotify seulement, avec le code ci-dessous (connexion PKCE).
   Spotify exige que l'appli soit déclarée une fois sur developer.spotify.com (Client ID, qui n'est pas un secret), avec ces redirections :
     - appli iPhone : fr.muscu.app://spotify
     - version web  : https://cel1911.github.io/app-muscu-/            */
const SP_SCOPES = 'user-read-currently-playing user-read-playback-state user-modify-playback-state';
const SP_REDIRECT_NATIVE = 'fr.muscu.app://spotify';
const SP_REDIRECT_WEB = 'https://cel1911.github.io/app-muscu-/';
// Client ID intégré : dans l'appli iPhone, la connexion se fait en un seul bouton (aucune clé à coller).
// Le site web garde son propre réglage : son adresse de retour n'est pas déclarée chez Spotify.
const SP_DEFAULT_ID = 'dcd9e444ce814b5983e821592064ae0f';
const spId = () => (S.settings.spotifyId || (NATIVE ? SP_DEFAULT_ID : '')).trim();
if (NATIVE && SP_DEFAULT_ID && !S.spotify && !S.music) delete S.settings.spotifyId; // une ancienne saisie ne doit pas masquer l'identifiant intégré
const spRedirect = () => NATIVE ? SP_REDIRECT_NATIVE : location.origin + location.pathname.replace(/index\.html$/, '');
const musicNat = NATIVE && (window.Capacitor.PluginHeaders || []).some(p => p.name === 'Music');
const musicSrc = () => musicNat ? S.music || null : S.spotify ? 'spotify' : null; // 'spotify', 'apple' ou rien
const SRC_NAME = { spotify: 'Spotify', apple: 'Apple Music' };
let np = null, npAt = 0, npTimer = null, npBusy = false;

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function randStr(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a).slice(0, n); }

async function spConnect() {
  const id = spId();
  if (!id) return spGuide();
  if (musicNat) return musicConnect('spotify', id);
  const verifier = randStr(64);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  // le verifier voyage aussi dans "state" : la page de retour peut s'ouvrir dans un autre contexte (PWA iOS)
  const state = randStr(12) + '.' + verifier;
  localStorage.setItem(KEY + '.sp', JSON.stringify({ verifier, state }));
  const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({ response_type: 'code', client_id: id, scope: SP_SCOPES, redirect_uri: spRedirect(), code_challenge_method: 'S256', code_challenge: challenge, state });
  location.href = url;
}
async function spHandleRedirect(href) {
  let u; try { u = new URL(href); } catch (e) { return false; }
  const code = u.searchParams.get('code'), state = u.searchParams.get('state'), err = u.searchParams.get('error');
  if (!code && !err) return false;
  if (!NATIVE) history.replaceState(null, '', location.pathname);
  if (err) { toast('Connexion Spotify refusée'); return true; }
  const saved = JSON.parse(localStorage.getItem(KEY + '.sp') || 'null');
  const verifier = (saved && saved.state === state && saved.verifier) || (state && state.split('.')[1]);
  if (!verifier) { toast('Connexion Spotify : recommence'); return true; }
  try {
    const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: spRedirect(), client_id: spId(), code_verifier: verifier }) });
    const t = await r.json();
    if (!r.ok) throw new Error(t.error_description || t.error);
    S.spotify = { access: t.access_token, refresh: t.refresh_token, exp: Date.now() + (t.expires_in - 60) * 1000 };
    localStorage.removeItem(KEY + '.sp'); save();
    toast('Spotify connecté 🎵'); spPoll(true); render();
  } catch (e) { toast('Connexion Spotify impossible : ' + (e.message || 'erreur')); }
  return true;
}
async function spToken() {
  const s = S.spotify; if (!s) return null;
  if (Date.now() < s.exp) return s.access;
  try {
    const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: s.refresh, client_id: spId() }) });
    const t = await r.json();
    if (!r.ok) { if (t.error === 'invalid_grant') { S.spotify = null; save(); toast('Reconnecte Spotify'); } return null; }
    S.spotify = { access: t.access_token, refresh: t.refresh_token || s.refresh, exp: Date.now() + (t.expires_in - 60) * 1000 }; save();
    return S.spotify.access;
  } catch (e) { return null; }
}
async function spApi(path, method = 'GET') {
  const tok = await spToken(); if (!tok) return { status: 401 };
  try { const r = await fetch('https://api.spotify.com/v1' + path, { method, headers: { Authorization: 'Bearer ' + tok } }); return { status: r.status, data: r.status === 200 ? await r.json().catch(() => null) : null }; }
  catch (e) { return { status: 0 }; }
}
async function musicConnect(source, client = '') {
  if (musicConnect.busy) return; musicConnect.busy = true;
  const r = await nat('Music', 'connect', { source, client }); musicConnect.busy = false;
  if (!r || r.error) return toast((r && r.error) || 'Connexion impossible, réessaie');
  S.music = source; save(); musicGot(r); closeSheet(true); render(); toast(SRC_NAME[source] + ' connecté 🎵');
}
// Titre envoyé par la partie iPhone
function musicGot(d) {
  if (!d) return;
  if (d.lost) { S.music = null; np = null; save(); render(); return toast('Reconnecte Spotify'); }
  np = d.source ? d : null; npAt = Date.now(); renderMusicSlots();
}
async function spPoll(force) {
  if (musicNat || !S.spotify || npBusy) return;
  if (!force && document.visibilityState !== 'visible') return;
  npBusy = true;
  const r = await spApi('/me/player?additional_types=episode');
  npBusy = false;
  const old = JSON.stringify(np && [np.id, np.playing]);
  if (r.status === 200 && r.data && r.data.item) {
    const it = r.data.item;
    np = { id: it.id, title: it.name, artist: (it.artists || []).map(a => a.name).join(', ') || (it.show && it.show.name) || '', img: ((it.album || it).images || [])[1]?.url || ((it.album || it).images || [])[0]?.url || '', dur: it.duration_ms, prog: r.data.progress_ms, playing: r.data.is_playing, url: it.external_urls && it.external_urls.spotify };
  } else if (r.status === 204 || r.status === 200) np = { none: true };
  else if (r.status === 401) np = null;
  npAt = Date.now();
  if (JSON.stringify(np && [np.id, np.playing]) !== old) renderMusicSlots(); else tickMusic();
}
async function spControl(action) {
  const map = { play: ['/me/player/play', 'PUT'], pause: ['/me/player/pause', 'PUT'], next: ['/me/player/next', 'POST'], prev: ['/me/player/previous', 'POST'] };
  if (np && !np.none && (action === 'play' || action === 'pause')) { np.playing = action === 'play'; np.prog = curProg(); npAt = Date.now(); renderMusicSlots(); }
  haptic('LIGHT');
  if (musicNat) { const r = await nat('Music', 'control', { action }); if (r && r.error) toast(r.error); return; }
  const r = await spApi(...map[action]);
  if (r.status === 403) toast('Le contrôle de la lecture demande Spotify Premium');
  else if (r.status === 404) toast('Lance d\'abord la musique dans Spotify');
  setTimeout(() => spPoll(true), 600);
}
const curProg = () => np && !np.none ? Math.min(np.dur, np.prog + (np.playing ? Date.now() - npAt : 0)) : 0;
const mmss = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

/* ---- Affichage ---- */
function musicCardHTML(compact) {
  const src = musicSrc();
  if (!src) return compact ? '' : `<div class="row" style="gap:12px"><span class="music-cover">${ic('music')}</span><div><h3>Ta musique</h3><p class="tiny muted">${NATIVE ? 'Dans l\'appli et la Dynamic Island' : 'Vois et pilote ta musique ici'}</p></div></div>${musicButtons()}`;
  if (!np || np.none) {
    if (compact) return '';
    return `<div class="row between"><div class="row" style="gap:12px"><span class="music-cover">${ic('music')}</span><div><h3>Rien en lecture</h3><p class="tiny muted">Lance ta playlist dans ${SRC_NAME[src]}</p></div></div><span>${ic('music')}</span></div>
      <div class="row" style="gap:8px;margin-top:14px"><button class="btn sm" style="flex:1" data-a="openUrl" data-u="${src === 'apple' ? 'music' : 'spotify'}://">Ouvrir ${SRC_NAME[src]}</button><button class="btn sm" style="flex:1" data-a="spControl" data-k="play">${ic('play')} Reprendre</button></div>`;
  }
  const pct = np.dur ? curProg() / np.dur * 100 : 0;
  const cover = np.img ? `<img src="${esc(np.img)}" alt="">` : ic('music');
  const ctr = `<div class="np-ctrl"><button data-a="spControl" data-k="prev" aria-label="Précédent"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button>
    <button class="np-play" data-a="spControl" data-k="${np.playing ? 'pause' : 'play'}" aria-label="Lecture">${np.playing ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'}</button>
    <button data-a="spControl" data-k="next" aria-label="Suivant"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button></div>`;
  if (compact) return `<div class="np-mini"><span class="np-cover sm">${cover}</span><div class="grow" style="min-width:0"><b class="ell" style="display:block;font-size:14px">${esc(np.title)}</b><p class="tiny muted ell">${esc(np.artist)}</p><div class="np-bar"><i style="width:${pct}%"></i></div></div>${ctr}</div>`;
  return `<div class="np"><span class="np-cover">${cover}</span><div class="grow" style="min-width:0"><div class="row between"><b class="ell" style="font-size:17px">${esc(np.title)}</b><span style="color:inherit;flex:none">${ic('music')}</span></div><p class="small muted ell">${esc(np.artist)}</p>
    <div class="np-bar"><i style="width:${pct}%"></i></div><div class="row between tiny muted np-times"><span class="np-cur">${mmss(curProg())}</span><span>${mmss(np.dur)}</span></div></div></div>${ctr}`;
}
const musicButtons = () => `<div class="stack" style="margin-top:14px"><button class="btn sp-btn" data-a="spStart">${SP_LOGO} Connecter Spotify</button>${NATIVE ? `<button class="btn sp-btn am-btn" data-a="amStart">${ic('music')} Connecter Apple Music</button>` : ''}</div>`;
function renderMusicSlots() { document.querySelectorAll('[data-music]').forEach(el => { el.innerHTML = musicCardHTML(el.dataset.music === 'mini'); }); }
function tickMusic() {
  if (!np || np.none) return;
  const pct = np.dur ? curProg() / np.dur * 100 : 0;
  document.querySelectorAll('.np-bar i').forEach(i => i.style.width = pct + '%');
  document.querySelectorAll('.np-cur').forEach(c => c.textContent = mmss(curProg()));
  if (!musicNat && np.playing && curProg() >= np.dur - 300) spPoll(true);
}

const SP_LOGO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.6 14.4a.6.6 0 0 1-.9.2c-2.4-1.5-5.4-1.8-8.9-1a.6.6 0 1 1-.3-1.2c3.9-.9 7.2-.5 9.9 1.1.3.2.4.6.2.9zm1.2-2.8a.8.8 0 0 1-1 .3c-2.7-1.7-6.9-2.2-10.1-1.2a.8.8 0 1 1-.5-1.5c3.7-1.1 8.3-.6 11.4 1.4.4.2.5.7.2 1zm.1-2.9C14.6 8.8 9.2 8.6 6.1 9.5a.9.9 0 1 1-.5-1.8c3.6-1.1 9.5-.9 13.2 1.3a.9.9 0 0 1-.9 1.7z"/></svg>';
function spGuide() {
  const uri = NATIVE ? SP_REDIRECT_NATIVE : SP_REDIRECT_WEB;
  openSheet('Connecter Spotify', `<div class="sp-guide">
    <p class="muted small" style="margin-bottom:14px">Spotify veut que l'appli soit déclarée <b>une seule fois</b>, par un compte <b>Premium</b>. Ensuite : ton e-mail, ton mot de passe, et c'est tout.</p>
    <div class="sp-step"><span class="sp-n">1</span><div class="grow"><b>Copie cette adresse</b><button class="copy-line" style="margin-top:8px" data-a="copyTxt" data-t="${uri}">📋 ${uri}</button></div></div>
    <div class="sp-step"><span class="sp-n">2</span><div class="grow"><b>Crée l'appli chez Spotify</b><p class="tiny muted">Connecte-toi, écris <b>Muscu</b> comme nom et description, colle l'adresse dans <b>Redirect URIs</b> puis <b>Add</b>. Coche <b>Web API</b> et enregistre.</p>
      <button class="btn sm sp-btn" style="margin-top:8px" data-a="openUrl" data-u="https://developer.spotify.com/dashboard/create">${SP_LOGO} Ouvrir Spotify</button></div></div>
    <div class="sp-step"><span class="sp-n">3</span><div class="grow"><b>Copie le « Client ID » et reviens</b>
      <button class="btn primary" style="margin-top:10px" data-a="spPaste">📋 Coller et connecter</button>
      <input id="spIdIn" style="margin-top:8px" placeholder="…ou colle-le ici" autocomplete="off" autocapitalize="off" spellcheck="false"/></div></div></div>`);
}
async function spUseId(text) {
  const m = String(text || '').match(/[0-9a-f]{32}/i);
  if (!m) { toast('Client ID introuvable : copie-le depuis la page Spotify'); return; }
  S.settings.spotifyId = m[0].toLowerCase(); save(); closeSheet(true); toast('Client ID enregistré ✓'); spConnect();
}

/* Widget accueil + page de réglage */
WIDGETS.music.render = () => `<div class="w span2 music-v" data-music="full">${musicCardHTML(false)}</div>`;
function viewMusic() {
  const src = musicSrc(), row = (i, x) => `<div class="tip"><span class="em">${i}</span><p>${x}</p></div>`;
  let h = topbar('Musique', { backBtn: true }) + `<div class="card" data-music="full">${musicCardHTML(false)}</div>`;
  if (src) h += `<div class="list" style="margin-top:14px"><div class="item"><span class="grow">Connecté à</span><b>${SRC_NAME[src]}</b></div><button class="item" data-a="spLogout"><span class="grow" style="color:var(--red)">Déconnecter ou changer</span></button></div>`;
  else if (S.settings.spotifyId) h += `<div class="list" style="margin-top:14px"><button class="item" data-a="spRedo"><span class="grow">Spotify ne se connecte pas ?</span><span class="small dim">Refaire</span></button></div>`;
  h += `<h2>Comment ça marche</h2><div class="card stack small">
    ${row('🟢', '<b>Spotify</b> : la page officielle s\'ouvre, tu entres ton e-mail et ton mot de passe. Muscu ne les voit jamais. Les boutons pause et suivant demandent <b>Premium</b>.')}
    ${NATIVE ? row('🔴', '<b>Apple Music</b> : aucun mot de passe, appuie juste sur « Autoriser ».') + row('🏝️', 'Pendant une séance, la pochette s\'affiche dans la <b>Dynamic Island</b>. Reste appuyé dessus pour voir le titre et les boutons.') : ''}
    ${row('ℹ️', 'Deezer et YouTube Music ne laissent pas les autres applis voir leur musique.')}</div>`;
  return h;
}

/* Actions */
Object.assign(A, {
  spSetup: () => go({ type: 'music' }),
  spStart: () => spConnect(),
  spRedo: () => spGuide(),
  spPaste: async () => { const typed = ($('#spIdIn') || {}).value; if (typed && typed.trim()) return spUseId(typed); try { spUseId(await navigator.clipboard.readText()); } catch (e) { toast('Colle le Client ID dans le champ'); const i = $('#spIdIn'); if (i) i.focus(); } },
  spConnect: () => spConnect(),
  amStart: () => musicNat ? musicConnect('apple') : openSheet('Apple Music', `<p class="muted">Il faut d'abord installer la nouvelle version de l'appli avec Sideloadly, par-dessus celle-ci, sans la supprimer.</p><button class="btn primary" style="margin-top:16px" data-a="majPC">Voir le fichier</button>`),
  spLogout: () => { if (musicNat) nat('Music', 'disconnect'); S.spotify = null; S.music = null; np = null; save(); render(); toast('Musique déconnectée'); },
  spControl: el => spControl(el.dataset.k),
  copyTxt: async el => { try { await navigator.clipboard.writeText(el.dataset.t); toast('Copié ✓'); } catch (e) { toast(el.dataset.t); } },
});

/* Démarrage : retour de connexion + écoute du lien fr.muscu.app:// dans l'appli iPhone */
(async () => {
  if (!NATIVE && /[?&](code|error)=/.test(location.search)) await spHandleRedirect(location.href);
  if (NATIVE && window.Capacitor.nativeCallback) {
    try { window.Capacitor.nativeCallback('App', 'addListener', { eventName: 'appUrlOpen' }, data => { if (data && data.url) { if (data.url.startsWith(SP_REDIRECT_NATIVE)) spHandleRedirect(data.url); else openLink(data.url); } }); } catch (e) {}
    const l = await nat('App', 'getLaunchUrl'); if (l && l.url && !sessionStorage.getItem('lien')) { sessionStorage.setItem('lien', '1'); if (l.url.startsWith(SP_REDIRECT_NATIVE)) spHandleRedirect(l.url); else openLink(l.url); }
  }
  if (musicNat) {
    window.Capacitor.nativeCallback('Music', 'addListener', { eventName: 'music' }, musicGot);
    // connexion faite avec l'ancienne version : la partie iPhone la reprend
    const old = S.spotify, st = old && old.refresh ? await nat('Music', 'adopt', { refresh: old.refresh, client: spId() }) : await nat('Music', 'state');
    if (st) { if (old || (S.music || null) !== (st.source || null)) { S.spotify = null; S.music = st.source || null; save(); render(); } musicGot(st); }
  }
  if (S.spotify) spPoll(true);
  setInterval(() => { if (S.spotify && document.querySelector('[data-music]')) spPoll(); }, 5000);
  setInterval(tickMusic, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.spotify) spPoll(true); });
  document.addEventListener('input', ev => { if (ev.target.id === 'spIdIn' && /[0-9a-f]{32}/i.test(ev.target.value)) spUseId(ev.target.value); });
})();
render();
