/* Candidate switching recomputes activations only; independent disclosures keep their camera anchor. */
(() => {
  const $ = id => document.getElementById(id);
  try {
    const base = new URL('.', document.currentScript.src), example = DIN_EXAMPLE;
    ModelAtlasNavigation.mount($('model-navigation'), {repo: 'din_demo', label: 'DIN'},
      MODEL_ATLAS_CATALOG, {adRoot: new URL('../', base)});
    for (const id of example.candidates) {
      const option = document.createElement('option'); option.value = id;
      option.textContent = example.items.find(item => item.id === id).name; $('candidate-choice').append(option);
    }
    let candidateId = example.initialCandidate, selected = 0, scene, initialized = false;
    const open = new Set(), svg = d3.select('#din-graph'), camera = svg.append('g').attr('class', 'din-camera');
    $('candidate-choice').value = candidateId;
    const zoom = d3.zoom().scaleExtent([.12, 3]).filter(event =>
      event.type === 'wheel' || !event.button && !event.target.closest('.din-stage,.din-behavior,.din-weight'))
      .on('zoom', event => {
        camera.attr('transform', event.transform); $('din-zoom').textContent = Math.round(event.transform.k * 100) + '%';
      });
    svg.call(zoom).on('dblclick.zoom', null);
    function fit() {
      if (!scene) return;
      const {width, height} = $('din-graph').getBoundingClientRect();
      const scale = Math.min((width - 32) / scene.width, (height - 32) / scene.height, 1.15);
      svg.call(zoom.transform, d3.zoomIdentity.translate((width - scene.width * scale) / 2,
        (height - scene.height * scale) / 2).scale(scale));
    }
    function render(focus) {
      const anchor = focus && document.querySelector(`[data-stage="${focus}"]`)?.getBoundingClientRect();
      scene = ModelAtlasDINGlyph.draw(camera.node(), example, candidateId, {open: [...open], selected,
        onToggle(id) { if (open.has(id)) open.delete(id); else open.add(id); render(id); },
        onSelect(index) {
          selected = index; render();
          document.querySelector(`.din-weight[data-history-index="${index}"]`)?.focus({preventScroll: true});
        },
      });
      $('din-graph').dataset.ready = 'true';
      if (!initialized) { initialized = true; fit(); }
      if (anchor) {
        const next = document.querySelector(`[data-stage="${focus}"]`).getBoundingClientRect(), t = d3.zoomTransform(svg.node());
        svg.call(zoom.transform, d3.zoomIdentity.translate(t.x + anchor.x - next.x, t.y + anchor.y - next.y).scale(t.k));
      }
      if (focus) document.querySelector(`[data-stage="${focus}"]`)?.focus({preventScroll: true});
      const r = scene.result, f = ModelAtlasDINGlyph.format, name = example.items.find(x => x.id === candidateId).name;
      $('din-status').textContent = `${name}. Weights: ${r.weights.map(f).join(', ')}. Interest: ${r.interest.map(f).join(', ')}. Toy click probability: ${f(r.probability)}. History and parameters unchanged.`;
    }
    $('candidate-choice').onchange = () => { candidateId = Number($('candidate-choice').value); render(); };
    $('din-fit').onclick = fit;
    $('din-minus').onclick = () => svg.call(zoom.scaleBy, .8);
    $('din-plus').onclick = () => svg.call(zoom.scaleBy, 1.25);
    $('source-toggle').onclick = () => $('source-dialog').showModal();
    $('close-source').onclick = () => $('source-dialog').close();
    $('din-graph').addEventListener('keydown', event => { if (event.key === '0') fit(); });
    $('din-export').onclick = () => {
      const clone = $('din-graph').cloneNode(true), live = [$('din-graph'), ...$('din-graph').querySelectorAll('*')];
      const copied = [clone, ...clone.querySelectorAll('*')];
      live.forEach((node, i) => {
        const style = getComputedStyle(node);
        for (const property of ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
          'font-family', 'font-size', 'font-weight', 'opacity']) copied[i].style.setProperty(property, style.getPropertyValue(property));
        copied[i].removeAttribute('tabindex');
      });
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('viewBox', `0 0 ${scene.width + 32} ${scene.height + 32}`);
      clone.setAttribute('width', scene.width + 32); clone.setAttribute('height', scene.height + 32);
      clone.querySelector('.din-camera').setAttribute('transform', 'translate(16,16)');
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], {type: 'image/svg+xml'}));
      const link = document.createElement('a'); link.href = url; link.download = 'din.svg'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    render();
    const observer = new ResizeObserver(fit); observer.observe($('din-graph'));
    addEventListener('pagehide', () => observer.disconnect(), {once: true});
  } catch (error) {
    $('din-error').hidden = false; $('din-error').textContent = 'DIN lesson failed: ' + error.message; console.error(error);
  }
})();
