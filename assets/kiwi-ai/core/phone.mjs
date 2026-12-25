/* Kiwi AI · un numéro tel que WhatsApp l'ouvre : l'indicatif du pays, sans zéro ni signe. « 06 61 23 45 67 » → « 212661234567 ».
 * La même règle que la caisse (assets/pos-boutique/relances.js › waDigits). Un numéro illisible rend '' : on choisit alors le contact dans WhatsApp. */
export function waNumber(phone) {
  const d = String(phone || '').replace(/[^\d+]/g, ''), here = /^(?:(?:\+|00)?2120?|0)?([5-7]\d{8})$/.exec(d); if (here) return '212' + here[1];
  const far = /^(?:\+|00)([1-9]\d{6,14})$/.exec(d); return far ? far[1] : '';
}
