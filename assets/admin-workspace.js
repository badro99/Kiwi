(function(){
  'use strict';
  var P=window.KiwiAdminPolicy, bridge=window.KiwiOperator;
  var B=window.KiwiConsoleBoard;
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
  var routes={today:L('Aujourd’hui'),support:L('Support'),demos:L('Démos'),clients:L('Clients'),followups:L('Suivis et notes'),onboarding:L('Accompagnement'),directory:L('Annuaire'),glovo:'Glovo',site:'Site',introductions:L('Introductions'),fleet:L('Parc'),revenue:L('Revenus'),health:L('Santé'),operators:L('Équipe'),articles:L('Articles d’aide')};
  /* Les pages de travail de assets/admin/desk*.js : même coque, elles se dessinent dans #op-desk. */
  var DESK={support:1,articles:1,demos:1,directory:1,glovo:1,site:1,introductions:1,followups:1,onboarding:1,operators:1,health:1};
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function date(ts){return ts?new Date(Number(ts)).toLocaleString(locale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):L('Non observé');}
  function money(n){return Number(n||0).toLocaleString(locale(),{maximumFractionDigits:2}).replace(/\u202f/g, '\u00a0');}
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
  /* « 1 vente(s) refusée(s) » → « 1 vente refusée » : le nombre qui précède accorde la suite. */
  function tidy(s){var n=0;return String(s==null?'':s).replace(/(\d+)(?=[\s\u00a0]+[^\s\d])|\(s\)/g,function(x,d){if(d){n=+d;return x;}return n>1?'s':'';});}
  function localSignal(s){return Object.assign({},s,{title:tidy(policyText(s.title)),detail:tidy(policyText(s.detail))});}
  function onboardingSteps(type){return P.onboarding(type).map(localSignal);}
  function healthOf(c){var h=P.storeHealth(c,{caisseSync:rows('caisseSync',c.merchant),zChecks:rows('zChecks',c.merchant),conflicts:rows('conflicts',c.merchant),activity:rows('activity',c.merchant),errors:rows('errors',c.merchant)},Date.now());h.problems=h.problems.map(function(problem){if(language()!=='fr'&&h.z&&problem.startsWith('Z du '))return L('Z du ')+day(h.z.business_day)+L(' · écart ')+money((Number(h.z.reported_cents)-Number(h.z.server_cents))/100)+' MAD'+(h.z.missing_count?' · '+h.z.missing_count+' '+L('vente(s) absente(s) du serveur.'):'')+(h.z.blocked_count?' · '+h.z.blocked_count+' '+L('bloquée(s)'):'');return policyText(problem);}).map(tidy);h.watch=h.watch.map(policyText).map(tidy);return h;}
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
    rows('unpaidTables').forEach(function(r){add('unpaid-table',r,L('Table fermée sans encaissement'),L('Table ')+(r.table_no||'?')+' · '+(Number(r.orders)||0)+' '+L(Number(r.orders)>1?'commandes impayées':'commande impayée')+' · '+money(Number(r.unpaid_mad)||0)+' MAD. '+L('Fermée')+(r.closed_actor_name?L(' par ')+r.closed_actor_name:'')+L(' le ')+date(r.updated_ts)+L('. Demander au gérant si l’addition a été payée hors caisse ; sinon l’encaisser.'),2);});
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
  /* La file de tous les clients se lit boutique par boutique : le nom une fois, puis ses sujets. */
  function byShop(q,m){
    if(m)return q;
    var order=[];q.forEach(function(t){if(order.indexOf(t.merchant)<0)order.push(t.merchant);});
    return order.reduce(function(out,shop){return out.concat(q.filter(function(t){return t.merchant===shop;}));},[]);
  }
  function taskRows(m){var q=byShop(queue(m,state.filter),m);return '<div class="op-tabs">'+[['all',L('À faire')],['incidents',L('Incidents')],['mine',L('Mes suivis')],['due',L('En retard')],['unassigned',L('Sans responsable')],['snoozed',L('Reportés')],['resolved',L('Résolus')]].map(function(f){return '<button data-op="filter" data-value="'+f[0]+'" aria-pressed="'+(state.filter===f[0])+'">'+f[1]+'</button>';}).join('')+'</div><div class="op-queue">'+(q.length?q.map(function(t,i){var tid='op-task-'+(m?'dossier':'day')+'-'+i,owner=state.operators.find(function(o){return o.id===t.assignee;});return '<article class="op-task'+(!m&&i&&q[i-1].merchant===t.merchant?' again':'')+'" data-key="row-'+esc(t.id)+'"><span class="op-priority p'+t.priority+'" role="img" aria-label="'+L('Priorité')+' '+t.priority+'"></span><div><h4 class="op-task-title" id="'+tid+'">'+esc(t.title)+'</h4>'+link(t.merchant,t.tab)+'<p>'+esc(t.detail)+'</p><div class="op-task-meta">'+chip(t.status?labels[t.status]:L('Signal à qualifier'),t.priority===1?'bad':'')+'<span>'+esc(owner?owner.label:t.assignee||L('Sans responsable'))+'</span>'+(t.due_ts?L('<span>Échéance : ')+date(t.due_ts)+'</span>':'')+(t.outcome?L('<span>Résultat : ')+esc(t.outcome)+'</span>':'')+'</div></div><div class="op-task-actions">'+button(t.version||t.tracked?L('Mettre à jour'):L('Suivre'),'task',t.id).replace('<button ','<button aria-describedby="'+tid+'" ')+(t.tab?'<button class="op-btn quiet" data-op="merchant" data-value="'+esc(t.merchant)+'" data-tab="'+t.tab+'" aria-describedby="'+tid+L('">Examiner</button>'):'')+'</div></article>';}).join(''):empty(L('Rien dans cette vue'),L('Les sources indisponibles ne sont pas comptées comme résolues.')))+'</div>';}
  function healthSummary(){
    var names=Object.keys(sources).filter(function(k){return k!=='board'||!(state.data&&state.data.merchant);}), missing=names.filter(function(k){return !available(k);}).length;
    return '<details class="op-sources" data-key="sources"><summary>'+(missing?missing+' '+L('sources indisponibles'):names.length+' '+L('sources lues'))+'</summary><div class="op-health-list">'+names.map(function(k){return '<div class="op-health-line"><span>'+sources[k]+'</span><b class="'+(!available(k)?'unknown':'')+'">'+(available(k)?rows(k).length+(state.data.sources[k].truncated?'+':''):L('Indisponible'))+'</b></div>';}).join('')+'</div></details>';
  }
  /* ── Aujourd'hui ──────────────────────────────────────────────────────────
     Un verdict, l'argent du jour, le dernier ticket de chaque boutique, et en face les
     boutiques qui demandent quelqu'un. Tout vient des mêmes faits que le tableau détaillé. */
  function attention(q){
    var open=q||queue('','all');
    return state.clients.filter(function(c){return !c.demo&&P.access(c)!=='suspended';}).map(function(c){
      var h=healthOf(c), mine=open.filter(function(t){return t.merchant===c.merchant&&!t.version;}), urgent=mine.filter(function(t){return t.priority===1;});
      var reasons=h.problems.concat(h.watch);
      if(!h.problems.length)reasons=urgent.map(function(t){return t.title;}).concat(h.watch);
      return {client:c,health:h,level:h.level==='good'&&urgent.length?'warn':h.level,reasons:reasons,signal:mine[0],more:mine.length};
    });
  }
  function tickets(list){
    var rank={bad:0,warn:1,good:2,idle:2}, now=Date.now(), before=state.lastSeen||{}, seen={};
    /* L'ordre se décide à l'arrivée sur la page : une ligne ne change pas de place sous le doigt. */
    var order=state.order||list.slice().sort(function(a,b){return rank[a.level]-rank[b.level]||(b.client.today_amount||0)-(a.client.today_amount||0)||(b.health.last||0)-(a.health.last||0);}).map(function(x){return x.client.merchant;});
    list.forEach(function(x){if(order.indexOf(x.client.merchant)<0)order.push(x.client.merchant);});
    if(state.data||state.live===false)state.order=order;
    var out=list.slice().sort(function(a,b){return order.indexOf(a.client.merchant)-order.indexOf(b.client.merchant);}).map(function(x){
      var c=x.client,h=x.health,last=h.last,short=shortAgo(last), z=h.z;seen[c.merchant]=last;
      var facts=[last?L('Dernière vente : ')+date(last):L('Aucune vente reçue'),(c.today_count||0)+' '+L((c.today_count||0)===1?'vente aujourd’hui':'ventes aujourd’hui'),h.tills?h.live+' / '+h.tills+' '+L('caisses vues en 24 h'):L('Aucune caisse suivie')].concat(z&&z.status==='matched'?[L('Z du ')+day(z.business_day)+' · '+L('concorde')]:[]);
      return {merchant:c.merchant,name:c.business||c.merchant,level:x.level,last:last,age:short,amount:money(Math.round(c.today_amount||0)),sold:last>(before[c.merchant]||Infinity),tab:x.level==='bad'||x.level==='warn'?'diagnostics':'summary',
        bad:x.reasons.length,tip:x.reasons.concat(facts),label:' MAD'+(x.reasons.length?' · '+x.reasons[0]:'')};
    });
    state.lastSeen=seen;
    return '<section class="lt'+(state.allTickets?' all':'')+'" data-key="board" aria-label="'+esc(L('Le dernier ticket'))+'">'+B.html(out,now,{title:L('Le dernier ticket'),hint:L('Il recule avec le temps, et revient à droite à chaque vente.'),count:out.length+' '+L(out.length>1?'établissements':'établissement'),axis:[L('24 h'),L('6 h'),L('1 h'),L('15 min'),L('maintenant')],amount:L('Aujourd’hui'),all:L('Tous les établissements')+' · '+out.length})+'</section>';
  }
  function shortAgo(ts){
    if(!ts)return L('jamais');
    var m=Math.max(0,Math.round((Date.now()-ts)/60000));
    return m<1?L('à l’instant'):m<60?m+' '+L('min'):m<1440?Math.floor(m/60)+' '+L('h'):Math.floor(m/1440)+' '+L('j');
  }
  function workColumn(list,q){
    var rank={bad:0,warn:1}, hot=list.filter(function(x){return x.level in rank;}).sort(function(a,b){return rank[a.level]-rank[b.level];}), next=q.filter(function(t){return t.version;}).sort(function(a,b){return (a.due_ts||Infinity)-(b.due_ts||Infinity);});
    var rest=q.filter(function(t){return !t.version;}).length;
    return '<aside class="td-work" data-key="work"><section><h3>'+L('À examiner')+'</h3>'+(hot.length?hot.slice(0,6).map(function(x){
      var m=x.client.merchant, id='td-hot-'+m;
      return '<article class="td-item l-'+x.level+'" data-key="hot-'+esc(m)+'"><i class="lt-ic '+(x.level==='bad'?'error':'warning')+'"></i><div><button type="button" class="td-why" id="'+esc(id)+'" data-op="merchant" data-value="'+esc(m)+'" data-tab="diagnostics">'+esc(x.reasons[0])+'<small><bdi>'+esc(x.client.business||m)+'</bdi>'+(x.client.city?' · '+esc(x.client.city):'')+(x.reasons.length>1?' · +'+(x.reasons.length-1):'')+'</small></button></div>'+(x.signal?button(L('Suivre'),'task',x.signal.id,'quiet').replace('<button ','<button aria-describedby="'+esc(id)+'" '):'')+'</article>';
    }).join(''):'<p class="td-calm">'+(state.data?L('Aucune boutique ne demande d’aide.'):L('En attente d’une lecture confirmée'))+'</p>')+(hot.length>6?'<p class="td-more">+'+(hot.length-6)+' '+L('autres, marquées sur le tableau')+'</p>':'')+'</section>'
      +'<section><h3>'+L('Prochains suivis')+'</h3>'+(next.length?next.slice(0,4).map(function(t){
      var owner=state.operators.find(function(o){return o.id===t.assignee;}), late=t.due_ts&&t.due_ts<Date.now();
      return '<article class="td-item" data-key="next-'+esc(t.id)+'"><i class="lt-ic schedule'+(late?' late':'')+'"></i><div><button type="button" class="td-why" data-op="task" data-value="'+esc(t.id)+'">'+esc(t.title)+'<small><bdi>'+esc(name(t.merchant))+'</bdi> · '+esc(owner?owner.label:t.assignee||L('Sans responsable'))+(t.due_ts?' · <span'+(late?' class="late"':'')+'>'+esc(date(t.due_ts))+'</span>':'')+'</small></button></div></article>';
    }).join(''):'<p class="td-calm">'+(available('tasks')?L('Aucun suivi en cours.'):L('Lecture indisponible'))+'</p>')+'</section>'
      +'<button type="button" class="td-all" data-op="queue">'+L('Toute la file')+' · '+(rest+next.length)+'</button></aside>';
  }
  function today(){
    var real=state.clients.filter(function(c){return !c.demo;}), q=queue('','all'), list=attention(q);
    var bad=list.filter(function(x){return x.level==='bad';}).length, warn=list.filter(function(x){return x.level==='warn';}).length;
    var sum=real.reduce(function(n,c){return n+(c.today_amount||0);},0), count=real.reduce(function(n,c){return n+(c.today_count||0);},0), sold=real.filter(function(c){return c.today_count>0;}).length;
    var first=list.filter(function(x){return x.level===(bad?'bad':'warn');})[0], partial=!state.data||Object.keys(sources).some(function(k){return !available(k);});
    var verdict=!real.length?L('Aucun établissement actif'):bad||warn?[bad?bad+' '+L('à traiter'):'',warn?warn+' '+L('à surveiller'):''].filter(Boolean).join(language()==='ar'?'، ':', '):partial?L('Lecture incomplète'):L('Aucun incident détecté');
    return notice()+'<section class="td-head" data-key="head"><div><h2 class="td-verdict '+(bad?'bad':warn?'warn':'')+'">'+esc(verdict)+'</h2><p>'+(first?'<bdi>'+esc(first.client.business||first.client.merchant)+'</bdi> · '+esc(first.reasons[0]||''):partial?esc(L('Un résultat absent n’est pas un résultat sain.')):esc(L('Ventes, caisses et clôtures concordent.')))+'</p></div>'
      +'<div class="td-money"><strong><bdi>'+money(Math.round(sum))+'</bdi> <small>MAD</small></strong><p>'+(count?'<bdi>'+money(count)+'</bdi> '+L(count>1?'ventes':'vente')+' · '+sold+' '+L('boutiques sur')+' '+real.length+' · '+L('journée en cours'):L('Aucune vente depuis 05 h'))+'</p></div></section>'
      +'<div class="td-main">'+tickets(list)+workColumn(list,q)+'</div>'
      +'<details class="td-detail" data-key="detail"><summary>'+L('Tous les faits, boutique par boutique')+'</summary>'+storeHealth()+'</details>'
      +'<div class="op-columns" id="op-file"><div>'+card(L('Votre file de travail'),taskRows(''))+'</div><aside class="op-aside">'+boardCard()+card(L('Parcours client'),'<div class="op-card-body op-lifecycle">'+[['pending',L('Accès en attente'),L('Activation à examiner')],['trial',L('En essai'),L('Préparer le prochain point')],['expired',L('Échéance dépassée'),L('Vérifier le renouvellement')],['unpriced',L('Conditions à compléter'),L('Ne signifie pas accès bloqué')]].map(function(x){var n=real.filter(function(c){return P.commercial(c,Date.now())===x[0];}).length;return '<button data-op="segment" data-value="'+x[0]+'"><span>'+x[1]+'<small>'+x[2]+'</small></span><b>'+n+'</b></button>';}).join('')+'</div>')+healthSummary()+'</aside></div>';
  }
  function quarantineCard(m){
    var list=rows('quarantine',m);
    if(!list.length&&available('quarantine'))return '<p class="op-line" data-key="quarantine"><b>'+L('Opérations à valider par le propriétaire')+'</b> '+L('Aucune opération en attente')+'</p>';
    return card(L('Opérations à valider par le propriétaire'),list.length?'<div class="op-card-body">'+list.map(function(r){return '<p>'+link(r.merchant,'diagnostics')+' · '+esc(r.kind==='refund'?L('Remboursement'):L('Vente'))+' · '+esc(money(r.amount_cents/100))+L(' MAD · ')+date(r.ts)+'<small>'+esc(r.id)+' · '+esc(r.method)+' · '+esc(r.reason)+(r.last_error?' · '+esc(r.last_error):'')+'</small></p>';}).join('')+'</div>':empty(available('quarantine')?L('Aucune opération en attente'):L('Lecture indisponible'),L('La caisse conserve sa copie tant que la décision n’est pas réglée.')),L('Copie serveur durable, sans limite d’âge. Seul le propriétaire peut décider.'));
  }
  function financialFleet(m){
    var seen=new Set(), list=[];
    rows('caisseSync',m).forEach(function(row){
      if(row.app!=='caisse'||!row.deviceId)return;
      var key=row.merchant+':'+row.deviceId;if(seen.has(key))return;seen.add(key);
      list.push({merchant:row.merchant,deviceId:String(row.deviceId),sync:row.sync,updated:row.updated_ts});
    });
    var REASONS={'amount-mismatch':L('montant différent sur le serveur'),'sale-conflict':L('une vente différente existe déjà')};
    function stuck(r){var x=r.sync||{};return (Number(x.blocked)||0)*1e6+(Number(x.total)||0);}
    /* Ce qui est bloqué d'abord, puis ce qui attend, puis les caisses à jour. */
    list.sort(function(a,b){return stuck(b)-stuck(a)||(b.updated||0)-(a.updated||0);});
    var body=list.length?L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="Synchronisation financière des caisses"><table class="op-table op-health-table"><thead><tr><th>Établissement / caisse</th><th>Ventes non confirmées</th><th>Dernier acquittement</th><th>Observation</th></tr></thead><tbody>')+list.map(function(r){
      var s=r.sync||{},n=Math.max(0,Number(s.total)||0),blocked=Math.max(0,Number(s.blocked)||0);
      var why=(s.lastStatus||s.lastError?[[s.lastStatus?L('Erreur HTTP')+' '+s.lastStatus:'',s.lastError].filter(Boolean).join(' · ')]:[]).concat((s.blockedEntries||[]).map(function(b){return (Number(b.amountCents)/100).toFixed(2)+L(' MAD · ')+(b.method?b.method+' · ':'')+(b.ts?date(b.ts)+' · ':'')+(REASONS[b.reason]||b.reason)+' · '+b.id;}));
      return '<tr class="lvl-'+(blocked?'bad':n?'warn':'good')+'"><td>'+link(r.merchant,'diagnostics')+'<small>'+esc(r.deviceId)+'</small></td><td data-phone="'+L('Aucune vente en attente')+'" data-label="'+L('Ventes non confirmées')+'">'+(!r.sync?L('Inconnu'):blocked?'<b class="op-bad">'+esc(blocked)+' '+L(blocked>1?'ventes bloquées':'vente bloquée')+'</b><small>'+esc(n)+' '+L('en attente')+(s.oldestPendingAt?' · '+L('depuis')+' '+date(s.oldestPendingAt):'')+'</small>':n?esc(n)+(s.oldestPendingAt?'<small>'+L('depuis')+' '+date(s.oldestPendingAt)+'</small>':''):'<span class="op-muted">'+L('Aucune')+'</span>')+why.map(function(x){return '<small>'+esc(x)+'</small>';}).join('')+'</td><td data-phone="'+(s.lastAcknowledgedAt?L('Acquittée le')+' '+esc(date(s.lastAcknowledgedAt)):'')+'" data-label="'+L('Dernier acquittement')+'">'+date(s.lastAcknowledgedAt)+'</td><td class="op-seen" data-label="'+L('Observation')+'">'+date(r.updated)+'</td></tr>';
    }).join('')+'</tbody></table></div>':empty(available('caisseSync')?L('Aucune caisse n’a signalé son état financier'):L('État financier indisponible'),L('Un appareil connecté ne prouve jamais que ses ventes sont enregistrées.'));
    return card(L('Synchronisation financière des caisses'),body,L('Déclaré par chaque caisse : connectée ≠ synchronisée. Le Z et le journal central tranchent.'));
  }
  function fleet(m){var list=rows('bridges',m);return (rows('quarantine',m).length?quarantineCard(m)+financialFleet(m):financialFleet(m)+quarantineCard(m))+card(L('Relais d’impression'),list.length?L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="Relais d’impression"><table class="op-table op-health-table"><thead><tr><th>Établissement / relais</th><th>Version</th><th>Dernière observation</th></tr></thead><tbody>')+list.map(function(r){return '<tr><td>'+link(r.merchant,'diagnostics')+'<small>'+esc(r.name||r.id)+'</small></td><td data-label="'+L('Version')+'">'+esc(r.platform||L('Non renseignée'))+'<small>'+esc(r.version||L('Version inconnue'))+'</small>'+(r.behind?'<small class="behind"><b>'+esc(L('À mettre à jour'))+' → '+esc(r.behind)+'</b></small>':'')+'</td><td data-label="'+L('Dernière observation')+'">'+date(r.last_seen_ts)+'<small>'+((Date.now()-r.last_seen_ts)<120000?L('Observation récente'):L('Présence actuelle inconnue'))+'</small></td></tr>';}).join('')+'</tbody></table></div>':empty(available('bridges')?L('Aucun relais dans ce périmètre'):L('Relais indisponibles'),L('La connexion et la sortie papier sont deux vérifications distinctes.')))+errorList(m)+card(L('Événements à examiner'),taskRows(m),L('Relais cloud uniquement. Les impressions locales ne sont pas toutes observables ici.'));}
  function onboarding(m){var cs=m?[client(m)]:state.clients.filter(function(c){return !c.demo;});return cs.filter(Boolean).map(function(c){var steps=onboardingSteps(c.type), done=steps.filter(function(s){return rows('tasks',c.merchant).some(function(t){return t.signal_key===s.key&&t.status==='resolved';});}).length;return card(c.business||c.merchant,steps.map(function(s,i){var task=rows('tasks',c.merchant).find(function(t){return t.signal_key===s.key;}), finished=task&&task.status==='resolved';return '<div class="op-step"><span class="op-step-number '+(finished?'done':'')+'">'+(finished?'✓':i+1)+'</span><div class="op-step-body"><h4>'+esc(s.title)+'</h4><p>'+esc(s.detail)+'</p>'+(task?'<p>'+esc(finished?task.outcome:labels[task.status])+'</p>':'')+'<button class="op-btn" data-op="step" data-value="'+esc(c.merchant)+'" data-step="'+s.key+'">'+(task?L('Mettre à jour'):L('Commencer le suivi'))+'</button></div></div>';}).join(''),done+' / '+steps.length+L(' étapes confirmées · ')+(c.type||L('commerce')));}).join('');}
  var PLANS={basic:'Basic',plus:'Plus',pro:'Pro',ultra:'Ultra',ultimate:'Ultimate'};
  function revenue(){
    var mrr=state.overview&&state.overview.mrr, contributions=mrr&&mrr.contributions||[], split={}, today=P.civilDate(Date.now());
    contributions.forEach(function(c){if(c.amount>0)(split[c.plan]=split[c.plan]||{amount:0,n:0},split[c.plan].amount+=c.amount,split[c.plan].n++);});
    var plans=Object.keys(PLANS).filter(function(k){return split[k];}), total=plans.reduce(function(n,k){return n+split[k].amount;},0);
    /* Ce que le chiffre ne compte pas, dit à côté de lui. */
    var gaps=mrr?[mrr.untariffed?mrr.untariffed+' '+L(mrr.untariffed>1?'établissements':'établissement')+' '+L('sans tarif'):'',mrr.customStores?mrr.customStores+' '+L('sur devis'):'',mrr.suspended?mrr.suspended+' '+L('suspendus')+' (−'+money(mrr.suspendedAmount)+' MAD)':''].filter(Boolean):[];
    /* Fins d'essai et d'abonnement : dépassées, puis à trente jours. */
    var ends=state.clients.filter(function(c){return !c.demo&&P.access(c)!=='suspended';}).map(function(c){var trial=c.subscription_kind==='trial', end=trial?c.trial_end:c.subscription_end;return end&&{c:c,trial:trial,end:end,days:Math.round((Date.parse(end+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000)};}).filter(function(x){return x&&x.days<=30;}).sort(function(a,b){return a.days-b.days;});
    return notice()+'<section class="rv-lead" data-key="lead"><div><p class="rv-k">'+L('Revenu mensuel configuré')+'</p><p class="rv-v"><bdi>'+(mrr?money(mrr.total):'…')+'</bdi> <small>'+L('MAD / mois')+'</small></p>'+(gaps.length?'<p class="rv-gaps">'+gaps.join(' · ')+'</p>':'')
      +(total?'<div class="rv-split" aria-hidden="true">'+plans.map(function(k){return '<i class="p-'+k+'" style="flex-grow:'+split[k].amount+'"></i>';}).join('')+'</div><ul class="rv-plans">'+plans.map(function(k){return '<li><i class="p-'+k+'"></i><b>'+PLANS[k]+'</b><span><bdi>'+money(split[k].amount)+'</bdi> MAD · '+split[k].n+' '+L(split[k].n>1?'établissements':'établissement')+'</span></li>';}).join('')+'</ul>':'')
      +'<details class="rv-ledger" data-key="ledger"><summary>'+L('Détail par établissement')+'</summary>'+L('<p class="op-info">Montants mensuels configurés pour les contrats actifs. Les accès en attente, essais, contrats futurs et échus sont exclus. Ce n’est ni une facture ni une preuve d’encaissement. Sans montant convenu, le tarif du plan est compté ; un contrat sur devis sans montant est compté sans tarif.</p>')
      +(contributions.length?L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="Périmètre du MRR"><table class="op-table"><thead><tr><th>Établissement</th><th>Situation</th><th class="num">Contribution MAD/mois</th></tr></thead><tbody>')+contributions.map(function(c){return '<tr><td>'+link(c.merchant,'commercial')+'</td><td>'+esc(c.status==='active'?L('Payant configuré'):labels[c.status]||c.status)+'</td><td class="num">'+(c.amount==null?L('Non comptabilisé'):money(c.amount))+'</td></tr>';}).join('')+'</tbody></table></div>':empty(L('Détail indisponible'),L('La version de la source ne fournit pas les contributions.')))+'</details></div>'
      +'<aside><h3>'+L('Échéances')+'</h3>'+(ends.length?ends.map(function(x){return '<article class="td-item" data-key="end-'+esc(x.c.merchant)+'"><i class="lt-ic schedule'+(x.days<0?' late':'')+'"></i><div><button type="button" class="td-why" data-op="merchant" data-value="'+esc(x.c.merchant)+'" data-tab="commercial">'+esc(x.c.business||x.c.merchant)+'<small>'+(x.trial?L('Fin d’essai'):L('Fin d’abonnement'))+' · '+esc(day(x.end))+' · <span'+(x.days<0?' class="late"':'')+'>'+(x.days<0?L('dépassée'):x.days===0?L('aujourd’hui'):L('dans')+' '+x.days+' '+L('j'))+'</span></small></button></div></article>';}).join(''):'<p class="td-calm">'+L('Aucune échéance dans les trente jours.')+'</p>')+'</aside></section>';
  }
  function errorList(m){
    var entries=rows('errors',m), unmatched=entries.filter(function(e){return !client(e.merchant)||client(e.merchant).demo;}).length;
    var description=unmatched?unmatched+L(' rapport(s) hors dossiers clients réels. Attribution à vérifier ; aucun client n’est deviné.'):L('Rapports reçus dans les 7 derniers jours. Les compteurs peuvent couvrir des occurrences antérieures.');
    var body=entries.length?L('<div class="op-table-wrap" tabindex="0" role="region" aria-label="Erreurs applicatives reçues"><table class="op-table op-health-table"><thead><tr><th>Établissement</th><th>Erreur</th><th>Fichier / version</th><th>Occurrences</th><th>Dernière réception</th></tr></thead><tbody>')+entries.map(function(e){var c=client(e.merchant),file=String(e.file||L('Fichier inconnu')).split(/[?#]/)[0];return '<tr><td>'+(c&&!c.demo?link(e.merchant,'diagnostics'):esc(c?L('Démonstration'):e.merchant?L('Dossier non reconnu'):L('Non attribué')))+'</td><td data-label="'+L('Erreur')+'">'+esc(e.message||L('Message non transmis'))+'</td><td data-label="'+L('Fichier / version')+'">'+esc(file)+'<small>'+esc(e.version||L('Version inconnue'))+'</small></td><td class="num" data-label="'+L('Occurrences')+'">'+esc(e.count||1)+'</td><td data-label="'+L('Dernière réception')+'">'+date(e.last_seen_ts)+'</td></tr>';}).join('')+'</tbody></table></div>':empty(available('errors')?L('Aucun rapport reçu dans ce périmètre'):L('Erreurs indisponibles'),L('Cela ne prouve pas l’absence d’erreurs sur les appareils.'));
    return card(L('Erreurs applicatives reçues'),body,description);
  }
  function timeline(m){var items=rows('notes',m).map(function(n){return {body:n.body,actor:n.actor,ts:n.ts,kind:L('Note')};}).concat(rows('events',m).map(function(e){var detail=e.detail;try{var d=JSON.parse(detail);detail=d.outcome||L('Statut : ')+(labels[d.after.status]||d.after.status);}catch(_){}return {body:detail,actor:e.actor,ts:e.ts,kind:e.action==='created'?L('Suivi créé'):L('Suivi mis à jour')};})).sort(function(a,b){return b.ts-a.ts;});return items.length?'<div class="op-card-body">'+items.map(function(i){return '<article class="op-timeline-item"><small>'+esc(i.kind)+' · '+esc(i.actor)+' · '+date(i.ts)+'</small><p>'+esc(i.body)+'</p></article>';}).join('')+'</div>':empty(L('Pas encore de notes ou de suivi'),L('Les anciennes actions de configuration restent dans l’onglet Historique.'));}
  function dossierView(){var c=client(state.merchant);if(!c)return;var el=document.getElementById('op-dossier-tabs');/* Redessinées seulement quand la section ou la langue change : une liste ouverte au téléphone ne se referme pas toute seule. */
    var at=state.tab+language();if(el.at!==at||!el.firstChild)el.innerHTML='<select id="op-dossier-pick" class="crm-sort" aria-label="'+L('Section du dossier')+'">'+Object.keys(tabs).map(function(t){return '<option value="'+t+'"'+(state.tab===t?' selected':'')+'>'+tabs[t]+'</option>';}).join('')+'</select>'+Object.keys(tabs).map(function(t){return '<button data-op="dossier-tab" data-value="'+t+'" aria-pressed="'+(state.tab===t)+'">'+tabs[t]+'</button>';}).join('');el.at=at;document.querySelectorAll('[data-dossier-panel]').forEach(function(p){p.hidden=p.dataset.dossierPanel!==state.tab;});
    /* Sous le nom : qui c'est. Puis, dans la synthèse, les quatre faits qu'on vient chercher. */
    document.getElementById('op-dossier-who').innerHTML=[c.type&&c.type[0].toUpperCase()+c.type.slice(1),c.city,c.owner_name||c.name,PLANS[c.plan]||c.plan,c.phone,c.owner||c.email,P.access(c)==='active'&&P.commercial(c,Date.now())==='active'?'':labels[P.access(c)==='active'?P.commercial(c,Date.now()):P.access(c)]].filter(Boolean).map(function(x){return '<bdi>'+esc(x)+'</bdi>';}).join(' · ')+' · <code>'+esc(c.merchant)+'</code>';
    var health=healthOf(c), z=health.z, tasks=state.tab==='summary'?queue(c.merchant,'all'):[], lead=tasks[0], head=state.tab!=='summary'?'':'<div class="op-now"><section class="op-lead">'+(lead?'<i class="lt-ic '+(lead.priority===1?'error':'warning')+'"></i>':'')+'<div><h3>'+esc(lead?lead.title:L('Aucun sujet en attente'))+'</h3><p>'+esc(lead?lead.detail||'':L('Confirmer avec le commerçant que son parcours habituel fonctionne.'))+'</p>'+(tasks.length>1?button('+'+(tasks.length-1)+' '+L(tasks.length>2?'autres sujets':'autre sujet'),'dossier-tab','tasks','quiet'):'')+'</div><div class="op-lead-act">'+button(L('Ouvrir le support'),'support',c.merchant)+button(L('Ajouter un suivi'),'new',c.merchant,'primary')+'</div></section><dl class="op-facts"><div><dt>'+L('Aujourd’hui')+'</dt><dd>'+money(c.today_amount)+' MAD<small>'+(c.today_count||0)+' '+L((c.today_count||0)===1?'vente':'ventes')+'</small></dd></div><div><dt>'+L('Dernière vente')+'</dt><dd>'+esc(shortAgo(c.last_ts))+'<small>'+(c.last_ts?esc(date(c.last_ts)):L('Aucune vente reçue'))+'</small></dd></div><div><dt>'+L('Caisses')+'</dt><dd'+(health.blocked?' class="bad"':'')+'>'+health.live+' / '+health.tills+'<small>'+(health.blocked?health.blocked+L(' bloquée(s)'):L('vues en 24 h'))+'</small></dd></div><div><dt>'+L('Dernier Z')+'</dt><dd'+(z&&z.status!=='matched'?' class="bad"':'')+'>'+(z?esc(day(z.business_day)):L('Aucun'))+'<small>'+(!z?L('Aucune clôture reçue'):z.status==='matched'?L('concorde'):L('écart ')+money((z.reported_cents-z.server_cents)/100)+' MAD')+'</small></dd></div></dl></div>';
    var body='';
    if(state.tab==='summary'){body='<div class="op-dossier-grid"><div>'+card(L('Journal de relation'),timeline(c.merchant))+'</div><aside>'+card(L('Ajouter une note'),'<form class="op-form op-card-body" data-note="'+esc(c.merchant)+L('"><label class="op-field">Note interne<textarea name="body" maxlength="4000" required aria-describedby="op-note-help" placeholder="Échange, décision, engagement…"></textarea></label><p class="op-field-help" id="op-note-help">Visible par l’équipe opérateur. Ne pas ajouter de PIN, mot de passe ou donnée de paiement.</p><p class="op-error" id="op-note-error" role="alert"></p><button class="op-btn primary" type="submit" ')+(!available('notes')?'disabled':'')+L('>Enregistrer la note</button></form>'))+'</aside></div>';}
    if(state.tab==='tasks')body=card(L('Suivis de l’établissement'),taskRows(c.merchant));
    if(state.tab==='onboarding')body=onboarding(c.merchant);
    if(state.tab==='diagnostics')body=fleet(c.merchant);
    var note=dossier.querySelector('form[data-note]');
    if(state.tab==='summary'&&note&&note.dataset.note===state.merchant){
      var fresh=document.createElement('div');fresh.innerHTML=body;
      var panel=dossier.querySelector('.op-dossier-grid > div');
      if(panel){panel.innerHTML=fresh.querySelector('.op-dossier-grid > div').innerHTML;var now=dossier.querySelector('.op-now');if(now)now.outerHTML=head;return;}
    }
    dossier.innerHTML=head+notice()+body;
  }
  function place(){return location.hash.slice(1).split('/').map(function(x){try{return decodeURIComponent(x);}catch(_){return '';}});}
  function render(){
    var key=focusKey(document.activeElement);
    var meta=routes[state.route]||L('Dossier');
    document.body.dataset.workspace=state.route;document.body.dataset.dossierTab=state.tab;document.getElementById('op-page-name').textContent=meta;
    document.querySelectorAll('.op-navigation a').forEach(function(a){if(a.hash==='#'+(state.route==='articles'?'support':state.route))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    root.hidden=state.route==='merchant'||!!DESK[state.route];
    if(state.route==='merchant')dossierView();else if(state.route==='today')B.morph(root,today());else if(state.route==='fleet')B.morph(root,notice()+fleet(''));else if(state.route==='revenue')B.morph(root,revenue());else if(!DESK[state.route])B.morph(root,notice());
    window.dispatchEvent(new CustomEvent('kiwi:operator-route',{detail:{route:state.route,parts:place(),clients:state.clients,operators:state.operators,data:state.data,steps:onboardingSteps}}));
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
    if(el.id==='op-dossier-pick')return '#op-dossier-pick';
    var op=el.closest('[data-op]');
    if(op)return '[data-op="'+CSS.escape(op.dataset.op)+'"][data-value="'+CSS.escape(op.dataset.value||'')+'"]'+(op.dataset.tab?'[data-tab="'+CSS.escape(op.dataset.tab)+'"]':'');
    var form=el.closest('form[data-note]');
    return form&&el.name?'form[data-note] [name="'+CSS.escape(el.name)+'"]':null;
  }
  function refocus(key){
    var a=document.activeElement, lost=!a||a===document.body||!a.isConnected||!!a.closest('[hidden]');
    if(key&&!lost&&a.matches(key))return;
    var next=key&&Array.from(document.querySelectorAll(key)).find(function(x){return !x.closest('[hidden]');});
    if(next){if(next!==a)next.focus();return;}
    if(lost&&state.route==='merchant'){
      /* The dossier's visible title: the section heading that names the
         establishment. */
      var head=document.querySelector('#manage .sec-head h2');
      if(head){if(!head.hasAttribute('tabindex'))head.setAttribute('tabindex','-1');head.focus();}
    }
  }
  function freshness(){
    var el=document.getElementById('op-freshness'), times=[state.now,state.data&&state.data.now].filter(Boolean), at=times.length?Math.min.apply(Math,times):0, stale=!at||Date.now()-at>90000;
    el.classList.toggle('stale',stale&&state.live===true);
    el.textContent=state.live===false?L('Démonstration locale'):!at?L('En attente d’une lecture confirmée'):stale?L('Dernière lecture : ')+date(at)+L(' · données anciennes'):L('Actualisé à')+' '+new Date(at).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'});
    el.title=L('Journée métier : Afrique/Casablanca, 05 h')+(state.route==='merchant'?' '+L('· dossier actualisé automatiquement'):'');
  }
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
      if (!m)
        state.fleet = result;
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
      if (changed) {
        document.documentElement.scrollTop = 0;
        bridge.open(m);
      }
      load();
      return;
    }
    /* D'un sujet à l'autre dans la même page de travail : ni relecture, ni retour en haut.
       Tant que rien n'a été lu, on lit : la page ouverte par son adresse attendait sinon 30 s. */
    if (DESK[route] && state.route === route && state.data) {
      render();
      return;
    }
    state.route = routes[route] ? route : 'today';
    state.merchant = '';
    document.documentElement.scrollTop = 0;
    state.filter = state.route === 'fleet' ? 'incidents' : 'all';
    state.order = null;
    /* Au retour d'un dossier, la dernière lecture de tout le parc, jamais celle d'un seul client. */
    if (state.data && state.data.merchant)
      state.data = state.fleet || null;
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
    if (action === 'all-tickets') {
      state.allTickets = true;
      render();
      return;
    }
    if (action === 'queue') {
      var file = document.getElementById('op-file');
      if (file)
        file.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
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
    function go(route) {
      return function () {
        location.hash = route;
      };
    }
    function press(id) {
      return function () {
        document.getElementById(id).click();
      };
    }
    var shops = state.clients.filter(function (c) {
      return !c.demo;
    }).slice().sort(function (a, b) {
      return (b.last_ts || 0) - (a.last_ts || 0);
    }).map(function (c, i) {
      return { group: L('Établissements'), label: c.business || c.merchant,
        sub: [c.city, c.owner_name || c.name].filter(Boolean).join(' · '),
        more: [c.merchant, c.owner, c.email, c.phone, c.type].join(' '),
        first: i < 6,
        run: function () {
          openMerchant(c.merchant, 'summary');
        }, altLabel: L('Tableau de bord'), alt: function () {
          bridge.dashboard(c.merchant);
        } };
    });
    var pages = Object.keys(routes).map(function (r) {
      return { group: L('Aller à'), label: routes[r], first: true, run: go(r) };
    });
    var acts = [['op-new-task', L('Nouveau suivi')], ['refresh', L('Rafraîchir')], ['quit', L('Quitter')]].map(function (a) {
      return { group: L('Agir'), label: a[1], first: true, run: press(a[0]) };
    });
    var found = { items: [] };
    window.dispatchEvent(new CustomEvent('kiwi:operator-search', { detail: found }));
    window.dispatchEvent(new CustomEvent('kiwi:operator-palette', { detail: { items: shops.concat(pages, acts, found.items), words: { placeholder: L('Rechercher ou agir'), none: L('Rien ne correspond') } } }));
  }
  document.getElementById('op-search-shortcut').onclick = search;
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && String(e.key || '').toLowerCase() === 'k') {
      e.preventDefault();
      search();
      return;
    }
    /* J et K parcourent la file, S ouvre le suivi ; Entrée reste le bouton lui-même. */
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || e.target.closest && e.target.closest('input,textarea,select,[contenteditable]'))
      return;
    var k = String(e.key || '').toLowerCase(), list = k === 'j' || k === 'k' || k === 's' ? Array.from(document.querySelectorAll('.op-queue .op-task')).filter(function (x) {
      return x.getClientRects().length;
    }) : [];
    if (!list.length)
      return;
    var here = list.indexOf(document.activeElement && document.activeElement.closest && document.activeElement.closest('.op-task'));
    e.preventDefault();
    if (k === 's') {
      if (here >= 0)
        list[here].querySelector('[data-op="task"]').click();
      return;
    }
    var to = list[here < 0 ? 0 : Math.max(0, Math.min(list.length - 1, here + (k === 'j' ? 1 : -1)))];
    (to.querySelector('[data-op="merchant"].op-btn') || to.querySelector('button')).focus();
    to.scrollIntoView({ block: 'nearest' });
  });
  var more = document.getElementById('op-more');
  function moreOpen(on) {
    document.body.classList.toggle('op-more-open', on);
    more.setAttribute('aria-expanded', String(on));
  }
  if (more) {
    more.onclick = function () {
      moreOpen(!document.body.classList.contains('op-more-open'));
    };
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#op-more'))
        moreOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape')
        moreOpen(false);
    });
  }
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
  window.addEventListener('kiwi:operator-task', function (e) {
    taskDialog(e.detail);
  });
  window.addEventListener('kiwi:operator-refresh', function (e) {
    Promise.all([load(true), owners()]).then(e.detail.done, e.detail.done);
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
  document.addEventListener('change', function (e) {
    if (e.target.id === 'op-dossier-pick')
      openMerchant(state.merchant, e.target.value);
  });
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
