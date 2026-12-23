/* Kiwi · Astra
 * An Atlantic view. The camera stays put, the globe turns underneath it.
 * All light is evaluated at the limb, on a point or along a flight path.
 * The opening: light strikes the top of the limb, runs down both shoulders,
 * then the map lights up behind it and the first flights leave.
 */
(function () {
  'use strict';
  if (navigator.connection?.saveData) return;

  var visual = document.querySelector('.hero-visual');
  var dome = visual && visual.querySelector('img.hero-dome');
  if (!dome || !window.WebGLRenderingContext) return;

  var canvas = document.createElement('canvas');
  canvas.className = 'hero-dome hero-globe';
  canvas.setAttribute('aria-hidden', 'true');
  var gl = canvas.getContext('webgl', {
    alpha: true, premultipliedAlpha: true, antialias: false,
    depth: false, stencil: false, powerPreference: 'low-power'
  });
  if (!gl) return;

  // Original off-axis projection. The silhouette is an ellipse, even though
  // the planet is a sphere. Use its exact axes for the subpixel edge.
  var DIST = 3.4, R_CLIP = 2.4, TOP = 0.3;
  var F = R_CLIP * Math.sqrt(DIST * DIST - 1);
  var DROP = (R_CLIP - TOP) * DIST / F;
  var AL = Math.atan(DROP / DIST);
  var BE = Math.asin(1 / Math.sqrt(DIST * DIST + DROP * DROP));
  var E_TOP = F * Math.tan(BE - AL), E_BOT = -F * Math.tan(AL + BE);
  var CY = (E_TOP + E_BOT) / 2, B = (E_TOP - E_BOT) / 2;
  var DEG = Math.PI / 180, TAU = 2 * Math.PI, CLOCK = 9;

  var precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  var fp = precision && precision.precision ? 'highp' : 'mediump';
  var fragment = 'precision ' + fp + ' float;\n';
  var palette = `
    const vec3 ink   = vec3(10., 15., 13.) / 255.;
    const vec3 riad  = vec3(5., 59., 44.) / 255.;
    const vec3 atlas = vec3(11., 110., 79.) / 255.;
    const vec3 mint  = vec3(125., 242., 176.) / 255.;
    const vec3 paper = vec3(247., 245., 240.) / 255.;
    float bell(float x) { return exp2(-x*x); }
  `;

  // Signed distance to the limb in units of a 680px-tall reference canvas.
  // Three very different scattering lengths keep the white edge in focus.
  var skyVS = `
    attribute vec2 corner;
    uniform ${fp} vec4 ellipse;
    varying ${fp} vec2 q;
    void main() {
      q = (corner - vec2(0., ellipse.y)) * ellipse.xz;
      gl_Position = vec4(corner, 0., 1.);
    }`;
  var skyFS = fragment + palette + `
    varying ${fp} vec2 q;
    uniform ${fp} vec4 ellipse;
    uniform vec3 light;
    uniform float pixel, intro;
    void main() {
      float d = (length(q)-1.) * ellipse.w;
      float h = abs(d);
      float x = q.x;
      float left = bell((x + .42 - .065*light.x) * 3.2);
      float right = bell((x - .57 - .05*light.y) * 4.5);
      float crest = bell((x + .39 - .07*light.x) * 11.);
      float lit = (.32 + .44*left + .43*right + .17*crest
                  + .32*bell(x*1.65)) * (.96 + .04*light.y + .28*light.z);
      float inside = 1. - smoothstep(-.65*pixel, .65*pixel, d);
      // Opening: how far the light has run from the top, and its bright front.
      float run = intro*.62 - .04 - acos(clamp(normalize(q).y, -1., 1.)) / 3.1415927;
      float on = max(clamp(run*10., 0., 1.), smoothstep(.8, 1., intro));
      float front = bell((run-.01) * 48.) * (1.-intro) * 2.6;
      lit *= on;

      float edge = bell(h / (1.04 + .28*pixel));
      float tight = exp2(-h*.33);
      float soft = exp2(-h*.069);
      float haze = exp2(-h*.022);
      float high = (haze*.18 + soft*.29) * (1.-smoothstep(80., 180., h));
      vec3 air = atlas * high + mint * (haze*.082 + soft*.13 + tight*.53);
      air += mint * (.14*left + .106*right) * bell(h*.022);
      vec3 sea = ink*.49 + riad*(.102 + .50*haze);
      sea += (atlas * (soft*.52 + tight*.35) + mint*tight*.21) * lit;
      air *= 1. - smoothstep(128., 198., h);
      vec3 rgb = mix(air * lit, sea * smoothstep(0., .6, intro), inside);
      float line = edge * min(1., lit*1.24);
      rgb = mix(rgb, mix(mint, paper, min(.94, lit*.92)), line);
      rgb += mint * (.115*bell((d+3.4)*1.25) + .17*tight*crest) * lit;
      rgb += (paper*edge + mint*(tight*.62 + soft*.26 + haze*.10) * (1.-smoothstep(128., 198., h))) * front;
      // Static, sub-quantisation dither in the penumbra.
      float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
      rgb += (grain - .5) * .0045 * min(1., 24.*rgb.g);
      float alpha = max(inside * smoothstep(0., .6, intro), max(rgb.r, rgb.g));
      gl_FragColor = vec4(clamp(rgb, 0., 1.), min(alpha, 1.));
    }`;

  var view = `
    uniform mat3 rotation;
    uniform vec3 camera; // distance, drop, focal length
    uniform vec3 scale;  // inverse aspect, clip units / CSS pixel, pixel ratio
    uniform vec3 light;  // 9s quadrature, flare
    vec2 project(vec3 p) {
      return (p.xy - vec2(0., camera.y)) * (camera.z / (camera.x-p.z));
    }
    vec4 clip(vec2 s) { return vec4(s.x * scale.x, s.y, 0., 1.); }
    float sight(vec3 p) {
      return dot(p.yz, camera.yx) - 1.;
    }
    // A raised path can remain visible past the surface tangent.
    float clearance(vec3 p) {
      return sight(p) + sqrt(max(0., dot(p,p)-1.) * (dot(camera.xy,camera.xy)-1.));
    }`;

  // Equal spacing along each parallel. Fade the last rows approaching
  // tangency so that perspective compression never turns them into a stripe.
  var dotVS = view + palette + `
    attribute vec3 place;
    attribute vec3 data; // land weight, local variation, wave phase
    uniform float intro;
    varying lowp vec3 tint;
    void main() {
      vec3 p = rotation * place;
      float f = sight(p);
      vec2 s = project(p);
      gl_Position = clip(s);
      gl_PointSize = 1.;
      tint = vec3(0.);
      if (f < .035 || s.y < -1.02) {
        gl_Position = vec4(2.,2.,0.,1.);
        return;
      }
      float land = min(1., data.x);
      float shore = max(0., data.x-1.);
      float fade = smoothstep(.055,.81,f) * (1. - smoothstep(1.25,2.85,f)*.64);
      float wave = max(0., dot(light.xy, vec2(cos(data.z),sin(data.z))));
      wave *= wave; wave *= wave; wave *= wave;
      float grain = data.y*.38 + .72;
      float power = (.245 + land*.437 + shore*.245) * grain;
      power *= fade * (.87 + .26*wave + .44*light.z);
      // The map lights up from the crown down, behind the light on the limb.
      float run = intro*.9 - .25 - acos(clamp(dot(p, vec3(0.,.8619,-.5070)), -1., 1.)) / 3.1415927;
      power *= max(clamp(run*10., 0., 1.), smoothstep(.85, 1., intro)) + bell(run*40.) * (1.-intro) * 2.;
      tint = mix(atlas, mint, .51 + .30*land + .19*shore) * power;
      float diameter = (1.7 + .197*land + .26*shore + .24*data.y) * (1.+.14*f);
      gl_PointSize = max(1.75, scale.z * diameter);
    }`;
  var dotFS = fragment + `
    varying lowp vec3 tint;
    void main() {
      vec2 d = gl_PointCoord * 2. - 1.;
      float a = 1. - smoothstep(.055, 1., dot(d,d));
      gl_FragColor = vec4(tint*a, tint.g*a);
    }`;

  // Offset each side of the strip *after* projection. Lines stay hairline
  // thin all the way round the sphere. The same geometry draws the chart.
  var lineVS = view + `
    attribute vec3 place, adjacent;
    attribute vec2 along;
    uniform float width;
    varying mediump vec3 path;
    void main() {
      vec3 p = rotation * place;
      vec2 a = project(p);
      vec2 tangent = project(rotation * adjacent) - a;
      vec2 normal = vec2(-tangent.y,tangent.x) * inversesqrt(max(1.e-12,dot(tangent,tangent)));
      float v = along.y * width;
      gl_Position = clip(a + normal * v * scale.y);
      path = vec3(along.x, v, clearance(p));
    }`;
  var lineFS = fragment + palette + `
    varying mediump vec3 path;
    uniform vec4 stroke; // head, strength, tail length, antialias radius
    void main() {
      float r = abs(path.y);
      float visible = smoothstep(.0,.24,path.z);
      if (stroke.x < -1.) {
        float a = .105 * bell(r*1.56) * smoothstep(.18,1.,path.z) * stroke.y;
        gl_FragColor = vec4(atlas*a, a);
        return;
      }
      float k = stroke.x - path.x;
      float tail = exp2(-max(0.,k) / stroke.z) * smoothstep(-.012, .008, k);
      float tip = bell(k*56.);
      float thread = .135 + .15*bell((path.x-.5)*2.7);
      float hot = (tail*.82 + tip*.44) * smoothstep(0., .045, stroke.x);
      float fine = bell(r / stroke.w);
      vec3 beam = mix(mint, paper, .75*min(1., hot));
      vec3 rgb = beam * fine * (thread + hot) + mint * bell(r*.42) * (.034 + .16*hot);
      rgb *= stroke.y * visible;
      gl_FragColor = vec4(rgb,rgb.g);
    }`;

  // A fixed luminous pin, a travelling glint or an expanding acknowledgement.
  var pinVS = view + `
    attribute vec3 place;
    attribute vec3 signal; // intensity, arrival progress, radius
    varying mediump vec3 pulse;
    void main() {
      vec3 p = rotation * place;
      gl_Position = clip(project(p));
      gl_PointSize = 2. * signal.z * scale.z;
      pulse = vec3(signal.x * smoothstep(.0,.28,clearance(p)),signal.yz);
    }`;
  var pinFS = fragment + palette + `
    varying mediump vec3 pulse;
    void main() {
      float d = length(gl_PointCoord*2. - 1.);
      float r = d * pulse.z;
      float t = pulse.y;
      float ring = bell((r - (3.+t*13.)) * 1.37) * max(0.,1.-t);
      float spark = bell(r*.603);
      float glow = .41*bell(r*.238) + .16*bell(r*.10) + .36*ring;
      vec3 rgb = (paper*spark + mint*glow) * pulse.x * (1.-smoothstep(.72,1.,d));
      gl_FragColor = vec4(rgb, max(rgb.r,rgb.g));
    }`;

  function compile(type, source) {
    var shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  }

  function program(vertex, frag, attributes, uniforms) {
    var vs = compile(gl.VERTEX_SHADER, vertex), fs = compile(gl.FRAGMENT_SHADER, frag);
    var id = gl.createProgram();
    if (!vs || !fs || !id) return null;
    gl.attachShader(id, vs);
    gl.attachShader(id, fs);
    gl.linkProgram(id);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) return null;
    var u = {}, layout = [], stride = 0;
    attributes.forEach(function (item) {
      layout.push({ index: gl.getAttribLocation(id, item[0]), count: item[1], offset: stride });
      stride += item[1] * 4;
    });
    uniforms.split(' ').forEach(function (name) { u[name] = gl.getUniformLocation(id, name); });
    return { id: id, u: u, layout: layout, stride: stride };
  }
  var scene = 'rotation camera scale';
  var sky = program(skyVS, skyFS, [['corner',2]], 'ellipse light pixel intro');
  var dots = program(dotVS, dotFS, [['place',3],['data',3]], scene + ' light intro');
  var lines = program(lineVS, lineFS, [['place',3],['adjacent',3],['along',2]], scene + ' width stroke');
  var pins = program(pinVS, pinFS, [['place',3],['signal',3]], scene);
  if (!sky || !dots || !lines || !pins) return;

  function buffer(values) {
    var id = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, id);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
    return id;
  }
  var quad = buffer([-1,-1, 1,-1, -1,1, 1,1]);

  function unit(lat, lon) {
    lat *= DEG;
    lon *= DEG;
    var c = Math.cos(lat);
    return [c*Math.sin(lon), Math.sin(lat), c*Math.cos(lon)];
  }

  // Hand-drawn coastline mask of the Atlantic basin, in lon/lat degrees.
  // Intersections with each latitude give alternating land and sea spans.
  // Islands and lakes use the same even-odd rule. No bitmap or texture upload.
  var coasts = [
    // Eurasia, the western Mediterranean, Africa
    [-9,37, -8,37, -7,37.2, -6.4,36.8, -5.6,36, -4.4,36.7,
     -2.2,36.7, -1.6,37.4, -.7,37.6, .2,38.8, -.3,39.4, .9,40.8, 2.2,41.4,
     3.2,41.9, 3.1,42.6, 3.3,43.3, 4.1,43.6, 5,43.3, 6,43.1, 7.6,43.8,
     9,44.4, 10.3,43.6, 11.1,42.4, 12.5,41.5, 14,40.7, 15.6,40, 16,38.7,
     15.6,37.9, 16.3,38, 17.2,39, 16.6,39.6, 16.9,40.5, 18.5,39.8,
     18.3,40.5, 16,41.4, 16.2,41.9, 15,42, 13.6,43.6, 12.3,44.6, 12.6,45.6,
     13.6,45.7, 13.9,44.8, 14.5,45.3, 15.3,44, 16.3,43.5, 17.9,42.8,
     19.5,41.8, 19.4,40.5, 20.7,39.1, 21.7,38.3, 21.1,37.8, 22.5,36.4,
     23.1,36.4, 23,37.6, 24.1,37.7, 23,39.1, 22.6,40.5, 24.1,40.2, 25,41,
     26,40.7, 26,39.7, 26.6,38, 28.1,36.6, 30,36.2, 30.7,36.9, 32,36.2,
     33.6,36.1, 35.8,36.9, 35.6,34, 34.6,31.6, 33,31, 31.7,31.6,
     30,31.4, 29,30.8, 25,31.6, 23,32.2, 21,32.8, 20,32, 19.5,30.4,
     18.4,30.3, 15.4,31.3, 13,32.9, 11.6,33, 10.3,33.7, 11.1,35.2,
     10.5,35.9, 11,37, 10.3,36.8, 10,37.3, 8,36.9, 6.6,37.1, 5.1,36.7,
     3.8,36.9, 2,36.6, .2,36.2, -1,35.6, -2.2,35.1, -3,35.3, -4.3,35.2,
     -5.3,35.9, -5.95,35.8, -6.3,35.1, -6.84,34, -7.7,33.5, -8.6,33.2,
     -9.3,32.5, -9.85,31.5, -9.6,30.4, -10.2,29.3, -11.2,28.5, -12.9,27.9,
     -13.6,26.7, -14.6,26.2, -15.1,24.7, -16.3,23.5, -17.1,20.8, -16.2,20.3,
     -16.5,18.3, -16.5,16, -17.5,14.7, -16.8,14.2, -16.8,12.4, -15,11.3,
     -14,10.8, -13.1,9, -12.9,7.5, -11.4,6.9, -9.5,5.1, -7.5,4.4, -4.1,5.3,
     -2,4.8, 1,6.1, 4,6.5, 6,4.3, 9.5,4, 9.4,.4, 13,-8, 13,-28, 75,-28,
     75,85, 41,71, 33,69, 30,71, 23,70, 19,69, 16,68, 13,66, 11,64, 6,62,
     5,60, 5.5,58.6, 7.5,58, 10,59, 11,59, 11.4,58, 12.7,56, 14,55.4,
     16.3,56.6, 16.7,58.6, 18.9,59.3, 17,61, 20,63, 23.5,65.7, 25.2,65.4,
     21.4,62.2, 21.4,60.5, 24,60, 28.7,60.4, 28.2,59.6, 23.6,59.3,
     24.6,57.1, 21.4,57.5, 21,55.2, 18.8,54.4, 14.2,53.9, 10.1,54.4,
     10.6,57.7, 8.5,56.6, 8.7,54, 7.2,53.4, 5.2,53.4, 4.1,52, 3.5,51.4,
     1.7,50.9, 1.5,50, .1,49.5, -1.2,49.3, -1.9,49.7, -1.6,48.6, -3.4,48.8,
     -4.8,48.5, -4.4,47.9, -2.1,47.2, -1.2,46.2, -1.5,43.5, -3.4,43.4,
     -5.9,43.6, -7.8,43.7, -9.3,43, -8.7,41.9, -8.7,40.7, -9.5,38.7,
     -8.8,38.5],
    [-5.7,50.1, -4.3,50.4, -2.5,51.6, -5.3,51.7, -4.1,52.4, -4.6,53.4,
     -3,53.4, -3.5,54.7, -5.1,54.8, -5.6,56, -6.2,57.6, -5.1,58.6,
     -3,58.6, -4.2,57.5, -1.8,57.6, -2.6,56.4, -3,56, -1.6,55.4, -.2,54.1,
     .2,53, 1.7,52.8, 1,51.6, 1.5,51.2, .2,50.8, -2.3,50.6, -3.7,50.2],
    [-10.5,51.6, -9,51.4, -6.4,52.2, -6.1,53.6, -5.5,54.5, -6,55.2,
     -8,55.3, -8.2,54.6, -10,54.2, -9.4,53.3, -9,52.7, -10.3,52.2],
    [-24.5,65.6, -22.5,64.1, -18.5,63.4, -14.4,64.3, -13.6,65.7,
     -16,66.4, -20.5,65.8, -23.4,66.4],
    [8.6,41.9, 9.5,41.4, 9.4,43.1, 8.6,42.5],
    [8.5,41, 9.5,41.2, 9.7,39.3, 8.5,38.9, 8.2,40],
    [12.4,38, 13.4,38.2, 15.6,38.3, 15,36.7, 14.1,37],
    [2.4,39.6, 3.4,39.9, 3,39.3], [23.5,35.6, 26.3,35.3, 25,35, 23.3,35.2],
    [-17.2,33, -16.4,32.7, -17,32.6], [-16.95,28.4, -16.1,28.6, -16.7,28],
    [-15.9,28.1, -15.3,28.1, -15.5,27.7], [-14.4,28, -13.5,29.3, -14,28.1],
    // North America, Gulf of Mexico and Caribbean
    [-152,78, -88,77, -78,72, -65,70, -62,66.5, -66,65, -65,62,
     -71,63, -78,66, -80,64, -77,62, -75,62.2, -72,61, -69.5,60.3, -67,58,
     -64.8,60.3, -61.5,57, -59,55, -55.6,53.3, -56.2,51.5, -59,51.4,
     -61,50.2, -64,50.3, -66,50, -69.6,48.2, -68,48.6, -65,49.3, -64.2,48.5,
     -65.2,48, -64.5,47, -63.8,46, -61.7,46.2, -60.6,47, -59.8,46,
     -61,45.5, -63.6,44.6, -66.1,43.5, -65.9,44.6, -64.7,45.6, -67,45,
     -68.8,44.3, -70.1,43.8, -70.8,42.8, -70.3,41.7, -71.6,41.4,
     -73.9,40.7, -74.2,39.6, -74.9,38.9, -75.5,39.6, -75.1,38,
     -76,37.1, -76.3,39.1, -76.9,38, -76,36.9, -75.5,35.4, -77.8,34.2,
     -79,33.2, -80.8,32.1, -81.4,30.7, -80.1,26.7, -80.4,25.2, -81.2,25.2,
     -82.8,27.9, -82.6,28.9, -84,30.1, -85.4,29.7, -86.2,30.4, -88.6,30.4,
     -89.6,30, -89.1,29, -90.5,29.2, -93.8,29.8, -96.6,28.5, -97.5,27,
     -97.6,24, -97,21.3, -96.3,19.5, -94.4,18.2, -91,18.7, -90.3,21,
     -86.8,21.6, -88,18.5, -88.6,16, -86,15.9, -83,15.1, -83.8,11,
     -82.7,9.7, -81.2,8.8, -79,9.6, -77,8.6, -75,10.5, -71.5,12.5,
     -69.8,11.6, -66,10.5, -62,10.6, -60,8.5, -57,6, -52.5,4, -50,.2,
     -47,-.5, -44,-2.5, -39,-3.3, -35,-5.2, -35,-8, -39,-16, -42,-30,
     -81,-30, -80,2, -78,7, -83,8, -90,14, -100,17, -110,26, -115,27,
     -118,34, -124,41, -124,49, -133,54, -141,60, -155,58],
    [-59.4,47.7, -57.2,49.4, -55.5,51.6, -55.6,49.7, -53.7,49.4,
     -52.6,47.6, -53.6,46.6, -55,47.5, -56,47],
    [-73,79, -58,76, -51,70, -54,68, -51,64, -48,61, -44,59.8, -40,63,
     -37,66, -31,68, -23,70, -19,75, -15,83, -56,85],
    [-95,59, -90,57, -85,55, -81.5,52, -78.3,52, -79,56, -77,59,
     -78,62, -87,66, -91.5,63],
    [-92,46.8, -89,48, -87,49, -85,47.9, -84.5,46.5, -89,46.7],
    [-87.7,41.7, -87.8,43.3, -86,45.8, -85.2,45.7, -86.2,42.3],
    [-84.5,45.8, -82,46.2, -80.1,44.5, -81.6,44.8, -82.3,43, -83.6,44],
    [-83.2,41.8, -81.1,41.5, -78.8,42.9, -80.3,42.8],
    [-79.7,43.3, -76.4,43.5, -76.2,44.1, -78.9,43.8],
    [-84.9,21.8, -82.1,23.2, -79.8,22.9, -77.3,21.8, -74,20.3,
     -77.4,19.8, -78,21, -81.8,22.2, -83.5,22.2],
    [-74.5,18.4, -72.7,19, -73.1,19.9, -70.6,19.9, -68.3,18.6, -71.8,18],
    [-78.4,18.4, -76.4,18.1, -77.2,17.7], [-67.2,18.5, -65.6,18.4, -66.2,17.9]
  ];

  function crossings(lat) {
    var hits = [];
    for (var k = 0; k < coasts.length; k++) {
      var c = coasts[k];
      for (var i = 0, j = c.length-2; i < c.length; j = i, i += 2) {
        var a = c[i+1], b = c[j+1];
        if ((a > lat) !== (b > lat)) hits.push(c[i] + (lat-a) * (c[j]-c[i]) / (b-a));
      }
    }
    return hits.sort(function (a,b) { return a-b; });
  }

  var dotBuffer, dotCount, small;
  function chart(mobile) {
    small = mobile;
    var step = mobile ? .64 : .395;
    var values = [], row = 0, seed = 937;
    for (var lat = -12; lat < 78; lat += step*.89, row++) {
      var hits = crossings(lat), index = 0;
      var dx = step / Math.cos(lat*DEG);
      var start = Math.ceil(-101/dx);
      for (var j = start; j*dx < 96; j++) {
        var lon = (j + (row%2)*.5)*dx - 34;
        while (index < hits.length && hits[index] <= lon) index++;
        var land = index%2;
        if (!land && (row%2 || j%2)) continue;
        var shore = land && Math.min(lon-hits[index-1],hits[index]-lon) < dx;
        seed = (seed * 16807) % 2147483647;
        // A little registration variation breaks up moiré at grazing angles.
        var jitter = land ? .103 : .028;
        var p = unit(lat + jitter*step*((seed%257)/128-1),
                     lon + jitter*dx*((seed%541)/270-1));
        var wave = 7 * (p[0] + .24*p[1] + .36*p[2]);
        values.push(p[0],p[1],p[2],shore ? 2 : land,seed/2147483647,wave);
      }
    }
    if (dotBuffer) gl.deleteBuffer(dotBuffer);
    dotBuffer = buffer(values);
    dotCount = values.length/6;
  }

  // One strip buffer, shared between parallels, meridians and raised great
  // circles. Each sample has a forward neighbour for a stable screen normal.
  var strips = [];
  function strip(sample, count, join) {
    var first = strips.length/8;
    var a = sample(0);
    if (join && first) {
      // Degenerate triangles between chart lines.
      var last = strips.length - 8;
      for (var k = 0; k < 8; k++) strips.push(strips[last+k]);
      var b = sample(1/count);
      strips.push(a[0],a[1],a[2],b[0],b[1],b[2],0,-1);
    }
    for (var i = 0; i <= count; i++) {
      var t = i/count, next = sample((i+1)/count);
      strips.push(a[0],a[1],a[2],next[0],next[1],next[2],t,-1,
                  a[0],a[1],a[2],next[0],next[1],next[2],t,1);
      a = next;
    }
    return { start: first, count: 2*(count+1) };
  }

  var degree;
  for (degree = 0; degree < 75; degree += 10) {
    strip(function (t) { return unit(degree, -135+195*t); }, 140, true);
  }
  for (degree = -120; degree <= 50; degree += 10) {
    strip(function (t) { return unit(-12+90*t, degree); }, 65, true);
  }
  var gridCount = strips.length/8;

  function route(from, to, altitude, offset, duration, power) {
    var angle = Math.acos(from[0]*to[0] + from[1]*to[1] + from[2]*to[2]);
    function sample(t) {
      var r = (1 + altitude*4*t*(1-t)) / Math.sin(angle);
      var a = r*Math.sin((1-t)*angle), b = r*Math.sin(t*angle);
      return [a*from[0]+b*to[0],a*from[1]+b*to[1],a*from[2]+b*to[2]];
    }
    var path = strip(sample, 80, false);
    path.sample = sample;
    path.from = from;
    path.to = to;
    path.time = offset;
    path.duration = duration;
    path.power = power;
    return path;
  }

  var casa = unit(33.57,-7.59), cologne = unit(50.94,6.96);
  var marrakech = unit(31.63,-8.01), lisbon = unit(38.72,-9.14);
  var montreal = unit(45.50,-73.57), newYork = unit(40.71,-74.01);
  var dallas = unit(32.78,-96.8), miami = unit(25.76,-80.19);
  var reykjavik = unit(64.15,-21.94), tunis = unit(36.81,10.18);

  // The Atlantic crossing glides through the narrow gap between the tabs
  // and the dashboard. Keep the two taller flights out on the shoulders.
  var local = route(casa, cologne, .058, 6.29, 3.0, .74);
  var routes = [
    route(marrakech, reykjavik, .148, 1.64, 4.50, .98),
    route(dallas, montreal, .096, 1.46, 3.85, .85),
    route(newYork, casa, .035, 2.67, 6.20, .81),
    local,
    route(lisbon, miami, .065, 6.2, 6.6, .48),
    route(casa, tunis, .041, 3.12, 2.95, .41)
  ];
  var compact = [
    route(casa, newYork, .071, 2.66, 5.85, .94),
    local,
    route(marrakech, lisbon, .052, .42, 3.12, .55)
  ];

  var lineBuffer = buffer(strips);
  strips = null;
  var pinBuffer = gl.createBuffer(), signals = new Float32Array(6 * 3 * routes.length);
  var used = 0;
  function pin(p, intensity, ring, radius) {
    signals[used++] = p[0];
    signals[used++] = p[1];
    signals[used++] = p[2];
    signals[used++] = intensity;
    signals[used++] = ring;
    signals[used++] = radius;
  }

  // Column-major Rz(roll) Rx(tilt) Ry(longitude). Keep coastlines,
  // atmospheric traffic and surface lights in exactly the same space.
  var rotation = new Float32Array(9);
  function orient(longitude, tilt, roll) {
    var a = Math.cos(longitude), b = Math.sin(longitude);
    var c = Math.cos(tilt), d = Math.sin(tilt);
    var e = Math.cos(roll), f = Math.sin(roll);
    rotation[0] = e*a - f*d*b;
    rotation[1] = f*a + e*d*b;
    rotation[2] = -c*b;
    rotation[3] = -f*c;
    rotation[4] = e*c;
    rotation[5] = d;
    rotation[6] = e*b + f*d*a;
    rotation[7] = f*b - e*d*a;
    rotation[8] = c*a;
  }

  var cssWidth = 0, cssHeight = 0, ratio = 1;
  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    var mobile = window.innerWidth < 700;
    var density = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 2,
                           Math.sqrt((mobile ? 650000 : 3450000)/(w*h)), 4096/w);
    if (w === cssWidth && h === cssHeight && density === ratio && small === mobile) return false;
    cssWidth = w;
    cssHeight = h;
    ratio = density;
    if (small !== mobile) chart(mobile);
    canvas.width = Math.max(1, Math.round(w * density));
    canvas.height = Math.max(1, Math.round(h * density));
    gl.viewport(0,0,canvas.width,canvas.height);
    return true;
  }

  var current;
  function bind(prog, buf) {
    if (current) current.layout.forEach(function (a) { gl.disableVertexAttribArray(a.index); });
    current = prog;
    gl.useProgram(prog.id);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    prog.layout.forEach(function (a) {
      gl.enableVertexAttribArray(a.index);
      gl.vertexAttribPointer(a.index,a.count,gl.FLOAT,false,prog.stride,a.offset);
    });
    var u = prog.u;
    if (prog !== sky) {
      gl.uniformMatrix3fv(u.rotation,false,rotation);
      gl.uniform3f(u.camera,DIST,DROP,F);
      gl.uniform3f(u.scale,cssHeight/cssWidth,2/cssHeight,ratio);
    }
    return u;
  }

  // 2.6 s, eased, on the globe's own clock: it waits while the page is hidden.
  var OPENING = 2.6;
  function ease(from, to, x) {
    x = Math.max(0,Math.min(1,(x-from)/(to-from)));
    return x*x*(3-2*x);
  }

  function traffic(time, flare) {
    // Flights leave their city once the map is lit, then catch up the clock.
    var lit = reduce ? 1 : ease(1.3,2.6,time), away = reduce ? 1 : ease(1.7,4.1,time);
    if (!lit) return;
    var u = bind(lines,lineBuffer);
    if (!small) {
      gl.uniform1f(u.width,1.9);
      gl.uniform4f(u.stroke,-2,lit,1,1);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,gridCount);
    }
    gl.uniform1f(u.width,6);
    used = 0;
    var flights = small ? compact : routes;
    for (var i = 0; i < flights.length; i++) {
      var a = flights[i];
      var t = ((time+a.time)%CLOCK)/a.duration * away;
      var power = a.power * (1 + .26*flare) * lit;
      gl.uniform4f(u.stroke,t,power,.128,.39 + .24/ratio);
      gl.drawArrays(gl.TRIANGLE_STRIP,a.start,a.count);
      var launch = Math.min(1,t*a.duration/.18);
      var lead = launch * Math.max(0,1-t*3);
      var age = Math.max(0,Math.min(1,(t-1)*a.duration/1.26));
      var hit = t < 1 ? 0 : 1-age;
      pin(a.from,power*(.62 + .64*lead),1,15);
      pin(a.to,power*(.58 + 1.12*hit),t < 1 ? 1 : age,19);
      if (t < 1) pin(a.sample(t),power*1.12*launch,1,17);
    }
    bind(pins,pinBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,signals,gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS,0,used/6);
  }

  // The trade picker moves the canvas in CSS. Counter-rotate the map on
  // the same 900ms cubic-bezier(.34,1.45,.5,1) so the Atlantic stays in view.
  function spring(x) {
    if (x >= 1) return 1;
    var t = x;
    for (var i = 0; i < 4; i++) {
      var delta = t*(1.02 + t*(-.54 + t*.52)) - x;
      t -= delta/(1.02 + t*(-1.08 + 1.56*t));
    }
    return t*(4.35 + t*(-5.7 + 2.35*t));
  }

  var media = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduce = media.matches;
  var activeTime = 0, flareAt = -2, wasFlare = false;
  function lean() { return parseFloat(visual.style.getPropertyValue('--dome-x')) || 0; }
  var target = lean(), from = target, selectedAt = 0;
  function selection() {
    return from + (target-from)*spring((activeTime-selectedAt)/.9);
  }
  function change() {
    var next = lean();
    if (target !== next) {
      from = reduce || !visible || document.hidden ? next : selection();
      target = next;
      selectedAt = activeTime;
    }
    var on = visual.classList.contains('is-flare');
    if (on && !wasFlare && !reduce && visible && !document.hidden) flareAt = activeTime;
    wasFlare = on;
  }

  // Read on scroll and resize, never while drawing: asking for them there
  // made the browser settle the whole page's style before every image.
  var viewW = window.innerWidth, viewH = window.innerHeight, pageY = window.scrollY || 0;
  function scrollRatio() {
    return Math.max(0,Math.min(1,pageY / Math.max(1,viewH)));
  }
  var mx = 0, my = 0, aimX = 0, aimY = 0, scroll = scrollRatio(), stirred = 0;
  function pointer(e) {
    if (reduce || !visible || document.hidden || e.pointerType === 'touch') return;
    aimX = 2*e.clientX/viewW-1;
    aimY = 2*e.clientY/viewH-1;
    stirred = performance.now();
  }

  function render(dt) {
    var time = reduce ? 0 : activeTime;
    var intro = reduce ? 1 : ease(0,OPENING,activeTime);
    var phase = time*TAU/CLOCK;
    var x = Math.sin(phase), y = Math.cos(phase);
    var fade = Math.max(0, 1-(time-flareAt)/1.15);
    var flare = reduce ? 0 : fade*fade;
    var damping = 1-Math.exp(-dt*4.6);
    mx += (aimX-mx)*damping;
    my += (aimY-my)*damping;
    scroll += (scrollRatio()-scroll)*(reduce ? 1 : damping);
    var tab = reduce ? lean() : selection();
    var spin = (small ? 16 : 33) - tab*(small ? 8 : 9.5);
    spin += 2.8*Math.sin(phase/6) + 2.2*mx - scroll*6;
    var tilt = (small ? -30.4 : -21) + my*1.35 + scroll*3.5 + .52*Math.sin(phase/3);
    orient(spin*DEG,tilt*DEG,(small ? -9 : -11)*DEG);

    gl.disable(gl.BLEND);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // CSS overscans the viewport, particularly at 220% width on phones.
    // Include room for the spring translation on either side of the crop.
    var pad = Math.max(0,Math.floor(((cssWidth-viewW)*.5-122)*ratio));
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(pad,0,canvas.width-pad*2,Math.ceil(canvas.height*.9));
    var u = bind(sky,quad);
    gl.uniform4f(u.ellipse,cssWidth/cssHeight/R_CLIP,CY,1/B,B*340);
    gl.uniform3f(u.light,x,y,flare);
    gl.uniform1f(u.pixel,680/canvas.height);
    gl.uniform1f(u.intro,intro);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE);
    u = bind(dots,dotBuffer);
    gl.uniform3f(u.light,x,y,flare);
    gl.uniform1f(u.intro,intro);
    gl.drawArrays(gl.POINTS,0,dotCount);
    traffic(time,flare);
    gl.disable(gl.SCISSOR_TEST);
  }

  // No elapsed wall time is accumulated during a pause. A reduced-motion
  // frame uses the same fixed phase on initial paint, scroll and resize.
  var visible = !window.IntersectionObserver, lost = false, painted = false;
  var raf = 0, timer = 0, waited = false, last = null, dirty = true, measure = true;
  function ready() { return visible && !document.hidden && !lost; }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
    raf = timer = 0;
    last = null;
  }
  // The opening, and whatever the visitor moves (pointer, scroll, trade), are
  // drawn at the screen's own rate. A globe that only turns by itself, and the
  // phone's, get 30 images a second: the first image after 26 ms, which is the
  // 33rd on a screen at 60, 90 or 120 Hz. Until then the browser is left alone,
  // since a frame asked for and then skipped costs a pass over the page.
  function pace(now) {
    return small || (now-stirred > 1500 && activeTime-selectedAt > 1.5 && activeTime-flareAt > 1.5 && activeTime > OPENING+1) ? 32 : 15;
  }
  function rested() { timer = 0; waited = true; if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0;
    if (!ready()) return;
    if (measure) {
      measure = false;
      if (resize()) dirty = true;
    }
    if (!cssWidth || !cssHeight || (reduce && !dirty)) return;
    var elapsed = last === null ? 0 : now-last, slow = pace(now) > 30, drawn = false;
    if (last === null || dirty || waited || elapsed >= (slow ? 32 : 15)) {
      drawn = true;
      waited = false;
      var dt = Math.min(.08,elapsed*.001);
      if (!reduce) activeTime += dt;
      last = now;
      render(dt);
      dirty = false;
      if (!painted && !gl.isContextLost()) {
        painted = true;
        visual.classList.add('has-globe');
      }
    }
    if (reduce || !ready()) return;
    if (drawn && slow) timer = setTimeout(rested,26); else raf = requestAnimationFrame(tick);
  }
  function wake() {
    if (!ready()) { stop(); return; }
    if (!raf && !timer && (!reduce || dirty || measure)) raf = requestAnimationFrame(tick);
  }
  function checkBounds() {
    var box = canvas.getBoundingClientRect();
    visible = box.bottom > 0 && box.top < viewH &&
              box.right > 0 && box.left < viewW;
  }
  function resized() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    if (!intersection) checkBounds();
    measure = true;
    wake();
  }
  function scrolled() {
    pageY = window.scrollY || 0;
    stirred = performance.now();
    if (!intersection) checkBounds();
    if (reduce) dirty = true;
    if (reduce || !intersection) wake();
  }
  function motion() {
    reduce = media.matches;
    stop();
    mx = my = aimX = aimY = 0;
    from = target = lean();
    flareAt = -2;
    dirty = true;
    wake();
  }
  var intersection, observer, mutation;
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    lost = true;
    stop();
    visual.classList.remove('has-globe');
    if (observer) observer.disconnect();
    if (intersection) intersection.disconnect();
    if (mutation) mutation.disconnect();
    window.removeEventListener('pointermove',pointer);
    window.removeEventListener('scroll',scrolled);
    window.removeEventListener('resize',resized);
    document.removeEventListener('visibilitychange',wake);
    if (media.removeEventListener) media.removeEventListener('change',motion);
    else if (media.removeListener) media.removeListener(motion);
    canvas.remove();
  });

  dome.insertAdjacentElement('afterend', canvas);
  if (window.IntersectionObserver) {
    intersection = new IntersectionObserver(function (entries) {
      visible = entries[entries.length-1].isIntersecting;
      wake();
    });
    intersection.observe(canvas);
  } else {
    checkBounds();
  }
  if (window.ResizeObserver) {
    observer = new ResizeObserver(resized);
    observer.observe(canvas);
  }
  mutation = new MutationObserver(change);
  mutation.observe(visual,{ attributes:true, attributeFilter:['style','class'] });
  document.addEventListener('visibilitychange',wake);
  window.addEventListener('resize',resized,{ passive:true });
  window.addEventListener('scroll',scrolled,{ passive:true });
  window.addEventListener('pointermove',pointer,{ passive:true });
  if (media.addEventListener) media.addEventListener('change',motion);
  else if (media.addListener) media.addListener(motion);
  change();
  checkBounds();
  if (ready()) tick(performance.now());
  wake();
})();
