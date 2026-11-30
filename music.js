'use strict';
/* ================= Musique : Spotify (Web API, connexion PKCE) =================
   L'utilisateur crée une appli gratuite sur developer.spotify.com et colle son Client ID.
   Redirections à déclarer chez Spotify :
     - appli iPhone : fr.muscu.app://spotify
     - version web  : https://cel1911.github.io/app-muscu-/            */
const SP_SCOPES = 'user-read-currently-playing user-read-playback-state user-modify-playback-state';
const SP_REDIRECT_NATIVE = 'fr.muscu.app://spotify';
const spRedirect = () => NATIVE ? SP_REDIRECT_NATIVE : location.origin + location.pathname.replace(/index\.html$/, '');
let np = null, npAt = 0, npTimer = null, npBusy = false;

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function randStr(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a).slice(0, n); }

async function spConnect() {
  const id = (S.settings.spotifyId || '').trim();
  if (!id) { toast('Colle d\'abord ton Client ID Spotify'); return go({ type: 'music' }); }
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
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: spRedirect(), client_id: S.settings.spotifyId, code_verifier: verifier }) });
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
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: s.refresh, client_id: S.settings.spotifyId }) });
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
async function spPoll(force) {
  if (!S.spotify || npBusy) return;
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
  const r = await spApi(...map[action]);
  if (r.status === 403) toast('Le contrôle de la lecture demande Spotify Premium');
  else if (r.status === 404) toast('Lance d\'abord la musique dans Spotify');
  setTimeout(() => spPoll(true), 600);
}
const curProg = () => np && !np.none ? Math.min(np.dur, np.prog + (np.playing ? Date.now() - npAt : 0)) : 0;
const mmss = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

/* ---- Affichage ---- */
function musicCardHTML(compact) {
  if (!S.spotify) {
    if (compact) return '';
    const apps = [['Spotify', 'spotify://', '#1DB954'], ['Apple Music', 'music://', '#fa2d48'], ['Deezer', 'deezer://', '#a238ff'], ['YouTube Music', 'youtubemusic://', '#ff0000']];
    return `<div class="row between"><div class="row" style="gap:12px"><span class="music-cover">${ic('music')}</span><div><h3>Ta musique</h3><p class="tiny muted">Connecte Spotify pour voir et piloter ta musique ici</p></div></div></div>
      <button class="btn primary sm" style="width:100%;margin-top:14px;background:#1DB954;box-shadow:none" data-a="spSetup">Connecter Spotify</button>
      <div class="music-apps">${apps.map(([n, u, c]) => `<button class="music-app" data-a="openUrl" data-u="${u}"><i style="background:${c}"></i>${n}</button>`).join('')}</div>`;
  }
  if (!np || np.none) {
    if (compact) return '';
    return `<div class="row between"><div class="row" style="gap:12px"><span class="music-cover">${ic('music')}</span><div><h3>Rien en lecture</h3><p class="tiny muted">Lance ta playlist dans Spotify</p></div></div><span style="color:#1DB954">${ic('music')}</span></div>
      <div class="row" style="gap:8px;margin-top:14px"><button class="btn sm" style="flex:1" data-a="openUrl" data-u="spotify://">Ouvrir Spotify</button><button class="btn sm" style="flex:1" data-a="spControl" data-k="play">${ic('play')} Reprendre</button></div>`;
  }
  const pct = np.dur ? curProg() / np.dur * 100 : 0;
  const cover = np.img ? `<img src="${esc(np.img)}" alt="">` : ic('music');
  const ctr = `<div class="np-ctrl"><button data-a="spControl" data-k="prev" aria-label="Précédent"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button>
    <button class="np-play" data-a="spControl" data-k="${np.playing ? 'pause' : 'play'}" aria-label="Lecture">${np.playing ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'}</button>
    <button data-a="spControl" data-k="next" aria-label="Suivant"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button></div>`;
  if (compact) return `<div class="np-mini"><span class="np-cover sm">${cover}</span><div class="grow" style="min-width:0"><b class="ell" style="display:block;font-size:14px">${esc(np.title)}</b><p class="tiny muted ell">${esc(np.artist)}</p><div class="np-bar"><i style="width:${pct}%"></i></div></div>${ctr}</div>`;
  return `<div class="np"><span class="np-cover">${cover}</span><div class="grow" style="min-width:0"><div class="row between"><b class="ell" style="font-size:17px">${esc(np.title)}</b><span style="color:#a78bfa;flex:none">${ic('music')}</span></div><p class="small muted ell">${esc(np.artist)}</p>
    <div class="np-bar"><i style="width:${pct}%"></i></div><div class="row between tiny muted np-times"><span class="np-cur">${mmss(curProg())}</span><span>${mmss(np.dur)}</span></div></div></div>${ctr}`;
}
function renderMusicSlots() { document.querySelectorAll('[data-music]').forEach(el => { el.innerHTML = musicCardHTML(el.dataset.music === 'mini'); }); }
function tickMusic() {
  if (!np || np.none) return;
  const pct = np.dur ? curProg() / np.dur * 100 : 0;
  document.querySelectorAll('.np-bar i').forEach(i => i.style.width = pct + '%');
  document.querySelectorAll('.np-cur').forEach(c => c.textContent = mmss(curProg()));
  if (np.playing && curProg() >= np.dur - 300) spPoll(true);
}

