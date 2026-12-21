/* ── Les packs (Browse, 21 déc. 2026) ──────────────────────────────────────
 * « Brunch it » à +50 MAD sur un plat : le serveur coche le pack, puis choisit
 * une boisson chaude, une froide et un yaourt, de vrais articles. Sans la
 * case, ces questions n'existent pas. La règle est celle du serveur qui
 * vérifie la commande (functions/api/_rules-packs.js), copiée ici.
 *
 * La carte (carte.js) garde `item.packs` et les champs pack / steps / packOf
 * des groupes ; la feuille d'options (menu.js, payment-support.js) demande ici
 * ses questions. Livré dans le paquet assets/serveur/lang.js, chargé avant les
 * deux autres : rien n'est appelé au chargement. */
function svPacks() {
  if (svPacks.rule) return svPacks.rule;
  /* GENERATED SHARED KiwiPacks BEGIN */
  /* Copy of functions/api/_rules-packs.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiPacks = (function () {
    /* Les packs (Browse, 21 déc. 2026). « Brunch it » à +50 DH sur La Béné,
     * Dolce Vita, El Croissant : le client coche le pack, puis choisit une
     * boisson chaude, une boisson froide et un yaourt, chacun un vrai article de
     * la carte. Sans le pack, ces trois questions n'existent pas.
     *
     * Ce n'est ni une option (qui change le plat) ni une formule (un menu vendu
     * seul) : c'est un menu qu'on ajoute à un plat. Il se range pourtant dans la
     * bibliothèque des options (`menu.opts`), pour que tout ce qui lit déjà les
     * options le lise sans rien changer : le prix une fois par plat
     * (`group.price`), le poste du choix qui est un article (la boisson part au
     * bar), son stock et son coût (`opt:<id du choix>`), ses traductions.
     *
     * · le pack : `{ pack: true, price, steps: [ids], choices: [un seul choix] }`.
     *   Son unique choix est la case « je prends le pack » ;
     * · une étape : un groupe ordinaire `{ packOf: <id du pack>, choices }`, un
     *   seul choix, obligatoire. Aucun plat ne la porte directement ;
     * · un plat porte ses packs dans `item.packs`, pas dans `item.opts` : une
     *   caisse d'avant les packs ne les voit donc pas du tout, au lieu de vendre
     *   « Brunch it » sans demander les boissons.
     *
     * Une règle, quatre lecteurs : la caisse, l'app serveur, OrderPro et le
     * serveur qui vérifie la commande (order/_guest-pricing.js). */
    const key = (v) => String(v == null ? '' : v);
    const list = (v) => (Array.isArray(v) ? v : []);

    const PACK_STEPS_MAX = 6;
    const isPack = (group) => !!(group && group.pack === true);
    const isPackStep = (group) => !!(group && group.pack !== true && group.packOf);

    /* Les étapes d'un pack, dans son ordre. Une étape supprimée ou qui appartient
     * à un autre pack ne compte pas. */
    function packStepsOf(pack, library) {
      if (!isPack(pack)) return [];
      const lib = list(library);
      const seen = new Set();
      const out = [];
      list(pack.steps).slice(0, PACK_STEPS_MAX).forEach((id) => {
        const step = lib.find((g) => g && key(g.id) === key(id));
        if (!isPackStep(step) || key(step.packOf) !== key(pack.id) || seen.has(key(step.id))) return;
        seen.add(key(step.id));
        out.push(step);
      });
      return out;
    }

    /* Un pack ne se propose que s'il peut se finir : un choix pour le prendre, et
     * au moins un choix disponible à chacune de ses étapes. Une étape vidée par un
     * article épuisé retire le pack, au lieu d'ouvrir une question sans réponse. */
    function packReady(pack, library, usable) {
      if (!isPack(pack) || !list(pack.choices).some((c) => c && c.id)) return false;
      const ok = typeof usable === 'function' ? usable : (c) => !!c;
      const steps = packStepsOf(pack, library);
      /* Toutes ses étapes : une étape absente (vidée, puis écartée par l'écran) ne
       * doit pas laisser passer un pack à deux questions au lieu de trois. */
      const declared = new Set(list(pack.steps).slice(0, PACK_STEPS_MAX).map(key).filter(Boolean)).size;
      return steps.length > 0 && steps.length === declared && steps.every((s) => list(s.choices).some((c) => c && c.id && ok(c)));
    }

    /* Les questions d'un plat, dans l'ordre : ses options, puis ses packs, et
     * juste après un pack pris, les étapes de ce pack. `taken(pack)` dit si la
     * case du pack est cochée. Une étape n'est jamais demandée hors de son pack. */
    function dishGroups(item, library, taken, usable) {
      const lib = list(library);
      const find = (id) => lib.find((g) => g && key(g.id) === key(id));
      const out = [];
      const seen = new Set();
      const add = (g) => {
        if (!g || seen.has(key(g.id))) return false;
        seen.add(key(g.id));
        out.push(g);
        return true;
      };
      list(item && item.opts).forEach((id) => {
        const g = find(id);
        if (g && !isPack(g) && !isPackStep(g)) add(g);
      });
      list(item && item.packs).forEach((id) => {
        const pack = find(id);
        if (!packReady(pack, lib, usable) || !add(pack)) return;
        if (typeof taken === 'function' && taken(pack)) packStepsOf(pack, lib).forEach(add);
      });
      return out;
    }

    /* Ce qu'un pack écrit sur le bon et sur le reçu : son nom seul (« Brunch it »),
     * pas « Brunch it : Brunch it ». Les étapes gardent « Groupe : Choix ». */
    const packLabel = (group, choice) => (isPack(group) ? key(group.name) : key(group && group.name) + ': ' + key(choice && choice.name));
    return { PACK_STEPS_MAX, isPack, isPackStep, packStepsOf, packReady, dishGroups, packLabel };
  })();
  /* GENERATED SHARED KiwiPacks END */
  return (svPacks.rule = KiwiPacks);
}

