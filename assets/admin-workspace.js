(function(){
  'use strict';
  var P=window.KiwiAdminPolicy, bridge=window.KiwiOperator;
  if(!P||!bridge)return;
  var state={clients:[],now:0,live:null,overview:null,data:null,loadError:null,merchant:'',tab:'summary',route:'today',filter:'all',operators:[],operatorsError:false,loading:false};
  var root=document.getElementById('op-workspace'), dossier=document.getElementById('op-dossier-summary');
  // Translate software literals only. Merchant names, notes and outcomes never pass through L.
  var copy = window.KiwiAdminWorkspaceCopy || {};
  function language(){
    var selected=window.KiwiAdminI18n&&window.KiwiAdminI18n.lang;
    if(!selected){try{selected=new URLSearchParams(location.search).get('lang');selected=selected||localStorage.getItem('kiwiLang');}catch(_){} }
    return ['fr','en','ar'].includes(selected)?selected:'fr';
  }
  function locale(){return {fr:'fr-FR',en:'en-GB',ar:'ar-MA'}[language()];}
  /* A French fragment with no row stays French in EN/AR. It is remembered here, so a
     test that renders every page can name each one (note 13, i18n#1 / console#0). */
  var missed={};
  function text(value){var key=value.trim(), row=copy[key];if(row)return value.replace(key,row[language()]);if(language()!=='fr'&&/[A-Za-zÀ-ÿ]{3}/.test(key))missed[key]=1;return value;}
  function L(value){
    if(language()==='fr')return value;
    if(copy[value.trim()])return text(value);
    return value.replace(/(^|>)([^<>]+)(?=<|$)|((?:aria-label|placeholder|data-label)=")([^"]*)/g,function(all,tag,body,attr,label){return body!==undefined?tag+text(body):attr+text(label);});
  }
  var labels={active:L('Accès ouvert'),pending:L('Accès en attente'),suspended:L('Suspendu'),trial:L('Essai'),expired:L('Échu'),scheduled:L('À venir'),unpriced:L('Sans tarif'),open:L('À faire'),in_progress:L('En cours'),snoozed:L('Reporté'),resolved:L('Résolu')};
  var sources={quarantine:L('Opérations à valider par le propriétaire'),bridges:L('Relais d’impression'),print:L('Travaux d’impression · 24 h'),errors:L('Erreurs applicatives · 7 j'),support:L('Support'),integrations:L('Commandes connectées'),caisseSync:L('Synchronisation financière des caisses'),shopify:L('Synchronisation Shopify'),shopifyLink:L('Connexion Shopify'),receivables:L('Livraisons à encaisser · plus de 3 j'),unpaidTables:L('Tables fermées sans encaissement · 14 j'),zChecks:L('Rapprochements Z · 14 j'),conflicts:L('Conflits de vente · 14 j'),tenantGuard:L('Copies entre établissements refusées · 14 j'),discountPolicy:L('Remises hors réglage · 14 j'),saleFlags:L('Ventes signalées par le serveur · 14 j'),activity:L('Activité ventes · 7 j'),board:L('Tickets produit'),tasks:L('Suivis'),notes:L('Notes'),events:L('Historique des suivis')};
  var tabs={summary:L('Synthèse'),tasks:L('Suivis'),onboarding:L('Mise en route'),diagnostics:L('Diagnostic'),commercial:L('Commercial'),configuration:L('Configuration'),sales:L('Ventes'),account:L('Compte'),history:L('Historique')};
  var routes={today:[L('Votre journée, en contexte'),L('Aujourd’hui'),L('Les problèmes à vérifier, les clients à accompagner et les prochaines étapes.')],clients:[L('Votre portefeuille'),L('Établissements'),L('Un dossier par établissement, relié à son compte propriétaire.')],fleet:[L('Qualité de service'),L('Diagnostic du parc'),L('Des observations datées, sans confondre un relais connecté avec une impression réussie.')],revenue:[L('Pilotage commercial'),L('Revenus & échéances'),L('MRR configuré, échéances et ventes commerçants : trois faits distincts.')],onboarding:[L('Accompagnement'),L('Mises en route'),L('Des étapes adaptées au métier, validées avec une preuve ou un résultat.')],operators:[L('Équipe Kiwi'),L('Accès équipe'),L('Comptes opérateurs nommés et responsabilités.')]};
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function date(ts){return ts?new Date(Number(ts)).toLocaleString(locale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):L('Non observé');}
  function money(n){return Number(n||0).toLocaleString(locale(),{maximumFractionDigits:2});}
  function client(m){return state.clients.find(function(c){return c.merchant===m;});}
  function name(m){var c=client(m);return c&&(c.business||c.owner_business)||m;}
  function rows(k,m){var s=state.data&&state.data.sources[k];return (s&&s.available?s.rows:[]).filter(function(x){return !m||x.merchant===m;});}
  function available(k){return !!(state.data&&state.data.sources[k]&&state.data.sources[k].available);}
  function chip(text,kind){return '<span class="op-chip '+(kind||'')+'">'+esc(text)+'</span>';}
  function button(text,action,value,kind){return '<button class="op-btn '+(kind||'')+'" data-op="'+action+'" data-value="'+esc(value||'')+'">'+esc(text)+'</button>';}
  function link(m,tab){return '<button class="op-merchant-link" data-op="merchant" data-value="'+esc(m)+'" data-tab="'+(tab||'summary')+'">'+esc(name(m))+'</button>';}
  function empty(title,text){return '<div class="op-empty"><strong>'+esc(title)+'</strong>'+esc(text||'')+'</div>';}
  function card(title,body,subtitle){return '<section class="op-card"><div class="op-card-head"><div><h3>'+esc(title)+'</h3>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'</div></div>'+body+'</section>';}
  function notice(){return (state.live===true&&state.operatorsError?L('<div class="op-notice">Liste des opérateurs indisponible. Les responsables ne peuvent pas être affichés ni choisis pour l’instant ; cela ne signifie pas qu’il n’y a aucun opérateur.</div>'):'')+noticeCore();}
  function noticeCore(){
    if(state.live===false)return L('<div class="op-notice">Démonstration locale · les dossiers sont fictifs. Les nouveaux suivis et notes nécessitent le service authentifié ; aucune écriture réelle n’est simulée.</div>');
    if(!state.data){
      if(state.loading)return L('<div class="op-notice">Chargement des sources opérationnelles…</div>');
      var failure=state.loadError||{};
      return L('<div class="op-notice">Lecture opérationnelle indisponible')+(failure.code?' · '+esc(failure.code):'')+L('. Aucun zéro n’est déduit de cet échec. ')+esc(failure.action||L('Réessayez ; si le problème persiste, vérifiez l’authentification, le déploiement et le réseau.'))+'</div>';
    }
    /* A refresh that fails keeps the last confirmed dossier on screen, said stale, with the error. */
    var stale=state.loadError?L('<div class="op-notice op-stale" role="status">Actualisation impossible')+(state.loadError.code?' · '+esc(state.loadError.code):'')+L('. Le dernier dossier lu reste affiché, lu le ')+esc(date(state.data.now))+L(' ; ses chiffres peuvent être périmés. ')+esc(state.loadError.action||'')+'</div>':'';
    var missing=Object.keys(sources).filter(function(k){return !available(k)&&!(k==='board'&&state.data.merchant);}), limited=Object.keys(sources).filter(function(k){return state.data.sources[k]&&state.data.sources[k].truncated;}), failures=missing.map(function(k){return {name:sources[k],failure:state.data.sources[k]&&state.data.sources[k].failure};});
    return stale+(missing.length?L('<div class="op-notice">Sources indisponibles : ')+esc(missing.map(function(k){return sources[k];}).join(', '))+L('. Un résultat absent n’est pas un résultat sain.')+(failures.some(function(x){return x.failure;})?L(' Causes à vérifier : ')+esc(failures.filter(function(x){return x.failure;}).map(function(x){return x.name+' · '+(x.failure.action||x.failure.code);}).join(' ')):'')+'</div>':'')+(limited.length?L('<div class="op-notice">Vue partielle : ')+esc(limited.map(function(k){return sources[k];}).join(', '))+L('. Ouvrez un dossier pour réduire le périmètre ; les compteurs ci-dessous concernent les lignes chargées.')+limited.filter(function(k){return PAGED[k];}).map(function(k){return ' <button type="button" class="op-btn" data-op="more" data-value="'+esc(k)+'"'+(state.more&&state.more[k]&&state.more[k].busy?' disabled':'')+'>'+L('Charger la suite')+' · '+esc(sources[k])+'</button>';}).join('')+'</div>':'');
  }
  /* Truncated sources read on, 200 rows a page, through the paged route
   * (functions/api/admin/_workspace-page.js, rowid cursor). The first press
   * re-reads page one with its cursors, then each press appends the next page;
   * the list stops being partial when the route says there is none left. */
  var PAGED={print:1,errors:1,integrations:1};
  async function loadMore(name){
    if(!PAGED[name]||!state.data||!state.data.sources[name])return;
    var data=state.data,m=data.merchant||'',more=state.more||(state.more={}),page=more[name]||(more[name]={next:null,started:false,busy:false});
    if(page.busy)return;page.busy=true;render();
    try{
      var q='/workspace?source='+encodeURIComponent(name)+(m?'&merchant='+encodeURIComponent(m):'');
      if(!page.started){var first=await request(q);if(state.data!==data)return;data.sources[name].rows=first.rows||[];page.next=first.next;page.started=true;}
      if(page.next){var next=await request(q+'&before='+encodeURIComponent(page.next));if(state.data!==data)return;var have={};data.sources[name].rows.forEach(function(r){have[r.cursor]=1;});data.sources[name].rows=data.sources[name].rows.concat((next.rows||[]).filter(function(r){return !have[r.cursor];}));page.next=next.next;}
      if(!page.next)data.sources[name].truncated=false;
    }catch(_){toast(L('Suite indisponible. Rien n’a été retiré ; réessayez.'));}
    finally{page.busy=false;if(state.data===data)render();}
  }
  function toast(s){var old=document.querySelector('.op-toast');if(old)old.remove();var el=document.createElement('div');el.className='op-toast';el.setAttribute('role','status');el.textContent=s;document.body.appendChild(el);setTimeout(function(){el.remove();},5000);}
  /* A write whose reply was lost may have been applied. Its id must survive the form that sent it (a
     dialog closed, another merchant opened, the dossier re-rendered), or the same text sent again is a
     second note. The id is kept per merchant and text until the server confirms. */
  function pendingId(kind,parts){var k=kind+'\u0001'+parts.join('\u0001'),ids=state.pendingIds||(state.pendingIds={});if(!ids[k]){var keys=Object.keys(ids);if(keys.length>=50)delete ids[keys[0]];ids[k]=crypto.randomUUID();}return ids[k];}
  function settledId(kind,parts){if(state.pendingIds)delete state.pendingIds[kind+'\u0001'+parts.join('\u0001')];}
  async function request(path,opts){
    if(state.live!==true)throw new Error(L('Service authentifié requis.'));
    try{return await bridge.api(path,opts);}catch(e){var code=e.body&&e.body.error,err=new Error(code==='version-conflict'?L('Ce suivi a changé. Fermez puis rouvrez-le pour charger sa nouvelle version.'):code==='outcome-required'?L('Un résultat est requis pour clôturer.'):code==='assignee-not-found'?L('Cet opérateur n’est plus disponible.'):code==='task-storage-unavailable'||code==='notes-storage-unavailable'?L('Stockage indisponible. Rien n’est confirmé ; vous pouvez réessayer.'):code||L('Service indisponible.'));err.code=code||'request-failed';err.status=e.status||0;err.uncertain=!!e.uncertainCommit;throw err;}
  }
  function day(d){var p=String(d||'').split('-');return p.length===3?new Date(Date.UTC(+p[0],+p[1]-1,+p[2])).toLocaleDateString(locale(),{day:'numeric',month:'short',timeZone:'UTC'}):String(d||'');}
  function ago(ts){if(language()==='fr')return P.ago(ts,Date.now());if(!ts)return L('jamais');var m=Math.max(0,Math.round((Date.now()-ts)/60000));return new Intl.RelativeTimeFormat(locale(),{numeric:'auto'}).format(m<60?-m:m<2880?-Math.round(m/60):-Math.round(m/1440),m<60?'minute':m<2880?'hour':'day');}
  function policyText(value){
    if(language()==='fr'||typeof value!=='string')return value;
    if(copy[value])return text(value);
    for(var key in copy){
      if(!key.includes('{'))continue;
      var names=[], pattern=key.split(/(\{\w+\})/).map(function(part){if(/^\{/.test(part)){names.push(part);return '(.*?)';}return part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}).join('');
      var match=value.match(new RegExp('^'+pattern+'$'));
      if(match)return copy[key][language()].replace(/\{\w+\}/g,function(name){var part=match[names.indexOf(name)+1];return name==='{time}'?part.replace(/(\d+) (min|h|j)/g,function(_,n,u){return n+' '+({en:{min:'min',h:'h',j:'days'},ar:{min:'دقيقة',h:'ساعة',j:'أيام'}}[language()][u]);}):part;});
    }
    return value;
  }
  function localSignal(s){return Object.assign({},s,{title:policyText(s.title),detail:policyText(s.detail)});}
  function onboardingSteps(type){return P.onboarding(type).map(localSignal);}
  function healthOf(c){var h=P.storeHealth(c,{caisseSync:rows('caisseSync',c.merchant),zChecks:rows('zChecks',c.merchant),conflicts:rows('conflicts',c.merchant),activity:rows('activity',c.merchant),errors:rows('errors',c.merchant)},Date.now());h.problems=h.problems.map(function(problem){if(language()!=='fr'&&h.z&&problem.startsWith('Z du '))return L('Z du ')+day(h.z.business_day)+L(' · écart ')+money((Number(h.z.reported_cents)-Number(h.z.server_cents))/100)+' MAD'+(h.z.missing_count?' · '+h.z.missing_count+' '+L('vente(s) absente(s) du serveur.'):'')+(h.z.blocked_count?' · '+h.z.blocked_count+' '+L('bloquée(s)'):'');return policyText(problem);});h.watch=h.watch.map(policyText);return h;}
  function storeHealth(){
    var order={bad:0,warn:1,good:2,idle:3}, verdict={bad:L('À traiter'),warn:L('À surveiller'),good:L('Normal'),idle:L('Inactif')};
    var list=state.clients.filter(function(c){return !c.demo&&P.access(c)!=='suspended';}).map(healthOf).sort(function(a,b){return order[a.level]-order[b.level]||(b.client.today_amount||0)-(a.client.today_amount||0);});
    if(!list.length)return card(L('État des établissements'),empty(L('Aucun établissement actif'),''));
    var counts=list.reduce(function(o,h){o[h.level]=(o[h.level]||0)+1;return o;},{});
    var sub=(counts.bad?counts.bad+L(' à traiter · '):'')+(counts.warn?counts.warn+L(' à surveiller · '):'')+(counts.good||0)+L((counts.good||0)>1?' normaux':' normal')+(counts.idle?' · '+counts.idle+L(' inactif')+(language()==='fr'&&counts.idle>1?'s':''):'');
    var body=L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="État des établissements"><table class="op-table op-health-table"><thead><tr><th>Établissement</th><th>État</th><th class="num">Aujourd’hui</th><th>Dernière vente</th><th>Caisses</th><th>Dernier Z</th></tr></thead><tbody>')+list.map(function(h){
      var c=h.client, notes=h.problems.concat(h.watch);
      var tillCell=!h.tills?L('<span class="op-muted">Aucune caisse suivie</span>'):h.live+' / '+h.tills+L(' active')+(language()==='fr'&&h.live>1?'s':'')+' · 24 h'+(h.blocked?'<small class="op-bad">'+h.blocked+L(' bloquée(s)</small>'):h.pending?'<small>'+h.pending+L(' en attente d’envoi</small>'):L('<small>Tout confirmé</small>'));
      var zCell=!h.z?L('<span class="op-muted">Aucun</span>'):h.z.status==='matched'?esc(day(h.z.business_day))+L('<small>Concorde · ')+esc(h.z.reported_count)+L(Number(h.z.reported_count)>1?' ventes</small>':' vente</small>'):'<span class="op-bad">'+esc(day(h.z.business_day))+L('</span><small>Écart ')+money((h.z.reported_cents-h.z.server_cents)/100)+' MAD</small>';
      return '<tr class="lvl-'+h.level+'"><td>'+link(c.merchant,h.level==='good'||h.level==='idle'?'summary':'diagnostics')+'<small>'+esc(c.type||'')+(c.city?' · '+esc(c.city):'')+'</small>'+(notes.length?'<ul class="op-health-notes">'+notes.map(function(n,i){return '<li class="'+(i<h.problems.length?'bad':'warn')+'">'+esc(n)+'</li>';}).join('')+'</ul>':'')+L('</td><td data-label="État">')+chip(verdict[h.level],h.level==='idle'?'':h.level)+L('</td><td class="num" data-label="Aujourd’hui">')+money(c.today_amount)+' MAD<small>'+esc(c.today_count||0)+L(' vente(s)</small></td><td data-label="Dernière vente">')+esc(ago(h.last))+'<small>'+(h.days?h.days+L(' j actif')+(language()==='fr'&&h.days>1?'s':'')+L(' sur 7'):L('Aucune vente sur 7 j'))+L('</small></td><td data-label="Caisses">')+tillCell+L('</td><td data-label="Dernier Z">')+zCell+'</td></tr>';
    }).join('')+'</tbody></table></div>';
    return card(L('État des établissements'),body,sub+L(' · caisses, Z et ventes reçues. Une caisse connectée ne prouve pas que ses ventes sont enregistrées : seuls le Z et les ventes confirmées le prouvent.'));
  }
  function boardCard(){
    if(!available('board'))return '';
    var list=rows('board');
    return card(L('Tickets produit'),list.length?'<div class="op-card-body op-board">'+list.map(function(t){return '<a class="op-board-item" href="/tickets" target="_blank" rel="noopener"><span class="op-board-id">#'+String(t.id).padStart(4,'0')+'</span><span>'+esc(t.summary)+'</span><span class="op-board-meta">'+(t.money_at_risk?chip(L('Argent en jeu'),'bad'):'')+chip(t.status==='testing'?L('En test'):t.kind==='improvement'?L('Amélioration'):L('Problème'),t.status==='testing'?'good':'')+'</span></a>';}).join('')+'</div>':empty(L('Aucun ticket ouvert'),''),list.length+L(' ouvert(s) sur kiwi-os.com/tickets'));
  }
  function allSignals(){
    var list=P.signals(state.clients,Date.now()).map(localSignal);
    function add(k,r,title,detail,priority,tab,topic){if(!client(r.merchant)||client(r.merchant).demo)return;list.push({id:r.merchant+':'+k+':'+r.id,merchant:r.merchant,signal_key:k+':'+r.id,topic:topic||k,title:title,detail:detail,priority:priority,tab:tab||'diagnostics',source_ts:r.updated_ts||r.last_seen_ts||r.created_ts||0});}
    state.clients.filter(function(c){return !c.demo;}).forEach(function(c){var reports=rows('caisseSync',c.merchant).filter(function(r){return r.app==='caisse';}), uncertain=!reports.length||reports.some(function(r){return !r.updated_ts||Date.now()-r.updated_ts>24*3600000||!r.sync||!r.stock;});if(uncertain)add('unobserved',{id:'queues',merchant:c.merchant},L('Queues non observées'),L('Rapport de caisse absent, ancien ou incomplet. La santé actuelle des files de ventes et de stock reste inconnue. Reconnecter les appareils et vérifier leurs files.'),2);});
    rows('print').filter(function(r){return ['failed','expired'].includes(r.status);}).forEach(function(r){add('print',r,L('Impression à vérifier'),L('Le relais rapporte « ')+r.status+' » · '+date(r.created_ts)+L(' · travail ')+String(r.id).slice(-8)+L('. Vérifier le ticket avant toute réimpression.'),1);});
    rows('errors').forEach(function(r){add('error',r,L('Erreur applicative reçue'),(r.message?r.message+' · ':'')+(r.count||1)+L(' occurrence(s) · ')+(r.file||L('fichier inconnu'))+' · '+date(r.last_seen_ts),2);});
    rows('zChecks').filter(function(r){return r.status!=='matched';}).forEach(function(r){add('zgap',Object.assign({id:r.business_day+':'+r.terminal_id},r),L('Écart entre le Z et le serveur'),L('Z du ')+day(r.business_day)+L(' · caisse ')+String(r.terminal_id).slice(0,32)+L(' · écart ')+money((r.reported_cents-r.server_cents)/100)+L(' MAD · ')+r.missing_count+L(' vente(s) absente(s) du serveur.'),1);});
    rows('quarantine').forEach(function(r){add('quarantine',r,L('Opération à valider par le propriétaire'),(r.kind==='refund'?L('Remboursement'):L('Vente'))+' · '+money(r.amount_cents/100)+L(' MAD · ')+date(r.ts)+' · '+String(r.method||'')+' · '+String(r.reason||'')+(r.last_error?' · '+r.last_error:'')+L('. Conservée sur le serveur, décision requise dans le tableau de bord du propriétaire.'),1);});
    var tillSeen=new Set();rows('caisseSync').forEach(function(r){var key=r.merchant+':'+r.deviceId;if(r.app!=='caisse'||!r.deviceId||tillSeen.has(key))return;tillSeen.add(key);var s=r.sync;if(!s||!s.blocked||Date.now()-r.updated_ts>24*3600000)return;var e=(s.blockedEntries||[])[0];add('blocked',{id:r.deviceId+':'+(e?e.id:s.blocked),merchant:r.merchant,updated_ts:r.updated_ts},L('Vente bloquée en caisse'),s.blocked+L(' vente(s) refusée(s) par le serveur sur ')+r.deviceId+(e?' · '+money(e.amountCents/100)+L(' MAD · motif « ')+e.reason+' »':'')+L('. Elle(s) n’apparaîtront pas au tableau de bord tant qu’elles ne sont pas refaites ou débloquées.'),1);});
    /* La file de stock d'une caisse : refus du serveur, file qui n'avance plus, stockage plein. */
    /* Une mise à jour trouvée par la caisse, annoncée, et jamais prise : la caisse tourne l'ancien code. */
    var verSeen=new Set();rows('caisseSync').forEach(function(r){var key=r.merchant+':'+r.deviceId;if(!r.deviceId||verSeen.has(key))return;verSeen.add(key);var now=state.data.now||Date.now();if(!r.updateReadyAt||now-r.updated_ts>3600000||now-r.updateReadyAt<6*3600000)return;add('stale-build',{id:r.deviceId,merchant:r.merchant,updated_ts:r.updated_ts},L('Caisse sur une ancienne version'),L('Une mise à jour attend depuis ')+Math.floor((now-r.updateReadyAt)/3600000)+L(' h sur ')+(r.app==='caisse'?L('la caisse '):L('l’appareil '))+r.deviceId+(r.loadedAt?L(' (page ouverte depuis ')+date(r.loadedAt)+')':'')+L('. Les correctifs publiés depuis n’y tournent pas. Demander à l’équipe d’appuyer sur « Rafraîchir » (en bas de l’écran) entre deux clients.'),2);});
    var stockSeen=new Set();rows('caisseSync').forEach(function(r){var key=r.merchant+':'+r.deviceId;if(r.app!=='caisse'||!r.deviceId||stockSeen.has(key))return;stockSeen.add(key);var k=r.stock;if(!k||Date.now()-r.updated_ts>24*3600000)return;var stale=k.pending>0&&k.oldestPendingAt&&Date.now()-k.oldestPendingAt>2*3600000;if(!k.refused&&!stale&&!k.storageError)return;var e=(k.refusedEntries||[])[k.refusedEntries&&k.refusedEntries.length?k.refusedEntries.length-1:0];add('stockq',{id:r.deviceId,merchant:r.merchant,updated_ts:r.updated_ts},L('Stock bloqué en caisse'),(k.storageError?L('Stockage du navigateur plein sur ')+r.deviceId+'. ':'')+(stale?k.pending+L(' mouvement(s) de stock en attente depuis ')+date(k.oldestPendingAt)+L(' sur ')+r.deviceId+(k.lastStatus?L(' · dernier refus HTTP ')+k.lastStatus:'')+(k.lastError?' « '+k.lastError+' »':'')+'. ':'')+(k.refused?k.refused+L(' mouvement(s) refusé(s) par le serveur')+(e?L(' · dernier : ')+e.reason+' « '+e.why+' »':'')+'. ':'')+L('Les ventes continuent ; le stock du tableau de bord ne les voit pas.'),1);});
    rows('conflicts').forEach(function(r){add('conflict',Object.assign({},r,{updated_ts:r.updated_ts}),L('Vente en conflit'),L('La vente ')+String(r.id).slice(-8)+L(' a été reçue deux fois avec des montants différents (')+money(r.amount_cents/100)+L(' MAD · ')+r.method+').',1);});
    rows('tenantGuard').forEach(function(r){var from=client(r.source_merchant);add('foreign',Object.assign({id:r.feature+':'+r.source_merchant},r),L('Données d’un autre établissement refusées'),L('Un appareil de ce client a tenté ')+r.attempts+L(' fois d’enregistrer « ')+r.feature+L(' » avec les données de ')+(from?from.name:r.source_merchant)+L(' · dernière tentative ')+date(r.updated_ts)+L('. Le serveur a refusé ; recharger ou réappairer ses appareils, et vérifier quel onglet ou quelle caisse a changé de client.'),1);});
    rows('discountPolicy').forEach(function(r){add('discount',r,L('Remise hors réglage encaissée'),L('Ticket ')+(r.ref||String(r.id).slice(-8))+' · '+money(r.amount_cents/100)+L(' MAD · ')+r.note+' · '+date(r.sale_ts)+L('. La vente est comptée ; vérifier qui a appliqué la remise et recharger la caisse concernée.'),2);});
    rows('saleFlags').forEach(function(r){var pl=r.action==='price-list-policy';add('saleflag',r,pl?L('Tarif appliqué sans code responsable'):r.action==='clock-flag'?L('Horloge de la caisse décalée'):r.action==='formula-flag'?L('Plats différents de la commande cuisine'):L('Montant encaissé en désaccord avec son panier'),L('Ticket ')+(r.ref||String(r.id).slice(-8))+' · '+money(r.amount_cents/100)+L(' MAD · ')+r.note+' · '+date(r.sale_ts)+(pl?L('. La vente est comptée ; demander qui a choisi ce tarif à la caisse (gros, fiche client).'):r.action==='formula-flag'?L('. La vente est comptée ; le reçu et le stock suivent ces choix, à corriger.'):L('. La vente est comptée ; vérifier la caisse concernée (panier, heure de l’appareil).')),2,'',pl?'saleflag-pricelist':r.action==='clock-flag'?'saleflag-clock':r.action==='formula-flag'?'saleflag-formula':'saleflag');});
    rows('unpaidTables').forEach(function(r){add('unpaid-table',r,L('Table fermée sans encaissement'),L('Table ')+(r.table_no||'?')+' · '+money(Number(r.unpaid_mad)||0)+L(' MAD de commandes jamais encaissées (')+(Number(r.orders)||0)+L(') · fermée')+(r.closed_actor_name?L(' par ')+r.closed_actor_name:'')+L(' le ')+date(r.updated_ts)+L('. Demander au gérant si l’addition a été payée hors caisse ; sinon l’encaisser.'),2);});
    rows('receivables').forEach(function(r){add('receivable',r,L('Livraison non encaissée'),money(r.remaining_cents/100)+L(' MAD à encaisser · ticket ')+(r.ticket_ref||r.id)+' · '+Math.floor(((state.data.now||Date.now())-r.created_ts)/86400000)+L(' jours. Demander au client si le livreur a rapporté l’argent ; l’encaisser dans Acomptes ou Créances.'),2);});
    rows('shopifyLink').forEach(function(r){add('shopifyLink',r,L('Shopify signale une erreur'),r.last_error+L(' · dernière observation ')+date(r.updated_ts)+L('. Ouvrir le panneau Shopify du client. Une « boutique inattendue » sur un domaine myshopify est acceptée depuis le 21 octobre ; une signature invalide demande de reconnecter.'),1);});
    rows('support').forEach(function(r){add('support',r,r.reference+' · '+r.summary,L('Support · ')+r.status,r.priority==='urgent'?1:2,'summary');});
    rows('integrations').concat(rows('shopify')).filter(function(r){return /fail|blocked|dead|conflict/.test(r.status);}).forEach(function(r){add('integration',r,L('Synchronisation à examiner'),r.status+' · '+(r.domain||L('Shopify'))+' · '+date(r.updated_ts),2);});
    return list;
  }
  /* La file de tous les clients : trois signaux ou plus du même sujet pour le même client, non suivis, font une seule carte (19 nov. 2026 : 111 « Livraison non encaissée » pour Santos). Le dossier du client les garde un par un. */
  function foldRepeats(list,tasks){
    var out=[],groups={};
    list.forEach(function(t){if(t.status||t.tracked||!t.topic){out.push(t);return;}var k=t.merchant+'|'+t.topic;(groups[k]=groups[k]||[]).push(t);});
    Object.keys(groups).forEach(function(k){
      var g=groups[k];if(g.length<3){out.push.apply(out,g);return;}
      var top=g.reduce(function(a,b){return (b.source_ts||0)>(a.source_ts||0)?b:a;}),key='group:'+top.topic;
      var seen=tasks.find(function(t){return t.merchant===top.merchant&&t.signal_key===key;});
      if(seen&&(seen.status!=='resolved'||top.source_ts<=seen.updated_ts))return;
      out.push(Object.assign({},top,{id:top.merchant+':'+key,signal_key:key,grouped:g.length,tab:'tasks',priority:Math.min.apply(null,g.map(function(t){return t.priority;})),title:(seen?L('Nouvelle occurrence · '):'')+g.length+' × '+top.title,detail:L('Le plus récent : ')+top.detail+L(' Les autres sont listés un par un dans les suivis du client.')}));
    });
    return out;
  }
  function queue(m,filter){
    var tasks=rows('tasks',m), signals=allSignals().filter(function(s){return !m||s.merchant===m;}), merged=tasks.slice();
    signals.forEach(function(s){var t=tasks.find(function(t){return t.merchant===s.merchant&&t.signal_key===s.signal_key;});if(!t)merged.push(s);else if(t.status==='resolved'&&s.source_ts>t.updated_ts)merged.push(Object.assign({},s,{id:s.id+':new',title:L('Nouvelle occurrence · ')+s.title,tracked:t}));});
    if(!m)merged=foldRepeats(merged,tasks);
    return merged.filter(function(t){if(filter==='resolved')return t.status==='resolved';if(filter==='snoozed')return t.status==='snoozed'&&t.snoozed_until>Date.now();if(t.status==='resolved'||t.status==='snoozed'&&t.snoozed_until>Date.now())return false;if(filter==='incidents')return /^(print|error|integration|support):/.test(t.signal_key||'');if(filter==='mine')return t.assignee&&state.data&&t.assignee===state.data.actor.id;if(filter==='unassigned')return !t.assignee;if(filter==='due')return t.due_ts&&t.due_ts<Date.now();return true;}).sort(function(a,b){return a.priority-b.priority||(a.due_ts||Infinity)-(b.due_ts||Infinity)||a.merchant.localeCompare(b.merchant);});
  }
  function taskRows(m){var q=queue(m,state.filter);return '<div class="op-tabs">'+[['all',L('À faire')],['incidents',L('Incidents')],['mine',L('Mes suivis')],['due',L('En retard')],['unassigned',L('Sans responsable')],['snoozed',L('Reportés')],['resolved',L('Résolus')]].map(function(f){return '<button data-op="filter" data-value="'+f[0]+'" aria-pressed="'+(state.filter===f[0])+'">'+f[1]+'</button>';}).join('')+'</div><div class="op-queue">'+(q.length?q.map(function(t,i){var tid='op-task-'+(m?'dossier':'day')+'-'+i,owner=state.operators.find(function(o){return o.id===t.assignee;});return '<article class="op-task"><span class="op-priority p'+t.priority+'" role="img" aria-label="'+L('Priorité')+' '+t.priority+'"></span><div><h4 class="op-task-title" id="'+tid+'">'+esc(t.title)+'</h4>'+link(t.merchant,t.tab)+'<p>'+esc(t.detail)+'</p><div class="op-task-meta">'+chip(t.status?labels[t.status]:L('Signal à qualifier'),t.priority===1?'bad':'')+'<span>'+esc(owner?owner.label:t.assignee||L('Sans responsable'))+'</span>'+(t.due_ts?L('<span>Échéance : ')+date(t.due_ts)+'</span>':'')+(t.outcome?L('<span>Résultat : ')+esc(t.outcome)+'</span>':'')+'</div></div><div class="op-task-actions">'+button(t.version||t.tracked?L('Mettre à jour'):L('Suivre'),'task',t.id).replace('<button ','<button aria-describedby="'+tid+'" ')+(t.tab?'<button class="op-btn quiet" data-op="merchant" data-value="'+esc(t.merchant)+'" data-tab="'+t.tab+'" aria-describedby="'+tid+L('">Examiner</button>'):'')+'</div></article>';}).join(''):empty(L('Rien dans cette vue'),L('Les sources indisponibles ne sont pas comptées comme résolues.')))+'</div>';}
  function stats(items){return '<div class="op-stats">'+items.map(function(i){return '<div class="op-stat"><div class="op-stat-label">'+esc(i[0])+'</div><div class="op-stat-value">'+esc(i[1])+'</div><div class="op-stat-detail">'+esc(i[2])+'</div></div>';}).join('')+'</div>';}
  function healthSummary(){return '<div class="op-card-body op-health-list">'+Object.keys(sources).filter(function(k){return k!=='board'||!(state.data&&state.data.merchant);}).map(function(k){return '<div class="op-health-line"><span>'+sources[k]+'</span><b class="'+(!available(k)?'unknown':'')+'">'+(available(k)?rows(k).length+(state.data.sources[k].truncated?'+':''):L('Indisponible'))+'</b></div>';}).join('')+'</div>';}
  function today(){var real=state.clients.filter(function(c){return !c.demo;}), q=queue('', 'all');return notice()+storeHealth()+stats([[L('À vérifier en priorité'),q.filter(function(t){return t.priority<=2;}).length,L('Signaux et suivis chargés')],[L('Suivis en retard'),available('tasks')?queue('','due').length:L('n.d.'),L('Échéance dépassée, non résolus')],[L('Établissements'),real.length,L('Hors démonstrations')],[L('Ventes reçues aujourd’hui'),money(real.reduce(function(n,c){return n+c.today_amount;},0))+' MAD',L('Net des annulations · journée métier')]])+'<div class="op-columns"><div>'+card(L('Votre file de travail'),taskRows(''),L('Qualifier, attribuer, suivre jusqu’au résultat.'))+'</div><aside class="op-aside">'+boardCard()+card(L('Parcours client'),'<div class="op-card-body op-lifecycle">'+[['pending',L('Accès en attente'),L('Activation à examiner')],['trial',L('En essai'),L('Préparer le prochain point')],['expired',L('Échéance dépassée'),L('Vérifier le renouvellement')],['unpriced',L('Conditions à compléter'),L('Ne signifie pas accès bloqué')]].map(function(x){var n=real.filter(function(c){return P.commercial(c,Date.now())===x[0];}).length;return '<button data-op="segment" data-value="'+x[0]+'"><span>'+x[1]+'<small>'+x[2]+'</small></span><b>'+n+'</b></button>';}).join('')+'</div>')+card(L('Couverture des sources'),healthSummary(),L('État à la dernière lecture'))+'</aside></div>';}
  function quarantineCard(m){
    var list=rows('quarantine',m);
    return card(L('Opérations à valider par le propriétaire'),list.length?'<div class="op-card-body">'+list.map(function(r){return '<p>'+link(r.merchant,'diagnostics')+' · '+esc(r.kind==='refund'?L('Remboursement'):L('Vente'))+' · '+esc(money(r.amount_cents/100))+L(' MAD · ')+date(r.ts)+'<small>'+esc(r.id)+' · '+esc(r.method)+' · '+esc(r.reason)+(r.last_error?' · '+esc(r.last_error):'')+'</small></p>';}).join('')+'</div>':empty(available('quarantine')?L('Aucune opération en attente'):L('Lecture indisponible'),L('La caisse conserve sa copie tant que la décision n’est pas réglée.')),L('Copie serveur durable, sans limite d’âge. Seul le propriétaire peut décider.'));
  }
  function financialFleet(m){
    var seen=new Set(), list=[];
    rows('caisseSync',m).forEach(function(row){
      if(row.app!=='caisse'||!row.deviceId)return;
      var key=row.merchant+':'+row.deviceId;if(seen.has(key))return;seen.add(key);
      list.push({merchant:row.merchant,deviceId:String(row.deviceId),sync:row.sync,updated:row.updated_ts});
    });
    var body=list.length?L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="Synchronisation financière des caisses"><table class="op-table"><thead><tr><th>Établissement / caisse</th><th>Ventes non confirmées</th><th>Plus ancienne</th><th>Dernier acquittement</th><th>Erreur HTTP</th><th>Observation</th></tr></thead><tbody>')+list.map(function(r){var s=r.sync||{},n=Math.max(0,Number(s.total)||0),blocked=Math.max(0,Number(s.blocked)||0);return '<tr><td>'+link(r.merchant,'diagnostics')+'<small>'+esc(r.deviceId)+'</small></td><td>'+(!r.sync?L('Inconnu'):esc(n)+(blocked?' · '+esc(blocked)+L(' bloquée(s)'):''))+'</td><td>'+date(s.oldestPendingAt)+'</td><td>'+date(s.lastAcknowledgedAt)+'</td><td>'+esc(s.lastStatus||'—')+'<small>'+esc(s.lastError||'')+'</small>'+((s.blockedEntries||[]).map(function(b){return '<small>'+esc(b.id)+' · '+esc((Number(b.amountCents)/100).toFixed(2))+L(' MAD · ')+esc(b.method)+' · '+date(b.ts)+' · '+esc(b.reason)+'</small>';}).join(''))+'</td><td>'+date(r.updated)+L('<small>Déclaré par la caisse · connectée ≠ synchronisée</small></td></tr>');}).join('')+'</tbody></table></div>':empty(available('caisseSync')?L('Aucune caisse n’a signalé son état financier'):L('État financier indisponible'),L('Un appareil connecté ne prouve jamais que ses ventes sont enregistrées.'));
    return card(L('Synchronisation financière des caisses'),body,L('État autodéclaré par les appareils ; vérifier les rapports Z et le journal central avant de conclure.'));
  }
  function fleet(m){var list=rows('bridges',m);return quarantineCard(m)+financialFleet(m)+card(L('Relais d’impression'),list.length?L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="Relais d’impression"><table class="op-table"><thead><tr><th>Établissement / relais</th><th>Version</th><th>Dernière observation</th></tr></thead><tbody>')+list.map(function(r){return '<tr><td>'+link(r.merchant,'diagnostics')+'<small>'+esc(r.name||r.id)+'</small></td><td>'+esc(r.platform||'—')+'<small>'+esc(r.version||L('Version inconnue'))+'</small>'+(r.behind?'<small class="behind"><b>'+esc(L('À mettre à jour'))+' → '+esc(r.behind)+'</b></small>':'')+'</td><td>'+date(r.last_seen_ts)+'<small>'+((Date.now()-r.last_seen_ts)<120000?L('Observation récente'):L('Présence actuelle inconnue'))+'</small></td></tr>';}).join('')+'</tbody></table></div>':empty(available('bridges')?L('Aucun relais dans ce périmètre'):L('Relais indisponibles'),L('La connexion et la sortie papier sont deux vérifications distinctes.')))+errorList(m)+card(L('Événements à examiner'),taskRows(m),L('Relais cloud uniquement. Les impressions locales ne sont pas toutes observables ici.'));}
  function onboarding(m){var cs=m?[client(m)]:state.clients.filter(function(c){return !c.demo;});return cs.filter(Boolean).map(function(c){var steps=onboardingSteps(c.type), done=steps.filter(function(s){return rows('tasks',c.merchant).some(function(t){return t.signal_key===s.key&&t.status==='resolved';});}).length;return card(c.business||c.merchant,steps.map(function(s,i){var task=rows('tasks',c.merchant).find(function(t){return t.signal_key===s.key;}), finished=task&&task.status==='resolved';return '<div class="op-step"><span class="op-step-number '+(finished?'done':'')+'">'+(finished?'✓':i+1)+'</span><div class="op-step-body"><h4>'+esc(s.title)+'</h4><p>'+esc(s.detail)+'</p>'+(task?'<p>'+esc(finished?task.outcome:labels[task.status])+'</p>':'')+'<button class="op-btn" data-op="step" data-value="'+esc(c.merchant)+'" data-step="'+s.key+'">'+(task?L('Mettre à jour'):L('Commencer le suivi'))+'</button></div></div>';}).join(''),done+' / '+steps.length+L(' étapes confirmées · ')+(c.type||L('commerce')));}).join('');}
  function revenue(){var mrr=state.overview&&state.overview.mrr;var contributions=mrr&&mrr.contributions;return notice()+card(L('Périmètre du MRR'),L('<div class="op-card-body"><p class="op-info">Montants mensuels configurés pour les contrats actifs. Les accès en attente, essais, contrats futurs et échus sont exclus. Ce n’est ni une facture ni une preuve d’encaissement.</p></div>')+(contributions?L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="Périmètre du MRR"><table class="op-table"><thead><tr><th>Établissement</th><th>Situation</th><th>Contribution MAD/mois</th></tr></thead><tbody>')+contributions.map(function(c){return '<tr><td>'+link(c.merchant,'commercial')+'</td><td>'+esc(c.status===L('active')?L('Payant configuré'):labels[c.status]||c.status)+'</td><td class="num">'+(c.amount==null?L('Non comptabilisé'):money(c.amount))+'</td></tr>';}).join('')+'</tbody></table></div>':empty(L('Détail indisponible'),L('La version de la source ne fournit pas les contributions.'))));}
  function errorList(m){
    var entries=rows('errors',m), unmatched=entries.filter(function(e){return !client(e.merchant)||client(e.merchant).demo;}).length;
    var description=unmatched?unmatched+L(' rapport(s) hors dossiers clients réels. Attribution à vérifier ; aucun client n’est deviné.'):L('Rapports reçus dans les 7 derniers jours. Les compteurs peuvent couvrir des occurrences antérieures.');
    var body=entries.length?L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="Erreurs applicatives reçues"><table class="op-table"><thead><tr><th>Établissement</th><th>Erreur</th><th>Fichier / version</th><th>Occurrences</th><th>Dernière réception</th></tr></thead><tbody>')+entries.map(function(e){var c=client(e.merchant),file=String(e.file||L('Fichier inconnu')).split(/[?#]/)[0];return '<tr><td>'+(c&&!c.demo?link(e.merchant,'diagnostics'):esc(c?L('Démonstration'):e.merchant?L('Dossier non reconnu'):L('Non attribué')))+'</td><td>'+esc(e.message||L('Message non transmis'))+'</td><td>'+esc(file)+'<small>'+esc(e.version||L('Version inconnue'))+'</small></td><td class="num">'+esc(e.count||1)+'</td><td>'+date(e.last_seen_ts)+'</td></tr>';}).join('')+'</tbody></table></div>':empty(available('errors')?L('Aucun rapport reçu dans ce périmètre'):L('Erreurs indisponibles'),L('Cela ne prouve pas l’absence d’erreurs sur les appareils.'));
    return card(L('Erreurs applicatives reçues'),body,description);
  }
  function timeline(m){var items=rows('notes',m).map(function(n){return {body:n.body,actor:n.actor,ts:n.ts,kind:L('Note')};}).concat(rows('events',m).map(function(e){var detail=e.detail;try{var d=JSON.parse(detail);detail=d.outcome||L('Statut : ')+(labels[d.after.status]||d.after.status);}catch(_){}return {body:detail,actor:e.actor,ts:e.ts,kind:e.action==='created'?L('Suivi créé'):L('Suivi mis à jour')};})).sort(function(a,b){return b.ts-a.ts;});return items.length?'<div class="op-card-body">'+items.map(function(i){return '<article class="op-timeline-item"><small>'+esc(i.kind)+' · '+esc(i.actor)+' · '+date(i.ts)+'</small><p>'+esc(i.body)+'</p></article>';}).join('')+'</div>':empty(L('Pas encore de notes ou de suivi'),L('Les anciennes actions de configuration restent dans l’onglet Historique.'));}
  function dossierView(){var c=client(state.merchant);if(!c)return;var el=document.getElementById('op-dossier-tabs');el.innerHTML=Object.keys(tabs).map(function(t){return '<button data-op="dossier-tab" data-value="'+t+'" aria-pressed="'+(state.tab===t)+'">'+tabs[t]+'</button>';}).join('');document.querySelectorAll('[data-dossier-panel]').forEach(function(p){p.hidden=p.dataset.dossierPanel!==state.tab;});
    var head='<div class="op-dossier-identity"><div class="op-avatar" aria-hidden="true">'+esc((c.business||c.merchant).slice(0,2).toUpperCase())+'</div><div><h3 id="op-dossier-heading" tabindex="-1">'+esc(c.business||c.merchant)+'</h3><p>'+esc(c.city||L('Ville non renseignée'))+' · '+esc(c.type||L('Métier non renseigné'))+' · '+esc(c.merchant)+'</p></div></div>';
    var body='';
    if(state.tab==='summary'){var tasks=queue(c.merchant,'all');body='<div class="op-dossier-grid"><div>'+card(L('Le prochain point'),'<div class="op-card-body"><div class="op-brief">'+esc((c.owner_name||c.name||L('Contact à confirmer'))+' · '+(c.owner||c.email||L('Adresse à confirmer'))+'\n'+(labels[P.access(c)])+' · '+(P.commercial(c,Date.now())===L('active')?L('Abonnement payant configuré'):labels[P.commercial(c,Date.now())])+L('\nDernière vente reçue : ')+date(c.last_ts)+'\n'+tasks.length+L(' sujet(s) à examiner.\n')+(tasks[0]?L('Commencer par : ')+tasks[0].title+'.':L('Confirmer avec le commerçant que son parcours habituel fonctionne.')))+L('</div><small class="op-brief-source">Synthèse déterministe du dossier et des sources chargées · aucune conclusion générée.</small><div class="op-form-actions">')+button(L('Ouvrir le support'),'support',c.merchant)+button(L('Ajouter un suivi'),'new',c.merchant,'primary')+'</div></div>')+card(L('Journal de relation'),timeline(c.merchant))+'</div><aside>'+card(L('Ajouter une note'),'<form class="op-form op-card-body" data-note="'+esc(c.merchant)+L('"><label class="op-field">Note interne<textarea name="body" maxlength="4000" required aria-describedby="op-note-help" placeholder="Échange, décision, engagement…"></textarea></label><p class="op-field-help" id="op-note-help">Visible par l’équipe opérateur. Ne pas ajouter de PIN, mot de passe ou donnée de paiement.</p><p class="op-error" id="op-note-error" role="alert"></p><button class="op-btn primary" type="submit" ')+(!available('notes')?'disabled':'')+L('>Enregistrer la note</button></form>'))+'</aside></div>';}
    if(state.tab==='tasks')body=card(L('Suivis de l’établissement'),taskRows(c.merchant));
    if(state.tab==='onboarding')body=onboarding(c.merchant);
    if(state.tab==='diagnostics')body=fleet(c.merchant);
    var note=dossier.querySelector('form[data-note]');
    if(state.tab==='summary'&&note&&note.dataset.note===state.merchant){
      var fresh=document.createElement('div');fresh.innerHTML=body;
      var panel=dossier.querySelector('.op-dossier-grid > div');
      if(panel){panel.innerHTML=fresh.querySelector('.op-dossier-grid > div').innerHTML;return;}
    }
    dossier.innerHTML=head+notice()+body;
  }
  function render(){
    var key=focusKey(document.activeElement);
    var meta=routes[state.route]||[L('Dossier établissement'),name(state.merchant),L('Le contexte, les engagements et les outils du même établissement.')];
    document.body.dataset.workspace=state.route;document.body.dataset.dossierTab=state.tab;document.getElementById('op-page-name').textContent=meta[1];document.getElementById('op-eyebrow').textContent=meta[0];document.getElementById('op-page-title').textContent=meta[1];document.getElementById('op-page-copy').textContent=meta[2];
    document.querySelectorAll('.op-navigation a').forEach(function(a){if(a.hash==='#'+state.route)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    root.hidden=state.route==='merchant'||state.route==='operators';
    if(state.route==='merchant')dossierView();else if(state.route==='today')root.innerHTML=today();else if(state.route==='fleet')root.innerHTML=notice()+fleet('');else if(state.route==='revenue')root.innerHTML=revenue();else if(state.route==='onboarding')root.innerHTML=notice()+onboarding('');else root.innerHTML=notice();
    freshness();
    refocus(key);
  }
  /* A rebuild removes the button the keyboard was on (a section tab, a filter,
     a follow-up) and focus fell to <body>, so a keyboard or screen-reader user
     restarted from the top of a long dossier. Put it back on the same control,
     or on the dossier's name when that control is gone or hidden. */
  function focusKey(el){
    var tabsEl=document.getElementById('op-dossier-tabs');
    if(!el||el===document.body||!(root.contains(el)||dossier.contains(el)||(tabsEl&&tabsEl.contains(el))))return null;
    var op=el.closest('[data-op]');
    if(op)return '[data-op="'+CSS.escape(op.dataset.op)+'"][data-value="'+CSS.escape(op.dataset.value||'')+'"]'+(op.dataset.tab?'[data-tab="'+CSS.escape(op.dataset.tab)+'"]':'');
    var form=el.closest('form[data-note]');
    return form&&el.name?'form[data-note] [name="'+CSS.escape(el.name)+'"]':null;
  }
  function refocus(key){
    var a=document.activeElement, lost=!a||a===document.body||!a.isConnected||!!a.closest('[hidden]');
    var next=key&&Array.from(document.querySelectorAll(key)).find(function(x){return !x.closest('[hidden]');});
    if(next){if(next!==a)next.focus();return;}
    if(lost&&state.route==='merchant'){
      /* The dossier's visible title: the section heading that names the
         establishment, else the identity heading where it is displayed. */
      var head=[document.querySelector('#manage .sec-head h2'),document.getElementById('op-dossier-heading')].find(function(x){return x&&x.getClientRects().length&&!x.closest('[hidden]');});
      if(head){if(!head.hasAttribute('tabindex'))head.setAttribute('tabindex','-1');head.focus();}
    }
  }
  function freshness(){var el=document.getElementById('op-freshness'), times=[state.now,state.data&&state.data.now].filter(Boolean), at=times.length?Math.min.apply(Math,times):0, stale=!at||Date.now()-at>90000;el.classList.toggle('stale',stale);el.textContent=state.live===false?L('Démonstration locale · aucune donnée opérationnelle en direct'):(at?L('Dernière lecture : ')+date(at)+(stale?L(' · données anciennes'):state.route==='merchant'?L(' · dossier actualisé automatiquement'):L(' · actualisation automatique hors saisie')):L('En attente d’une lecture confirmée'))+L(' · Journée métier : Afrique/Casablanca, 05 h');var badge=document.getElementById('mode-badge');if(badge&&state.live===true)badge.textContent=stale?L('D1 · ancien'):L('D1 · instantané');}
  var generation = 0;
  async function load(force) {
    if (state.live !== true) {
      render();
      return;
    }
    var g = ++generation, m = state.route === 'merchant' ? state.merchant : '';
    if (state.data && state.data.merchant !== m)
      state.data = null;
    state.loadError = null;
    state.loading = true;
    try {
      var result = await request('/workspace' + (m ? '?merchant=' + encodeURIComponent(m) : ''));
      if (g !== generation)
        return;
      state.data = result;
      state.more = {};
    }
    catch (err) {
      if (g !== generation)
        return;
      state.loadError = {
        code: err.code || 'request-failed',
        status: err.status || 0,
        action: err.status === 401 || err.status === 403 || err.status === 423 ? L('Accès opérateur refusé ou session expirée. Réauthentifiez-vous puis réessayez.')
          : err.status === 503 ? L('Service ou base indisponible. Vérifiez le déploiement puis réessayez.')
            : L('Réessayez ; si le problème persiste, vérifiez l’authentification, le déploiement et le réseau.')
      };
    }
    finally {
      if (g === generation) {
        state.loading = false;
        render();
      }
    }
  }
  async function owners() {
    try {
      var body = await request('/operators');
      if (!body || !Array.isArray(body.operators))
        throw new Error('malformed');
      state.operators = body.operators;
      state.operatorsError = false;
      render();
    }
    catch (_) {
      state.operators = [];
      state.operatorsError = true;
      render();
    }
  }
  function navigate() {
    var parts = location.hash.slice(1).split('/'), route = parts[0];
    if (route === 'merchant') {
      var m;
      try {
        m = decodeURIComponent(parts[1] || '');
      }
      catch (_) {
        m = '';
      }
      if (!client(m)) {
        if (state.clients.length)
          toast(L('Établissement introuvable.'));
        return;
      }
      state.route = 'merchant';
      state.tab = tabs[parts[2]] ? parts[2] : 'summary';
      var changed = state.merchant !== m;
      state.merchant = m;
      render();
      if (changed)
        bridge.open(m);
      load();
      return;
    }
    state.route = routes[route] ? route : 'today';
    state.merchant = '';
    state.filter = state.route === 'fleet' ? 'incidents' : 'all';
    bridge.close();
    render();
    load();
  }
  function openMerchant(m, t) {
    location.hash = 'merchant/' + encodeURIComponent(m) + '/' + (t || 'summary');
  }
  function toInput(ts) {
    if (!ts)
      return '';
    var d = new Date(Number(ts));
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  function field(label, html) {
    return '<label class="op-field">' + label + html + '</label>';
  }
  async function taskDialog(input) {
    var opener = document.activeElement, visibleTasks = function () {
      return Array.from(document.querySelectorAll('[data-op="task"]')).filter(function (b) {
        return !b.closest('[hidden]');
      });
    }, openerAt = visibleTasks().indexOf(opener);
    function restoreFocus() {
      var list = visibleTasks(), replacement = existing && list.find(function (b) {
        return b.dataset.value === t.id;
      });
      var next = openerAt >= 0 && list.length ? list[Math.min(openerAt, list.length - 1)] : null;
      var target = opener && opener.isConnected && !opener.closest('[hidden]') ? opener : replacement || next || document.getElementById('op-new-task');
      if (target)
        target.focus();
    }
    var t = input || {}, existing = !!t.version, id = t.id && existing ? t.id : crypto.randomUUID(), merchant = t.merchant || state.merchant;
    var dialog = document.createElement('dialog');
    dialog.className = 'op-dialog';
    dialog.setAttribute('aria-labelledby', 'op-dialog-title');
    var options = state.clients.filter(function (c) {
      return !c.demo;
    }).map(function (c) {
      return '<option value="' + esc(c.merchant) + '" ' + (c.merchant === merchant ? 'selected' : '') + '>' + esc(c.business || c.merchant) + '</option>';
    }).join('');
    var ownersHtml = L('<option value="">Sans responsable</option>')
      + (state.operatorsError && t.assignee ? '<option value="' + esc(t.assignee) + '" selected>' + esc(t.assignee) + '</option>' : '')
      + state.operators.map(function (o) {
      return '<option value="' + esc(o.id) + '" ' + (o.id === t.assignee ? 'selected' : '') + '>' + esc(o.label) + '</option>';
    }).join('');
    dialog.innerHTML = '<h2 id="op-dialog-title">' + (existing ? L('Mettre à jour le suivi') : L('Nouveau suivi'))
      + L('</h2><p>Une prochaine étape, un responsable, un résultat.</p><form class="op-form">')
      + field(L('Établissement'), '<select name="merchant" required ' + (existing || t.signal_key ? 'disabled' : '') + '>' + options + '</select>')
      + (existing
        ? '<p class="op-info">' + esc(t.title) + '</p>'
        : field(L('Prochaine étape'), '<input name="title" required maxlength="160" value="' + esc(t.title || '') + '">')
          + field(L('Contexte'), '<textarea name="detail" maxlength="2000">' + esc(t.detail || '') + '</textarea>'))
      + '<div class="op-form-row">'
      + field(L('Responsable'), '<select name="assignee">' + ownersHtml + '</select>')
      + field(L('Échéance'), '<input type="datetime-local" name="due" value="' + toInput(t.due_ts) + '">')
      + '</div>'
      + (existing
        ? field(L('État'), '<select name="status">' + ['open', 'in_progress', 'snoozed', 'resolved'].map(function (s) {
          return '<option value="' + s + '" ' + (s === t.status ? 'selected' : '') + '>' + labels[s] + '</option>';
        }).join('') + '</select>')
          + field(L('Reprendre le suivi le (si reporté)'), '<input type="datetime-local" name="snooze" value="' + toInput(t.snoozed_until) + '">')
          + field(L('Résultat / preuve (requis pour résoudre)'), '<textarea name="outcome" maxlength="2000">' + esc(t.outcome || '') + '</textarea>')
        : field(L('Priorité'), '<select name="priority">' + [1, 2, 3, 4].map(function (p) {
          return '<option value="' + p + '" ' + (p === (t.priority || 3) ? 'selected' : '') + '>'
            + ['', L('1 · Bloquant'), L('2 · À traiter'), L('3 · Suivi'), L('4 · Données à compléter')][p] + '</option>';
        }).join('') + '</select>'))
      + L('<p class="op-error" role="alert"></p><div class="op-form-actions"><button class="op-btn" type="button" data-cancel>Annuler</button><button class="op-btn primary" type="submit">Enregistrer</button></div></form>');
    document.body.appendChild(dialog);
    dialog.querySelector('[data-cancel]').onclick = function () {
      dialog.close();
    };
    dialog.onclose = function () {
      dialog.remove();
      restoreFocus();
    };
    dialog.addEventListener('keydown', function (e) {
      if (e.key === 'Escape')
        e.stopPropagation();
    });
    dialog.showModal();
    dialog.querySelector('form').onsubmit = async function (e) {
      e.preventDefault();
      var f = e.currentTarget, data = new FormData(f), submit = f.querySelector('[type=submit]'), error = f.querySelector('.op-error');
      var payload = {
        id: id,
        merchant: existing || t.signal_key ? t.merchant : data.get('merchant'),
        assignee: data.get('assignee'),
        due_ts: data.get('due') ? new Date(data.get('due')).getTime() : null
      };
      if (existing)
        Object.assign(payload, {
          version: t.version,
          status: data.get('status'),
          outcome: data.get('outcome'),
          snoozed_until: data.get('snooze') ? new Date(data.get('snooze')).getTime() : null
        });
      else
        Object.assign(payload, {
          title: data.get('title'),
          detail: data.get('detail'),
          priority: Number(data.get('priority')),
          signal_key: t.signal_key || null,
          source_ts: t.source_ts || 0
        });
      var outcomeEl = f.elements.outcome;
      error.id = 'op-dialog-error';
      function fail(msg, field) {
        error.textContent = msg;
        if (!field)
          return;
        field.setAttribute('aria-invalid', 'true');
        var ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (x) {
          return x && x !== error.id;
        });
        ids.push(error.id);
        field.setAttribute('aria-describedby', ids.join(' '));
        field.focus();
      }
      if (existing && data.get('status') === 'resolved' && !String(data.get('outcome') || '').trim()) {
        fail(L('Un résultat est requis pour clôturer.'), outcomeEl);
        return;
      }
      submit.disabled = true;
      error.textContent = '';
      try {
        var result = await request('/tasks', { method: existing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
        dialog.close();
        await load(true);
        restoreFocus();
        toast(result.replayed ? L('Ce signal dispose déjà d’un suivi.') : L('Suivi enregistré.'));
        if (result.replayed)
          taskDialog(result.task);
      }
      catch (err) {
        fail(err.message, err.code === 'outcome-required' || /résultat est requis/i.test(err.message) ? outcomeEl : null);
        if (err.code === 'version-conflict' || /nouvelle version/.test(err.message))
          load();
      }
      finally {
        submit.disabled = false;
      }
    };
    var outcomeInput = dialog.querySelector('[name="outcome"]');
    if (outcomeInput)
      outcomeInput.addEventListener('input', function () {
        if (!outcomeInput.value.trim())
          return;
        outcomeInput.removeAttribute('aria-invalid');
        var ids = (outcomeInput.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (x) {
          return x && x !== 'op-dialog-error';
        });
        if (ids.length)
          outcomeInput.setAttribute('aria-describedby', ids.join(' '));
        else
          outcomeInput.removeAttribute('aria-describedby');
      });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-op]');
    if (!b)
      return;
    var v = b.dataset.value, action = b.dataset.op;
    if (action === 'merchant')
      return openMerchant(v, b.dataset.tab);
    if (action === 'dossier-tab')
      return openMerchant(state.merchant, v);
    if (action === 'filter') {
      state.filter = v;
      render();
      return;
    }
    if (action === 'new')
      return taskDialog({ merchant: v });
    if (action === 'support')
      return window.dispatchEvent(new CustomEvent('kiwi:open-support', { detail: { merchant: v } }));
    if (action === 'task') {
      var t = queue(state.merchant, state.filter).find(function (t) {
        return t.id === v;
      });
      if (t)
        taskDialog(t.tracked || t);
      return;
    }
    if (action === 'step') {
      var step = onboardingSteps((client(v) || {}).type).find(function (s) {
        return s.key === b.dataset.step;
      }), t = rows('tasks', v).find(function (t) {
        return t.signal_key === step.key;
      });
      return taskDialog(t || { merchant: v, title: step.title, detail: step.detail, signal_key: step.key, priority: 3 });
    }
    if (action === 'segment') {
      var cs = state.clients.filter(function (c) {
        return !c.demo && P.commercial(c, Date.now()) === v;
      });
      root.innerHTML = notice() + card(labels[v], cs.length ? '<div class="op-card-body op-health-list">' + cs.map(function (c) {
        return link(c.merchant, 'commercial');
      }).join('') + '</div>' : empty(L('Aucun établissement'))) + button(L('Retour à la journée'), 'back');
      return;
    }
    if (action === 'more')
      return loadMore(v);
    if (action === 'back')
      render();
  });
  document.addEventListener('submit', async function (e) {
    var f = e.target.closest('[data-note]');
    if (!f)
      return;
    e.preventDefault();
    var merchant = f.dataset.note, body = f.elements.body.value.trim(), submit = f.querySelector('[type=submit]');
    if (!body)
      return;
    submit.disabled = true;
    try {
      await request('/notes', { method: 'POST', body: JSON.stringify({ id: pendingId('note', [merchant, body]), merchant: merchant, body: body }) });
      f.elements.body.value = '';
      settledId('note', [merchant, body]);
      await load(true);
      toast(L('Note enregistrée.'));
      var again = document.querySelector('#op-dossier-summary form[data-note] textarea[name="body"]');
      if (again)
        again.focus();
    }
    catch (err) {
      var noteError = f.querySelector('.op-error'), field = f.elements.body;
      noteError.textContent = err.message;
      field.setAttribute('aria-describedby', 'op-note-help op-note-error');
      field.focus();
      submit.disabled = false;
    }
  });
  document.getElementById('op-new-task').onclick = function () {
    taskDialog();
  };
  function search() {
    location.hash = 'clients';
    setTimeout(function () {
      var input = document.getElementById('cli-q');
      if (input)
        input.focus();
    }, 80);
  }
  document.getElementById('op-search-shortcut').onclick = search;
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      search();
    }
  });
  window.addEventListener('hashchange', navigate);
  window.addEventListener('kiwi:operator-data', function (e) {
    var initial = state.live === null;
    state.clients = e.detail.clients;
    state.now = e.detail.now;
    state.live = e.detail.live;
    if (state.route !== 'merchant')
      render();
    if (initial) {
      navigate();
      owners();
    }
  });
  window.addEventListener('kiwi:operator-overview', function (e) {
    state.overview = e.detail;
    if (state.route !== 'merchant')
      render();
  });
  window.addEventListener('kiwi:operator-select', function (e) {
    if (state.merchant !== e.detail.merchant)
      openMerchant(e.detail.merchant, 'summary');
    else {
      var key = focusKey(document.activeElement);
      dossierView();
      refocus(key);
    }
  });
  window.addEventListener('kiwi:operator-close', function () {
    if (state.route === 'merchant')
      location.hash = 'clients';
  });
  window.KiwiOperatorWorkspace = { refresh: load, untranslated: function () {
      return Object.keys(missed);
    } };
  Object.assign(state, bridge.snapshot());
  navigate();
  owners();
  document.getElementById('refresh').addEventListener('click', load);
  /* Téléphone : la barre du bas et les boutons du haut défilent de côté (admin-workspace.css).
     Ce que le clavier atteint s'y ramène dans l'écran, sinon le focus part hors champ (« Équipe », « Support »). */
  document.addEventListener('focusin', function (e) {
    var a = e.target && e.target.closest && e.target.closest('.op-navigation a, .operator-workspace .top-actions > *');
    if (!a)
      return;
    var n = a.parentElement, r = a.getBoundingClientRect(), nr = n.getBoundingClientRect();
    if (r.left < nr.left || r.right > nr.right)
      a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  function refreshSources() {
    if (state.operatorsError)
      owners();
    if (state.route === 'merchant') {
      if (bridge.refreshMetrics)
        bridge.refreshMetrics();
    }
    else
      bridge.refresh();
    load();
  }
  setInterval(function () {
    freshness();
    if (!document.hidden && !document.querySelector('dialog[open]')) {
      refreshSources();
    }
  }, 30000);
  document.addEventListener('visibilitychange', function () {
    freshness();
    if (!document.hidden && !document.querySelector('dialog[open]')) {
      refreshSources();
    }
  });
})();
