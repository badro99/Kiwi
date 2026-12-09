/* assets/demo-banking/toast.js · the toast of the two banking demos (demoBanking.html and
   demoBankingBlue.html). Each page used to carry its own identical copy and both set
   window.kw_toast; this file is now its one owner, loaded just before each page's script. */
(function(){
  function toast(title, opts={}) {
    const t = document.createElement('div');
    t.className = `toast ${opts.type||'info'}`;
    const ico = { success:'✓', info:'i', warn:'!', danger:'⚠' }[opts.type||'info'] || 'i';
    t.innerHTML = `<div class="ti">${ico}</div><div class="tb"><div class="tm">${title}</div>${opts.desc?`<div class="ts">${opts.desc}</div>`:''}</div>`;
    document.querySelector('#toasts').appendChild(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, opts.duration || 2800);
  }
  window.kw_toast = toast;
})();
