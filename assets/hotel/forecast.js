/* Hotel intelligence: bookings and the last four comparable weekdays. */
(window.__kiwiHotelSections ||= {}).forecast = (scope) => {
  const { cuPerfState, hxLocale, trL, esc } = scope;
  const t = (fr, en, ar) => trL({ fr, en, ar });
  const state = cuPerfState(), forecast = state.ahead?.forecast;
  const title = t('Occupation sur 14 nuits', 'Occupancy for 14 nights', 'الإشغال خلال 14 ليلة');
  if (state.error) return `<div class="kpg-card">${title}: ${t('Données indisponibles.', 'Data unavailable.', 'البيانات غير متاحة.')}</div>`;
  if (!forecast) return `<div class="kpg-card">${title}: ${t('Chargement…', 'Loading…', 'جارٍ التحميل…')}</div>`;
  if (!forecast.rooms || !forecast.rooms.total) return `<div class="kpg-card">${title}: ${t('Ajoutez des chambres pour afficher l’occupation.', 'Add rooms to display occupancy.', 'أضف غرفاً لعرض الإشغال.')}</div>`;
  const date = d => new Intl.DateTimeFormat(hxLocale(), { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
  const label = t('Réservées', 'On the books', 'محجوزة');
  const reference = t('Moyenne du même jour sur 4 semaines', 'Same weekday average over 4 weeks', 'متوسط اليوم نفسه خلال ٤ أسابيع');
  const pct = v => new Intl.NumberFormat(hxLocale(), { style: 'percent', maximumFractionDigits: 1 }).format((Number(v) || 0) / 100);
  const cols = forecast.nights.map(n => `<div style="min-width:40px;text-align:center;font-size:12px"><div dir="ltr" style="white-space:nowrap">${pct(n.occupancyPct)}</div><div style="height:100px;position:relative;background:color-mix(in srgb, currentColor 8%, transparent);border-radius:4px;overflow:hidden;margin:5px 4px"><div style="position:absolute;bottom:0;width:100%;height:${Math.min(100, n.occupancyPct)}%;background:var(--atlas)"></div><div style="position:absolute;bottom:${Math.min(100, n.referencePct)}%;width:100%;border-top:2px solid var(--riad)" title="${esc(reference)}: ${pct(n.referencePct)}"></div></div><div>${esc(date(n.date))}</div></div>`).join('');
  const low = forecast.nights.filter(n => n.sellable > 0 && n.occupancyPct < 50);
  return `<div class="kpg-card"><div class="kpg-card-head hx-sec-head"><h2>${title}</h2></div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px"><span><span style="color:var(--atlas)">■</span> ${label}</span><span><span style="color:var(--riad)">━</span> ${reference}</span></div>
    <div style="overflow-x:auto"><div style="display:grid;grid-template-columns:repeat(14,minmax(40px,1fr));gap:3px;min-width:600px;margin:12px 0" dir="ltr">${cols}</div></div>
    <p style="font-size:12px;color:var(--n-500)">${t('Chaque barre montre les nuits réservées ; le trait indique la moyenne du même jour sur quatre semaines, une référence et non une prévision.', 'Each bar shows the nights booked; the line marks the average for the same weekday over four weeks, a reference rather than a forecast.', 'كل عمود يبيّن الليالي المحجوزة، والخط يمثل متوسط اليوم نفسه على أربعة أسابيع، وهو مرجع وليس توقعاً.')}</p>
    <b>${t('Nuits à remplir', 'Nights to fill', 'ليالٍ تحتاج إلى حجوزات')}</b><div style="display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:8px;font-size:12px">${low.length ? low.map(n => `<span>${esc(date(n.date))}: <bdi>${n.freeRooms}</bdi> ${t('chambres libres', 'rooms free', 'غرف متاحة')}</span>`).join('') : t('Aucune nuit sous 50 %.', 'No nights below 50%.', 'لا توجد ليالٍ أقل من ٥٠٪.')}</div></div>`;
};
