/* Hôtel · l'en-tête d'une page ouverte suit le rendu : les boutons d'action
 * (kpg-actions) sont remplacés, ajoutés ou retirés quand le corps est repeint. */
(window.__kiwiHotelSections ||= {}).headActions = (drawer) => {
  const nextActions = drawer.actionsFn ? drawer.actionsHtml() : '';
  const head = drawer.el.querySelector('.genpage-head'), bar = head && head.querySelector('.kpg-actions');
  if (head && nextActions && bar) { if (bar.outerHTML !== nextActions) bar.outerHTML = nextActions; }
  else if (head && nextActions) head.insertAdjacentHTML('beforeend', nextActions);
  else if (bar) bar.remove();
};
