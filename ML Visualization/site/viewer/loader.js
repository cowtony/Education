/* Classic scripts keep both file:// and localhost use working without a build. */
(() => {
  'use strict';
  const script = document.currentScript;
  const base = new URL('.', script.src);
  const revision = '0.6.18-20261130-reference-ports';
  const root = document.getElementById('model-atlas-root');
  if (!root || root.dataset.state) return;
  root.dataset.state = 'loading';
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.type = 'image/svg+xml';
  icon.sizes = 'any';
  icon.href = new URL('favicon.svg', base).href;
  icon.dataset.modelAtlasIcon = '';
  document.head.append(icon);
  function asset(name, style = false) {
    return new Promise((resolve, reject) => {
      const element = document.createElement(style ? 'link' : 'script');
      const url = new URL(name, base);
      url.searchParams.set('v', revision);
      const timer = setTimeout(() => reject(new Error('Timed out loading: ' + name)), 15000);
      element.onload = () => { clearTimeout(timer); resolve(); };
      element.onerror = () => { clearTimeout(timer); reject(new Error('Cannot load shared file: ' + name)); };
      if (style) { element.rel = 'stylesheet'; element.href = url.href; }
      else { element.src = url.href; element.async = false; }
      document.head.append(element);
    });
  }
  async function boot() {
    await asset('atlas.css', true);
    for (const name of ['model-components.js', 'schema.js', 'catalog.js']) await asset(name);
    window.MODEL_ATLAS = window.ModelAtlasComponents.expand(window.MODEL_ATLAS);
    window.ModelAtlasSchema.validateModel(window.MODEL_ATLAS);
    window.ModelAtlasSchema.validateCatalog(window.MODEL_ATLAS_CATALOG);
    for (const name of ['vendor/d3.min.js', 'vendor/dagre.min.js', 'math-text.js', 'tensor-glyph.js', 'activation-glyph.js', 'operator-glyph.js', 'normalization-glyph.js', 'loss-glyph.js', 'lesson-svg.js', 'recurrent-parts.js', 'lstm-glyph.js', 'lstm-cell-glyph.js', 'recurrent-network.js', 'recurrent-glyph.js', 'card-layout.js', 'spine-layout.js', 'local-input-layout.js', 'stage-layout.js', 'graph-index.js', 'reference-ports.js', 'edge-routing.js', 'search.js', 'navigation.js', 'shell.js', 'atlas.js']) await asset(name);
    let controller;
    function mount(model,state) {
      controller?.destroy();
      window.ModelAtlasShell(root,model,window.MODEL_ATLAS_CATALOG,{adRoot:new URL('../',base)});
      controller=window.ModelAtlasViewer.mount(model,{state});
      const batch=document.getElementById('rnn-batch-size');
      batch.onchange=()=>{
        const state=controller.snapshot();
        const next=window.ModelAtlasComponents.recurrentBatch(window.MODEL_ATLAS,Number(batch.value));
        window.ModelAtlasSchema.validateModel(next);mount(next,state);
        document.getElementById('rnn-batch-size').focus();
      };
    }
    mount(window.MODEL_ATLAS);
    root.dataset.state = document.getElementById('error').hidden ? 'ready' : 'error';
  }
  boot().catch(error => {
    root.dataset.state = 'error';
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'ML Visualization failed to load. ' + error.message + '. Check model-data.js and the sibling model_architecture_util directory.';
    message.style.cssText = 'padding:24px;line-height:1.8;color:#9d4928';
    root.replaceChildren(message);
  });
})();
