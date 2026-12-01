/* Navigation and interaction for the focused attention lesson. */
(() => {
  const $ = id => document.getElementById(id);
  try {
    const base = new URL('.', document.currentScript.src);
    const multihead = ATTENTION_EXAMPLE.mode === 'multihead';
    const encoder = ATTENTION_EXAMPLE.mode === 'encoder';
    const transformer = ATTENTION_EXAMPLE.mode === 'transformer';
    const example = transformer ? {...ATTENTION_EXAMPLE, queries: ModelAtlasTransformerMath.compute(ATTENTION_EXAMPLE).queries} :
      encoder ? {...ATTENTION_EXAMPLE, queries: ModelAtlasEncoderMath.compute(ATTENTION_EXAMPLE).queries} :
      multihead ? {...ATTENTION_EXAMPLE, queries: ModelAtlasMultiHeadMath.compute(ATTENTION_EXAMPLE).queries} :
      ModelAtlasAttentionMath.validateExample(ATTENTION_EXAMPLE);
    const self = example.mode === 'self', count = example.queries.length;
    const label = transformer ? 'Transformer' : encoder ? 'Transformer Encoder' : multihead ? 'Multi-Head Self-Attention' : self ? 'Self-Attention' : 'Attention';
    const glyph = transformer ? ModelAtlasTransformerGlyph : encoder ? ModelAtlasEncoderGlyph : multihead ? ModelAtlasMultiHeadGlyph : ModelAtlasAttentionGlyph;
    ModelAtlasNavigation.mount($('model-navigation'), {
      repo: transformer || encoder ? 'transformer_demo' : multihead ? 'multihead_attention_demo' : self ? 'self_attention_demo' : 'attention_demo', label,
    }, MODEL_ATLAS_CATALOG, {adRoot: new URL('../', base)});
    for (const [index, query] of example.queries.entries()) {
      const option = document.createElement('option'); option.value = query.id;
      option.textContent = example.mode === 'cross' ? `Query ${index + 1} · ${query.token}` : query.label;
      $('query-choice').append(option);
    }
    let queryId = example.initialQuery, selected = null, scene, initialized = false;
    const open = new Set(), svg = d3.select('#attention-graph'), camera = svg.append('g').attr('class', 'attention-camera');
    $('query-choice').value = queryId;
    const zoom = d3.zoom().scaleExtent([.15, 3]).filter(event => event.type === 'wheel' || !event.button && !event.target.closest('.attention-stage,.attention-source,.attention-vector'))
      .on('zoom', event => { camera.attr('transform', event.transform); $('attention-zoom').textContent = Math.round(event.transform.k * 100) + '%'; });
    svg.call(zoom).on('dblclick.zoom', null);
    function fit() {
      if (!scene) return;
      const {width, height} = $('attention-graph').getBoundingClientRect();
      const scale = Math.min((width - 32) / scene.width, (height - 32) / scene.height, 1.15);
      svg.call(zoom.transform, d3.zoomIdentity.translate((width - scene.width * scale) / 2, (height - scene.height * scale) / 2).scale(scale));
    }
    function render(focus) {
      const anchor = focus && document.querySelector(`.attention-stage-toggle[data-stage="${focus}"]`)?.getBoundingClientRect();
      const query = example.queries.find(query => query.id === queryId);
      const queryIndex = example.queries.indexOf(query) + 1;
      ModelAtlasMathText.set($('attention-dimensions'), transformer ?
        `1 encoder + 1 decoder · Post-Norm · Inspect target ${queryIndex - 1}` : encoder ?
        `Post-Norm · 1 layer · Highlight position ${example.positions[queryIndex - 1]} · No mask` : multihead ?
        `2 heads · 3 token positions · Highlight position ${queryIndex}` : self ?
        `Shared e+p → Q, K, V · Highlight q_:${queryIndex} · No mask` :
        `Toy e+p inputs · Separate source/query positions · Highlight q_:${queryIndex}`);
      scene = glyph.draw(camera.node(), example, query, {open: [...open], selected,
        onToggle(id) {
          if (open.has(id)) open.delete(id); else open.add(id);
          if (/^(read|weights)\.\d$/.test(id)) {
            queryId = example.queries[Number(id.split('.')[1])].id;
            $('query-choice').value = queryId;
          }
          render(id);
        },
        onSelect(index, matrix) {
          selected = selected === index ? null : index; render();
          (document.querySelector(`[data-vector="${matrix}"]`) || document.querySelector(`[data-matrix="${matrix}"] [data-source-index="${index}"]`))?.focus({preventScroll: true});
        },
        onQuery(id, vector) {
          queryId = id; $('query-choice').value = id; render();
          document.querySelector(`[data-vector="${vector}"]`)?.focus({preventScroll: true});
        },
      });
      $('clear-source').disabled = selected === null;
      $('attention-graph').dataset.ready = 'true';
      if (!initialized) { initialized = true; fit(); }
      if (anchor) {
        const next = document.querySelector(`.attention-stage-toggle[data-stage="${focus}"]`).getBoundingClientRect();
        const current = d3.zoomTransform(svg.node());
        svg.call(zoom.transform, d3.zoomIdentity.translate(current.x + anchor.x - next.x, current.y + anchor.y - next.y).scale(current.k));
      }
      if (focus) document.querySelector(`.attention-stage-toggle[data-stage="${focus}"]`)?.focus({preventScroll: true});
      const outputType = transformer ? 'next-token distributions' : encoder ? 'encoder output columns' : multihead ? 'output vectors' : 'contexts';
      $('attention-status').textContent = `All ${count} ${outputType} are visible. Highlighting ${query.label}: [${scene.result.context.map(glyph.format).join(', ')}].`;
    }
    $('query-choice').onchange = () => { queryId = $('query-choice').value; render(); };
    $('clear-source').onclick = () => { selected = null; render(); };
    $('attention-fit').onclick = fit;
    $('attention-minus').onclick = () => svg.call(zoom.scaleBy, .8);
    $('attention-plus').onclick = () => svg.call(zoom.scaleBy, 1.25);
    $('source-toggle').onclick = () => $('source-dialog').showModal();
    $('close-source').onclick = () => $('source-dialog').close();
    $('attention-graph').addEventListener('keydown', event => {
      if (event.key === 'Escape') { selected = null; render(); }
      if (event.key === '0') fit();
    });
    $('attention-export').onclick = () => {
      const clone = $('attention-graph').cloneNode(true);
      const live = [$('attention-graph'), ...$('attention-graph').querySelectorAll('*')], copied = [clone, ...clone.querySelectorAll('*')];
      for (let i = 0; i < live.length; i++) {
        const style = getComputedStyle(live[i]);
        for (const property of ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'font-family', 'font-size', 'font-weight', 'opacity']) copied[i].style.setProperty(property, style.getPropertyValue(property));
        copied[i].removeAttribute('tabindex');
      }
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('viewBox', `0 0 ${scene.width + 32} ${scene.height + 32}`);
      clone.setAttribute('width', scene.width + 32); clone.setAttribute('height', scene.height + 32);
      clone.querySelector('.attention-camera').setAttribute('transform', 'translate(16,16)');
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], {type: 'image/svg+xml'}));
      const link = document.createElement('a'); link.href = url;
      link.download = transformer ? 'transformer.svg' : encoder ? 'transformer-encoder.svg' : multihead ? 'multihead-self-attention.svg' : self ? 'self-attention.svg' : 'attention.svg'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    render();
    const observer = new ResizeObserver(() => fit()); observer.observe($('attention-graph'));
    addEventListener('pagehide', () => observer.disconnect(), {once: true});
  } catch (error) {
    $('attention-error').hidden = false; $('attention-error').textContent = 'Attention lesson failed: ' + error.message;
    console.error(error);
  }
})();
