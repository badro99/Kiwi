/* Le globe du héros : une planète de traits de lumière menthe, dessinée en WebGL
 * pur (aucune bibliothèque), qui se lève derrière les captures comme la scène 3D
 * de l'ancienne landing, pour quelques kilo-octets.
 *
 * - Les traits suivent les parallèles ; leur éclat dépend de l'angle de vue
 *   (le limbe brille plus que le centre), une vague descend du pôle sur
 *   l'horloge de 9 s de la marque et quelques traits s'allument au hasard.
 * - Le globe tourne lentement, suit un peu la souris et le défilement, pivote
 *   quand on change de métier (--dome-x) et s'éclaire au choix (.is-flare).
 * - Sans WebGL, l'image horizon.webp reste en place. En mouvement réduit, une
 *   seule image fixe est dessinée. Hors de l'écran ou onglet caché, rien ne tourne.
 */
(function () {
  'use strict';
  var visual = document.querySelector('.hero-visual');
  var dome = visual && visual.querySelector('.hero-dome');
  if (!visual || !dome || !window.WebGLRenderingContext) return;

  var canvas = document.createElement('canvas');
  canvas.className = 'hero-dome hero-globe';
  canvas.setAttribute('aria-hidden', 'true');
  var gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Géométrie : des traits sur les parallèles ─────────────────────────── */
  // Moins de traits sur un petit écran : le globe y est plus petit et le GPU plus faible.
  var small = window.innerWidth < 700;
  var RINGS = small ? 80 : 120, PER = small ? 150 : 230;
  var data = [];
  var CORNERS = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]];
  function rand(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  var id = 0;
  for (var r = 1; r < RINGS; r++) {
    var lat = Math.PI / 2 - (r / RINGS) * Math.PI;
    var n = Math.max(8, Math.round(PER * Math.cos(lat)));
    var slot = (Math.PI * 2) / n;
    var shift = (r % 2) * slot / 2;
    for (var k = 0; k < n; k++) {
      var lon = k * slot + shift;
      var seed = rand(++id);
      for (var c = 0; c < 6; c++) data.push(lat, lon, slot * 0.3, CORNERS[c][0], CORNERS[c][1], seed);
    }
  }
  var verts = data.length / 6;

  var VS = [
    'attribute vec3 a_ll;', // lat, lon, demi-longueur du trait (rad)
    'attribute vec3 a_cs;', // coin le long, coin en travers, graine
    'uniform float u_spin, u_tilt, u_aspect, u_f, u_dist, u_drop, u_px, u_width;',
    'varying vec2 v_uv; varying float v_face; varying float v_lat; varying float v_seed;',
    'vec3 sph(float la, float lo) { return vec3(cos(la) * sin(lo), sin(la), cos(la) * cos(lo)); }',
    'vec3 place(float la, float lo) {',
    '  vec3 p = sph(la, lo + u_spin);',
    '  float ct = cos(u_tilt), st = sin(u_tilt);',
    '  return vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);',
    '}',
    'void main() {',
    '  vec3 p = place(a_ll.x, a_ll.y);',
    '  vec3 q = place(a_ll.x, a_ll.y + a_ll.z);',
    '  vec3 v = p + vec3(0.0, -u_drop, -u_dist);',
    '  vec3 vq = q + vec3(0.0, -u_drop, -u_dist);',
    '  v_face = dot(p, normalize(-v));',
    // Le trait est tracé à l'écran : vu de profil près du limbe, il devient un
    // point au lieu de disparaître.
    '  vec2 sp = vec2(v.x * u_f, v.y * u_f) / -v.z;',
    '  vec2 sq = vec2(vq.x * u_f, vq.y * u_f) / -vq.z;',
    '  vec2 d = sq - sp; float len = length(d);',
    '  vec2 dir = len > 1e-6 ? d / len : vec2(1.0, 0.0);',
    '  float depth = u_dist / -v.z;',
    '  len = max(len, u_px * 1.4 * depth);',
    '  vec2 s = sp + dir * len * a_cs.x + vec2(-dir.y, dir.x) * u_width * u_px * depth * a_cs.y;',
    '  v_uv = a_cs.xy; v_lat = a_ll.x; v_seed = a_cs.z;',
    '  gl_Position = vec4(s.x / u_aspect, s.y, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS = [
    'precision mediump float;',
    'uniform float u_time, u_gain, u_soft, u_flare;',
    'varying vec2 v_uv; varying float v_face; varying float v_lat; varying float v_seed;',
    'void main() {',
    '  float across = exp(-v_uv.y * v_uv.y * u_soft);',
    '  float along = 1.0 - smoothstep(0.55, 1.0, abs(v_uv.x));',
    '  float front = smoothstep(-0.12, 0.04, v_face);',
    '  float rim = pow(1.0 - clamp(v_face, 0.0, 1.0), 3.0);',
    '  float level = mix(0.05, 0.42 + 0.9 * rim, front);',
    '  float phase = u_time * 6.2831853 / 9.0;',
    '  float wave = pow(0.5 + 0.5 * sin(v_lat * 7.0 + phase), 10.0) * 0.55 * front;',
    '  float spark = step(0.94, fract(v_seed * 7.13)) * pow(max(0.0, sin(phase + v_seed * 40.0)), 30.0) * 1.8 * front;',
    '  float e = (level + wave + spark) * (1.0 + u_flare * 0.6);',
    '  vec3 mint = vec3(0.49, 0.95, 0.69);',
    '  vec3 col = mix(mint, vec3(0.86, 1.0, 0.93), clamp(spark + wave * 0.6, 0.0, 1.0));',
    '  float a = across * along * e * u_gain;',
    '  gl_FragColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  /* Le halo : une lueur autour du limbe et un voile à l'intérieur. */
  var HVS = 'attribute vec2 a_p; varying vec2 v_p; void main() { v_p = a_p; gl_Position = vec4(a_p, 0.0, 1.0); }';
  var HFS = [
    'precision mediump float;',
    'uniform float u_aspect, u_cy, u_a, u_b, u_flare;',
    'varying vec2 v_p;',
    'void main() {',
    '  vec2 q = vec2(v_p.x * u_aspect / u_a, (v_p.y - u_cy) / u_b);',
    '  float d = length(q) - 1.0;',
    '  float halo = exp(-d * d / (d > 0.0 ? 0.0011 : 0.0004)) * 0.42 + exp(-d * d / 0.000025) * 0.55 + exp(-max(d, 0.0) * 18.0) * 0.16 * step(0.0, d);',
    '  float veil = smoothstep(0.0, -0.25, d) * 0.10;',
    '  float top = smoothstep(-1.0, 0.6, v_p.y);',
    '  float a = (halo + veil) * top * (1.0 + u_flare * 0.5);',
    '  vec3 col = mix(vec3(0.0, 0.55, 0.38), vec3(0.49, 0.95, 0.69), clamp(halo * 1.6, 0.0, 1.0));',
    '  gl_FragColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  }
  function program(vs, fs) {
    var a = shader(gl.VERTEX_SHADER, vs), b = shader(gl.FRAGMENT_SHADER, fs);
    if (!a || !b) return null;
    var p = gl.createProgram();
    gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  }
  var prog = program(VS, FS), halo = program(HVS, HFS);
  if (!prog || !halo) return;

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  data = null;
  var quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

  function loc(p, names) { var o = {}; names.forEach(function (nm) { o[nm] = gl.getUniformLocation(p, nm); }); return o; }
  var U = loc(prog, ['u_spin', 'u_tilt', 'u_aspect', 'u_f', 'u_dist', 'u_drop', 'u_px', 'u_width', 'u_time', 'u_gain', 'u_soft', 'u_flare']);
  var H = loc(halo, ['u_aspect', 'u_cy', 'u_a', 'u_b', 'u_flare']);
  var aLL = gl.getAttribLocation(prog, 'a_ll'), aCS = gl.getAttribLocation(prog, 'a_cs'), aP = gl.getAttribLocation(halo, 'a_p');

  /* ── Cadrage : le haut du globe à ~38 % du cadre, plus large que lui ───── */
  var DIST = 3.4, TILT = 0.78, R_CLIP = 2.4, TOP = 0.3;
  var F = R_CLIP * Math.sqrt(DIST * DIST - 1);
  var DROP = 0; // calculé pour que le limbe haut tombe à TOP
  var OUT = { cy: TOP - R_CLIP, a: R_CLIP, b: R_CLIP };

  var w = 0, h = 0, aspect = 1;
  function size() {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    var cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return;
    w = Math.round(cw * dpr); h = Math.round(ch * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    aspect = cw / ch;
    // Le centre projeté du globe est à -DROP*F/DIST ; son rayon apparent ≈ F/√(DIST²-1).
    DROP = (R_CLIP - TOP) * DIST / F;
    // Vu hors de l'axe, le globe se projette en ellipse : son contour exact
    // (cône tangent de demi-angle β, incliné de α) cale le halo sur le limbe.
    var al = Math.atan(DROP / DIST), be = Math.asin(1 / Math.sqrt(DIST * DIST + DROP * DROP));
    var top = F * Math.tan(be - al), bot = -F * Math.tan(al + be);
    OUT.cy = (top + bot) / 2;
    OUT.b = (top - bot) / 2;
    OUT.a = F * Math.sin(be) / Math.sqrt(Math.cos(al) * Math.cos(al) - Math.sin(be) * Math.sin(be));
  }

  /* ── Mouvement ─────────────────────────────────────────────────────────── */
  var spinTarget = 0, spin = 0, flare = 0, mouse = 0, mouseTarget = 0;
  function readDome() {
    var x = parseFloat(visual.style.getPropertyValue('--dome-x')) || 0;
    spinTarget = x * 0.9;
    if (visual.classList.contains('is-flare')) flare = 1;
  }
  new MutationObserver(readDome).observe(visual, { attributes: true, attributeFilter: ['style', 'class'] });
  if (!reduce) window.addEventListener('pointermove', function (e) { mouseTarget = (e.clientX / window.innerWidth - 0.5) * 0.35; }, { passive: true });

  function frame(t) {
    var time = t / 1000;
    spin += (spinTarget - spin) * 0.045;
    mouse += (mouseTarget - mouse) * 0.04;
    flare *= 0.93;
    var scroll = Math.min(1, window.scrollY / Math.max(1, window.innerHeight));
    var turn = (reduce ? 0.6 : time * 0.045) + spin + mouse + scroll * 0.5;

    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    gl.useProgram(halo);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(aP);
    gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(H.u_aspect, aspect);
    gl.uniform1f(H.u_cy, OUT.cy);
    gl.uniform1f(H.u_a, OUT.a);
    gl.uniform1f(H.u_b, OUT.b);
    gl.uniform1f(H.u_flare, flare);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(aP);

    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(aLL); gl.enableVertexAttribArray(aCS);
    gl.vertexAttribPointer(aLL, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(aCS, 3, gl.FLOAT, false, 24, 12);
    gl.uniform1f(U.u_spin, turn);
    gl.uniform1f(U.u_tilt, TILT - scroll * 0.12);
    gl.uniform1f(U.u_aspect, aspect);
    gl.uniform1f(U.u_f, F);
    gl.uniform1f(U.u_dist, DIST);
    gl.uniform1f(U.u_drop, DROP);
    gl.uniform1f(U.u_time, reduce ? 2 : time);
    gl.uniform1f(U.u_flare, flare);
    // Deux passes : une lueur large et douce, puis le trait net (largeurs en px CSS).
    gl.uniform1f(U.u_px, 2 / Math.max(1, canvas.clientHeight));
    gl.uniform1f(U.u_width, 4.5);
    gl.uniform1f(U.u_soft, 2.2);
    gl.uniform1f(U.u_gain, 0.14);
    gl.drawArrays(gl.TRIANGLES, 0, verts);
    gl.uniform1f(U.u_width, 1.25);
    gl.uniform1f(U.u_soft, 2.6);
    gl.uniform1f(U.u_gain, 0.95);
    gl.drawArrays(gl.TRIANGLES, 0, verts);
    gl.disableVertexAttribArray(aLL); gl.disableVertexAttribArray(aCS);
  }

  var raf = 0, visible = true;
  function loop(t) { raf = 0; frame(t); if (!reduce && visible && !document.hidden) raf = requestAnimationFrame(loop); }
  function wake() { if (!raf && !reduce && visible && !document.hidden) raf = requestAnimationFrame(loop); }

  dome.insertAdjacentElement('afterend', canvas);
  size();
  readDome();
  frame(performance.now());
  visual.classList.add('has-globe');

  if (window.ResizeObserver) new ResizeObserver(function () { size(); if (reduce || !raf) frame(performance.now()); }).observe(canvas);
  if (window.IntersectionObserver) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; wake(); }).observe(canvas);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); visual.classList.remove('has-globe'); cancelAnimationFrame(raf); raf = 0; reduce = true; });
  if (reduce) window.addEventListener('scroll', function () { frame(performance.now()); }, { passive: true });
  wake();
})();
