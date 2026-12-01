/* The same catalog navigation serves model diagrams and teaching pages. */
(function(root) {
  function entries(model, catalog, adRoot, currentURL) {
    const items = catalog.slice();
    if (!items.some(item => item.repo === model.repo)) items.push({repo: model.repo, label: model.label, path: null});
    return items.map(item => ({repo: item.repo, label: item.label,
      url: item.path ? new URL(item.path, adRoot).href : currentURL, selected: item.repo === model.repo}));
  }
  function mount(select, model, catalog, {adRoot, currentURL = window.location.href}) {
    select.replaceChildren();
    for (const item of entries(model, catalog, adRoot, currentURL)) {
      const option = document.createElement('option');
      option.textContent = item.label; option.value = item.url; option.selected = item.selected;
      option.dataset.repo = item.repo; select.append(option);
    }
    select.onchange = () => window.location.assign(select.value);
  }
  const api = {entries, mount};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasNavigation = api;
})(globalThis);
