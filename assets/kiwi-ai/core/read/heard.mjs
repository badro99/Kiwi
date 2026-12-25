/* Kiwi AI · le texte d'une dictée, ou rien. Dans un silence ou du bruit, Whisper invente des phrases de fin de vidéo. */
/* Ce que Whisper écrit quand il n'y a rien à entendre. */
const GHOSTS = /^(?:sous-?titr.*|merci d.avoir regard.*|abonnez-vous.*|thanks? (?:you )?(?:for|so much for) watching.*|subtitles by.*|please subscribe.*|you|ترجمة نانسي قنقر.*|شكرا (?:لكم )?(?:على ال|لل|ل)مشاهد.*|اشتركوا في القناة.*|لا تنسوا الاشتراك.*)$/iu;
export const heard = (t) => { const s = String(t || '').replace(/\s+/g, ' ').trim(), k = s.replace(/[\u064b-\u0652]/g, '').replace(/[.!…،؟?\s]+$/u, ''); return !/[\p{L}\d]/u.test(s) || GHOSTS.test(k) || /^(\S+)(?:[\s,.،]+\1){3,}$/u.test(k) ? '' : s; };
