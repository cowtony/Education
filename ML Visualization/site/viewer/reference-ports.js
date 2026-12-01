/* Named input connectors are views of real edges, never extra model operations. */
(function(root) {
  'use strict';
  function collect(graph, edges, visibleIds) {
    const visible = new Set(visibleIds), byTarget = new Map();
    const resolve = id => graph.lineage(id).reverse().find(n => visible.has(n.id))?.id;
    for (const edge of edges) {
      if (!edge.reference) continue;
      const from = resolve(edge.from), to = resolve(edge.to);
      if (!from || !to || from === to) continue;
      if (!byTarget.has(to)) byTarget.set(to, new Map());
      const sources = byTarget.get(to);
      if (!sources.has(edge.from)) sources.set(edge.from, {source: edge.from, target: to, sourceVisible: from, edges: []});
      sources.get(edge.from).edges.push(edge);
    }
    return new Map([...byTarget].map(([id, sources]) => [id, [...sources.values()]]));
  }

  function plan(item, references, graph, measure, wrap) {
    if (!references?.length) return null;
    const summarized = item.node.children.length > 0 && references.length > 4;
    const entries = summarized ? [{summary: true, references, title: references.length + ' input references', shape: ''}] :
      references.map(ref => ({...ref, references: [ref], title: graph.byId.get(ref.source).title, shape: graph.byId.get(ref.source).shape}));
    const font = {family: 'sans', size: 11, weight: 600};
    const shapeFont = {family: 'mono', size: 10, weight: 400};
    const width = Math.ceil(Math.min(224, Math.max(144, ...entries.map(e =>
      Math.max(measure(e.title, font), measure(e.shape, shapeFont)) + 34))));
    let y = 0;
    for (const entry of entries) {
      entry.lines = wrap(entry.title, width - 32, measure, font);
      entry.shapeLines = wrap(entry.shape, width - 20, measure, shapeFont);
      entry.width = width; entry.y = y;
      entry.height = 21 + entry.lines.length * 15 + entry.shapeLines.length * 13;
      y += entry.height + 8;
    }
    const height = y - 8, inset = width + 42;
    return {entries, width, height, inset, bodyWidth: item.width, bodyHeight: item.height,
      // Symmetric reserved space keeps the primary bottom-to-top path centered.
      widthWithPorts: item.width + 2 * inset, heightWithPorts: Math.max(item.height, height)};
  }

  function geometry(item) {
    const p = item.referencePlan;
    if (!p) return [];
    const top = item.y + (item.height - p.height) / 2;
    return p.entries.map((entry, index) => {
      const x = item.x - p.inset, y = top + entry.y;
      const targetY = item.compactActivation || item.compactOperator ? item.y + item.height / 2 :
        item.y + item.height * (index + 1) / (p.entries.length + 1);
      const start = {x: x + entry.width, y: y + entry.height / 2}, end = {x: item.x, y: targetY};
      const lane = item.x - Math.min(30, 16 + index * 2);
      return {...entry, x, y, target: item.id,
        points: [start, {x: lane, y: start.y}, {x: lane, y: end.y}, end]};
    });
  }

  function bounds(item) {
    const p = item.referencePlan;
    if (!p) return item;
    return {x: item.x - p.inset, y: item.y + (item.height - p.heightWithPorts) / 2,
      width: p.widthWithPorts, height: p.heightWithPorts};
  }
  const api = {collect, plan, geometry, bounds};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasReferencePorts = api;
})(globalThis);
