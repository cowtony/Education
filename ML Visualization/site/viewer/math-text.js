/* Whitelisted mathematical identifiers only; source/feature names stay untouched. */
(function(root) {
  function parts(value) {
    const text = String(value), result = [];
    const expression = /(?<![\p{L}\p{N}_])([ghxyczfiuoepWwbqkvsadHQKVαŷ][′']?)_(\(t(?:[+-]\d+)?\)|L\d+(?:,(?:\d+|[ij]|t(?:[+-]\d+)?))?|[FR](?:,?(?:\d+|t(?:[+-]\d+)?))|t(?:[+-]\d+)?|:\d+|\d+(?:,\d+)?|gate_up|up|gate|down|[A-Za-zŷδ][₀₁₂₃₄₅₆₇₈₉0-9]*)(?![\p{L}\p{N}_])/gu;
    let start = 0;
    for (const match of text.matchAll(expression)) {
      if (match.index > start) result.push({text: text.slice(start, match.index)});
      result.push({text: match[1], subscript: match[2].replace(/^\((.*)\)$/, '$1')});
      start = match.index + match[0].length;
    }
    if (start < text.length) result.push({text: text.slice(start)});
    return result;
  }
  function set(element, value) {
    const previous = element.getAttribute('data-math-source');
    element.replaceChildren();
    const svg = element.namespaceURI === 'http://www.w3.org/2000/svg';
    const parsed = parts(value);
    if (parsed.some(part => part.subscript)) {
      element.setAttribute('data-math-source', String(value));
      element.setAttribute('aria-label', String(value));
    } else {
      element.removeAttribute('data-math-source');
      if (previous !== null && element.getAttribute('aria-label') === previous) element.removeAttribute('aria-label');
    }
    for (const part of parsed) {
      element.append(document.createTextNode(part.text));
      if (!part.subscript) continue;
      const sub = svg ? document.createElementNS(element.namespaceURI, 'tspan') : document.createElement('sub');
      sub.textContent = part.subscript;
      sub.setAttribute('class', 'math-subscript');
      if (svg) { sub.setAttribute('baseline-shift', 'sub'); sub.setAttribute('font-size', '72%'); }
      element.append(sub);
    }
    return element;
  }
  const api = {parts, set};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasMathText = api;
})(globalThis);
