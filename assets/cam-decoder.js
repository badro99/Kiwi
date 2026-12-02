/* Kiwi · cam-decoder · le lecteur de la caméra des caisses boutique et maison
 * (openCamScan, scorecard 319).
 *
 * Chrome et Android lisent avec BarcodeDetector. Safari (iPad, iPhone dans le
 * navigateur) ne l'a pas : la caméra restait cachée alors que retail-scan.js
 * lisait déjà ces codes avec ZXing. Ici le même décodeur vendu
 * (assets/vendor/zxing-browser.min.js, Apache 2.0, précaché par le service
 * worker) n'est chargé qu'au moment où la caméra s'ouvre sur un navigateur
 * sans BarcodeDetector, et il répond comme BarcodeDetector : detect(video)
 * rend [{ rawValue }], vide quand l'image ne porte pas de code. La boucle de
 * lecture d'openCamScan ne change pas.
 *
 *   cameraOk()            → la page peut demander la caméra
 *   makeDetector(formats) → Promise<{ detect(video) } | null>
 */
const SRC = 'assets/vendor/zxing-browser.min.js?v=1';
/* Une image de 960 px de large suffit à un EAN : moins de calcul par lecture
 * sur une tablette d'entrée de gamme. */
const MAX_W = 960;
let loading = null;

const zxing = () => {
  const Z = globalThis.ZXingBrowser;
  return Z && typeof Z.BrowserMultiFormatReader === 'function' ? Z : null;
};

export function cameraOk() {
  try { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); } catch (_) { return false; }
}

export function loadZxing(doc = globalThis.document) {
  if (zxing()) return Promise.resolve(true);
  if (loading) return loading;
  loading = new Promise((resolve) => {
    try {
      const s = doc.createElement('script');
      s.src = SRC; s.async = true;
      s.onload = () => resolve(!!zxing());
      s.onerror = () => { loading = null; resolve(false); };
      (doc.head || doc.documentElement).appendChild(s);
    } catch (_) { loading = null; resolve(false); }
  });
  return loading;
}

async function nativeDetector(formats) {
  const BD = globalThis.BarcodeDetector;
  if (typeof BD !== 'function') return null;
  try {
    let fmts = formats;
    try {
      const sup = await BD.getSupportedFormats();
      const inter = formats.filter((f) => sup.indexOf(f) >= 0);
      if (inter.length) fmts = inter;
    } catch (_) {}
    return new BD({ formats: fmts });
  } catch (_) { return null; }
}

export function zxingDetector(doc = globalThis.document) {
  const Z = zxing();
  if (!Z) return null;
  const reader = new Z.BrowserMultiFormatReader();
  const canvas = doc.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return {
    detect: async (video) => {
      const vw = video && video.videoWidth, vh = video && video.videoHeight;
      if (!vw || !vh || !ctx) return [];
      const k = Math.min(1, MAX_W / vw);
      canvas.width = Math.round(vw * k); canvas.height = Math.round(vh * k);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      try {
        const r = reader.decodeFromCanvas(canvas);
        const text = r && (typeof r.getText === 'function' ? r.getText() : r.text);
        return text ? [{ rawValue: String(text) }] : [];
      } catch (_) { return []; }
    },
  };
}

export async function makeDetector(formats) {
  const native = await nativeDetector(formats);
  if (native) return native;
  if (!(await loadZxing())) return null;
  return zxingDetector();
}
