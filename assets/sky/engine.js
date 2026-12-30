/* Kiwi · the living sky behind the dashboard: seven grainy gradients drawn by the
 * graphics card, one per part of the shop's day (owner, 29 Dec 2026).
 *
 * KiwiSky.mount(host) puts one canvas in `host`; show(minutes, { sun, line, left })
 * picks the sky of that minute and says where the light stands (sun: 0..1 across),
 * where the horizon passes (line: 0..1 down) and how wide the menu is (left: 0..1).
 * ripple(x, y, k) sends one wave from a point of the screen. <html data-lum> says
 * whether text on the sky is dark ("ink") or white ("lit").
 * pick(key) keeps one sky all day long (look.js); swatch([[key, canvas], …]) draws small ones with the same card.
 *
 * Cost: 24 pictures a second at rest, none when the tab is hidden, the sky is
 * covered or motion is reduced. A machine that cannot keep up gets ONE still
 * picture per part of the day; without WebGL 2 the stylesheet paints a gradient. */
/* the pages drawn under the sky register here: orders.js, report.js */
window.KiwiSkyPages = {};
window.KiwiSky = (function () {
  'use strict';
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  /* from = first minute of the slot. m: 0 horizon, 1 arc, 2 veils, 3 aurora. lum: ink = dark text, lit = white text. a: arc x, y, radius, width */
  const S = [
    { k: 'aube', from: 300, m: 0, lum: 'lit', c: ['#081236', '#123A9C', '#3F78EE', '#C4D6FF', '#FFF1DC', '#0C0810'] },
    { k: 'matin', from: 510, m: 2, lum: 'ink', c: ['#B9C8FF', '#D5DBFF', '#FBF3EC', '#FBD5DF', '#D8C2F7', '#A9C6FF'], d: ['#070A18', '#0D1A3E', '#1C3F86', '#3C7AC4', '#1B2A66', '#0A1026'] },
    { k: 'midi', from: 690, m: 1, lum: 'ink', a: [1.03, 1.5, -.02, .5, 1], s: [0, .16, .34, .52, .76, 1], g: .035, c: ['#FBF0DF', '#5C7BFF', '#8A66FF', '#FF6A4D', '#FFA650', '#FFDDA8'], d: ['#07080E', '#2246F0', '#EADFD0', '#F29A48', '#D8452C', '#4A120E'] },
    { k: 'aprem', from: 900, m: 2, lum: 'ink', c: ['#FFB347', '#FFD88C', '#FFF0CF', '#FF9A62', '#FF6F52', '#FFC257'], d: ['#140808', '#4A1712', '#A23A1E', '#D9742E', '#5A1A3A', '#1C0A14'] },
    { k: 'coucher', from: 1080, m: 1, lum: 'lit', a: [.6, -1.5, 1.72, .42, -1], s: [0, .3, .56, .8, .9, 1], g: .08, c: ['#2A0FB8', '#7A1FE0', '#E23A3A', '#FF8E3A', '#B6F5CF', '#0A0622'] },
    { k: 'soir', from: 1230, m: 3, lum: 'lit', c: ['#050B0A', '#0C4128', '#24853F', '#8AD34A', '#1F8C86', '#040807'] },
    { k: 'nuit', from: 1440, m: 0, lum: 'lit', c: ['#07081F', '#1B1650', '#5B3A8E', '#E79BB4', '#FFD9C2', '#08060F'] },
    /* five that no hour brings: only when they are chosen */
    { k: 'majorelle', m: 1, lum: 'lit', a: [1.03, 1.5, -.1, .52, 1], s: [0, .16, .36, .56, .74, 1], g: .05, c: ['#070C52', '#1430C8', '#2F55FF', '#7FA9FF', '#FFD766', '#FFA51F'] },
    { k: 'menthe', m: 2, lum: 'ink', c: ['#8FE3C8', '#C4F3DF', '#F6FBEF', '#A6E8D8', '#6FD3C6', '#D6F5C8'], d: ['#04110F', '#0A2E2B', '#12625A', '#3FAE96', '#0F4A55', '#061A18'] },
    { k: 'rose', m: 2, lum: 'ink', c: ['#FFB0C4', '#FFD0DA', '#FFF3EC', '#FF9DB6', '#FF8AA0', '#FFC9B8'], d: ['#16060E', '#43122C', '#8E2A55', '#E0668C', '#4A1840', '#1D0812'] },
    { k: 'grenade', m: 3, lum: 'lit', c: ['#120309', '#6B0A22', '#C81E3E', '#FF7A5C', '#B0326E', '#0D0206'] },
    { k: 'perle', m: 2, lum: 'ink', c: ['#D3D8E2', '#E8EBF1', '#FCFCFD', '#C3CAD8', '#B3BBCB', '#E9E4E4'], d: ['#08090C', '#171A21', '#343A47', '#6D7687', '#20242E', '#0C0E12'] },
    /* eight more (owner, 30 Dec 2026): silk, a melting sun, dunes, ribbed glass, sea and sand */
    { k: 'kiwi', m: 1, lum: 'ink', a: [1.03, 1.5, -.15, .6, 1], s: [0, .17, .34, .56, .8, 1], g: .05, c: ['#C6EE6A', '#EFF9C8', '#9BDB45', '#3F9A35', '#1B5526', '#F2F6D6'], d: ['#060C06', '#12351A', '#2A7030', '#4F9A32', '#8CD63A', '#0D240F'] },
    { k: 'soie', m: 4, lum: 'lit', c: ['#03140D', '#08331F', '#0F6B45', '#3FB68A', '#B8F5DC', '#052417'] },
    { k: 'fondu', m: 5, lum: 'ink', a: [.29, -.13, 1, 0, 0], c: ['#E9E7F1', '#F3D9DC', '#FBC58F', '#FB97A8', '#EE5A78', '#F4A9B4'], d: ['#0A0710', '#1C0D1C', '#F09A5C', '#EE5877', '#8E1F4C', '#3A1230'] },
    { k: 'merzouga', m: 5, lum: 'lit', a: [.075, -.2, 0, 4, 0], c: ['#341826', '#B4623A', '#FFE3B0', '#CE5F26', '#9C3214', '#3E0F0C'] },
    { k: 'vague', m: 6, lum: 'lit', c: ['#170A44', '#4A168A', '#B72F9C', '#FF5470', '#FF9A48', '#FFE3AE'] },
    { k: 'sorbet', m: 1, lum: 'lit', a: [1.03, 1.5, -.16, .62, 1], s: [0, .2, .36, .47, .6, 1], g: .06, c: ['#1C1C9C', '#2A5BEE', '#4A7CFB', '#A268FA', '#F2358A', '#E0246B'] },
    { k: 'taghazout', m: 7, lum: 'ink', c: ['#46AFC4', '#9ADBD8', '#F4E3BC', '#F79A3C', '#E9602F', '#8C2F55'], d: ['#04141C', '#0B3A49', '#2A8FA3', '#F08A3A', '#B73E2C', '#2C0F26'] },
    { k: 'encre', m: 4, lum: 'lit', c: ['#06070A', '#14171E', '#39404E', '#8D97A9', '#F3F5FA', '#0C0E13'] }
  ], DAY = S.slice(0, 7);
  const VS = '#version 300 es\nin vec2 q;void main(){gl_Position=vec4(q,0.,1.);}';
  const FS = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 R;uniform float T,X,px,F;uniform vec3 L;uniform int mA,mB;uniform vec3 cA[6],cB[6];uniform float sA[6],sB[6],gA,gB,aA[5],aB[5];uniform vec4 rp[4];
float h(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return n(p)*.55+n(p*2.03+7.1)*.3+n(p*4.1+3.7)*.15;}
vec3 ramp(vec3 c[6],float s[6],float v){vec3 r=c[0];for(int i=0;i<5;i++)r=mix(r,c[i+1],smoothstep(s[i],s[i+1],v));return r;}
float stars(vec2 f,float k){vec2 c=floor(f/3.);float a=h(c+11.);return a>.9986?k*(.25+.75*h(c+3.)):0.;}
vec3 sc(int m,vec3 c[6],float s[6],float gr,float a[5],vec2 u,vec2 p,float asp,float g,vec2 f){
  float menu=L.z>0.?smoothstep(L.z*.2,L.z+.22,u.x):1.,free=L.z>0.?step(L.z,u.x):1.;
  if(m==0){
    float hy=L.y+.015+.13*pow((u.x-.56)*1.25,2.)+.008*sin(u.x*5.+T*.05),d=hy-u.y,w=exp(-pow((u.x-L.x)*2.1,2.));
    float v=exp(-max(d,0.)*mix(8.5,5.2,w))*mix(.42,1.,w);v+=(g-.5)*.09*(.35+v);v*=mix(.45,1.,menu);
    vec3 r=mix(c[0],c[1],smoothstep(0.,.3,v));r=mix(r,c[2],smoothstep(.22,.55,v));r=mix(r,c[3],smoothstep(.55,.98,v));
    r+=stars(f,free)*(1.-smoothstep(.1,.45,v))*.8;
    float in_=smoothstep(.0025,-.0025,d);vec3 gd=mix(c[5],c[2],exp(d*26.)*w*.5);gd+=(g-.5)*.05;r=mix(r,gd,in_);
    r+=c[4]*exp(-abs(d)*260.)*(.12+.88*w)*mix(.3,1.,menu);
    vec2 z=vec2((u.x-L.x)*asp,u.y-(L.y+.015+.13*pow((L.x-.56)*1.25,2.)));float gl=exp(-length(z)*26.)*.9+exp(-abs(z.x)*190.)*exp(-abs(z.y)*13.)*.5+exp(-abs(z.y)*260.)*exp(-abs(z.x)*7.)*.55;
    return r+c[4]*gl;
  }
  if(m==1){
    vec2 C=vec2(a[0]*asp,a[1]);float wv=(fb(p*1.3+vec2(T*.02,0.))-.5)*.16;float R0=a[4]>0.?a[1]-L.y-a[2]:a[2];float t=a[4]*(R0-length(p-C)+wv)/a[3];
    if(a[4]<0.){t+=(L.y-.5)*-1.2;t=mix(min(t,.1),t,L.z>0.?smoothstep(L.z,L.z+.2,u.x):1.);}
    float e=smoothstep(-.25,.1,t)*(1.-smoothstep(.95,1.3,t));t+=(g-.5)*gr*(.35+e);
    vec3 r=ramp(c,s,t);return r+(g-.5)*.045;
  }
  if(m==2){
    vec2 q=mat2(.86,-.5,.5,.86)*p;float w=fb(q*.9+vec2(T*.025,-T*.018));float v=.5+.5*sin(q.y*3.1+w*3.4+q.x*.7+.6+(L.x-.5)*1.4);float k=.5+.5*sin(q.y*1.7-w*2.6-q.x*1.3+T*.03+2.);
    v+=(g-.5)*.09;vec3 r=mix(c[0],c[1],smoothstep(.0,.35,v));r=mix(r,c[2],smoothstep(.3,.62,v));r=mix(r,c[3],smoothstep(.6,.95,v));r=mix(r,c[4],smoothstep(.45,1.,k+(g-.5)*.07)*.75);r=mix(r,c[5],smoothstep(.55,0.,k)*.35);
    float cr=sin(q.y*3.1+w*3.4+q.x*.7+.6+(L.x-.5)*1.4+1.1),rd=pow(max(0.,1.-abs(cr)),9.)*smoothstep(.35,.75,w+.12);r=mix(r,c[2],rd*.75);r*=1.-.1*pow(max(0.,1.-abs(cr+.22)),4.);return r+(g-.5)*.05;
  }
  if(m==4){ /* silk: folds with one bright edge, the dark side in their own shade */
    vec2 q=mat2(.93,-.37,.37,.93)*p;float w=fb(q*vec2(.75,1.15)+vec2(T*.022,-T*.016)),y=q.y*4.6+w*6.2+sin(q.x*1.5+w*2.6)*.8+(L.x-.5)*.25,v=.5+.5*sin(y);v=pow(v,1.7);float say=asp>1.?max(smoothstep(.12,.26,u.y),smoothstep(.52,.7,u.x)):max(smoothstep(.34,.52,u.y),.12);v*=min(mix(.55,1.,menu),mix(.42,asp>1.?1.:.78,say));
    vec3 r=mix(c[0],c[1],smoothstep(0.,.3,v+(g-.5)*.08));r=mix(r,c[2],smoothstep(.25,.62,v+(g-.5)*.1));r=mix(r,c[3],smoothstep(.6,1.,v+(g-.5)*.1)*.9);
    float e=pow(max(0.,sin(y+.62)),22.)*smoothstep(.3,.56,w+.12*sin(q.x*2.));r=mix(r,c[4],e*.72*menu*say);r=mix(r,c[5],smoothstep(.45,0.,.5+.5*sin(y*.5+w*3.))*.5);return r+(g-.5)*.045;
  }
  if(m==5){ /* a sun: it melts into the ground (a[2]), or stands over dunes (a[3]) */
    float hy=asp>1.?L.y+a[1]:a[3]<.5?L.y+.17:L.y+.018,sx=asp>1.?mix(.79,.86,L.x):.74;vec2 z=vec2((u.x-sx)*asp,u.y-hy);float R0=a[0]*(asp<1.?.82:1.),l=length(z),dn=clamp((z.y+R0)/(2.*R0),0.,1.);
    vec3 r=mix(c[0],c[1],smoothstep(-.05,L.y+.3,u.y+(g-.5)*.1));
    if(a[3]<.5){float wv=(fb(p*1.5+vec2(T*.02,T*.015))-.5);l+=wv*.16*dn;float f0=mix(.007,.34,dn*dn),in_=smoothstep(R0+f0*.35,R0-f0,l+(g-.5)*.05*(dn+.2));vec2 t=z/R0;
      float k=.5+.42*(t.x*.55+t.y*.6)+wv*1.1+(g-.5)*.1;vec3 b=mix(c[2],c[3],smoothstep(.12,.56,k));b=mix(b,c[4],smoothstep(.5,1.,k));r=mix(r,c[5],smoothstep(hy-.02,hy+R0*1.7,u.y+wv*.3+(g-.5)*.12)*.8);r=mix(r,b,in_);return r+(g-.5)*.05;}
    r=mix(r,c[2],exp(-l*l*(asp>1.?9.:30.))*(asp>1.?.55:.34));r=mix(r,c[2],smoothstep(R0+.004,R0-.004,l));
    for(int i=0;i<4;i++){float j=float(i),yi=L.y-(asp>1.?.1:.015)+j*.135+(.085-.012*j)*sin(u.x*(2.1+j*.55)+j*2.3+.6)+.025*sin(u.x*5.3+j*1.7),d=u.y-yi;if(d<-.004)continue;
      float s1=smoothstep(0.,.24,d+(g-.5)*.05),rp1=sin((d-.05*sin(u.x*3.+j))*(120.-j*16.)+fb(p*2.+j*3.)*7.)*exp(-d*9.)*.5;vec3 b=mix(mix(c[3],c[2],.32*exp(-pow((u.x-sx)*1.9,2.))),mix(c[4],c[5],j*.28),s1);b=mix(b,c[5],clamp(rp1*.22+.02,0.,1.));b=mix(b,c[5],(1.-menu)*.72);r=mix(r,b,smoothstep(-.004,.004,d));}
    return r+(g-.5)*.05;
  }
  if(m==6){ /* ribbed glass: the same light, bent a little more in every rib */
    float N=26.,x=p.x+.05*sin(p.y*4.2+T*.05)+.02*sin(p.y*9.+1.),k=x*N/1.6,i=fract(k)-.5;float y=u.y+i*.085+(fb(vec2(x*.8,u.y*.9-T*.015))-.5)*.62-.1*sin(x*1.3+.8);
    float v=y*.98-.13+(L.x-.5)*.1;v=mix(min(v,.42),v,menu);v+=(g-.5)*.07;vec3 r=ramp(c,s,v);r=mix(r,c[0],pow(abs(i)*2.,5.)*.22);r+=c[5]*pow(max(0.,1.-abs(i+.26)*5.),3.)*.07*smoothstep(.2,.8,v);return r+(g-.5)*.04;
  }
  if(m==7){ /* sea above, sand below, the wind between them */
    vec2 dr=normalize(vec2(1.,-.34)),q=vec2(dot(p,dr),dot(p,vec2(-dr.y,dr.x)));float w=fb(vec2(q.x*1.3-T*.02,q.y*1.1)),st=n(vec2(q.x*.9+w*1.4-T*.015,q.y*9.+w*3.))*.6+n(vec2(q.x*1.6+4.,q.y*21.+w*4.))*.4;
    float ed=L.y+.06-.24*smoothstep(.1,1.,u.x)+(w-.5)*.3,v=smoothstep(-.12,.3,u.y-ed+(st-.5)*.24+(g-.5)*.04);
    vec3 r=mix(c[0],c[1],smoothstep(0.,L.y+.12,u.y+(g-.5)*.06));vec3 sd=mix(c[2],c[3],smoothstep(.16,.44,st+(g-.5)*.1));sd=mix(sd,c[4],smoothstep(.42,.68,st+(u.y-.5)*.25));sd=mix(sd,c[5],smoothstep(.62,.95,st*.75+u.y*.35+(w-.5)*.6-.1*u.x));sd=mix(c[1],sd,.16+.84*menu);
    r=mix(r,c[2],smoothstep(.0,.4,v)*(1.-smoothstep(.35,.8,v))*.8);r=mix(r,sd,smoothstep(.18,.85,v));return r+(g-.5)*.05;
  }
  vec3 r=c[0];float tot=0.;
  for(int i=0;i<3;i++){float j=float(i);float yb=i==0?.03+.3*pow(u.x,1.6):i==1?L.y+.17-.2*(u.x-.4):1.02-.12*u.x;yb+=.045*sin(u.x*4.+j*2.4+T*.05)+.1*(fb(vec2(u.x*1.7+j*9.,T*.025))-.5);
    float d=u.y-yb;float s1=d<0.?exp(-d*d*(i==0?60.:i==1?38.:26.)):exp(-d*d*(i==0?150.:i==1?420.:200.));float st=.72+.4*(n(vec2(u.x*15.+j*5.+d*5.,T*.06+j))-.5)+.5*(fb(vec2(u.x*2.6+j*3.,T*.03+j))-.5)*2.;
    float v=s1*clamp(st,0.,1.2)*(i==0?.35+.75*smoothstep(.35,.95,u.x):i==1?.62*smoothstep(.1,.5,u.x):.6);v+=(g-.5)*.17*v;v*=mix(.3,1.,menu);if(i==0&&asp<1.)v*=.42;tot+=v;
    vec3 cc=mix(c[1],c[2],smoothstep(.1,.5,v));cc=mix(cc,c[3],smoothstep(.45,1.,v));if(i==1)cc=mix(cc,c[4],.55);r=mix(r,cc,clamp(v*1.6,0.,1.));}
  r+=stars(f,free)*(1.-smoothstep(.05,.5,tot))*.75;return r+(g-.5)*.05;
}
void main(){
  vec2 f=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y),u=f/R;float asp=R.x/R.y,lift=0.;
  for(int i=0;i<4;i++){if(rp[i].z<=0.)continue;vec2 z=(u-rp[i].xy)*vec2(asp,1.);float l=length(z)+1e-4,q=rp[i].z,b=l-q*1.5,k=exp(-b*b*90.)*exp(-q*2.2)*rp[i].w;u-=z/l*k*.075*vec2(1./asp,1.)*sin(b*24.);lift+=k*.09;}
  if(F>0.)u.x=1.-u.x; /* Arabic: the same picture, seen from the other side */
  vec2 p=vec2(u.x*asp,u.y);float g=(h(f)+h(f+91.7))*.5;
  vec3 r=sc(mA,cA,sA,gA,aA,u,p,asp,g,f);if(X>0.){vec3 b=sc(mB,cB,sB,gB,aB,u,p,asp,g,f);r=mix(r,b,smoothstep(0.,1.,clamp(X*1.6-.6*(1.-u.y)+(g-.5)*.3*(X*(1.-X))*4.,0.,1.)));}
  o=vec4(r+lift,1.);
}`;
  let V = null, slow = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  try { slow = sessionStorage.getItem('kiwiSkyStill') === '1'; } catch (_) {}
  const at = (t) => { t = (t + 1440) % 1440; return t < 300 ? S[6] : [...DAY].reverse().find((s) => t >= s.from) || S[0]; };
  const dark = () => document.documentElement.dataset.theme === 'dark', hues = (s) => (dark() && s.d ? s.d : s.c);
  /* a sky in the theme that is on: the light one and the dark one are two pictures, so one fades into the other */
  const memo = {}, look = (s) => { const q = s.k + (dark() && s.d ? ':d' : ''); return memo[q] || (memo[q] = { ...s, q, u: new Float32Array(hues(s).flatMap(hex)) }); };
  const kept = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } }, keep = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { /* this visit only */ } };
  let rest = kept('kiwiSkyMove') === '0', bare = null;
  function mount(host) {
    stop(); host.classList.remove('no-gl'); const c = document.createElement('canvas'); c.className = 'sky'; host.append(c); const gl = c.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false }); if (!gl) { c.remove(); host.classList.add('no-gl'); bare = host; return; }
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (V && V.c === c) { stop(); host.classList.add('no-gl'); bare = host; } });
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x)); return x; }, P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const q = gl.getAttribLocation(P, 'q'); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
    const U = new Proxy({}, { get: (o, k) => k in o ? o[k] : (o[k] = gl.getUniformLocation(P, k)) });
    V = { c, gl, U, host, A: null, B: null, x: 0, x0: 0, sun: .5, sunTo: .5, line: .5, left: 0, rip: [], raf: 0, last: 0, t0: performance.now(), slow: 0, n: 0, on: true, still: calm.matches || slow, tm: 40, tl: 0 }; size(); V.ro = new ResizeObserver(size); V.ro.observe(host);
  }
  function size() { if (!V) return; const w = V.host.clientWidth, h = V.host.clientHeight; if (!w || !h) return; const d = Math.max(1, Math.min(2, window.devicePixelRatio || 1, Math.sqrt(4.4e6 / (w * h)))); V.d = d; V.c.width = Math.round(w * d); V.c.height = Math.round(h * d); V.gl.viewport(0, 0, V.c.width, V.c.height); if (V.A) paint(performance.now()); }
  const put = (k, s) => { const { gl, U } = V; gl.uniform1i(U['m' + k], s.m); gl.uniform3fv(U['c' + k + '[0]'], s.u); gl.uniform1fv(U['s' + k + '[0]'], s.s || [0, .2, .4, .6, .8, 1]); gl.uniform1f(U['g' + k], s.g || .1); gl.uniform1fv(U['a' + k + '[0]'], s.a || [0, 0, 1, 1, 1]); };
  function paint(now) {
    if (!V || !V.A) return; const { gl, U } = V, e = V.B ? Math.min(1, (now - V.x0) / 1700) : 0; if (V.B && e >= 1) { V.A = V.B; V.B = null; } V.x = V.B ? e : 0; V.sun += (V.sunTo - V.sun) * (V.still ? 1 : .05);
    put('A', V.A); if (V.B) put('B', V.B); gl.uniform2f(U.R, V.c.width, V.c.height); if (!rest) V.tm += Math.max(0, Math.min(.1, (now - V.tl) / 1000)); V.tl = now; gl.uniform1f(U.T, V.still ? 40 : V.tm); gl.uniform1f(U.X, V.x); gl.uniform1f(U.px, Math.max(1, V.d)); const flip = document.documentElement.dir === 'rtl'; gl.uniform1f(U.F, flip ? 1 : 0); gl.uniform3f(U.L, flip ? 1 - V.sun : V.sun, V.line, V.left);
    V.rip = V.rip.filter((r) => now - r.t < 2200); const a = new Float32Array(16); V.rip.slice(-4).forEach((r, i) => a.set([r.x, r.y, Math.max(.001, (now - r.t) / 1000), r.k], i * 4)); gl.uniform4fv(U['rp[0]'], a); gl.drawArrays(gl.TRIANGLES, 0, 3); if (!V.lit) { V.lit = true; V.c.classList.add('on'); }
  }
  /* 24 pictures a second while nothing happens, full speed during a change; nothing at all when hidden or scrolled away */
  function loop(now) { if (!V) return; V.raf = 0; const hot = V.B || V.rip.length || Math.abs(V.sunTo - V.sun) > .002; if (now - V.last > (hot ? 0 : 40)) { const gap = now - V.last; V.last = now; paint(now); if (hot && gap < 400) weigh(gap); } if (!V.still && !document.hidden && V.on !== false && (!rest || hot)) V.raf = requestAnimationFrame(loop); }
  /* Forty pictures during a change, half of them later than 45 ms: this machine is
   * too slow for a moving sky. It keeps the picture and stops moving it. */
  function weigh(gap) {
    V.n += 1; if (gap > 45) V.slow += 1; if (V.n < 40) return;
    if (V.slow > 20) { slow = true; V.still = true; V.A = V.B || V.A; V.B = null; V.rip = []; try { sessionStorage.setItem('kiwiSkyStill', '1'); } catch (_) {} paint(performance.now()); }
    V.n = 0; V.slow = 0;
  }
  const kick = () => { if (!V) return; if (V.still) paint(performance.now()); else if (!V.raf) V.raf = requestAnimationFrame(loop); };
  document.addEventListener('visibilitychange', kick);
  let forced = S.find((s) => s.k === (kept('kiwiSkyPick') || '').split(':')[0]) || null, last = [new Date().getHours() * 60, {}];
  function show(t, o = {}) {
    last = [t, { ...last[1], ...o }]; const s = look(forced || at(t)); if (bare) bare.style.background = css(s.k); document.documentElement.dataset.lum = dark() ? 'lit' : s.lum; document.documentElement.dataset.sc = s.k; if (!V) return s; if (o.sun != null) V.sunTo = o.sun; if (o.line != null) V.line = o.line; if (o.left != null) V.left = o.left; const cur = V.B || V.A;
    if (cur !== s) recall(); if (!V.A) { V.A = s; V.sun = V.sunTo; } else if (cur !== s) { if (V.still) V.A = s; else { if (V.B) V.A = V.B; V.B = s; V.x0 = performance.now(); } }
    kick(); return s;
  }
  /* The next opening starts with this sky, before any script has run: a thumbnail of the code screen's view, kept on
   * this device (dashboard.html puts it in --sky0). Made once for each sky, when nothing else is happening. */
  let mem = 0;
  function recall() { clearTimeout(mem); mem = setTimeout(() => (window.requestIdleCallback || setTimeout)(keepsake), 1100); }
  function keepsake() {
    if (!V || !V.A || V.B || document.hidden) return; const { gl, U } = V, rtl = document.documentElement.dir === 'rtl', id = [V.A.k, dark() ? 'lit' : V.A.lum, +dark(), +rtl, V.c.width > V.c.height ? 'w' : 't'].join(':'); if ((kept('kiwiSkyLast') || '').split('|')[0] === id) return;
    const w = Math.min(V.c.width, 320), h = Math.min(V.c.height, Math.round(w * V.c.height / V.c.width)), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 80; c.height = Math.max(1, Math.round(80 * h / w));
    gl.viewport(0, 0, w, h); put('A', V.A); gl.uniform2f(U.R, w, h); gl.uniform1f(U.X, 0); gl.uniform1f(U.F, rtl ? 1 : 0); gl.uniform1f(U.px, 1); gl.uniform3f(U.L, rtl ? .32 : .68, .56, 0); gl.uniform4fv(U['rp[0]'], new Float32Array(16)); gl.drawArrays(gl.TRIANGLES, 0, 3); x.imageSmoothingQuality = 'high'; x.drawImage(V.c, 0, V.c.height - h, w, h, 0, 0, c.width, c.height); gl.viewport(0, 0, V.c.width, V.c.height); paint(performance.now());
    keep('kiwiSkyLast', id + '|' + c.toDataURL('image/jpeg', .95));
  }
  /* small skies: drawn in a corner of the same canvas, copied, and the large one is put back before anything shows */
  function swatch(L) {
    if (!V || !V.A) return false; const { gl, U } = V, H = V.c.height, one = (k, w, h, ctx, x = 0) => { const s = look(S.find((q) => q.k === k)), z = s.m === 1 && s.a[4] < 0; w = Math.min(w, V.c.width); h = Math.min(h, H); gl.viewport(0, 0, w, h); put('A', s); gl.uniform2f(U.R, w, h); gl.uniform1f(U.T, 40); gl.uniform1f(U.X, 0); gl.uniform1f(U.F, 0); gl.uniform1f(U.px, 1); gl.uniform3f(U.L, .6, s.m === 0 ? .62 : z ? .55 : .5, 0); gl.uniform4fv(U['rp[0]'], new Float32Array(16)); gl.drawArrays(gl.TRIANGLES, 0, 3); ctx.drawImage(V.c, 0, H - h, w, h, x, 0, w, h); };
    L.forEach(([k, c]) => {
      const w = c.width, h = c.height, ctx = c.getContext('2d'); if (k !== '*') return one(k, w, h, ctx);
      /* the whole day in one picture: each sky melts into the next */
      const n = DAY.length, step = w / n, wide = Math.ceil(step * 2), t = document.createElement('canvas'), x = t.getContext('2d'); t.width = wide; t.height = h;
      DAY.forEach((s, i) => { x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, wide, h); one(s.k, wide, h, x); if (i) { x.globalCompositeOperation = 'destination-in'; const m = x.createLinearGradient(0, 0, step * .95, 0); m.addColorStop(0, 'transparent'); m.addColorStop(1, '#000'); x.fillStyle = m; x.fillRect(0, 0, wide, h); } ctx.drawImage(t, Math.round(i ? (i - .5) * step : 0), 0); });
    });
    gl.viewport(0, 0, V.c.width, V.c.height); paint(performance.now()); return true;
  }
  const css = (k) => { const h = hues(S.find((s) => s.k === k) || S[0]); return `linear-gradient(160deg,${h.slice(0, 5).join()})`; }, drop = (k) => { const h = hues(S.find((s) => s.k === k) || S[0]); return `radial-gradient(circle at 74% 82%,${h[4]},transparent 62%),linear-gradient(150deg,${h[1]} 8%,${h[2]} 44%,${h[3]} 88%)`; }, again = () => show(...last);
  function pick(k) { forced = S.find((s) => s.k === k) || null; keep('kiwiSkyPick', forced ? forced.k + ':' + forced.lum : null); again(); dispatchEvent(new CustomEvent('kiwi:sky', { detail: k || '' })); }
  function ripple(x, y, k = 1) { if (!V || V.still) return; const r = V.host.getBoundingClientRect(); V.rip.push({ x: (x - r.left) / r.width, y: (y - r.top) / r.height, t: performance.now(), k }); kick(); }
  function stop() { if (!V) return; cancelAnimationFrame(V.raf); V.ro.disconnect(); V.c.remove(); V = null; }
  calm.addEventListener('change', () => { if (V) { V.still = calm.matches || slow; kick(); } });
  /* the sky stands behind the code screen first, then behind the page: one canvas for both */
  function ground() { if (document.querySelector('.sk-au')) return; const h = document.createElement('div'); h.className = 'sk-au'; h.setAttribute('aria-hidden', 'true'); document.body.prepend(h); mount(h); }
  return Object.freeze({
    ground, skies: S.map((s) => s.k), at: (t) => at(t).k, mount, auto: () => at(last[0]).k, picked: () => (forced ? forced.k : ''), now: () => (forced || at(last[0])).k, pick, again, swatch, paint: css, drop, get moves() { return !rest; }, move: (on) => { rest = !on; keep('kiwiSkyMove', on ? null : '0'); if (V) V.tl = performance.now(); kick(); }, show: (t, o) => { const s = show(t, o); return s && s.k; }, ripple, stop, repaint: () => { if (V) paint(performance.now()); },
    run: (on) => { if (V) { V.on = on; if (on) kick(); } }, force: (k) => { forced = S.find((s) => s.k === k) || null; },
    get still() { return !V || V.still; }, get mounted() { return !!V; }
  });
})();
