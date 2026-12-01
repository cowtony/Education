/* Keep the lesson logo linked to this collection, including after a batch change. */
(() => {
  'use strict';
  const home = new URL('index.html', document.currentScript.src).href;
  function connect() {
    const wordmark = document.querySelector('.appbar .wordmark');
    if (!wordmark || wordmark.closest('[data-public-home]')) return;
    let link = wordmark.closest('a');
    if (!link) {
      link = document.createElement('a'); link.className = 'model-brand';
      link.style.cssText = 'display:flex;align-items:center;gap:8px;color:inherit;text-decoration:none';
      const mark = wordmark.previousElementSibling;
      wordmark.before(link);
      if (mark?.classList.contains('mark')) link.append(mark);
      link.append(wordmark);
    }
    link.href = home; link.dataset.publicHome = 'true';
    link.setAttribute('aria-label', 'ML Visualization home');
  }
  connect();
  new MutationObserver(connect).observe(document.body, {childList:true, subtree:true});
})();
