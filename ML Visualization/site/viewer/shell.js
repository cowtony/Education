/* Shared canvas-first shell. Model text and navigation use DOM APIs. */
window.ModelAtlasShell = function renderModelAtlasShell(root, model, catalog, options) {
  root.innerHTML = `
<header class="appbar">
  <div class="model-switcher"><span class="mark" aria-hidden="true"></span><span class="wordmark">ML Visualization</span><select id="model-navigation" aria-label="Select model"></select></div>
  <div class="main-actions">
    <label id="batch-control" class="batch-control" hidden>Batch size <select id="rnn-batch-size" aria-label="Batch size"></select></label>
    <button id="outline-toggle" aria-expanded="false" aria-controls="outline" title="Search features, modules, shapes and source (/)">Search / Outline</button>
    <button id="expand-level">Expand level</button>
    <button id="collapse-all">Collapse all</button>
    <button id="concat-overview" hidden>Concat view</button>
  </div>
  <div class="aux-actions">
    <button id="inspector-toggle" aria-expanded="false" aria-controls="inspector">Details</button>
    <details id="view-menu" class="view-menu"><summary>View / Export</summary><div class="view-options">
      <label><input id="dimensions" type="checkbox" checked>Show shape</label>
      <label><input id="training" type="checkbox">Training losses</label>
      <label id="reference-mode-option" hidden><input id="reference-wires" type="checkbox">Show long reference wires</label>
      <label><input id="motion" type="checkbox" checked>View transitions</label>
      <label><input id="show-minimap" type="checkbox">Minimap</label>
      <button id="export-svg">Export full SVG</button>
    </div></details>
    <button id="about-toggle" aria-haspopup="dialog" aria-controls="about">About</button>
  </div>
</header>
<main class="canvas-app">
  <h1 id="page-title" class="sr-only">Model architecture</h1>
  <div class="studio">
    <section class="canvas-panel" aria-label="Interactive model architecture">
      <div class="canvas" id="canvas">
        <div id="semantic-legend" class="semantic-legend" aria-label="Diagram colors" hidden></div>
        <svg id="graph" role="group" aria-label="Bottom-to-top model architecture" tabindex="0"><title>Inputs below, outputs above. Click to expand; drag to pan; scroll to zoom.</title><defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 1 1 L 8 5 L 1 9" fill="none" stroke="#91a994" stroke-width="1.3"/></marker></defs><g id="camera"><g id="connections"></g><g id="nodes"></g></g></svg>
        <div class="viewport-controls"><button id="fit" class="fit" title="Show the full model (0)">Fit all</button><button id="focus-selected" class="fit" title="Zoom to the selected module">Focus</button><button id="zoom-out" aria-label="Zoom out">−</button><span id="zoom-label">100%</span><button id="zoom-in" aria-label="Zoom in">+</button></div>
        <div class="canvas-caption" id="view-caption"></div>
        <svg id="minimap" class="minimap" aria-label="Model minimap" hidden></svg>
        <div id="error" class="error" hidden></div>
      </div>
    </section>
    <aside class="outline drawer" id="outline" aria-label="Model outline" hidden>
      <div class="panel-title"><span>Search / Outline <b id="outline-count"></b></span><button id="close-outline" aria-label="Close outline">×</button></div>
      <div class="search-wrap"><input id="search" type="search" aria-label="Search features, modules, shapes or source" aria-controls="tree" aria-describedby="search-help" placeholder="Feature, module, shape, source…" autocomplete="off"><button id="clear-search" aria-label="Clear search" hidden>×</button></div>
      <p class="search-help" id="search-help">Combine keywords · ↑ ↓ choose · Enter locates</p>
      <p class="search-summary" id="search-summary" role="status" aria-live="polite" hidden></p>
      <div id="tree" class="tree"></div>
    </aside>
    <aside class="inspector drawer" id="inspector" aria-label="Module details" hidden>
      <div class="panel-title"><span>Details <span id="depth-label">L0</span></span><button id="close-inspector" aria-label="Close details">×</button></div>
      <nav class="breadcrumbs" id="breadcrumbs" aria-label="Module path"></nav>
      <div class="inspector-scroll" id="inspector-scroll">
        <div class="type-badge" id="detail-tag"></div>
        <h2 id="detail-title"></h2><p class="desc" id="detail-description"></p>
        <div class="shape-box"><small>SHAPE / CONTRACT</small><code id="detail-shape"></code></div>
        <div id="detail-equation" class="tensor-equation" hidden></div>
        <div id="detail-tensors" class="tensor-details" hidden></div>
        <div id="concat-order" class="concat-order" hidden></div>
        <dl class="detail-facts" id="detail-facts" hidden></dl>
        <section id="parameter-uses" hidden></section>
        <section id="input-reference-details" hidden></section>
        <section id="detail-context" hidden><h3>Context</h3><p class="explanation" id="detail-analogy"></p></section>
        <div class="caution" id="detail-caution"></div>
        <h3>Source</h3><div id="detail-sources"></div><button id="copy-source" class="copy">Copy source paths</button>
        <p id="source-availability" class="source-note">Paths are relative to the repository. Snapshot line numbers may change.</p>
        <span class="sr-only" id="selected-position"></span>
      </div>
    </aside>
  </div>
</main>
<dialog id="about" aria-labelledby="about-title">
  <div class="panel-title"><h2 id="about-title">About ML Visualization</h2><button id="close-about" aria-label="Close about">×</button></div>
  <p class="eyebrow" id="repo-name"></p><p id="subtitle"></p><div class="metrics" id="metrics"></div>
  <div id="about-legend" class="legend-items"><span><i class="swatch"></i>Features</span><span><i class="swatch" style="background:#527da0"></i>Sequences</span><span><i class="swatch" style="background:#788c4e"></i>Backbone</span><span><i class="swatch" style="background:#b57148"></i>Prediction</span></div>
  <p id="flow-description">Solid lines show forward dependencies; dashed lines show supervision. Flow runs bottom to top, with concatenation ordered left to right.</p>
  <p id="model-note"></p><p id="model-boundary"></p>
  <p>Click to drill down: modules → operations → tensor diagrams. Click an open title or its minus to collapse the deepest level in that branch. Other details stay open. Tensor diagrams are details, not extra model operations.</p>
  <p>Connections follow their source-declared endpoints. Collapsed modules summarize hidden connections; expanded containers connect their visible child nodes directly. A container is not a tensor concatenation. Labels retain source-backed dimensions and symbols; block counts are illustrative. This offline viewer does not read weights or run training.</p>
  <p class="source-note">ML Visualization · Local D3 + Dagre · Source-based reference, not a migration acceptance report.</p>
</dialog>
<div class="sr-only" id="status" role="status" aria-live="polite"></div>
`;
  window.ModelAtlasNavigation.mount(document.getElementById('model-navigation'), model, catalog, options);
  if(model.view?.batchSizes) {
    document.getElementById('batch-control').hidden=false;
    const select=document.getElementById('rnn-batch-size');
    for(const size of model.view.batchSizes) {const item=document.createElement('option');item.value=size;item.textContent=size;select.append(item);}
    select.value=model.groups.find(n=>n.recurrentCell).recurrentCell.batchSize;
  }
  if (model.sourceSnapshot) {
    document.getElementById('source-availability').textContent = 'Internal diagram snapshot. Training source files are not included; paths and file fingerprints preserve provenance. Recheck against your own checkout before editing a model.';
  }
  if (model.view?.flowHint) {
    document.getElementById('graph').setAttribute('aria-label', model.view.flowHint);
    document.querySelector('#graph > title').textContent = model.view.flowHint + '. Click to inspect; drag to pan; scroll to zoom.';
    document.getElementById('flow-description').textContent = model.view.flowHint + '. Dimmed paths are still real dependencies; styling emphasizes this lesson’s focus.';
  }
};