/* Les questions d'un plat dans la bibliothèque de l'app (optionGroups) : ses
   options, ses packs prêts et, après un pack que `taken` dit coché, ses
   étapes. Les choix épuisés sont déjà retirés de la bibliothèque, un pack dont
   une étape n'a plus de réponse ne se propose donc pas. */
function svPackQuestions(item, groups, taken) {
  const lib = groups || {};
  const library = Object.keys(lib).map((id) => ({
    id, pack: lib[id].pack === true, steps: lib[id].steps || [], packOf: lib[id].packOf || '',
    choices: (lib[id].vals || []).map((v) => ({ id: v.n })),
  }));
  return svPacks().dishGroups({ opts: (item && item.opts) || [], packs: (item && item.packs) || [] }, library, taken).map((g) => g.id);
}

/* Les questions de la feuille pour ce brouillon. `all` : toutes les étapes,
   cochées ou non (la feuille les pose d'avance, cachées). Un plat sans pack
   garde sa liste d'options telle quelle. */
function svDishGroups(itemId, sel, all) {
  const ids = (typeof itemOptions !== 'undefined' && itemOptions[itemId]) || [];
  const item = typeof menuItems !== 'undefined' ? menuItems.find((m) => m.id === itemId) : null;
  if (!item || !Array.isArray(item.packs) || !item.packs.length) return ids;
  return svPackQuestions(item, optionGroups, all ? () => true : (pack) => svPackTaken(pack.id, sel));
}

/* La case du pack est cochée : son unique choix est pris. */
function svPackTaken(packId, sel) {
  return !!(sel && sel[packId] != null && sel[packId] !== false);
}

/* Une étape d'un pack coché reste sans réponse : « Ajouter » attend. */
function svPackStepsMissing(itemId, sel) {
  return svDishGroups(itemId, sel).some((g) => optionGroups[g] && optionGroups[g].packOf && (sel || {})[g] == null);
}

/* La carte d'un pack, de la même famille que les options : une seule case,
   « Brunch it · +50 MAD ». Cochée, ses étapes apparaissent juste dessous. */
function svPackCardHTML(g, def, sel) {
  const v = def.vals[0] || { n: def.name, p: 0 };
  const on = sel === v.n;
  const label = window.KiwiMenuI18n ? window.KiwiMenuI18n.t(def.name, employeeLanguage) : def.name;
  const packPrice = (+def.price || 0) + (+v.p || 0);
  return `
          <div class="opt-group opt-pack" data-pack="${esc(g)}">
            <div class="opt-group-head">
              <span class="opt-group-name">${esc(employeePick('Pack', 'Pack', 'باك'))}</span>
              <span class="opt-group-tag opt">${EMPLOYEE_TRANSLATIONS.word(employeeLanguage, 'custom_note_optional')}</span>
            </div>
            <div class="opt-vals"><button class="opt-pill opt-pack-tile ${on ? 'on' : ''}" aria-pressed="${on ? 'true' : 'false'}" data-opt-group="${esc(g)}" data-opt-val="${esc(v.n)}">${esc(label)}${packPrice ? ` · <span class="opt-pr">+${fmtMAD(packPrice)}</span>` : ''}</button></div>
          </div>`;
}

/* Les étapes dont le pack n'est pas coché : un pack décoché oublie leurs
   réponses (svOptSync les efface), recoché elles repartent vides. */
function svPackStaleSteps(itemId, sel) {
  return svDishGroups(itemId, null, true).filter((g) => optionGroups[g] && optionGroups[g].packOf && !svPackTaken(optionGroups[g].packOf, sel));
}

/* Après un toucher, sur place (svOptSync) : une étape d'un pack coché se
   montre, les autres se cachent ; « Ajouter » attend tant qu'une étape d'un
   pack coché est sans réponse. */
function svPackSync(body, itemId, sel) {
  body.querySelectorAll('.opt-group[data-pack-step-of]').forEach((step) => {
    step.hidden = !svPackTaken(step.dataset.packStepOf, sel);
    if (step.hidden) step.classList.remove('missing');
  });
  body.querySelectorAll('.opt-pill').forEach((pill) => {
    const def = optionGroups[pill.dataset.optGroup];
    if (def && def.pack) pill.setAttribute('aria-pressed', svPackTaken(pill.dataset.optGroup, sel) ? 'true' : 'false');
  });
  const confirm = body.querySelector('#opt-confirm');
  if (confirm) confirm.disabled = svPackStepsMissing(itemId, sel);
}
