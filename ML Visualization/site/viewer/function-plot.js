/* Shared finite function plots: one domain/scale, explicit no-fill, optional probe. */
(function(root) {
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs = {}, text) {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function extent(series, extra = []) {
    const values = [...extra, ...series.flatMap(s => s.points.map(p => p.y))];
    if (!values.length || !values.every(Number.isFinite)) throw new Error('Plot values must be finite');
    let lo = Math.min(...values), hi = Math.max(...values);
    if (hi - lo < 1e-8) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * .12;
    return [lo - pad, hi + pad];
  }
  function geometry(domain, range, {width = 760, height = 300, compact = false} = {}) {
    if (![...domain, ...range, width, height].every(Number.isFinite) || domain[0] >= domain[1] ||
        range[0] >= range[1] || width < 80 || height < 60) throw new Error('Invalid plot geometry');
    const box = {x: compact ? 12 : 51, y: compact ? 6 : 17,
      width: width - (compact ? 20 : 72), height: height - (compact ? 17 : 52)};
    const x = value => box.x + (value - domain[0]) / (domain[1] - domain[0]) * box.width;
    const y = value => box.y + (range[1] - value) / (range[1] - range[0]) * box.height;
    return {width, height, box, x, y};
  }
  function ticks(range) {
    const desired = (range[1] - range[0]) / 5;
    const base = 10 ** Math.floor(Math.log10(desired));
    const step = [1, 2, 3, 5, 10].map(x => x * base).find(x => x >= desired);
    const values = [];
    for (let i = Math.ceil(range[0] / step); i <= Math.floor(range[1] / step); i++) values.push(i === 0 ? 0 : i * step);
    return values;
  }
  function draw(svg, series, {domain, range = extent(series, [0]), probe, probes = [], ...options}) {
    if (series.some(s => !s.points.length || s.points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y)))) throw new Error('Invalid plot series');
    const p = geometry(domain, range, options), g = el('g', {class: 'function-plot', 'data-domain': domain.join(','),
      'data-range': range.join(',')});
    svg.setAttribute('viewBox', `0 0 ${p.width} ${p.height}`); svg.replaceChildren(g);
    const text = (value, x, y, anchor = 'middle') => g.append(el('text', {class: 'function-plot-tick', x, y, 'text-anchor': anchor}, value));
    const line = (x1, y1, x2, y2, cls) => g.append(el('path', {class: cls, d: `M${x1},${y1}L${x2},${y2}`, fill: 'none', style: 'fill:none'}));
    const {box: b} = p;
    const tick = value => String(Number(value.toFixed(2)));
    if (!options.compact) {
      for (const v of ticks(range)) {
        line(b.x, p.y(v), b.x + b.width, p.y(v), 'function-plot-grid');
        text(tick(v), b.x - 9, p.y(v) + 4, 'end');
      }
      for (const v of [domain[0], domain[0] / 2, 0, domain[1] / 2, domain[1]]) {
        if (v >= domain[0] && v <= domain[1]) text(tick(v), p.x(v), b.y + b.height + 21);
      }
      text('x', b.x + b.width + 13, b.y + b.height + 21);
    }
    if (range[0] <= 0 && range[1] >= 0) line(b.x, p.y(0), b.x + b.width, p.y(0), 'function-plot-axis');
    if (domain[0] <= 0 && domain[1] >= 0) line(p.x(0), b.y, p.x(0), b.y + b.height, 'function-plot-axis');
    for (const s of series) {
      const path = el('path', {class: 'function-plot-curve ' + s.kind,
        'data-series': s.id, 'data-point-count': s.points.length,
        d: s.points.map((point, i) => `${i ? 'L' : 'M'}${p.x(point.x)},${p.y(point.y)}`).join(''),
        fill: 'none', style: 'fill:none', ...(s.color ? {stroke: s.color} : {})});
      path.append(el('title', {}, s.label || s.id)); g.append(path);
    }
    if (probe !== undefined) {
      if (!Number.isFinite(probe) || probe < domain[0] || probe > domain[1]) throw new Error('Probe outside plot domain');
      line(p.x(probe), b.y, p.x(probe), b.y + b.height, 'function-plot-probe');
      for (const point of probes) {
        if (!Number.isFinite(point.y)) throw new Error('Invalid probe value');
        const node = el('circle', {class: 'function-plot-point ' + point.kind, cx: p.x(probe), cy: p.y(point.y),
          r: options.compact ? 2.6 : 4, ...(point.color ? {stroke: point.color, fill: point.color} : {})});
        node.append(el('title', {}, point.label || tick(point.y))); g.append(node);
      }
    }
    return p;
  }
  const api = {extent, geometry, ticks, draw};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasFunctionPlot = api;
})(globalThis);
