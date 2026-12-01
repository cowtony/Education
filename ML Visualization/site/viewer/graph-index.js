/* Read-only hierarchy and edge ownership for layout, search and navigation. */
(function(root) {
  'use strict';
  function create(model) {
    const byId = new Map(), parents = new Map(), descendants = new Map();
    function visit(node, parent = null) {
      if (byId.has(node.id)) throw new Error('Duplicate node: ' + node.id);
      byId.set(node.id, node); parents.set(node.id, parent);
      const ids = new Set([node.id]);
      node.children.forEach(child => {
        visit(child, node.id);
        descendants.get(child.id).forEach(id => ids.add(id));
      });
      descendants.set(node.id, ids);
    }
    [...model.groups, ...model.training, ...(model.parameters || [])].forEach(node => visit(node));
    function lineage(id) {
      const result = [];
      while (byId.has(id)) { result.unshift(byId.get(id)); id = parents.get(id); }
      return result;
    }
    function canvasChildren(children) {
      return children.flatMap(node => node.presentation === 'collection' ? canvasChildren(node.children) : [node]);
    }
    function scopeEdges(children, rawEdges) {
      const owner = new Map(), edges = new Map();
      children.forEach(child => descendants.get(child.id).forEach(id => owner.set(id, child.id)));
      rawEdges.forEach(edge => {
        const from = owner.get(edge.from), to = owner.get(edge.to);
        if (!from || !to || from === to) return;
        const key = `${from}>${to}:${!!edge.loss}`;
        if (!edges.has(key)) edges.set(key, {id: key, from, to, loss: edge.loss, originals: []});
        edges.get(key).originals.push(edge);
      });
      return [...edges.values()];
    }
    return {byId, parents, descendants, lineage, scopeEdges, canvasChildren};
  }
  const api = {create};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasGraph = api;
})(globalThis);
