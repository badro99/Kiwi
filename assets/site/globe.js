/* Le globe du héros : une planète sombre, éclairée par derrière, couverte d'une
 * trame de points menthe, que traversent des traînées de lumière (une vente
 * qui part d'un appareil et arrive sur un autre). WebGL pur, sans bibliothèque,
 * avec un vrai bloom (rendu hors écran, flou en deux passes, composition).
 *
 * - Le corps de la planète cache la page derrière lui ; un liseré net et une
 *   atmosphère soulignent le limbe, plus forts en haut, côté lumière.
 * - Les points s'allument vers le limbe et le haut ; une vague descend du pôle
 *   sur l'horloge de 9 s de la marque ; quelques points scintillent.
 * - Des arcs naissent sur la face visible, filent et s'éteignent par une onde.
 * - Le globe tourne lentement, suit un peu la souris et le défilement, pivote
 *   quand on change de métier (--dome-x) et s'éclaire au choix (.is-flare).
 * - Sans WebGL, l'image horizon.webp reste. En mouvement réduit, une seule image
 *   fixe. Hors de l'écran ou onglet caché, aucune image n'est calculée.
 */
(function () {
  'use strict';
  var visual = document.querySelector('.hero-visual');
  var dome = visual && visual.querySelector('.hero-dome');
  if (!visual || !dome || !window.WebGLRenderingContext) return;

  var canvas = document.createElement('canvas');
  canvas.className = 'hero-dome hero-globe';
  canvas.setAttribute('aria-hidden', 'true');
  var gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var small = window.innerWidth < 700;

  /* ── Cadrage ──────────────────────────────────────────────────────────── */
  var DIST = 3.4, TILT = 0.72, R_CLIP = 2.4, TOP = 0.3;
  var F = R_CLIP * Math.sqrt(DIST * DIST - 1);
  var DROP = (R_CLIP - TOP) * DIST / F;
  // Vu hors de l'axe, le globe se projette en ellipse : son contour exact cale
  // le corps et l'atmosphère sur le limbe des points.
  var AL = Math.atan(DROP / DIST), BE = Math.asin(1 / Math.sqrt(DIST * DIST + DROP * DROP));
  var E_TOP = F * Math.tan(BE - AL), E_BOT = -F * Math.tan(AL + BE);
  var E = { cy: (E_TOP + E_BOT) / 2, b: (E_TOP - E_BOT) / 2, a: F * Math.sin(BE) / Math.sqrt(Math.cos(AL) * Math.cos(AL) - Math.sin(BE) * Math.sin(BE)) };

  /* ── Shaders ──────────────────────────────────────────────────────────── */
  var VIEW = [
    'uniform float u_spin, u_tilt, u_aspect, u_f, u_dist, u_drop;',
    'vec3 turn(vec3 p) {',
    '  float cs = cos(u_spin), ss = sin(u_spin);',
    '  p = vec3(p.x * cs + p.z * ss, p.y, p.z * cs - p.x * ss);',
    '  float ct = cos(u_tilt), st = sin(u_tilt);',
    '  return vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);',
    '}',
    'vec3 eye(vec3 p) { return p + vec3(0.0, -u_drop, -u_dist); }',
    'vec2 screen(vec3 v) { return vec2(v.x * u_f, v.y * u_f) / -v.z; }'
  ].join('\n');

  var QUAD_VS = 'attribute vec2 a_p; varying vec2 v_p; void main() { v_p = a_p; gl_Position = vec4(a_p, 0.0, 1.0); }';

  // Le corps, le liseré et l'atmosphère.
  var BODY_FS = [
    'precision mediump float;',
    'uniform float u_aspect, u_cy, u_a, u_b, u_flare, u_intro;',
    'varying vec2 v_p;',
    'void main() {',
    '  vec2 q = vec2(v_p.x * u_aspect / u_a, (v_p.y - u_cy) / u_b);',
    '  float d = length(q) - 1.0;',
    '  float lit = smoothstep(-0.1, 1.0, normalize(q).y);',
    '  float inside = smoothstep(0.002, -0.002, d);',
    '  vec3 body = vec3(0.006, 0.03, 0.021) + vec3(0.0, 0.09, 0.06) * exp(d / 0.05) * lit;',
    '  float line = exp(-d * d / 0.0000045) * (0.35 + 0.65 * lit);',
    '  float air = d > 0.0 ? (exp(-d / 0.022) * 0.55 + exp(-d / 0.09) * 0.16) * (0.25 + 0.75 * lit) : 0.0;',
    '  float ang = acos(clamp(normalize(q).y, -1.0, 1.0)) / 3.1415927;',
    '  float k = u_intro * 0.62 - 0.04;',
    '  float rev = max(clamp((k - ang) / 0.1, 0.0, 1.0), smoothstep(0.8, 1.0, u_intro));',
    '  float front = exp(-pow((k - ang - 0.01) / 0.025, 2.0)) * (1.0 - u_intro) * 2.6;',
    '  line *= rev + front; air *= rev + front * 0.5; inside *= smoothstep(0.0, 0.6, u_intro);',
    '  float glow = (line + air) * (1.0 + u_flare * 0.7);',
    '  vec3 mint = vec3(0.49, 0.95, 0.69);',
    '  vec3 col = body * inside + mix(vec3(0.0, 0.62, 0.42), mix(mint, vec3(0.9, 1.0, 0.95), line), clamp(line + air, 0.0, 1.0)) * glow;',
    '  gl_FragColor = vec4(col, clamp(inside + glow, 0.0, 1.0));',
    '}'
  ].join('\n');

  // La trame de points.
  var DOT_VS = [
    'attribute vec3 a_d;', // lat, lon, graine
    VIEW,
    'uniform float u_px, u_time, u_flare, u_intro;',
    'varying float v_b; varying float v_hot;',
    'void main() {',
    '  vec3 n = turn(vec3(cos(a_d.x) * sin(a_d.y), sin(a_d.x), cos(a_d.x) * cos(a_d.y)));',
    '  vec3 v = eye(n);',
    '  float face = dot(n, normalize(-v));',
    '  if (face < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }',
    '  float depth = u_dist / -v.z;',
    '  float rim = pow(1.0 - face, 2.5);',
    '  float lit = pow(max(0.0, dot(n, normalize(vec3(0.0, 0.85, -0.5)))), 2.0);',
    '  float phase = u_time * 6.2831853 / 9.0;',
    '  float wave = pow(0.5 + 0.5 * sin(a_d.x * 9.0 + phase), 14.0) * 0.45;',
    '  float hot = step(0.986, fract(a_d.z * 91.7)) * pow(max(0.0, sin(phase * 0.5 + a_d.z * 60.0)), 24.0);',
    '  float ang = acos(clamp(dot(n, normalize(vec3(0.0, 0.85, -0.5))), -1.0, 1.0)) / 3.1415927;',
    '  float k = u_intro * 0.9 - 0.25;',
    '  float rev = max(clamp((k - ang) / 0.1, 0.0, 1.0), smoothstep(0.85, 1.0, u_intro)) + exp(-pow((k - ang) / 0.03, 2.0)) * (1.0 - u_intro) * 2.0;',
    '  v_b = (0.24 + 0.6 * rim + 0.9 * lit + wave + hot * 1.6) * smoothstep(0.0, 0.08, face) * (1.0 + u_flare * 0.8) * rev;',
    '  v_hot = hot;',
    '  gl_PointSize = u_px * (1.8 + 1.0 * face + 2.4 * hot) * depth;',
    '  vec2 s = screen(v);',
    '  gl_Position = vec4(s.x / u_aspect, s.y, 0.0, 1.0);',
    '}'
  ].join('\n');
  var DOT_FS = [
    'precision mediump float;',
    'varying float v_b; varying float v_hot;',
    'void main() {',
    '  float r = length(gl_PointCoord * 2.0 - 1.0);',
    '  float a = smoothstep(1.0, 0.4, r) * v_b;',
    '  vec3 col = mix(vec3(0.49, 0.95, 0.69), vec3(0.92, 1.0, 0.96), clamp(v_hot, 0.0, 1.0));',
    '  gl_FragColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  // Une traînée : un arc de grand cercle soulevé, tracé à l'écran.
  var ARC_VS = [
    'attribute vec2 a_a;', // t le long, côté
    VIEW,
    'uniform vec3 u_s, u_e;',
    'uniform float u_h, u_px, u_w;',
    'varying float v_t; varying float v_side; varying float v_face;',
    'vec3 at(float t) {',
    '  float w = acos(clamp(dot(u_s, u_e), -1.0, 1.0));',
    '  vec3 p = (sin((1.0 - t) * w) * u_s + sin(t * w) * u_e) / sin(w);',
    '  return turn(p * (1.0 + u_h * sin(3.14159265 * t)));',
    '}',
    'void main() {',
    '  float t2 = a_a.x < 0.99 ? a_a.x + 0.01 : a_a.x - 0.01;',
    '  vec3 p = at(a_a.x), q = at(t2);',
    '  vec3 v = eye(p);',
    '  v_face = dot(normalize(p), normalize(-v));',
    '  vec2 sp = screen(v), sq = screen(eye(q));',
    '  vec2 d = sq - sp; if (a_a.x >= 0.99) d = -d;',
    '  vec2 dir = length(d) > 1e-6 ? normalize(d) : vec2(1.0, 0.0);',
    '  vec2 s = sp + vec2(-dir.y, dir.x) * u_w * u_px * a_a.y;',
    '  v_t = a_a.x; v_side = a_a.y;',
    '  gl_Position = vec4(s.x / u_aspect, s.y, 0.0, 1.0);',
    '}'
  ].join('\n');
  var ARC_FS = [
    'precision mediump float;',
    'uniform float u_head, u_len, u_gain;',
    'varying float v_t; varying float v_side; varying float v_face;',
    'void main() {',
    '  float k = u_head - v_t;',
    '  if (k < 0.0) discard;',
    '  float trail = exp(-k / u_len);',
    '  float tip = exp(-k * k * 1600.0) * step(u_head, 1.0);',
    '  float a = (trail * 1.1 + tip * 1.6) * exp(-v_side * v_side * 2.6) * smoothstep(-0.05, 0.1, v_face) * u_gain;',
    '  vec3 col = mix(vec3(0.49, 0.95, 0.69), vec3(0.95, 1.0, 0.97), clamp(tip + trail * 0.25, 0.0, 1.0));',
    '  gl_FragColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  // L'onde à l'arrivée, et le point de départ.
  var RING_VS = [
    'attribute float a_r;',
    VIEW,
    'uniform vec3 u_at;',
    'uniform float u_size;',
    'varying float v_face;',
    'void main() {',
    '  vec3 n = turn(u_at); vec3 v = eye(n);',
    '  v_face = dot(n, normalize(-v));',
    '  vec2 s = screen(v);',
    '  gl_PointSize = u_size * (u_dist / -v.z) + a_r * 0.0;',
    '  gl_Position = vec4(s.x / u_aspect, s.y, 0.0, 1.0);',
    '}'
  ].join('\n');
  var RING_FS = [
    'precision mediump float;',
    'uniform float u_ring, u_alpha;',
    'varying float v_face;',
    'void main() {',
    '  float r = length(gl_PointCoord * 2.0 - 1.0);',
    '  float ring = exp(-pow((r - u_ring) / 0.07, 2.0));',
    '  float core = exp(-r * r * 90.0);',
    '  float a = (ring * 0.8 + core * 1.2) * u_alpha * smoothstep(0.0, 0.15, v_face);',
    '  gl_FragColor = vec4(vec3(0.75, 1.0, 0.87) * a, a);',
    '}'
  ].join('\n');

  // Bloom : seuil doux, flou séparé, composition.
  var BRIGHT_FS = [
    'precision mediump float;',
    'uniform sampler2D u_tex; varying vec2 v_p;',
    'void main() {',
    '  vec4 c = texture2D(u_tex, v_p * 0.5 + 0.5);',
    '  float m = max(c.r, max(c.g, c.b));',
    '  gl_FragColor = c * smoothstep(0.12, 0.55, m);',
    '}'
  ].join('\n');
  var BLUR_FS = [
    'precision mediump float;',
    'uniform sampler2D u_tex; uniform vec2 u_dir; varying vec2 v_p;',
    'void main() {',
    '  vec2 uv = v_p * 0.5 + 0.5;',
    '  vec4 c = texture2D(u_tex, uv) * 0.227027;',
    '  c += (texture2D(u_tex, uv + u_dir * 1.3846) + texture2D(u_tex, uv - u_dir * 1.3846)) * 0.316216;',
    '  c += (texture2D(u_tex, uv + u_dir * 3.2308) + texture2D(u_tex, uv - u_dir * 3.2308)) * 0.070270;',
    '  gl_FragColor = c;',
    '}'
  ].join('\n');
  var COMP_FS = [
    'precision mediump float;',
    'uniform sampler2D u_scene, u_b1, u_b2; uniform float u_bloom; varying vec2 v_p;',
    'void main() {',
    '  vec2 uv = v_p * 0.5 + 0.5;',
    '  vec4 s = texture2D(u_scene, uv);',
    '  vec4 b = texture2D(u_b1, uv) * 0.9 + texture2D(u_b2, uv) * 1.1;',
    '  vec3 col = s.rgb + b.rgb * u_bloom;',
    '  float a = clamp(max(s.a, max(col.r, max(col.g, col.b))), 0.0, 1.0);',
    '  gl_FragColor = vec4(min(col, vec3(a)), a);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { if (window.console) console.warn('globe', gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  function program(vs, fs, uniforms, attrs) {
    var a = compile(gl.VERTEX_SHADER, vs), b = compile(gl.FRAGMENT_SHADER, fs);
    if (!a || !b) return null;
    var p = gl.createProgram();
    gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    var o = { p: p, u: {}, a: {} };
    uniforms.forEach(function (n) { o.u[n] = gl.getUniformLocation(p, n); });
    attrs.forEach(function (n) { o.a[n] = gl.getAttribLocation(p, n); });
    return o;
  }
  var VU = ['u_spin', 'u_tilt', 'u_aspect', 'u_f', 'u_dist', 'u_drop'];
  var P = {
    body: program(QUAD_VS, BODY_FS, ['u_aspect', 'u_cy', 'u_a', 'u_b', 'u_flare', 'u_intro'], ['a_p']),
    dots: program(DOT_VS, DOT_FS, VU.concat(['u_px', 'u_time', 'u_flare', 'u_intro']), ['a_d']),
    arc: program(ARC_VS, ARC_FS, VU.concat(['u_s', 'u_e', 'u_h', 'u_px', 'u_w', 'u_head', 'u_len', 'u_gain']), ['a_a']),
    ring: program(RING_VS, RING_FS, VU.concat(['u_at', 'u_size', 'u_ring', 'u_alpha']), ['a_r']),
    bright: program(QUAD_VS, BRIGHT_FS, ['u_tex'], ['a_p']),
    blur: program(QUAD_VS, BLUR_FS, ['u_tex', 'u_dir'], ['a_p']),
    comp: program(QUAD_VS, COMP_FS, ['u_scene', 'u_b1', 'u_b2', 'u_bloom'], ['a_p'])
  };
  for (var key in P) if (!P[key]) return;

  /* ── Tampons ──────────────────────────────────────────────────────────── */
  function rand(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  var RINGS = small ? 96 : 140, PER = small ? 190 : 280;
  var dots = [], id = 0;
  for (var r = 1; r < RINGS; r++) {
    var lat = Math.PI / 2 - (r / RINGS) * Math.PI;
    var n = Math.max(6, Math.round(PER * Math.cos(lat)));
    for (var i = 0; i < n; i++) dots.push(lat, (i + (r % 2) * 0.5) * Math.PI * 2 / n, rand(++id));
  }
  var dotCount = dots.length / 3;
  function buffer(arr) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return b; }
  var dotBuf = buffer(dots); dots = null;
  var quadBuf = buffer([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
  var SEG = 72, arcArr = [];
  for (var s = 0; s < SEG; s++) {
    var t0 = s / SEG, t1 = (s + 1) / SEG;
    arcArr.push(t0, -1, t1, -1, t0, 1, t0, 1, t1, -1, t1, 1);
  }
  var arcBuf = buffer(arcArr), arcVerts = arcArr.length / 2;
  var oneBuf = buffer([0]);

  /* ── Cibles hors écran pour le bloom ──────────────────────────────────── */
  function target(w, h) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex: tex, fb: fb, w: w, h: h };
  }
  function free(t) { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } }
  var T = {};

  var W = 0, H = 0, aspect = 1, dpr = 1;
  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return false;
    var w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    aspect = cw / ch;
    if (w === W && h === H) return true;
    W = w; H = h; canvas.width = w; canvas.height = h;
    ['scene', 'a1', 'a2', 'b1', 'b2'].forEach(function (nm) { free(T[nm]); });
    T.scene = target(w, h);
    T.a1 = target(Math.max(1, w >> 2), Math.max(1, h >> 2)); T.a2 = target(T.a1.w, T.a1.h);
    T.b1 = target(Math.max(1, w >> 3), Math.max(1, h >> 3)); T.b2 = target(T.b1.w, T.b1.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  /* ── Arcs ─────────────────────────────────────────────────────────────── */
  // Même rotation qu'en shader, pour choisir des points sur la face visible.
  function turnJS(p, sp, tl) {
    var cs = Math.cos(sp), ss = Math.sin(sp);
    var x = p[0] * cs + p[2] * ss, y = p[1], z = p[2] * cs - p[0] * ss;
    var ct = Math.cos(tl), st = Math.sin(tl);
    return [x, y * ct - z * st, y * st + z * ct];
  }
  function facing(p, sp, tl) {
    var nn = turnJS(p, sp, tl);
    var v = [nn[0], nn[1] - DROP, nn[2] - DIST], l = Math.hypot(v[0], v[1], v[2]);
    return -(nn[0] * v[0] + nn[1] * v[1] + nn[2] * v[2]) / l;
  }
  function unit(la, lo) { return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]; }
  var seedN = 1;
  function rnd() { seedN++; return rand(seedN * 7.31); }
  // Un point convient s'il est sur la face visible, dans le cadre de la toile,
  // et plutôt là où les captures ne le cachent pas (côtés, bande du haut).
  function shown(p, sp, tl) {
    if (facing(p, sp, tl) < 0.15) return false;
    var nn = turnJS(p, sp, tl), z = DIST - nn[2];
    var x = nn[0] * F / z / aspect, y = (nn[1] - DROP) * F / z;
    if (y < -0.92 || y > E_TOP - 0.06 || Math.abs(x) > 0.92) return false;
    return Math.abs(x) > 0.4 || y > -0.15;
  }
  function spawn(now, sp, tl) {
    for (var tries = 0; tries < 80; tries++) {
      var a = unit(rnd() * 1.9 - 0.75, rnd() * Math.PI * 2);
      if (!shown(a, sp, tl)) continue;
      var la = Math.asin(a[1]), lo = Math.atan2(a[0], a[2]);
      var ang = 0.1 + rnd() * 0.22, dir = rnd() * Math.PI * 2;
      var b = unit(la + Math.sin(dir) * ang, lo + Math.cos(dir) * ang / Math.max(0.3, Math.cos(la)));
      if (!shown(b, sp + 0.1, tl)) continue;
      return { s: a, e: b, born: now, dur: 1.4 + rnd() * 1.1, h: 0.02 + ang * 0.18 };
    }
    return null;
  }
  var arcs = [], MAX_ARCS = small ? 3 : 5, nextSpawn = 1.9;

  /* ── Mouvement ─────────────────────────────────────────────────────────── */
  var spinTarget = 0, spin = 0, flare = 0, mouse = 0, mouseTarget = 0;
  function readDome() {
    spinTarget = (parseFloat(visual.style.getPropertyValue('--dome-x')) || 0) * 0.9;
    if (visual.classList.contains('is-flare')) flare = 1;
  }
  new MutationObserver(readDome).observe(visual, { attributes: true, attributeFilter: ['style', 'class'] });
  if (!reduce) window.addEventListener('pointermove', function (e) { mouseTarget = (e.clientX / window.innerWidth - 0.5) * 0.35; }, { passive: true });

  function quad(prog) {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(prog.a.a_p);
    gl.vertexAttribPointer(prog.a.a_p, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(prog.a.a_p);
  }
  function view(prog, sp, tl) {
    gl.uniform1f(prog.u.u_spin, sp); gl.uniform1f(prog.u.u_tilt, tl);
    gl.uniform1f(prog.u.u_aspect, aspect); gl.uniform1f(prog.u.u_f, F);
    gl.uniform1f(prog.u.u_dist, DIST); gl.uniform1f(prog.u.u_drop, DROP);
  }
  function into(t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : W, t ? t.h : H); }
  function pass(prog, src, dst, dir) {
    into(dst);
    gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(prog.u.u_tex, 0);
    if (dir) gl.uniform2f(prog.u.u_dir, dir[0] / src.w, dir[1] / src.h);
    quad(prog);
  }

  var start = performance.now();
  function frame(now) {
    var time = (now - start) / 1000;
    // L'entrée : le liseré s'allume depuis le haut, puis la trame.
    var it = reduce ? 1 : Math.min(1, time / 2.6), intro = it * it * (3 - 2 * it);
    spin += (spinTarget - spin) * 0.045;
    mouse += (mouseTarget - mouse) * 0.04;
    flare *= 0.93;
    var scroll = Math.min(1, window.scrollY / Math.max(1, window.innerHeight));
    var turn = (reduce ? 0.6 : time * 0.04) + spin + mouse + scroll * 0.5;
    var tilt = TILT - scroll * 0.12;

    // Arcs : on retire les finis, on en fait naître de nouveaux.
    arcs = arcs.filter(function (a) { return time - a.born < a.dur + 1.1; });
    if (reduce && !arcs.length) {
      for (var j = 0; j < MAX_ARCS; j++) { var f = spawn(time - 1.2 - j * 0.3, turn, tilt); if (f) arcs.push(f); }
    } else if (!reduce && time > nextSpawn && arcs.length < MAX_ARCS) {
      var a0 = spawn(time, turn, tilt);
      if (a0) arcs.push(a0);
      nextSpawn = time + 0.25 + rnd() * 0.6;
    }

    // 1. La scène, hors écran.
    into(T.scene);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(P.body.p);
    gl.uniform1f(P.body.u.u_aspect, aspect); gl.uniform1f(P.body.u.u_cy, E.cy);
    gl.uniform1f(P.body.u.u_a, E.a); gl.uniform1f(P.body.u.u_b, E.b); gl.uniform1f(P.body.u.u_flare, flare); gl.uniform1f(P.body.u.u_intro, intro);
    quad(P.body);

    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(P.dots.p);
    view(P.dots, turn, tilt);
    gl.uniform1f(P.dots.u.u_px, dpr); gl.uniform1f(P.dots.u.u_time, reduce ? 2 : time); gl.uniform1f(P.dots.u.u_flare, flare); gl.uniform1f(P.dots.u.u_intro, intro);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf);
    gl.enableVertexAttribArray(P.dots.a.a_d);
    gl.vertexAttribPointer(P.dots.a.a_d, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, dotCount);
    gl.disableVertexAttribArray(P.dots.a.a_d);

    gl.useProgram(P.arc.p);
    view(P.arc, turn, tilt);
    gl.uniform1f(P.arc.u.u_px, 2 / Math.max(1, canvas.clientHeight)); gl.uniform1f(P.arc.u.u_w, 2.2); gl.uniform1f(P.arc.u.u_len, 0.28);
    gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf);
    gl.enableVertexAttribArray(P.arc.a.a_a);
    gl.vertexAttribPointer(P.arc.a.a_a, 2, gl.FLOAT, false, 0, 0);
    arcs.forEach(function (a) {
      var head = (time - a.born) / a.dur;
      gl.uniform3fv(P.arc.u.u_s, a.s); gl.uniform3fv(P.arc.u.u_e, a.e);
      gl.uniform1f(P.arc.u.u_h, a.h); gl.uniform1f(P.arc.u.u_head, head);
      gl.uniform1f(P.arc.u.u_gain, Math.min(1, head * 6) * Math.max(0, 1 - Math.max(0, head - 1)));
      gl.drawArrays(gl.TRIANGLES, 0, arcVerts);
    });
    gl.disableVertexAttribArray(P.arc.a.a_a);

    gl.useProgram(P.ring.p);
    view(P.ring, turn, tilt);
    gl.bindBuffer(gl.ARRAY_BUFFER, oneBuf);
    gl.enableVertexAttribArray(P.ring.a.a_r);
    gl.vertexAttribPointer(P.ring.a.a_r, 1, gl.FLOAT, false, 0, 0);
    arcs.forEach(function (a) {
      var head = (time - a.born) / a.dur;
      // Départ : un point qui s'allume puis s'éteint.
      var lead = Math.max(0, 1 - head * 1.4);
      if (lead > 0) {
        gl.uniform3fv(P.ring.u.u_at, a.s); gl.uniform1f(P.ring.u.u_size, 18 * dpr);
        gl.uniform1f(P.ring.u.u_ring, 0.3 + (1 - lead) * 0.5); gl.uniform1f(P.ring.u.u_alpha, lead * 0.8);
        gl.drawArrays(gl.POINTS, 0, 1);
      }
      // Arrivée : une onde qui s'élargit.
      if (head > 1) {
        var k2 = Math.min(1, head - 1);
        gl.uniform3fv(P.ring.u.u_at, a.e); gl.uniform1f(P.ring.u.u_size, 64 * dpr);
        gl.uniform1f(P.ring.u.u_ring, 0.15 + k2 * 0.8); gl.uniform1f(P.ring.u.u_alpha, (1 - k2) * 1.1);
        gl.drawArrays(gl.POINTS, 0, 1);
      }
    });
    gl.disableVertexAttribArray(P.ring.a.a_r);

    // 2. Bloom : seuil au quart, flou au quart et au huitième.
    gl.disable(gl.BLEND);
    pass(P.bright, T.scene, T.a1);
    pass(P.blur, T.a1, T.a2, [1, 0]);
    pass(P.blur, T.a2, T.a1, [0, 1]);
    pass(P.blur, T.a1, T.b1, [1, 0]);
    pass(P.blur, T.b1, T.b2, [0, 1]);
    pass(P.blur, T.b2, T.b1, [2, 0]);
    pass(P.blur, T.b1, T.b2, [0, 2]);

    // 3. Composition sur la toile.
    into(null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(P.comp.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.scene.tex); gl.uniform1i(P.comp.u.u_scene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.a1.tex); gl.uniform1i(P.comp.u.u_b1, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, T.b2.tex); gl.uniform1i(P.comp.u.u_b2, 2);
    gl.uniform1f(P.comp.u.u_bloom, 1.0 + flare * 0.5);
    quad(P.comp);
    gl.activeTexture(gl.TEXTURE0);
  }

  var raf = 0, visible = true;
  function loop(t) { raf = 0; frame(t); if (!reduce && visible && !document.hidden) raf = requestAnimationFrame(loop); }
  function wake() { if (!raf && !reduce && visible && !document.hidden) raf = requestAnimationFrame(loop); }

  dome.insertAdjacentElement('afterend', canvas);
  if (!size()) { canvas.remove(); return; }
  readDome();
  frame(performance.now());
  visual.classList.add('has-globe');

  if (window.ResizeObserver) new ResizeObserver(function () { if (size() && (reduce || !raf)) frame(performance.now()); }).observe(canvas);
  if (window.IntersectionObserver) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; wake(); }).observe(canvas);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); visual.classList.remove('has-globe'); cancelAnimationFrame(raf); raf = 0; reduce = true; });
  if (reduce) window.addEventListener('scroll', function () { frame(performance.now()); }, { passive: true });
  wake();
})();
