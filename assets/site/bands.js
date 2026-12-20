/* Each band is a different view of the same routes. The canvas follows
 * the viewport, including in the long pinned sequence. CSS paints the sky. */
(() => {
  'use strict';
  if (matchMedia('(max-width: 700px), (prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;
  const idle = window.requestIdleCallback || (fn => setTimeout(fn, 350));
  idle(function () {

  const hosts = document.querySelectorAll('.statement-stage, .section--band');
  if (!hosts.length || !window.WebGLRenderingContext || !window.IntersectionObserver) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const vertex = 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }';

  const common = `
    precision highp float;
    uniform vec2 size, pointer;
    uniform float t, travel, mirror, small;
    const vec3 mint = vec3(125.,242.,176.)/255.;
    const vec3 atlas = vec3(11.,110.,79.)/255.;
    const vec3 paper = vec3(247.,245.,240.)/255.;
    float bell(float x){return exp2(-x*x);}
    float hash(vec2 p){
      vec3 a = fract(p.xyx * vec3(.1031,.1030,.0973));
      a += dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    // A pin of light and a long, very narrow flare at grazing incidence.
    vec3 spark(vec2 d){
      float r=length(d);
      return mint*(.33*exp2(-r*.125)+.46*bell(d.x*.066)*bell(d.y))
           + paper*(bell(r*.52)+.4*bell(d.y*.2)*bell(d.x));
    }
    vec3 dust(vec2 px){
      vec2 cell=floor(px/42.);
      float n=hash(cell);
      vec2 d=mod(px,42.)-4.-34.*vec2(n,hash(cell+123.));
      return mint*bell(length(d)*mix(1.7,.76,n))*n*(.23+.085*sin(t+n*62.));
    }
  `;

  // Silk. The folds meet at two knots. Varying the opening between strands
  // changes their apparent density, so the highlight stays on the fold.
  const day = `
    vec3 scene(vec2 uv, float aspect){
      float x=uv.x;
      float u=x+pointer.x*.02;
      float angle=u*5.7+.17*sin(t*.31)+travel*.35;
      float a=sin(angle);
      float y=.51+.26*a+.04*sin(2.*angle+t*.28)+pointer.y*.035;
      float spread=.13+.115*cos(angle*1.52-t*.17);
      float d=(uv.y-y)*size.y;
      float v=d/(spread*size.y);
      float light=.12+.88*smoothstep(.30,.81,x);
      light=mix(light,.34+.43*smoothstep(.4,.96,uv.y),small);
      float lamp=bell((x-.59-.15*cos(t*.27))*5.)+.7*bell((x-.9)*6.);
      float strands=abs(fract(v*21.)-.5);
      float hair=bell(strands*max(2.,spread*size.y*.062));
      float ripples=.5+.5*cos(v*27.-angle+t*.35);
      float silk=bell(v*1.16)*smoothstep(-.05,.06,v);
      vec3 c=atlas*(.46*bell(v*.9)+.32*bell(d*.009));
      c+=mint*(.06+.21*hair+.06*ripples)*silk;
      c+=mint*(.6*bell(d*.52)+.23*exp2(-abs(d)*.09))*(.36+lamp);
      float d2=(uv.y-.44-.19*cos(u*5.1+t*.08)-.08*(u-.5))*size.y;
      c+=atlas*.24*bell(d2*.017)+mint*(.27*bell(d2*.84)+.10*bell(d2*.11));
      c+=mint*.3*bell((d2+8.)*.95)*bell((fract(u*size.x/9.)-.5)*5.);
      float s=.56+.34*sin(t*.23);
      c+=spark(vec2((x-s)*size.x,d));
      c+=spark(vec2((x-.83-.12*cos(t*.34))*size.x,d2))*.83;
      return c*light;
    }
  `;

  // Night. Rows are sampled at equal angular intervals on a tilted surface.
  // Compression at the limb is limited so the far dots never alias.
  const trials = `
    vec3 scene(vec2 uv, float aspect){
      float x=uv.x-.43-pointer.x*.02;
      float handheld=1.-smoothstep(.85,1.28,aspect);
      float h=.268-.135*handheld-mix(.47,.19,handheld)*x*x+.016*pointer.y+.042*travel;
      float d=(h-uv.y)*size.y;
      float k=.32+.68*bell((x+.1-.36*sin(t*.22))*4.);
      vec3 c=atlas*(.51*bell(d*.009)+.4*exp2(-abs(d)*.033));
      c+=mint*k*(.76*bell(d*.75)+.32*exp2(-abs(d)*.19)+.13*bell(d*.03));
      float path=(uv.y-h-.14+.28*sin(3.6*x+1.6))*size.y;
      c+=mint*(.17*bell(path)+.03*bell(path*.09));
      if(d>0.){
        float z=sqrt(1.+d);
        vec2 g=vec2(x*size.x/(5.+.68*z), z*1.42-.26*t-3.*travel);
        vec2 delta=fract(g+.5)-.5;
        float dots=bell(length(delta*vec2(5.+.68*z,z*1.4))/(.68+.053*z));
        float r=length(vec2(x*1.65,z*.039)-vec2(-.26,.28));
        float wave=bell((r-.4-.26*sin(t*.48)) * 14.);
        c+=mint*(.27+.38*wave+.17*k)*dots*smoothstep(1.,16.,d);
        c+=atlas*wave*.13;
      }
      c+=spark(vec2((x+.1-.36*sin(t*.22))*size.x,d))*.84;
      return c;
    }
  `;

  // A folded atlas. Isolines thicken in the light. The text occupies the
  // valley between the two fans, including when a card is over the seam.
  const clients = `
    vec3 scene(vec2 uv, float aspect){
      vec2 p=uv+vec2(.02*pointer.x,.055*travel+.022*pointer.y);
      float x=p.x;
      float y=p.y;
      float a=sin(y*6.+t*.14+x*3.)+.43*sin(9.*x-4.*y+t*.09);
      float b=sin(9.*y-a*1.8+t*.09);
      float u=x+.09*a+.038*b+.022*sin(15.*x+7.*y);
      float f=u*33.;
      float edge=abs(fract(f+.5)-.5);
      float width=clamp(fwidth(f),.011,.19);
      float line=bell(edge/width);
      float side=smoothstep(.04,.51,abs(x-.5));
      float light=bell((y-.51-.33*sin(u*8.+t*.33))*7.);
      float major=bell((fract(f*.2+.5)-.5)*12.);
      float beacon=(y-.52-.27*cos(t*.26+5.*u))*size.y;
      float ridge=(fract(f*.2+.5)-.5)*5./width;
      vec3 c=atlas*(.19+.23*light)*(.65+.35*b);
      c+=mint*((.10+.16*major+.32*light)*line+.035*major);
      c+=spark(vec2(ridge,beacon))*.86;
      return c*(.04+side*.92)*(1.-.36*small);
    }
  `;
  const end = `
    void main(){
      vec2 uv=gl_FragCoord.xy/size;
      if(mirror>0.) uv.x=1.-uv.x;
      vec3 rgb=scene(uv,size.x/size.y)+dust(gl_FragCoord.xy);
      float fade=smoothstep(0.,.14,min(uv.y,1.-uv.y));
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      rgb=max(vec3(0.),rgb+(grain-.5)*.004)*fade;
      gl_FragColor=vec4(min(rgb,vec3(1.)),min(1.,max(rgb.r,rgb.g)));
    }
  `;

  function renderer(canvas, source) {
    const gl = canvas.getContext('webgl', { alpha:true, antialias:false, depth:false, stencil:false, powerPreference:'low-power' });
    if (!gl || !gl.getExtension('OES_standard_derivatives')) return null;
    const program = gl.createProgram();
    function attach(type, code) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER, vertex);
    attach(gl.FRAGMENT_SHADER, '#extension GL_OES_standard_derivatives : enable\n' + common + source + end);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    const u = {};
    for (const key of ['size','pointer','t','travel','mirror','small']) u[key] = gl.getUniformLocation(program, key);
    gl.uniform1f(u.mirror, document.dir === 'rtl' ? 1 : 0);
    return (t, progress, x, y, phone) => {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(u.size,canvas.width,canvas.height);
      gl.uniform1f(u.small, phone ? 1 : 0);
      gl.uniform1f(u.t,t);
      gl.uniform1f(u.travel,progress);
      gl.uniform2f(u.pointer,x,y);
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
  }

  const bands = new Map();
  function install(host) {
    const wrap = document.createElement('div');
    wrap.className = 'band-fx';
    wrap.setAttribute('aria-hidden','true');
    const canvas = wrap.appendChild(document.createElement('canvas'));
    host.prepend(wrap);
    const source = host.id === 'stats' ? trials : host.id === 'clients' ? clients : day;
    const track = host.closest('.statement-track') || host;
    let visible = false, draw, frame = 0, last = 0, time = 0, dirty = true;
    let phone, x = 0, y = 0, px = 0, py = 0;
    function tick(now) {
      frame = 0;
      if (!visible || document.hidden) return;
      if (!draw) {
        draw = renderer(canvas, source);
        if (!draw) { observer.unobserve(host); bands.delete(host); wrap.remove(); return; }
      }
      if (dirty) {
        phone = innerWidth < 700;
        const w = canvas.clientWidth, h = canvas.clientHeight;
        const scale = Math.min(phone ? .8 : 1, Math.sqrt(1350000 / Math.max(1,w*h)));
        canvas.width = Math.max(1,Math.round(w*scale));
        canvas.height = Math.max(1,Math.round(h*scale));
        dirty = false;
      }
      const still = phone || motion.matches;
      if (!last || still || now-last >= 1000/24-1) {
        const rect = track.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight) { last = 0; return; }
        if (last) time += Math.min(100,now-last)/1000;
        last = now;
        x += (px-x)*.095;
        y += (py-y)*.095;
        draw(still ? 1 : time, still ? .5 : (innerHeight-rect.top)/(innerHeight+rect.height), still ? 0 : x, still ? 0 : y, phone);
        if (!host.classList.contains('has-band-fx')) host.classList.add('has-band-fx');
      }
      if (!still) frame = requestAnimationFrame(tick);
    }
    function sync(resize = false) {
      if (resize) dirty = true;
      if (frame) cancelAnimationFrame(frame);
      frame = last = 0;
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    bands.set(host, {
      see(on) { visible = on; sync(); },
      sync,
      point(e) {
        if (!visible || phone || motion.matches) return;
        px = e.clientX/innerWidth-.5;
        py = .5-e.clientY/innerHeight;
      }
    });
    canvas.addEventListener('webglcontextlost', () => {
      observer.unobserve(host);
      bands.get(host)?.see(false);
      bands.delete(host);
      host.classList.remove('has-band-fx');
      wrap.remove();
    });
    observer.observe(host);
  }
  const observer = new IntersectionObserver(entries => {
    for (const e of entries) bands.get(e.target)?.see(e.isIntersecting && e.intersectionRatio > 0);
  }, { threshold: [0,.001] });
  hosts.forEach(install);
  window.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') bands.forEach(b => b.point(e));
  }, {passive:true});
  window.addEventListener('resize', () => bands.forEach(b => b.sync(true)), {passive:true});
  document.addEventListener('visibilitychange', () => bands.forEach(b => b.sync()));
  motion.addEventListener('change', () => bands.forEach(b => b.sync(true)));
  }, {timeout: 2000});
})();
