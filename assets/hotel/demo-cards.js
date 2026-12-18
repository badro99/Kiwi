/* Hôtel · contenus d'exemple de la démo (Riad Yasmina), hors du corps des pages :
 * la page « Points de vente » (un vrai hôtel voit cuPdvBody, views.js) et la carte
 * de saisonnalité de « Tarifs & occupation ». */
(window.__kiwiHotelSections ||= {}).pdvDemo = () => () => {
    const rows = [['Restaurant · POS', 'Restaurant', 'les repas se posent sur le folio de la chambre'], ['Hammam & spa', 'Spa', 'les rituels se posent sur le folio de la chambre']];
    return `<div class="hx-page">
      <div class="kx-kpi-strip cols-2" data-zone="figures">
        <div class="kx-kpi"><div class="l">Points de vente actifs</div><div class="v">${rows.length}</div><div class="d">partagent le registre de l'économat</div></div>
        <div class="kx-kpi"><div class="l">Chambres facturables</div><div class="v">24</div><div class="d">reçoivent les charges sur leur folio</div></div>
      </div>
      <div class="hx-content" data-zone="content">
        <section class="kpg-card"><div class="kpg-card-head"><h2>Vos points de vente</h2><button class="kb sm" data-action="nav-economat">Économat · stock central</button></div>
          <div class="hx-list">${rows.map(([name, kind, note]) => `<div class="hx-pdv-row"><div class="who"><b>${name}</b><span class="sub">${note}</span></div><span class="kpg-badge good">${kind}</span></div>`).join('')}</div>
        </section>
      </div>
    </div>`;
};

(window.__kiwiHotelSections ||= {}).seasonality = () => `        <div class="kpg-card">
          <div class="kpg-card-head hx-sec-head"><h2>Saisonnalité Marrakech</h2></div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;color:var(--n-500);">
            <div style="display:flex;justify-content:space-between;"><span><span class="hx-ev peak">Haute saison</span></span><span>octobre → décembre · février → avril</span></div>
            <div style="display:flex;justify-content:space-between;"><span><span class="hx-ev dip">Été</span></span><span>juillet-août · chaleur, visez les nuitées MRE</span></div>
            <div style="display:flex;justify-content:space-between;"><span><span class="hx-ev dip">Ramadan 2027</span></span><span>≈ 8 février → 9 mars · creux puis pic Aïd</span></div>
            <div style="display:flex;justify-content:space-between;"><span><span class="hx-ev peak">Aïd al-Fitr</span></span><span>≈ 10-13 mars 2027 · +28 % vs moyenne</span></div>
          </div>
        </div>`;
