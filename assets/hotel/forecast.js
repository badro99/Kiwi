/* Hotel intelligence: bookings and the last four comparable weekdays. */
(window.__kiwiHotelSections ||= {}).forecast = (scope) => {
  const { cuPerfState, hxLocale, trL, esc } = scope;
  const t = (fr, en, ar) => trL({ fr, en, ar });
  const state = cuPerfState(), forecast = state.ahead?.forecast;
  const title = t('Occupation sur 14 nuits', 'Occupancy for 14 nights', 'الإشغال خلال 14 ليلة');
  if (state.error) return `<div class="kpg-card" style="padding:16px">${title}: ${t('Données indisponibles.', 'Data unavailable.', 'البيانات غير متاحة.')}</div>`;
  if (!forecast) return `<div class="kpg-card" style="padding:16px">${title}: ${t('Chargement…', 'Loading…', 'جارٍ التحميل…')}</div>`;
  if (!forecast.rooms || !forecast.rooms.total) return `<div class="kpg-card" style="padding:16px">${title}: ${t('Ajoutez des chambres pour afficher l’occupation.', 'Add rooms to display occupancy.', 'أضف غرفاً لعرض الإشغال.')}</div>`;
  const date = d => new Intl.DateTimeFormat(hxLocale(), { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
  const label = t('Réservées', 'On the books', 'محجوزة');
  const reference = t('Moyenne du même jour sur 4 semaines', 'Same weekday average over 4 weeks', 'متوسط اليوم نفسه خلال ٤ أسابيع');
  const cols = forecast.nights.map(n => `<div style="min-width:40px;text-align:center;font-size:11px"><div dir="ltr">${n.occupancyPct}%</div><div style="height:100px;position:relative;background:color-mix(in srgb, currentColor 8%, transparent);border-radius:4px;overflow:hidden;margin:5px 4px"><div style="position:absolute;bottom:0;width:100%;height:${Math.min(100, n.occupancyPct)}%;background:var(--atlas)"></div><div style="position:absolute;bottom:${Math.min(100, n.referencePct)}%;width:100%;border-top:2px solid var(--riad)" title="${esc(reference)}: ${n.referencePct}%"></div></div><div>${esc(date(n.date))}</div></div>`).join('');
  const low = forecast.nights.filter(n => n.sellable > 0 && n.occupancyPct < 50);
  return `<div class="kpg-card" style="padding:16px;margin:14px 0"><div class="hx-h" style="margin:0 0 10px"><span class="t">${title}</span></div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px"><span>■ ${label}</span><span>━ ${reference}</span></div>
    <div style="overflow-x:auto"><div style="display:grid;grid-template-columns:repeat(14,minmax(40px,1fr));gap:3px;min-width:600px;margin:12px 0" dir="ltr">${cols}</div></div>
    <p style="font-size:12px">${t('Réservations confirmées, en cours et demandées. Les chambres hors-service sont retirées. La moyenne utilise la capacité vendable actuelle ; les changements passés de capacité ne sont pas connus.', 'Confirmed, checked-in and requested stays. Out-of-service rooms are excluded. The reference uses current sellable capacity; past capacity changes are not known.', 'تشمل الحجوزات المؤكدة والنزلاء الحاليين والطلبات. تُستبعد الغرف خارج الخدمة. يستخدم المتوسط السعة المتاحة الحالية، ولا تتوفر تغييرات السعة السابقة.')}</p>
    <p style="font-size:12px">${t('L’historique des réservations au même délai n’est pas disponible : aucun pickup n’est estimé. Le trait indique une référence, pas une prévision.', 'Booking history at the same lead time is unavailable, so pickup is not estimated. The marker is a reference, not a prediction.', 'سجل الحجوزات عند المدة نفسها غير متاح، لذلك لا يُقدّر التغير المتوقع. العلامة مرجع وليست توقعاً.')}</p>
    <b>${t('Nuits à remplir', 'Nights to fill', 'ليالٍ تحتاج إلى حجوزات')}</b><div style="display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:8px;font-size:12px">${low.length ? low.map(n => `<span>${esc(date(n.date))}: <bdi>${n.freeRooms}</bdi> ${t('chambres libres', 'rooms free', 'غرف متاحة')}</span>`).join('') : t('Aucune nuit sous 50 %.', 'No nights below 50%.', 'لا توجد ليالٍ أقل من ٥٠٪.')}</div></div>`;
};
