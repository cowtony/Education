/* Keep the state chain aligned; place each input beside its actual consumer. */
(function(root) {
  'use strict';
  function place(items, options) {
    const byId = new Map(items.map(item => [item.node.id, item]));
    const contains = (node, id) => node.id === id || node.children.some(child => contains(child, id));
    const spine = options.order.map(id => byId.get(id));
    const attachments = options.inputs.map(attachment => {
      const input = byId.get(attachment.node);
      const owner = spine.find(item => contains(item.node, attachment.target));
      const target = owner.sub?.nodes.filter(item => contains(item.node, attachment.target)).at(-1);
      const offset = target ? owner.contentY + target.y + target.height / 2 : owner.height / 2;
      return {input, owner, offset};
    });
    let y = 12;
    for (const item of spine.slice().reverse()) {
      const local = attachments.filter(attachment => attachment.owner === item);
      const above = Math.max(0, ...local.map(({input, offset}) => input.height / 2 - offset));
      const below = Math.max(0, ...local.map(({input, offset}) => offset + input.height / 2 - item.height));
      item.x = 0;
      item.y = y + above + item.height / 2;
      y += above + item.height + below + 54;
    }
    for (const {input, owner, offset} of attachments) {
      input.x = -owner.width / 2 - 76 - input.width / 2;
      input.y = owner.y - owner.height / 2 + offset;
    }
    const left = Math.min(...items.map(item => item.x - item.width / 2));
    const right = Math.max(...items.map(item => item.x + item.width / 2));
    const top = Math.min(...items.map(item => item.y - item.height / 2));
    const bottom = Math.max(...items.map(item => item.y + item.height / 2));
    items.forEach(item => { item.x += 12 - left; item.y += 12 - top; });
    return {width: right - left + 24, height: bottom - top + 24};
  }
  const api = {place};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasSpineLayout = api;
})(globalThis);
