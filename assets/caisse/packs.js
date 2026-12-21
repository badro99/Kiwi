/* Kiwi Caisse · les packs sur la fenêtre des options.
 *
 * Script classique (kiwi-caisse.html, liste data-caisse-script), comme
 * caisse/courses.js : des déclarations de fonction globales que
 * caisse/catalogue.js appelle au moment d'ouvrir la fenêtre des options. Rien
 * ne s'exécute au chargement. Sorti ici parce que catalogue.js est à son
 * plafond de taille.
 *
 * Un pack (« Brunch it », +50 DH) ajoute un menu à un plat : une case à cocher,
 * puis une question par étape (boisson chaude, boisson froide, yaourt), un
 * choix chacune. La règle est dans functions/api/_rules-packs.js ; la caisse,
 * l'app serveur, OrderPro et le serveur la lisent tous les quatre. La note
 * garde UNE ligne : le plat, au prix du plat + le pack, avec ses choix. */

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

    /* Les questions du plat, telles que la feuille les pose maintenant : un
       pack coché amène ses étapes juste derrière lui. `lib` est la bibliothèque
       déjà nettoyée (choix épuisés retirés, groupes vides écartés). */
    function tillDishGroups(item, lib, picked) {
      const taken = (pack) => !!(picked && picked[pack.id] && picked[pack.id].length);
      return KiwiPacks.dishGroups(item, lib, taken);
    }

    /* La feuille ouverte : la liste des questions suit les cases cochées.
       Chaque question reçoit sa liste de choix, vide au départ. */
    function tillSheetGroups(item, groups, picked) {
      const live = groups.some((g) => g && g.pack) ? itemOptGroups(item, picked) : groups;
      live.forEach((g) => { if (!picked[g.id]) picked[g.id] = []; });
      return live;
    }

    /* Décocher un pack efface les réponses de ses étapes : les recocher repart
       de zéro, au lieu de remettre en note une boisson choisie avant. */
    function tillPackUntick(g, picked) {
      if (!g || !g.pack || (picked[g.id] || []).length) return;
      (g.steps || []).forEach((id) => { picked[id] = []; });
    }

    /* Un pack, sur la feuille : sa propre question, une seule tuile. Le prix
       est celui du pack ; la tuile dit ce qu'il contient. */
    function tillPackHTML(g, picked, esc, money) {
      const tr = (s) => ((window.KiwiCaisseLang && window.KiwiCaisseLang.tr) ? window.KiwiCaisseLang.tr(s) : s);
      const c = (g.choices || [])[0];
      if (!c) return '';
      const steps = KiwiPacks.packStepsOf(g, carteState.opts || []).map((s) => s.name).join(', ');
      const on = (picked[g.id] || []).indexOf(c.id) >= 0;
      return `<div class="opt-g opt-pack">
                <div class="opt-g-h">${esc(g.name)}${g.price ? `<b class="mono" data-opt-price>+${money(g.price)}</b>` : ''}<i class="req">${esc(tr('Pack'))}</i></div>
                <div class="opt-g-c">
                  <button type="button" class="opt-c opt-pack-c${on ? ' on' : ''}" aria-pressed="${on}" data-og="${esc(g.id)}" data-oc="${esc(c.id)}">
                    <span>${esc(tr(on ? 'Pack ajouté' : 'Ajouter le pack'))}</span>${steps ? `<small>${esc(steps)}</small>` : ''}
                  </button>
                </div>
              </div>`;
    }
