/* Kiwi AI · parler au lieu d'écrire.
 *
 * Un doigt sur le micro : la barre devient une onde qui suit la voix. Quand la phrase est finie (deux secondes de silence, ou un
 * doigt), la voix part à Whisper sur Workers AI (functions/api/ai/voice.js), qui trouve la langue seul : une phrase peut mêler
 * darija et français. Ce que Kiwi est sûr de comprendre part aussitôt, puisque rien ne s'écrit avant le bouton de la fiche ; le
 * reste attend dans la barre, à relire. Rien n'est gardé de l'enregistrement.
 * Un silence n'est pas envoyé : le modèle y entend des phrases toutes faites (« merci d'avoir regardé cette vidéo »). */
import { h, icon, mark } from './dom.mjs';
import { btn } from './parts.mjs';
import { writeDown } from './net.mjs';
import { heard } from '../core/read/heard.mjs';

const MOST = 60000, SOON = 50000, LEAST = 450, STEP = 70, PAUSE = 2200, KINDS = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
/* Sous ce volume, personne n'a parlé (la voix la plus basse tient au-dessus de 0,02). */
const QUIET = 0.009;
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export function voice(app) {
  let on = null; const w = (k, v) => app.x.w(k, v), calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wave = h('canvas', { 'aria-hidden': 'true' }), time = h('span', { class: 'clock', dir: 'ltr', 'aria-hidden': 'true' }), state = h('span', { class: 'hid', role: 'status' }), shut = h('button', { type: 'button', class: 'ib', onclick: () => cancel() }, icon('close')), ok = h('button', { type: 'button', class: 'go', onclick: () => stop() }, icon('check'));
  const el = h('div', { class: 'talkbar', hidden: true }, shut, wave, time, ok, state);

  /* ── ce qui se dit au-dessus de la barre ── */
  let tip = null, fade = 0; const hush = () => { clearTimeout(fade); if (tip) { const t = tip; tip = null; t.remove(); if (t.leave) t.leave(); } };
  function say(key, more) { hush(); tip = h('div', { class: 'vtip', role: 'alert' }, h('span', null, w(key)), more || null); app.form.append(tip); if (!more) fade = setTimeout(hush, 6000); }
  /* La permission, dans les mots de la voix, avant d'ouvrir le micro ; ou le mode privé, qui se quitte d'un doigt. */
  async function agreed() {
    const c = app.cloud('voice'); if (c) return true; if (window.KiwiNativePrivacy) { const yes = await window.KiwiNativePrivacy.show(); app.sync(); return !!yes; } hush();
    return new Promise((done) => {
      const off = c === false, pick = (yes) => { tip.leave = null; hush(); if (yes != null) app.setCloud(yes); done(yes === true); };
      tip = h('section', { class: 'card agree vask', role: 'dialog', 'aria-label': w('aiTitleVoice') }, h('span', { class: 'ri' }, icon('verified_user')), h('div', null, h('h3', null, w(off ? 'privateOn' : 'aiTitleVoice')), h('p', null, w(off ? 'micPrivate' : 'aiTextVoice')), off ? null : h('p', null, w('aiAlsoVoice')), off ? null : h('p', { class: 'fine' }, w('aiOnce'), ' ', h('a', { href: '/privacy.html', target: '_blank', rel: 'noopener' }, w('aiPolicy')))), h('div', { class: 'acts' }, btn(w(off ? 'turnOn' : 'aiYes'), { kind: 'solid', onclick: () => { if (!off) return pick(true); tip.leave = null; app.setCloud(null); agreed().then(done); } }), btn(w(off ? 'close' : 'aiNo'), { onclick: () => pick(off ? null : false) }))); tip.leave = () => done(false); app.form.append(tip);
    });
  }

  /* ── l'onde : le volume des dernières secondes, le plus récent au bout ── */
  function draw() {
    if (!on || !on.rec) return; const s = on, now = performance.now(), ms = now - s.at; time.textContent = clock(ms); el.classList.toggle('soon', ms > SOON); if (ms >= MOST) return stop();
    if (s.ear) {
      s.ear.getFloatTimeDomainData(s.buf); let e = 0; for (const v of s.buf) e += v * v; const r = Math.sqrt(e / s.buf.length), dt = now - s.seen; s.seen = now; if (r > 0) s.live = true; s.peak = Math.max(s.peak, r); s.top = Math.max(s.top, r);
      /* La phrase est finie : quelqu'un a parlé, puis plus rien. Dans le bruit, on ne devine pas : c'est le doigt qui arrête. */
      if (r > Math.max(QUIET * 1.6, s.peak * 0.22)) { s.spoke += dt; s.still = 0; } else if (r < Math.max(QUIET, s.peak * 0.1)) s.still += dt; if (s.spoke > 350 && s.still > PAUSE) return stop();
    }
    while (now - s.last > STEP) { s.last += STEP; s.L.push(s.ear ? Math.min(1, Math.max(0.06, (20 * Math.log10(s.top || 1e-6) + 52) / 40)) : 0.25 + 0.2 * Math.sin(s.last / 260)); s.top = 0; }
    paint(s, calm() ? 0 : (now - s.last) / STEP); s.raf = requestAnimationFrame(draw);
  }
  function paint(s, part) {
    const k = Math.min(3, devicePixelRatio || 1), W = wave.clientWidth, H = wave.clientHeight; if (!W) return; if (wave.width !== Math.round(W * k)) { wave.width = Math.round(W * k); wave.height = Math.round(H * k); }
    const g = wave.getContext('2d'), gap = 6, L = s.L = s.L.slice(-Math.ceil(W / gap) - 1), rtl = app.k.dir === 'rtl'; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = getComputedStyle(wave).color;
    L.forEach((v, i) => { const px = W - 3 - (L.length - i - 1 + part) * gap, hh = Math.max(3, v * H); if (px < 0) return; g.globalAlpha = Math.min(1, 0.25 + px / W); g.beginPath(); const at = rtl ? W - px - 3 : px; if (g.roundRect) g.roundRect(at, (H - hh) / 2, 3, hh, 1.5); else g.rect(at, (H - hh) / 2, 3, hh); g.fill(); });
  }

  /* ── le micro ── */
  const free = (s) => { cancelAnimationFrame(s.raf); if (s.stream) s.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); if (s.ctx) s.ctx.close().catch(() => {}); s.ctx = null; };
  function show(k) { el.hidden = !k; app.form.classList.toggle('talking', !!k); el.classList.toggle('busy', k === 'busy'); if (k !== 'rec') el.classList.remove('soon'); state.textContent = k ? w(k === 'busy' ? 'writing' : 'listening') : ''; shut.setAttribute('aria-label', w('dropTalk')); ok.setAttribute('aria-label', w('stopTalk')); ok.disabled = k === 'busy'; ok.replaceChildren(k === 'busy' ? mark('work') : icon('check')); }
  function cancel(why) { const s = on; hush(); if (!s) return false; on = null; if (s.ctl) s.ctl.abort(); if (s.rec && s.rec.state !== 'inactive') { s.rec.onstop = null; try { s.rec.stop(); } catch (_) { /* déjà arrêté */ } } free(s); show(null); if (typeof why === 'string') say(why); return true; }
  async function start() {
    if (on) return; hush(); if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return say('micNone'); if (navigator.onLine === false) return say('micOffline');
    const s = on = { L: [], peak: 0, top: 0, spoke: 0, still: 0, live: false, chunks: [] }, lost = () => on !== s; const yes = await agreed(); if (lost()) return; if (!yes) { on = null; return; }
    try { s.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) { if (lost()) return; on = null; return say(e && (e.name === 'NotFoundError' || e.name === 'NotReadableError') ? 'micNone' : 'micNo'); }
    if (lost()) return free(s);
    try { const C = window.AudioContext || window.webkitAudioContext; s.ctx = new C(); s.ear = s.ctx.createAnalyser(); s.ear.fftSize = 1024; s.buf = new Float32Array(s.ear.fftSize); s.ctx.createMediaStreamSource(s.stream).connect(s.ear); if (s.ctx.state !== 'running') s.ctx.resume().catch(() => {}); } catch (_) { s.ear = null; }
    const mimeType = KINDS.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch (_) { return false; } });
    try { s.rec = new MediaRecorder(s.stream, { audioBitsPerSecond: 32000, ...(mimeType ? { mimeType } : {}) }); s.rec.ondataavailable = (e) => { if (e.data && e.data.size) s.chunks.push(e.data); }; s.rec.onstop = () => finish(s); s.rec.onerror = () => { if (!lost()) cancel('micCut'); }; s.rec.start(1000); } catch (_) { on = null; free(s); return say('micNone'); }
    /* Un appel qui arrive coupe le micro : ce qui est déjà dit reste. */
    s.stream.getAudioTracks().forEach((t) => { t.onended = () => { if (!lost()) stop(); }; }); if (app.input) app.input.blur(); s.at = s.last = s.seen = performance.now(); show('rec'); ok.focus({ preventScroll: true }); draw();
  }
  function stop() { const s = on; if (!s || !s.rec || s.rec.state === 'inactive') return; s.took = performance.now() - s.at; cancelAnimationFrame(s.raf); show('busy'); s.rec.stop(); }
  async function finish(s) {
    free(s); if (on !== s) return; const nothing = (k) => { on = null; show(null); say(k); };
    /* Un volume resté nul de bout en bout veut dire que l'onde n'a pas pu écouter, pas que personne n'a parlé. */
    if (s.took < LEAST || !s.chunks.length || (s.ear && s.live && s.peak < QUIET)) return nothing('micQuiet');
    s.ctl = new AbortController(); const r = await writeDown(app.o, new Blob(s.chunks, { type: s.rec.mimeType || 'audio/webm' }), s.ctl.signal); if (on !== s) return; const text = heard(r.text);
    if (r.error) return nothing({ quota: 'micQuota', offline: 'micOffline', refused: 'micPrivate' }[r.error] || 'micBusy'); if (!text) return nothing('micQuiet');
    /* Sûr de la phrase, et la barre vide : la réponse vient tout de suite. */
    const sure = !app.input.value.trim() && await app.asker.sure(text); if (on !== s) return; on = null; show(null); if (sure) app.asker.ask(text); else put(text);
  }
  /* Le texte dans la barre, après ce qui y était. Sur un téléphone le clavier reste fermé : on relit, on envoie. */
  function put(text) { const t = app.input, was = t.value.trim(); t.value = was ? was + ' ' + text : text; app.grow(); say('readFirst'); if (matchMedia('(hover: hover)').matches) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } else app.send.focus({ preventScroll: true }); }
  const away = () => { if (!app.isConnected || app.voice !== me) return document.removeEventListener('visibilitychange', away); if (document.hidden && on && on.rec && on.rec.state === 'recording') cancel('micCut'); }; document.addEventListener('visibilitychange', away);
  const me = { el, start, stop, cancel, hush, on: () => !!on || !!(tip && tip.leave) }; return me;
}
