/* Owner: the camera barcode scan sheet of the retail tills (boutique and
 * Maison). Each till kept its own copy of these 140 lines, identical but for
 * the class prefix of the sheet (bq / mz) and whether its messages go through
 * the till language (the boutique's do, the Maison's stay in French): one
 * copy now, and each till builds its own scanner with camScanner().
 * Needs: assets/cam-decoder.js (BarcodeDetector, else ZXing on Safari).
 * Publishes no global. */
import { cameraOk, makeDetector } from './cam-decoder.js?v=1';

/* ── Caméra : lecture RÉELLE d'un code-barres ──────────────────────────────
   La douchette USB n'a jamais eu besoin de code : c'est un clavier, elle tape
   dans le champ et valide par Entrée. Ce qui manquait, c'est de pouvoir
   scanner SANS douchette, avec le téléphone ou la tablette qui sert de caisse.
   Zéro dépendance et zéro build : l'API navigateur BarcodeDetector décode
   directement le flux getUserMedia. Elle n'existe pas partout (Chrome
   Android / macOS / ChromeOS oui, Safari iOS non) : quand elle manque on le
   dit franchement plutôt que d'ouvrir une caméra qui ne déchiffrerait rien. */
export const CAM_WANT = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'codabar', 'qr_code'];
/* L'app iPhone/iPad lit par son scanner natif (KiwiNativeShell.swift › scanCode) : ni Safari ni l'iPad n'ont BarcodeDetector, la caméra n'y apparaissait jamais (2026-12-01). */
export const nativeScan = () => { try { const h = window.__kiwiHostCaps && window.__kiwiHostCaps.scan && window.webkit?.messageHandlers?.kiwiShell; return h && typeof h.postMessage === 'function' ? h : null; } catch (_) { return null; } };
export function camSupported() { try { return !!(nativeScan() || cameraOk()); } catch (_) { return false; } }
/* Bip court : la caissière doit ENTENDRE que ça a mordu sans quitter le client
   des yeux — c'est ce que fait une vraie douchette. */
export function camBlip() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      const ac = new AC();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square';
      o.frequency.value = 2100;
      g.gain.setValueAtTime(0.05, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.12);
      o.connect(g); g.connect(ac.destination);
      o.start(); o.stop(ac.currentTime + 0.13);
      setTimeout(() => { try { ac.close(); } catch (_) {} }, 320);
    }
  } catch (_) {}
}

const $ = (s, r) => (r || document).querySelector(s);

/* One scanner per till: `prefix` names the sheet's classes and ids (bq-cam,
   mz-cam), `toast` is the till's toast, `say` turns a French message into the
   one shown (the till language for the boutique, the French as is for the
   Maison). It is read at the moment a message is shown, as before. */
export function camScanner({ prefix, toast, say }) {
  let camBusy = false;
  return function openCamScan(onCode) {
    if (camBusy) return;
    const ns = nativeScan(), done = (e) => { window.removeEventListener('kiwi-native-scan', done); camBusy = false; const d = (e && e.detail) || {}; if (d.status === 'found' && d.text) { camBlip(); onCode(String(d.text).trim()); } else if (d.status === 'denied') toast(say('Autorisez la caméra dans les réglages de l’appareil.')); };
    if (ns) { camBusy = true; window.addEventListener('kiwi-native-scan', done); try { ns.postMessage({ scanCode: { formats: 'retail' } }); } catch (_) { done(); } return; }
    if (!camSupported()) {
      toast(say('Lecture caméra indisponible sur ce navigateur, utilisez la douchette ou tapez le code'));
      return;
    }
    camBusy = true;
    const veil = document.createElement('div');
    veil.className = `${prefix}-cam`;
    veil.innerHTML = `
      <div class="${prefix}-cam-box">
        <video class="${prefix}-cam-video" playsinline muted></video>
        <div class="${prefix}-cam-frame"><i></i><i></i><i></i><i></i><div class="${prefix}-cam-laser"></div></div>
        <div class="${prefix}-cam-bar">
          <div class="${prefix}-cam-hint" id="${prefix}-cam-hint">Placez le code-barres dans le cadre</div>
          <div class="${prefix}-cam-acts">
            <button class="${prefix}-cam-btn" id="${prefix}-cam-torch" hidden>Lampe</button>
            <button class="${prefix}-cam-btn is-close" id="${prefix}-cam-close">Fermer</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(veil);
    const video = $(`.${prefix}-cam-video`, veil);
    const hint = $(`#${prefix}-cam-hint`, veil);
    video.muted = true;
    let stream = null, raf = 0, stopped = false;

    const stop = () => {
      if (stopped) return;
      stopped = true;
      camBusy = false;
      if (raf) cancelAnimationFrame(raf);
      try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
      try { video.srcObject = null; } catch (_) {}
      veil.remove();
      document.removeEventListener('keydown', onKey);
    };
    function onKey(e) { if (e.key === 'Escape') stop(); }
    document.addEventListener('keydown', onKey);
    $(`#${prefix}-cam-close`, veil).onclick = stop;
    veil.addEventListener('click', (e) => { if (e.target === veil) stop(); });

    (async () => {
      /* BarcodeDetector, sinon ZXing chargé à l'ouverture (Safari) : assets/cam-decoder.js. */
      const detector = await makeDetector(CAM_WANT);
      if (stopped) return;
      if (!detector) {
        hint.textContent = say('Lecture caméra indisponible sur cet appareil');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (err) {
        const n = err && err.name;
        hint.textContent = n === 'NotAllowedError' || n === 'SecurityError'
          ? say('Accès caméra refusé, autorisez-le dans le navigateur puis réessayez')
          : n === 'NotFoundError' || n === 'OverconstrainedError' ? say('Aucune caméra utilisable sur cet appareil')
          : say('Caméra indisponible');
        return;
      }
      if (stopped) { try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {} return; }
      video.srcObject = stream;
      try { await video.play(); } catch (_) {}

      /* Lampe — une réserve ou une cabine d'essayage est rarement bien éclairée.
         Seuls certains téléphones l'exposent ; sinon le bouton reste caché. */
      try {
        const track = stream.getVideoTracks()[0];
        const caps = track && track.getCapabilities ? track.getCapabilities() : null;
        if (caps && caps.torch) {
          const tb = $(`#${prefix}-cam-torch`, veil);
          let on = false;
          tb.hidden = false;
          tb.onclick = () => {
            on = !on;
            try { track.applyConstraints({ advanced: [{ torch: on }] }); } catch (_) {}
            tb.classList.toggle('is-on', on);
          };
        }
      } catch (_) {}

      let last = 0;
      const tick = async (ts) => {
        if (stopped) return;
        /* ~8 lectures/seconde : assez vif pour mordre tout de suite, assez lâche
           pour ne pas saturer le CPU d'une tablette d'entrée de gamme. */
        if (ts - last > 120 && video.readyState >= 2) {
          last = ts;
          try {
            const hits = await detector.detect(video);
            if (hits && hits.length) {
              const code = String(hits[0].rawValue || '').trim();
              if (code) { camBlip(); stop(); onCode(code); return; }
            }
          } catch (_) { /* une frame illisible n'interrompt pas la boucle */ }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    })();
  };
}
