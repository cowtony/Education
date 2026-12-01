/* Search presentation metadata only; never execute model code or invent aliases. */
(function(root) {
  'use strict';
  const normalize = text => String(text || '').normalize('NFKC').toLowerCase()
    .replace(/[_./()[\],:→×-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const terms = query => [...new Set(normalize(query).split(' ').filter(Boolean))];
  function create(index) {
    const records = [...index.byId.values()].map((node, order) => {
      const breadcrumb = index.lineage(node.id).slice(0, -1).map(parent => parent.title).join(' / ');
      const fields = [];
      function add(label, text, weight, includeLabel = false) {
        if (text) fields.push({label, text: String(text), normalized: normalize((includeLabel ? label + ' ' : '') + text), weight});
      }
      add('Name', node.title, 100);
      add('Feature', node.feature?.name, 100);
      add('ID', node.id, 65);
      add('Summary', node.sub, 55);
      add('Shape', node.shape, 45);
      (node.facts || []).forEach(([label, value]) => add(label, value, 35, true));
      (node.sources || []).forEach(source => add('Source', source.p, 30));
      add('Description', node.description, 15);
      add('Path', breadcrumb, 10);
      return {node, order, breadcrumb, fields};
    });
    function search(query) {
      const phrase = normalize(query), tokens = terms(query);
      if (!tokens.length) return [];
      const result = [];
      for (const record of records) {
        if (!tokens.every(token => record.fields.some(field => field.normalized.includes(token)))) continue;
        const title = record.fields[0].normalized;
        let score = title === phrase ? 1000 : title.startsWith(phrase) ? 400 : title.includes(phrase) ? 300 : 0;
        score += tokens.reduce((sum, token) => sum + Math.max(...record.fields
          .filter(field => field.normalized.includes(token)).map(field => field.weight)), 0);
        const evidence = record.fields.find(field => !['Name', 'ID', 'Path'].includes(field.label) &&
          tokens.some(token => field.normalized.includes(token))) ||
          record.fields.find(field => field.label === 'Shape');
        result.push({id: record.node.id, node: record.node, breadcrumb: record.breadcrumb, evidence, score, order: record.order});
      }
      return result.sort((a, b) => b.score - a.score || a.order - b.order);
    }
    return {search};
  }
  function segments(text, query) {
    const value = String(text || ''), lower = value.toLowerCase(), ranges = [];
    for (const token of terms(query)) {
      let start = lower.indexOf(token);
      while (start !== -1) {
        ranges.push([start, start + token.length]);
        start = lower.indexOf(token, start + token.length);
      }
    }
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const range of ranges) {
      const previous = merged.at(-1);
      if (previous && range[0] <= previous[1]) previous[1] = Math.max(previous[1], range[1]);
      else merged.push(range.slice());
    }
    const result = []; let cursor = 0;
    for (const [start, end] of merged) {
      if (start > cursor) result.push({text: value.slice(cursor, start), match: false});
      result.push({text: value.slice(start, end), match: true}); cursor = end;
    }
    if (cursor < value.length) result.push({text: value.slice(cursor), match: false});
    return result;
  }
  function excerpt(text, query, limit = 140) {
    const value = String(text || '');
    if (value.length <= limit) return value;
    const hits = terms(query).map(token => value.toLowerCase().indexOf(token)).filter(index => index >= 0);
    const start = Math.max(0, Math.min(value.length - limit, (hits.length ? Math.min(...hits) : 0) - 35));
    return (start ? '…' : '') + value.slice(start, start + limit) + (start + limit < value.length ? '…' : '');
  }
  const api = {create, normalize, segments, excerpt};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasSearch = api;
})(globalThis);
