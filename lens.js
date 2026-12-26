'use strict';
/* Verre clair : l'image de fond est dessinée par la carte graphique, et chaque surface de verre
   la déforme sur ses bords comme une loupe (Safari ne sait pas le faire en CSS).
   Le réglage de chaque surface vient du CSS : --gl: rouge vert bleu teinte flou;
   Sans WebGL 2, la classe « gl » n'est pas posée et le verre CSS classique reste en place. */
(() => {
  const SEL = ['.card', '.w', '.st', '.stat', '.tool', '.list', '.hero-v', '.hero', '.opt', '.feat', '.btn', '.icon-btn', '.ico', '.check', '.music-cover', '.avatar', '.logo', '.rv-check', '.plan-day .d', '.hero-art span', '.stepper', '.numpick button', '.seg button.on', '.dv.done i'].join(',');
  const root = document.documentElement, app = document.getElementById('app');
  const cv = document.createElement('canvas'); cv.id = 'glass'; cv.setAttribute('aria-hidden', 'true');
  const VS = `#version 300 es
  in vec2 a; uniform vec2 res; uniform vec4 box; out vec2 p;
  void main() { p = box.xy + a * box.zw; gl_Position = vec4(p.x / res.x * 2. - 1., 1. - p.y / res.y * 2., 0., 1.); }`;
  const FS = `#version 300 es
  precision highp float;
  in vec2 p; out vec4 o;
  uniform sampler2D img; uniform vec4 map; uniform vec2 res; uniform vec4 veil; uniform float veil2, px;
  uniform vec4 r; uniform float rad, band, blur, mode; uniform vec4 tint;
  vec3 back(vec2 q, float lod) {
    vec3 c = textureLod(img, clamp((q - map.xy) / map.zw, .002, .998), lod).rgb;
    return mix(c, veil.rgb, mix(veil.a, veil2, clamp(q.y / res.y, 0., 1.)));
  }
  float sd(vec2 q) { vec2 d = abs(q) - r.zw + rad; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - rad; }
  void main() {
    if (mode < .5) { o = vec4(back(p, 0.), 1.); return; }
    vec2 q = p - r.xy; float d = sd(q);
    vec2 e = vec2(.6, 0.), n = vec2(sd(q + e.xy) - sd(q - e.xy), sd(q + e.yx) - sd(q - e.yx));
    n = length(n) > .001 ? normalize(n) : vec2(0.);
    float cover = clamp(.5 - d / px, 0., 1.);
    // profil de lentille : rien au centre, forte déviation vers l'intérieur au bord
    float t = clamp(1. + d / band, 0., 1.), bend = (1. - sqrt(max(1. - t * t, 0.))) * band * 1.75;
    float soft = blur + t * .7; vec3 c = back(p - n * bend, soft);
    c.r = mix(c.r, back(p - n * bend * 1.05, soft).r, t); c.b = mix(c.b, back(p - n * bend * .95, soft).b, t);
    c = mix(c, tint.rgb, tint.a);
    c += .05 * t * t;
    // liseré : fin, plus vif en haut à gauche et en bas à droite
    float l = pow(abs(dot(n, normalize(vec2(.55, .83)))), 2.), rim = smoothstep(1.05, .25, abs(d + .6));
    c = mix(c, vec3(1.), rim * (.22 + .6 * l));
    c *= 1. - .14 * smoothstep(3., 1., abs(d + 2.6)) * (1. - l * .5);
    float shade = d > 0. ? .26 * exp(-d * .55) : 0.;
    o = vec4(c * cover, cover + (1. - cover) * shade);
  }`;
  let gl, U, tex = false, items = [], stale = true, until = 0, raf = 0, W = 0, H = 0, dpr = 1;
  const pic = new Image();
  const finger = { x: 0, y: 0, on: false, s: 0, v: 0 };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clearer = matchMedia('(prefers-reduced-transparency: reduce)');

  function setup() {
    gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) return false;
    const pr = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const sh = gl.createShader(k); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(sh)); return false; }
      gl.attachShader(pr, sh);
    }
    gl.bindAttribLocation(pr, 0, 'a'); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
    gl.useProgram(pr);
    U = Object.fromEntries(['res', 'box', 'map', 'veil', 'veil2', 'px', 'r', 'rad', 'band', 'blur', 'mode', 'tint'].map(k => [k, gl.getUniformLocation(pr, k)]));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex = true;
  }
  function collect() {
    stale = false; items = [];
    for (const el of app.querySelectorAll(SEL)) {
      if (el.closest('.wk-head, .wz-foot, .welcome-foot') || el.matches('.ghost, .sp-btn')) continue;
      const cs = getComputedStyle(el), g = cs.getPropertyValue('--gl').trim().split(/\s+/).map(Number);
      if (g.length < 5 || g.some(isNaN)) continue;
      items.push({ el, g, rad: parseFloat(cs.borderTopLeftRadius) || 0, pct: cs.borderTopLeftRadius.endsWith('%') });
    }
  }
  function lens(cx, cy, hw, hh, rad, g) {
    const m = Math.min(hw, hh);
    gl.uniform4f(U.box, cx - hw - 9, cy - hh - 9, hw * 2 + 18, hh * 2 + 18);
    gl.uniform4f(U.r, cx, cy, hw, hh); gl.uniform1f(U.rad, Math.min(rad, m));
    gl.uniform1f(U.band, m < 40 ? m * .62 : 26); gl.uniform1f(U.blur, g[4]); gl.uniform4f(U.tint, g[0] / 255, g[1] / 255, g[2] / 255, g[3]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function draw() {
    const w = innerWidth, h = Math.max(innerHeight, root.clientHeight), k = Math.min(devicePixelRatio || 1, sharp);
    if (w !== W || h !== H || k !== dpr) { W = w; H = h; dpr = k; cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.style.height = h + 'px'; }
    gl.viewport(0, 0, cv.width, cv.height);
    const s = Math.max(W / pic.width, H / pic.height), iw = pic.width * s, ih = pic.height * s;
    const light = root.classList.contains('light'), focus = document.body.classList.contains('focus');
    gl.uniform2f(U.res, W, H); gl.uniform4f(U.map, (W - iw) * .38, 0, iw, ih); gl.uniform1f(U.px, 1 / dpr);
    if (light) { gl.uniform4f(U.veil, .94, .96, .98, .5); gl.uniform1f(U.veil2, .62); }
    else { gl.uniform4f(U.veil, .03, .045, .09, focus ? .42 : .24); gl.uniform1f(U.veil2, focus ? .5 : .36); }
    gl.uniform1f(U.mode, 0); gl.uniform4f(U.box, 0, 0, W, H); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.uniform1f(U.mode, 1);
    for (const it of items) {
      const b = it.el.getBoundingClientRect();
      if (b.bottom < -12 || b.top > H + 12 || b.width < 4 || b.height < 4) continue;
      lens(b.left + b.width / 2, b.top + b.height / 2, b.width / 2, b.height / 2, it.pct ? Math.min(b.width, b.height) * it.rad / 100 : it.rad, it.g);
    }
    if (finger.s > .02) lens(finger.x, finger.y, 46 * finger.s, 46 * finger.s, 99, [255, 255, 255, .05, 0]);
  }
  let prev = 0, slow = 0, sharp = 3; // finesse maximale, réduite si l'appareil n'arrive pas à suivre
  function frame(now) {
    raf = 0; if (!tex || gl.isContextLost()) return;
    if (stale) collect();
    // goutte de verre sous le doigt : ressort
    if (prev && now - prev > 34) { if (++slow > 12 && sharp > 1) { sharp = sharp > 2 ? 2 : sharp > 1.5 ? 1.5 : 1; slow = 0; } } else if (slow) slow -= .5;
    let dt = Math.min((now - (prev || now - 16)) / 1000, .04); prev = now;
    const goal = finger.on ? 1 : 0;
    while (dt > 0) { const h = Math.min(dt, .004); dt -= h; finger.v += ((goal - finger.s) * 420 - finger.v * 22) * h; finger.s = Math.max(0, finger.s + finger.v * h); }
    draw();
    if (now < until || finger.on || finger.s > .01) raf = requestAnimationFrame(frame); else prev = 0;
  }
  const wake = (ms = 700) => { until = Math.max(until, performance.now() + ms); if (!raf && tex) raf = requestAnimationFrame(frame); };
  const again = () => { stale = true; wake(); };

  function on() { root.classList.add('gl'); if (!cv.isConnected) document.body.prepend(cv); again(); }
  function off() { root.classList.remove('gl'); cv.remove(); tex = false; }
  pic.onload = () => { if (!clearer.matches && setup()) on(); };
  pic.src = 'img/bg-top.jpg';
  cv.addEventListener('webglcontextlost', ev => { ev.preventDefault(); tex = false; root.classList.remove('gl'); cv.style.visibility = 'hidden'; });
  cv.addEventListener('webglcontextrestored', () => { cv.style.visibility = ''; W = 0; if (setup()) on(); else off(); });
  new MutationObserver(again).observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  new MutationObserver(again).observe(root, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(again).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('scroll', () => wake(250), { passive: true, capture: true });
  addEventListener('resize', again); app.addEventListener('load', again, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });
  addEventListener('pointerdown', ev => { if (!ev.isPrimary || calm.matches || !app.contains(ev.target) || ev.target.closest('input, textarea, select')) return; finger.x = ev.clientX; finger.y = ev.clientY; finger.on = true; wake(); }, { passive: true });
  addEventListener('pointermove', ev => { if (finger.on && ev.isPrimary) { finger.x = ev.clientX; finger.y = ev.clientY; wake(); } }, { passive: true });
  for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, () => { finger.on = false; wake(); }, { passive: true });
})();
