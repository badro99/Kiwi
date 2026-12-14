/* Kiwi · l'installation, « vos données » (assets/setup/studio-import.js)
 * L'import officiel depuis l'ancienne caisse. Pendant l'installation on ne fait
 * que LIRE les fichiers choisis (nom, lignes, colonnes) pour montrer qu'ils sont
 * bien reçus. Rien n'est écrit : après la création du commerce, chaque fichier
 * part dans l'import Kiwi qui existe déjà, avec sa revue ligne par ligne :
 *   - articles ou carte : assets/catalog-import.js (KiwiCatalogImport.open, opts.file)
 *   - ventes passées : assets/past-sales.js (KiwiPastSales.open, opts.files),
 *     qui confie les fichiers à assets/history-import/ui.js.
 * Les deux scripts arrivent avec le lot « workspace » de assets/pages/dashboard-loader.js. */
(function () {
  'use strict';

  var MAX = 25 * 1024 * 1024;

  function isSheet(name) { return /\.(xlsx|xlsm|xls)$/i.test(name || ''); }
  function isText(name) { return /\.(csv|tsv|txt)$/i.test(name || ''); }

  /* Ce que l'écran montre d'un fichier reçu : nom, taille, lignes, colonnes. */
  function inspect(file) {
    var info = { name: file.name, size: file.size, rows: null, columns: [], kind: isSheet(file.name) ? 'sheet' : isText(file.name) ? 'text' : 'other', error: '' };
    if (file.size > MAX) { info.error = 'size'; return Promise.resolve(info); }
    if (info.kind !== 'text') return Promise.resolve(info);
    return new Promise(function (resolve) {
      var fr = new FileReader();
      fr.onerror = function () { info.error = 'read'; resolve(info); };
      fr.onload = function () {
        var text = '';
        try { text = new TextDecoder('utf-8').decode(fr.result); } catch (_) { text = ''; }
        var lines = text.split(/\r\n|\n|\r/).filter(function (l) { return l.trim(); });
        if (!lines.length) { info.error = 'empty'; resolve(info); return; }
        var head = lines[0];
        var sep = [';', '\t', ','].sort(function (a, b) { return head.split(b).length - head.split(a).length; })[0];
        info.columns = head.split(sep).map(function (c) { return c.replace(/^["']|["']$/g, '').trim(); }).filter(Boolean).slice(0, 6);
        info.rows = Math.max(0, lines.length - 1);
        /* Un aperçu, pas un import : trois lignes à regarder, et le nombre de
           lignes incomplètes (moins de cases que d'en-têtes, ou sans nom) que
           l'import officiel demandera de revoir. */
        var cells = function (l) { return l.split(sep).map(function (c) { return c.replace(/^["']|["']$/g, '').trim(); }); };
        var width = head.split(sep).length;
        info.sample = lines.slice(1, 4).map(function (l) { return cells(l).slice(0, 3).map(function (c) { return c.slice(0, 28); }); });
        info.incomplete = lines.slice(1).filter(function (l) { var c = cells(l); return c.length < width || !c[0]; }).length;
        resolve(info);
      };
      fr.readAsArrayBuffer(file.slice(0, 4 * 1024 * 1024));
    });
  }

  function loadWorkspace() {
    var loader = window.KiwiDashboardLoader;
    if (window.KiwiCatalogImport && window.KiwiPastSales) return Promise.resolve();
    return loader && loader.load ? loader.load('workspace') : Promise.reject(new Error('loader'));
  }

  /* Après la création : la revue officielle, le fichier déjà dedans. */
  function openCatalog(kind, file, onDone) {
    return loadWorkspace().then(function () {
      if (!window.KiwiCatalogImport) throw new Error('import');
      window.KiwiCatalogImport.open(kind === 'menu' ? 'menu' : 'boutique', { file: file, onDone: onDone });
    });
  }
  function openHistory(files) {
    return loadWorkspace().then(function () {
      if (!window.KiwiPastSales) throw new Error('history');
      window.KiwiPastSales.open({ files: files });
    });
  }

  window.KiwiSetupImport = { inspect: inspect, openCatalog: openCatalog, openHistory: openHistory, isSheet: isSheet };
})();
