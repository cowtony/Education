/* Source-declared stages, with input sources packed beside their own branch. */
(function(root) {
  'use strict';
  function dependencyStages(ids, edges) {
    const remaining = new Set(ids), stages = [];
    while (remaining.size) {
      const stage = ids.filter(id => remaining.has(id) && !edges.some(e => e.to===id && remaining.has(e.from)));
      if (!stage.length) throw new Error('Additional stages contain a dependency cycle');
      stages.push(stage); stage.forEach(id=>remaining.delete(id));
    }
    return stages;
  }
  function place(items, stages, attachments, descendants, {align = 'center', gap = 64, alignColumns = []} = {}) {
    if (!['center', 'top'].includes(align)) throw new Error('Unknown stage alignment');
    if (!Number.isFinite(gap) || gap < 24) throw new Error('Invalid stage gap');
    const byId = new Map(items.map(item => [item.node.id, item]));
    const attached = new Set(attachments.map(({input}) => input.node.id));
    const plans = stages.map(stage => stage.filter(id => !attached.has(id)).map(id => {
      const owner = byId.get(id);
      const local = attachments.filter(attachment => attachment.owner === owner).map(attachment => {
        const child = owner.sub?.nodes.filter(item => descendants.get(item.id).has(attachment.target)).at(-1);
        return {...attachment, offset: child ? owner.contentY + child.y + child.height / 2 : owner.height / 2};
      });
      const sideWidth = side => local.filter(input => input.side === side).reduce((sum, {input}) => sum + input.width + 64, 0);
      const above = Math.max(0, ...local.map(({input, offset}) => input.height / 2 - offset));
      const below = Math.max(0, ...local.map(({input, offset}) => offset + input.height / 2 - owner.height));
      return {owner, local, left: sideWidth('left'), right: sideWidth('right'), above,
        width: sideWidth('left') + owner.width + sideWidth('right'), height: above + owner.height + below};
    })).filter(stage => stage.length);
    for (const stage of plans) {
      if (stage.length !== 1) continue;
      const cluster = stage[0], flank = Math.max(cluster.left, cluster.right);
      // A side input must not push the main forward chain sideways.
      cluster.left = flank; cluster.right = flank; cluster.width = cluster.owner.width + 2 * flank;
    }
    const width = Math.max(...plans.map(stage => stage.reduce((sum, cluster) => sum + cluster.width, 0) + (stage.length - 1) * 54)) + 24;
    let y = 12;
    for (const stage of plans.slice().reverse()) {
      const height = Math.max(...stage.map(cluster => cluster.height));
      const rowWidth = stage.reduce((sum, cluster) => sum + cluster.width, 0) + (stage.length - 1) * 54;
      let x = (width - rowWidth) / 2;
      for (const cluster of stage) {
        const {owner, local, above, left} = cluster;
        owner.x = x + left + owner.width / 2;
        owner.y = y + (align === 'top' ? 0 : (height - cluster.height) / 2) + above + owner.height / 2;
        const reach = {left: owner.width / 2, right: owner.width / 2};
        for (const {input, side, offset} of local) {
          const sign = side === 'left' ? -1 : 1;
          input.x = owner.x + sign * (reach[side] + 64 + input.width / 2);
          input.y = owner.y - owner.height / 2 + offset;
          reach[side] += input.width + 64;
        }
        x += cluster.width + 54;
      }
      y += height + gap;
    }
    for (const [id, reference] of alignColumns) {
      const item = byId.get(id), anchor = byId.get(reference);
      if (!item || !anchor) throw new Error('Invalid column alignment');
      // Keep compact operators on their branch; a wide opened detail uses the row center.
      if (item.width <= anchor.width) item.x = anchor.x;
    }
    return {width, height: y - gap + 12};
  }
  const api = {place, dependencyStages};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasStages = api;
})(globalThis);
