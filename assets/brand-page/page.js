(function(){
  var root=document.documentElement, reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* colour cards: real hex, click to copy */
  function hex(c){var m=c.match(/\d+(\.\d+)?/g);if(!m)return'';return'#'+m.slice(0,3).map(function(n){return('0'+Math.round(+n).toString(16)).slice(-2)}).join('').toUpperCase();}
  var toast=document.createElement('div');toast.className='bk-toast';toast.setAttribute('role','status');document.body.appendChild(toast);var tt;
  function say(t,sw){toast.textContent='';var i=document.createElement('i');if(sw)i.style.setProperty('--sw',sw);toast.appendChild(i);toast.appendChild(document.createTextNode(t));toast.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){toast.classList.remove('on')},1800);}
  document.querySelectorAll('.color').forEach(function(el){
    var h=hex(getComputedStyle(el).backgroundColor);if(!h)return;
    el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label',(el.querySelector('.n')||{textContent:'Couleur'}).textContent+' '+h+', copier le code');
    var hh=el.querySelector('.h');if(hh&&/^var\(/.test(hh.textContent.trim()))hh.textContent=h+' · '+hh.textContent.trim();
    function copy(){var done=function(){say(h+' copié',h)};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(h).then(done,done)}else{done()}}
    el.addEventListener('click',copy);el.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();copy()}});
  });
  /* index nav follows the section in view */
  var links=[].slice.call(document.querySelectorAll('.index-nav-inner a[href^="#"]')),map={};
  links.forEach(function(a){map[a.getAttribute('href').slice(1)]=a});
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;links.forEach(function(a){a.classList.remove('is-active')});var a=map[e.target.id];if(a){a.classList.add('is-active');a.scrollIntoView({block:'nearest',inline:'center',behavior:reduce?'auto':'smooth'})}})},{rootMargin:'-35% 0px -60% 0px'});
    Object.keys(map).forEach(function(id){var n=document.getElementById(id);if(n)io.observe(n)});
    /* gentle reveal */
    if(!reduce){
      root.classList.add('js-rv');
      var sel='.sec-head,.logo-cell,.color,.rule,.type-row';var items=[].slice.call(document.querySelectorAll(sel));
      items.forEach(function(n){var sib=[].indexOf.call(n.parentNode.children,n);n.classList.add('rv');n.style.setProperty('--d',Math.min(sib,6)*45+'ms')});
      var ro=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');ro.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px'});
      items.forEach(function(n){ro.observe(n)});
    }
  }
})();