/* Widget accueil + page de réglage */
WIDGETS.music.render = () => `<div class="w span2 music-v" data-music="full">${musicCardHTML(false)}</div>`;
function viewMusic() {
  const id = S.settings.spotifyId || '';
  let h = topbar('Musique', { backBtn: true, sub: 'Spotify' });
  h += `<div class="card" data-music="full">${musicCardHTML(false)}</div>`;
  h += `<h2>Connexion</h2><div class="card stack small">
    <p class="muted">Spotify demande que chaque appli ait sa propre clé. À faire une seule fois (5 min) :</p>
    <div class="tip"><span class="em">1️⃣</span><p>Va sur <b>developer.spotify.com/dashboard</b>, connecte-toi avec ton compte Spotify et clique sur <b>Create app</b>.</p></div>
    <div class="tip"><span class="em">2️⃣</span><p>Nom : <b>Muscu</b>, description : ce que tu veux. Dans <b>Redirect URIs</b>, ajoute ces deux adresses (touche pour copier) :</p></div>
    <button class="copy-line" data-a="copyTxt" data-t="${SP_REDIRECT_NATIVE}">${SP_REDIRECT_NATIVE}</button>
    <button class="copy-line" data-a="copyTxt" data-t="https://cel1911.github.io/app-muscu-/">https://cel1911.github.io/app-muscu-/</button>
    <div class="tip"><span class="em">3️⃣</span><p>Coche <b>Web API</b>, accepte les conditions et <b>Save</b>. Ouvre <b>Settings</b> et copie le <b>Client ID</b>.</p></div>
    <label class="field"><span>Client ID</span><input data-in="setting:spotifyId" value="${esc(id)}" placeholder="ex. 3f9a1c…" autocomplete="off" autocapitalize="off" spellcheck="false"/></label>
    ${S.spotify ? `<button class="btn" data-a="spLogout">Déconnecter Spotify</button>` : `<button class="btn primary" style="background:#1DB954;box-shadow:none" data-a="spConnect">Connecter Spotify</button>`}
    <p class="tiny dim">Voir le titre en cours marche avec un compte gratuit. Mettre en pause / passer au suivant depuis l'appli demande <b>Spotify Premium</b> (règle de Spotify). Tes identifiants restent sur ton téléphone.</p></div>`;
  return h;
}

/* Actions */
Object.assign(A, {
  spSetup: () => go({ type: 'music' }),
  spConnect: () => spConnect(),
  spLogout: () => { S.spotify = null; np = null; save(); render(); toast('Spotify déconnecté'); },
  spControl: el => spControl(el.dataset.k),
  copyTxt: async el => { try { await navigator.clipboard.writeText(el.dataset.t); toast('Copié ✓'); } catch (e) { toast(el.dataset.t); } },
});

/* Démarrage : retour de connexion + écoute du lien fr.muscu.app:// dans l'appli iPhone */
(async () => {
  if (!NATIVE && /[?&](code|error)=/.test(location.search)) await spHandleRedirect(location.href);
  if (NATIVE && window.Capacitor.nativeCallback) {
    try { window.Capacitor.nativeCallback('App', 'addListener', { eventName: 'appUrlOpen' }, data => { if (data && data.url && data.url.startsWith(SP_REDIRECT_NATIVE)) spHandleRedirect(data.url); }); } catch (e) {}
    const l = await nat('App', 'getLaunchUrl'); if (l && l.url && l.url.startsWith(SP_REDIRECT_NATIVE)) spHandleRedirect(l.url);
  }
  if (S.spotify) spPoll(true);
  setInterval(() => { if (S.spotify && document.querySelector('[data-music]')) spPoll(); }, 5000);
  setInterval(tickMusic, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.spotify) spPoll(true); });
})();
render();
