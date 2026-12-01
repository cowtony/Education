/* Move source-only branches beside their true consumer, without changing the DAG. */
(function(root) {
  'use strict';
  function attachments(items, edges, descendants) {
    const byId = new Map(items.map(item => [item.node.id, item]));
    return items.flatMap(input => {
      if (!input.node.placement) return [];
      const owner = items.find(item => descendants.get(item.node.id).has(input.node.placement.near));
      if (!owner || owner === input || owner.node.placement) return [];
      const incoming = edges.filter(edge => edge.to === input.node.id);
      const outgoing = edges.filter(edge => edge.from === input.node.id);
      // A shared source feeding separate branches stays a real fan-out in the DAG.
      if (incoming.length || !outgoing.length || outgoing.some(edge => edge.to !== owner.node.id)) return [];
      return [{input, owner, side: input.node.placement.side, target: input.node.placement.near}];
    });
  }
  function place(items, attachments, descendants) {
    const attached = new Set(attachments.map(({input}) => input));
    const fixed = items.filter(item => !attached.has(item));
    const overlaps = (a, b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 + 18 &&
      Math.abs(a.y - b.y) < (a.height + b.height) / 2 + 18;
    attachments.forEach(({input, owner, side, target}) => {
      const child = owner.sub?.nodes.filter(item => descendants.get(item.id).has(target)).at(-1);
      const y = child ? owner.y - owner.height / 2 + owner.contentY + child.y + child.height / 2 : owner.y;
      const sign = side === 'left' ? -1 : 1;
      const x = owner.x + sign * (owner.width / 2 + 64 + input.width / 2);
      const candidates = [];
      for (let column = 0; column < 8; column++) {
        for (const offset of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
          candidates.push({x: x + sign * column * (input.width + 24),
            y: y + offset * (input.height + 24)});
        }
      }
      const candidate = candidates.filter(candidate => !fixed.some(item => overlaps({...input, ...candidate}, item)))
        .sort((a, b) => Math.abs(a.x - x) + Math.abs(a.y - y) - Math.abs(b.x - x) - Math.abs(b.y - y))[0];
      if (!candidate) throw new Error('No clear local input position for ' + input.node.id);
      Object.assign(input, candidate);
      fixed.push(input);
    });
    const left = Math.min(...items.map(item => item.x - item.width / 2));
    const top = Math.min(...items.map(item => item.y - item.height / 2));
    const right = Math.max(...items.map(item => item.x + item.width / 2));
    const bottom = Math.max(...items.map(item => item.y + item.height / 2));
    items.forEach(item => { item.x += 12 - left; item.y += 12 - top; });
    return {width: right - left + 24, height: bottom - top + 24};
  }
  const api = {attachments, place};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasLocalInputs = api;
})(globalThis);
