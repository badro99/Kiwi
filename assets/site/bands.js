/* Les bandes riad (la journée, les cinq essais, les clients) : derrière chacune,
 * une lumière vivante dans la langue du globe, mais plus basse et plus calme
 * que lui, pour que le texte reste devant.
 *
 * - La journée : une aurore, trois rubans menthe dont le bord bas est net et
 *   dont les rayons montent et s'éteignent.
 * - Les cinq essais : un sol de points en perspective qui avance vers nous, une
 *   ligne d'horizon et une onde qui part du centre sur l'horloge de 9 s.
 * - Les clients (et toute autre bande) : des courbes de niveau qui dérivent,
 *   éclairées par une lueur qui passe lentement.
 *
 * Une toile par bande, à la taille de l'écran, collée en haut de la bande
 * pendant qu'on la traverse : le coût ne dépend pas de la hauteur de la bande.
 * Rien n'est calculé hors de l'écran ou onglet caché. Ces lumières sont lentes :
 * 30 images par seconde, et la cadence de l'écran pendant qu'on défile sur un
 * ordinateur. En mouvement réduit, une seule image fixe. Sans WebGL, le dégradé
 * CSS de la bande reste seul.
 */
(function () {
  'use strict';
  if (!window.WebGLRenderingContext) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var FS = [
    '#extension GL_OES_standard_derivatives : enable',
    'precision highp float;',
    'uniform vec2 u_res; uniform float u_time, u_kind, u_scroll, u_beams;',
    'float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);',
    '}',
    'float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }',
    'const vec3 MINT = vec3(0.49, 0.95, 0.69);',
    'const vec3 ATLAS = vec3(0.04, 0.43, 0.31);',
    // Une trame de points fixe, très basse : la texture commune aux trois bandes.
    'float grid(vec2 px) { vec2 g = mod(px, 22.0) - 11.0; return smoothstep(1.3, 0.5, length(g)); }',
    'vec3 aurora(vec2 uv, float asp, float t) {',
    '  vec3 col = vec3(0.0);',
    '  float x = uv.x * asp;',
    // Les rideaux pendent en haut et à droite, derrière l'appareil, loin du texte.
    '  float side = smoothstep(0.28, 0.62, uv.x) * smoothstep(1.02, 0.8, uv.x);',
    '  for (int i = 0; i < 3; i++) {',
    '    float fi = float(i);',
    '    float c = 0.84 - fi * 0.075 + 0.05 * sin(x * 1.4 + t * 0.11 + fi * 2.1) + 0.06 * (fbm(vec2(x * 0.8 + t * 0.05, fi * 3.7)) - 0.5);',
    '    float d = uv.y - c;',
    '    float edge = d > 0.0 ? exp(-d / (0.09 + 0.04 * fi)) : exp(-d * d / 0.00025);',
    '    float rays = 0.25 + 1.1 * pow(fbm(vec2(x * 11.0 + t * 0.15 + fi * 11.0, uv.y * 0.5 + fi)), 2.0);',
    '    float k = edge * rays * side * (0.95 - fi * 0.22);',
    '    col += mix(MINT, ATLAS, clamp(d * 6.0, 0.0, 1.0)) * k;',
    '  }',
    // Le reflet bas de l'aurore, très doux.
    '  col += ATLAS * 0.22 * exp(-uv.y / 0.25) * side;',
    '  return col;',
    '}',
    'vec3 floorDots(vec2 uv, float asp, float t) {',
    '  float hz = 0.24;',
    '  float below = hz - uv.y;',
    '  vec3 col = MINT * (exp(-abs(below) / 0.003) * 0.28 + (below < 0.0 ? exp(below / 0.18) * 0.1 : 0.0));',
    // Des faisceaux fins montent de l'horizon et s'éteignent, décalés dans le temps.
    '  for (int i = 0; i < 5; i++) {',
    '    float fi = float(i);',
    '    float cyc = t / 7.0 + fi * 0.37;',
    '    float id = floor(cyc), ph = fract(cyc);',
    '    float bx = 0.08 + 0.84 * h21(vec2(id, fi * 7.1));',
    '    float dx = (uv.x - bx) * asp;',
    '    float top = hz + 0.5 * smoothstep(0.0, 0.35, ph);',
    '    float on = smoothstep(hz - 0.005, hz + 0.02, uv.y) * smoothstep(top, top - 0.25, uv.y) * sin(3.1415927 * ph);',
    '    col += MINT * on * u_beams * (exp(-dx * dx / 0.0000035) * 0.42 + exp(-abs(dx) / 0.012) * 0.06);',
    '  }',
    '  if (below <= 0.002) return col;',
    '  float z = 0.22 / below;',
    '  float go = t * 0.6 + u_scroll * 6.0;',
    '  vec2 g = vec2((uv.x - 0.5) * asp * z, z);',
    '  vec2 w = g * 9.0 + vec2(0.0, go);',
    '  vec2 fw = max(fwidth(w), vec2(1e-4));',
    '  vec2 pd = (fract(w) - 0.5) / fw;',
    // Un point rond à l'écran, de 0,6 à 2,2 px de rayon selon la distance.
    '  float rpx = clamp(0.045 / max(fw.x, fw.y), 0.6, 2.2);',
    '  float dotm = smoothstep(rpx + 0.8, rpx - 0.3, length(pd)) * exp(-z * 0.16) * (1.0 - smoothstep(0.18, 0.4, max(fw.x, fw.y)));',
    '  float ph = mod(t, 9.0) / 9.0;',
    '  float r = length(g - vec2(0.0, 2.2));',
    '  float ring = exp(-pow((r - ph * 5.0) / 0.12, 2.0)) * (1.0 - ph);',
    '  col += mix(ATLAS, MINT, 0.5 + ring) * dotm * (0.8 + ring * 2.4);',
    '  col += MINT * ring * 0.06 * exp(-z * 0.15);',
    '  return col * smoothstep(0.0, 0.08, uv.y + 0.02);',
    '}',
    'vec3 contours(vec2 uv, float asp, float t) {',
    '  vec2 p = vec2(uv.x * asp, uv.y) * 1.1;',
    '  float f = fbm(p + vec2(t * 0.015, -t * 0.01)) + 0.35 * fbm(p * 0.5 - t * 0.008);',
    '  float v = f * 10.0;',
    '  float l = abs(fract(v) - 0.5) / max(fwidth(v), 1e-4);',
    '  float line = 1.0 - smoothstep(0.3, 1.2, l);',
    '  vec2 lp = vec2(0.5 + 0.42 * sin(t * 0.07), 0.5 + 0.25 * sin(t * 0.05 + 1.3));',
    '  float lamp = exp(-length((uv - lp) * vec2(asp, 1.0)) / 0.3);',
    '  return mix(ATLAS, MINT, lamp) * line * (0.1 + 0.5 * lamp) + ATLAS * lamp * 0.12;',
    '}',
    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / u_res;',
    '  float asp = u_res.x / u_res.y;',
    '  float t = u_time;',
    '  vec3 col = u_kind < 0.5 ? aurora(uv, asp, t) : (u_kind < 1.5 ? floorDots(uv, asp, t) : contours(uv, asp, t));',
    '  float vig = smoothstep(1.25, 0.2, length((uv - 0.5) * vec2(1.0, 1.3)));',
    '  col += MINT * grid(gl_FragCoord.xy) * 0.035 * vig;',
    '  col *= vig;',
    '  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);',
    '  gl_FragColor = vec4(col, a);',
    '}'
  ].join('\n');
  var VS = 'attribute vec2 a_p; void main() { gl_Position = vec4(a_p, 0.0, 1.0); }';

  function band(host, kind) {
    var wrap = document.createElement('div');
    wrap.className = 'band-fx';
    wrap.setAttribute('aria-hidden', 'true');
    var canvas = document.createElement('canvas');
    wrap.appendChild(canvas);
    var gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl || !gl.getExtension('OES_standard_derivatives')) return;

    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; }
    var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;
    var p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    gl.useProgram(p);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var ap = gl.getAttribLocation(p, 'a_p');
    gl.enableVertexAttribArray(ap);
    gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
    var U = {};
    ['u_res', 'u_time', 'u_kind', 'u_scroll', 'u_beams'].forEach(function (n) { U[n] = gl.getUniformLocation(p, n); });
    gl.uniform1f(U.u_kind, kind);
    // Immobiles, les faisceaux barreraient le texte : on ne les garde qu'en mouvement.
    // Au téléphone, le texte des essais occupe toute la largeur : les faisceaux
    // le traversaient en plein, ils passent à un tiers de leur éclat.
    gl.uniform1f(U.u_beams, reduce ? 0 : (window.innerWidth < 700 ? 0.35 : 1));

    host.insertBefore(wrap, host.firstChild);
    host.classList.add('has-band-fx');

    var dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    var start = performance.now(), raf = 0, timer = 0, waited = false, visible = false, last = -99;
    var phone = window.innerWidth < 700, moved = 0, stale = true;
    function size() {
      var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(U.u_res, w, h);
    }
    /* La page n'est mesurée que si elle a bougé. */
    function draw(now) {
      if (stale) {
        stale = false;
        size();
        var r = host.getBoundingClientRect();
        gl.uniform1f(U.u_scroll, Math.max(-1, Math.min(1, -r.top / Math.max(1, r.height))));
      }
      gl.uniform1f(U.u_time, reduce ? 20 : (now - start) / 1000);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    /* 26 ms de pause, puis la première image qui vient : la 33e milliseconde sur un
     * écran à 60, 90 ou 120 Hz. Une image demandée puis sautée coûterait quand même
     * un passage sur la page. */
    function rested() { timer = 0; waited = true; if (!raf) raf = requestAnimationFrame(loop); }
    function loop(t) {
      raf = 0;
      var slow = phone || t - moved > 400, drawn = waited || t - last >= (slow ? 32 : 15);
      if (drawn) { last = t; waited = false; draw(t); }
      if (reduce || !visible || document.hidden) return;
      if (drawn && slow) timer = setTimeout(rested, 26); else raf = requestAnimationFrame(loop);
    }
    function wake() { if (!raf && !timer && visible && !document.hidden) raf = requestAnimationFrame(loop); }
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; stale = true; if (visible) wake(); }, { rootMargin: '120px 0px' }).observe(wrap);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('scroll', function () { stale = true; moved = performance.now(); }, { passive: true });
    window.addEventListener('resize', function () { stale = true; phone = window.innerWidth < 700; last = -99; if (reduce) wake(); }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(function () { stale = true; if (reduce) { last = -99; wake(); } }).observe(canvas);
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); cancelAnimationFrame(raf); clearTimeout(timer); raf = timer = 0; visible = false; wrap.remove(); host.classList.remove('has-band-fx'); });
  }

  var stage = document.querySelector('.statement-stage');
  if (stage) band(stage, 0);
  document.querySelectorAll('.section--band').forEach(function (s) { band(s, s.id === 'stats' ? 1 : 2); });
})();
