/* Tensor geometry only: no values, weights, or runtime tensors are loaded. */
(function(root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const GAP = 2;
  // Illustrative row count only; batch labels always retain their source symbol.
  const DEFAULT_BATCH = 4;
  function checkShape(shape) {
    if (!Array.isArray(shape) || shape.length !== 2 || !shape.every(n => Number.isSafeInteger(n) && n > 0)) {
      throw new Error('Tensor glyph shape must be two positive integer dimensions');
    }
  }
  function resolveShape(spec, exampleBatch = DEFAULT_BATCH) {
    if (!Number.isSafeInteger(exampleBatch) || exampleBatch < 1 || exampleBatch > 16) throw new Error('Example batch must be between 1 and 16');
    const shape = spec.shape.map(dim => dim === 'B' ? exampleBatch : dim);
    checkShape(shape);
    return shape;
  }
  function axisIndices(size, slots) {
    if (size <= slots) return Array.from({length: size}, (_, index) => index);
    if (slots === 1) return [0];
    // A continuous thumbnail grid, not a literal subset split by ellipses.
    return Array.from({length: slots}, (_, index) => Math.round(index * (size - 1) / (slots - 1)));
  }
  function dimensionSlots(size) {
    if (!Number.isSafeInteger(size) || size < 1) throw new Error('Invalid tensor dimension');
    if (size <= 16) return size;
    if (size <= 64) return 16;
    if (size <= 128) return 20;
    if (size <= 512) return 24;
    if (size <= 4096) return 28;
    return 32;
  }
  function plan(shape, {width = 210, height = 104, maxCell = 14, gap = GAP, displayShape} = {}) {
    checkShape(shape);
    if (![width, height, maxCell].every(n => Number.isFinite(n) && n > 0) || !Number.isFinite(gap) || gap < 0) throw new Error('Invalid tensor glyph bounds');
    const [rows, cols] = shape;
    const slots = displayShape || shape.map(dimensionSlots);
    checkShape(slots);
    if (slots.some((n, index) => n > shape[index])) throw new Error('Display dimensions cannot exceed the real shape');
    const [rowSlots, colSlots] = slots;
    const rowIndices = axisIndices(rows, rowSlots), colIndices = axisIndices(cols, colSlots);
    // Gaps shrink too for narrow concat segments; cells always stay square.
    const actualGap = Math.min(gap, width / (colIndices.length * 3), height / (rowIndices.length * 3));
    const cell = Math.min(maxCell, (width - (colIndices.length - 1) * actualGap) / colIndices.length,
      (height - (rowIndices.length - 1) * actualGap) / rowIndices.length);
    const cells = [];
    rowIndices.forEach((row, y) => colIndices.forEach((col, x) => {
      cells.push({row, col, x: x * (cell + actualGap), y: y * (cell + actualGap)});
    }));
    const omittedRows = rows > rowIndices.length, omittedCols = cols > colIndices.length;
    return {shape: [...shape], displayShape: [rowSlots, colSlots], rowIndices, colIndices, cells, cell, gap: actualGap,
      width: colIndices.length * cell + (colIndices.length - 1) * actualGap,
      height: rowIndices.length * cell + (rowIndices.length - 1) * actualGap,
      exact: !omittedRows && !omittedCols, omittedRows, omittedCols};
  }
  function specs(node) {
    if (node.operator) return [];
    if (node.tensors) return node.tensors;
    if (node.tensorLayout) return [{
      label: 'Concatenated output', shape: ['B', node.tensorLayout.size], role: 'output',
      axes: ['Samples (batch size)', 'Concatenated features'], note: 'Concatenate on axis 1; B is the same symbolic sample batch for all inputs.',
    }];
    if (node.feature) return [
      {label: 'Embedding output', shape: ['B', node.feature.embeddingDim], role: 'output',
       axes: ['Samples (batch size)', 'Embedding dimensions'], note: 'One sample per row; batch matches downstream concatenation.'},
      {label: 'Embedding table', shape: [node.feature.hashBuckets, node.feature.embeddingDim], role: 'weight',
       axes: ['Hash buckets', 'Embedding dimensions'], note: 'Table rows are hash buckets, not batch size.'},
    ];
    const match = /^\[B,\s*(\d+)(?:,\s*(\d+))?\]$/.exec(node.shape);
    if (!match) return [];
    return [{label: match[2] ? 'Single-sample slice' : 'Output tensor', role: 'output',
      shape: match[2] ? [+match[1], +match[2]] : ['B', +match[1]],
      axes: match[2] ? ['Positions / tokens', 'Representation dimensions'] : ['Samples (batch size)', 'Feature dimensions'],
      note: match[2] ? `Full tensor ${node.shape}; showing one sample, not the batch axis as tokens.` : 'One sample per row; B matches the rest of the diagram.'}];
  }
  function equation(tensors) {
    const get = role => tensors.find(spec => spec.role === role);
    const input = get('input'), weight = get('weight'), bias = get('bias'), output = get('output');
    if (!input || !weight || !bias || !output) return '';
    [input, weight, bias, output].forEach(spec => resolveShape(spec));
    const x = input.shape, w = weight.shape, b = bias.shape, y = output.shape;
    if (x[1] !== w[0] || x[0] !== y[0] || w[1] !== y[1] || b[0] !== 1 || b[1] !== y[1]) throw new Error('Dense source shapes do not align');
    const shape = dims => `[${dims.join(',')}]`;
    return `X ${shape(x)} × W ${shape(w)} + b ${shape(b)} → Y ${shape(y)}`;
  }
  function isDense(tensors) {
    return ['input', 'weight', 'bias', 'output'].every(role => tensors.some(spec => spec.role === role));
  }
  function densePlan(tensors, {exampleBatch = DEFAULT_BATCH, width = 620, wrap = false, columnCenters, captionX = width / 2, compact = false, maxCell = 5} = {}) {
    if (!isDense(tensors)) throw new Error('Dense diagram needs input, weight, bias and output');
    if (!Number.isFinite(width) || width <= 0) throw new Error('Invalid Dense diagram width');
    const actualEquation = equation(tensors);
    const roles = ['input', 'weight', 'bias', 'output'];
    const symbols = {input: 'X', weight: 'W', bias: 'b', output: 'Y'};
    const parts = roles.map(role => {
      const spec = tensors.find(tensor => tensor.role === role), shape = resolveShape(spec, exampleBatch);
      return {role, symbol: spec.symbol || symbols[role], spec, shape, displayShape: shape.map(dimensionSlots)};
    });
    const [x, w, b, y] = parts.map(part => part.displayShape);
    if (x[1] !== w[0] || w[1] !== b[1] || w[1] !== y[1] || x[0] !== y[0] || b[0] !== 1) throw new Error('Thumbnail matrices must align');
    const gap = .9, minBlock = 70, padding = 12, operatorWidth = 24;
    const groups = wrap ? [parts.slice(0, 2), parts.slice(2)] : [parts];
    const rowWidth = (items, cell) => items.reduce((sum, part) => sum + Math.max(minBlock, part.displayShape[1] * cell + (part.displayShape[1] - 1) * gap), 0)
      + (items.length - 1) * operatorWidth + (wrap ? 15 : 0);
    if(!Number.isFinite(maxCell)||maxCell<.5||maxCell>16)throw new Error('Invalid Dense cell size');
    let cell = maxCell;
    while (groups.some(items => rowWidth(items, cell) > width - padding * 2) && cell > .5) cell -= .05;
    if (groups.some(items => rowWidth(items, cell) > width - padding * 2)) throw new Error('Dense diagram bounds are too small');
    let top = 21;
    const operators = [];
    groups.forEach((items, rowIndex) => {
      const matrixHeight = Math.max(...items.map(part => part.displayShape[0] * cell + (part.displayShape[0] - 1) * gap));
      let left = (width - rowWidth(items, cell)) / 2 + (wrap ? 15 : 0);
      if (wrap && rowIndex === 1) operators.push({symbol: '+', x: left - 12, y: top + 34 + matrixHeight / 2});
      items.forEach((part, index) => {
        const [rows, cols] = part.displayShape;
        const gridWidth = cols * cell + (cols - 1) * gap, gridHeight = rows * cell + (rows - 1) * gap;
        const blockWidth = Math.max(minBlock, gridWidth);
        const geometry = plan(part.shape, {width: gridWidth, height: gridHeight, maxCell: cell, gap, displayShape: part.displayShape});
        Object.assign(part, {geometry, left, blockWidth, top, gridX: left + (blockWidth - gridWidth) / 2,
          gridY: top + 34 + (matrixHeight - gridHeight) / 2});
        if (index) operators.push({symbol: part.role === 'weight' ? '×' : part.role === 'bias' ? '+' : '=',
          x: left - operatorWidth / 2, y: top + 34 + matrixHeight / 2});
        left += blockWidth + operatorWidth;
      });
      top += 34 + matrixHeight + 62;
    });
    if (!Number.isFinite(captionX) || captionX < 0 || captionX > width) throw new Error('Invalid Dense caption position');
    if (columnCenters) {
      if (wrap || columnCenters.length !== parts.length || !columnCenters.every(Number.isFinite)) throw new Error('Invalid Dense column centers');
      parts.forEach((part, i) => {
        const left = columnCenters[i] - part.blockWidth / 2;
        if (left < padding || left + part.blockWidth > width - padding || (i && left < parts[i - 1].left + parts[i - 1].blockWidth + operatorWidth)) throw new Error('Dense columns overlap or exceed bounds');
        part.gridX += left - part.left;
        part.left = left;
      });
      operators.forEach((operator, i) => { operator.x = (columnCenters[i] + columnCenters[i + 1]) / 2; });
    }
    const renderedEquation = `X ${x.join('×')} × W ${w.join('×')} + b ${b.join('×')} → Y ${y.join('×')}`;
    return {parts, operators, actualEquation, renderedEquation, cell, gap, width, height: top + (compact ? 10 : 34), exampleBatch, wrap, captionX, compact};
  }
  function el(tag, attributes, content) {
    const node = document.createElementNS(NS, tag);
    Object.entries(attributes || {}).forEach(([key, value]) => node.setAttribute(key, value));
    if (content !== undefined) node.textContent = content;
    return node;
  }
  function renderCells(parent, shape, options = {}) {
    const geometry = plan(shape, options);
    const group = el('g', {'class': 'tensor-cells', 'data-rows': shape[0], 'data-cols': shape[1], 'data-exact': String(geometry.exact)});
    group.setAttribute('data-display-rows', geometry.displayShape[0]);
    group.setAttribute('data-display-cols', geometry.displayShape[1]);
    parent.append(group);
    for (const cell of geometry.cells) group.append(el('rect', {
      'class': 'tensor-cell', x: cell.x, y: cell.y, width: geometry.cell, height: geometry.cell,
      rx: Math.min(1.3, geometry.cell / 5), 'data-row': cell.row, 'data-col': cell.col,
    }));
    return {group, geometry};
  }
  function glyphHeight(spec, {width = 240, exampleBatch = DEFAULT_BATCH} = {}) {
    const shape = resolveShape(spec, exampleBatch);
    return Math.ceil(22 + plan(shape, {width: width - 38, height: shape[0] === 1 ? 18 : 93}).height + 30);
  }
  function draw(parent, spec, {width = 240, showLabel = false, exampleBatch = DEFAULT_BATCH} = {}) {
    const shape = resolveShape(spec, exampleBatch);
    const height = glyphHeight(spec, {width, exampleBatch}), isRow = shape[0] === 1;
    const group = el('g', {'class': 'tensor-glyph', role: 'img', 'data-role': spec.role || '',
      'data-symbolic-shape': spec.shape.join(','), 'data-example-batch': spec.shape.includes('B') ? exampleBatch : '',
      'aria-label': `${spec.label}, source shape [${spec.shape.join(',')}]. Block counts are illustrative, not tensor dimensions or values.`});
    parent.append(group);
    const {group: cells, geometry} = renderCells(group, shape, {width: width - 38, height: isRow ? 18 : 93});
    const left = 24 + (width - 38 - geometry.width) / 2;
    const top = 22;
    cells.setAttribute('transform', `translate(${left},${top})`);
    const label = showLabel ? spec.label + ' · ' : '';
    group.append(el('text', {'class': 'tensor-axis', x: width / 2, y: 12, 'text-anchor': 'middle'}, `${label}${spec.shape.join(' × ')}`));
    const bottom = top + geometry.height;
    group.append(el('path', {'class': 'tensor-bracket', d: `M ${left} ${bottom + 4} v 4 h ${geometry.width} v -4` }));
    if (!isRow) group.append(el('path', {'class': 'tensor-bracket', d: `M ${left - 4} ${top} h -4 v ${geometry.height} h 4` }));
    const axes = spec.axes || ['Rows', 'Columns'];
    const rowX = left - 14, rowY = top + geometry.height / 2;
    const row = el('text', {'class': 'tensor-dimension tensor-row-dimension',
      x: rowX, y: rowY, 'text-anchor': 'middle', 'dominant-baseline': 'central',
      ...(geometry.height >= 60 ? {transform: `rotate(-90 ${rowX} ${rowY})`} : {})},
      geometry.height >= 60 ? `${axes[0]} = ${spec.shape[0]}` : String(spec.shape[0]));
    row.append(el('title', {}, `${axes[0]} = ${spec.shape[0]}`)); group.append(row);
    group.append(el('text', {'class': 'tensor-dimension tensor-column-dimension',
      x: left + geometry.width / 2, y: bottom + 22, 'text-anchor': 'middle'},
      `${axes[1]} = ${spec.shape[1]}`));
    return {group, geometry, height};
  }
  function drawDense(parent, tensors, options = {}) {
    const result = densePlan(tensors, options);
    const group = el('g', {'class': 'dense-operation', role: 'img', 'data-example-batch': result.exampleBatch,
      'aria-label': `${result.actualEquation}. Bias broadcasts over the batch.`});
    parent.append(group);
    group.append(el('text', {'class': 'dense-equation-caption', x: result.captionX, y: 13, 'text-anchor': 'middle'}, result.actualEquation));
    for (const part of result.parts) {
      const block = el('g', {'class': `dense-matrix dense-${part.role}`, 'data-role': part.role,
        'data-symbolic-shape': part.spec.shape.join(','), 'data-example-batch': part.spec.shape.includes('B') ? result.exampleBatch : ''});
      group.append(block);
      const center = part.left + part.blockWidth / 2;
      const symbol = el('text', {'class': 'dense-symbol', x: center, y: part.top + 15, 'text-anchor': 'middle'});
      block.append(symbol);
      const symbolText = part.role === 'bias' && !part.spec.symbol ? 'bias (b)' : part.symbol;
      if (root.ModelAtlasMathText) root.ModelAtlasMathText.set(symbol, symbolText);
      else symbol.textContent = symbolText;
      block.append(el('text', {'class': 'tensor-axis', x: center, y: part.top + 30, 'text-anchor': 'middle'}, `[${part.spec.shape.join(',')}]`));
      const rendered = renderCells(block, part.shape, {width: part.geometry.width, height: part.geometry.height, maxCell: result.cell,
        gap: result.gap, displayShape: part.displayShape});
      rendered.group.setAttribute('transform', `translate(${part.gridX},${part.gridY})`);
      const bottom = part.top + 34 + Math.max(...result.parts.filter(p => p.top === part.top).map(p => p.geometry.height));
      const sampleRows = tensors.find(tensor => tensor.role === 'input').shape[0];
      const labels = {
        input: [`${sampleRows} sample rows`, 'K input columns'],
        weight: ['K input rows', 'N output columns'],
        bias: ['1 bias row', `N columns · Broadcast to ${sampleRows} rows`],
        output: [`${sampleRows} sample rows`, 'N output columns'],
      };
      labels[part.role].forEach((text, index) => block.append(el('text', {'class': 'tensor-dimension', x: center,
        y: bottom + 16 + index * 13, 'text-anchor': 'middle'}, text)));
      if (part.role === 'bias' && result.exampleBatch > 1) {
        block.append(el('path', {'class': 'bias-broadcast', d: `M ${part.gridX + part.geometry.width + 3} ${part.gridY} v ${Math.min(28, result.exampleBatch * 4)} l -3 -4 m 3 4 l 3 -4`}));
      }
    }
    for (const operator of result.operators) group.append(el('text', {'class': 'dense-operator', x: operator.x, y: operator.y,
      'text-anchor': 'middle', 'dominant-baseline': 'central'}, operator.symbol));
    if (!result.compact) {
      group.append(el('text', {'class': 'tensor-note', x: result.width / 2, y: result.height - 20, 'text-anchor': 'middle'},
        `K=${result.parts[0].shape[1]}, N=${result.parts[1].shape[1]}`));
      group.append(el('text', {'class': 'tensor-note', x: result.width / 2, y: result.height - 6, 'text-anchor': 'middle'},
        'Shape only · One bias row broadcasts across samples · Activation preserves shape'));
    }
    return {group, ...result};
  }
  function elementwisePlan(node, {width = 524, exampleBatch = DEFAULT_BATCH} = {}) {
    const match = /^\[(B|P|[1-9]\d*),\s*([1-9]\d*)(?:,\s*([1-9]\d*))?\]$/.exec(node.shape);
    if (!match || !Array.isArray(node.elementwise?.operands) || node.elementwise.operands.length !== 2 ||
        !node.elementwise.operands.every(label => typeof label === 'string' && label.trim())) {
      throw new Error('Elementwise product needs two operands with the same declared shape');
    }
    if (!Number.isFinite(width) || width < 320) throw new Error('Elementwise diagram needs at least 320px');
    if (!Number.isSafeInteger(exampleBatch) || exampleBatch < 1 || exampleBatch > 16) throw new Error('Invalid illustrative rows');
    const symbols = node.elementwise.symbols || ['A', 'B'];
    if (!Array.isArray(symbols) || symbols.length !== 2 ||
        !symbols.every(symbol => typeof symbol === 'string' && /^[A-Za-z]$/.test(symbol))) {
      throw new Error('Elementwise symbols must be two single-letter identifiers');
    }
    const fullShape = match.slice(1).filter(Boolean).map(value => /^\d+$/.test(value) ? Number(value) : value);
    const slice = fullShape.length === 3, sourceShape = slice ? fullShape.slice(1) : fullShape;
    const resolvedShape = sourceShape.map(dim => typeof dim === 'string' ? exampleBatch : dim);
    const region = (width - 100) / 2;
    const geometry = plan(resolvedShape, {width: region, height: 120});
    const top = slice ? 64 : 48;
    const lefts = [24, width - region - 24].map(x => x + (region - geometry.width) / 2);
    return {width, height: top + geometry.height + 58, fullShape, sourceShape, resolvedShape,
      slice, geometry, top, lefts, operator: {x: width / 2, y: top + geometry.height / 2},
      operands: [...node.elementwise.operands], symbols: [...symbols]};
  }
  function drawElementwise(parent, node, options = {}) {
    const result = elementwisePlan(node, options), {geometry, top, fullShape, sourceShape} = result;
    const group = el('g', {class: 'elementwise-operation', role: 'img',
      'data-real-shape': fullShape.join(','),
      'aria-label': `${result.operands[0]} and ${result.operands[1]}: elementwise product of identical shapes ${node.shape}. Corresponding entries multiply; no matrix contraction.`});
    parent.append(group);
    const rowLabel = result.slice ? `Tokens = ${sourceShape[0]}` :
      `${sourceShape[0] === 'P' ? 'Packed positions' : 'Samples'} = ${sourceShape[0]}`;
    result.operands.forEach((label, i) => {
      const operand = el('g', {class: `elementwise-operand elementwise-${i ? 'right' : 'left'}`,
        'data-operand': i, 'data-symbol': result.symbols[i], 'data-real-shape': fullShape.join(',')});
      group.append(operand);
      const left = result.lefts[i], center = left + geometry.width / 2;
      operand.append(el('text', {class: 'elementwise-label', x: center, y: 16, 'text-anchor': 'middle'},
        `${result.symbols[i]} = ${label}`));
      operand.append(el('text', {class: 'tensor-axis', x: center, y: 33, 'text-anchor': 'middle'}, `[${fullShape.join(',')}]`));
      const rendered = renderCells(operand, result.resolvedShape, {width: geometry.width, height: geometry.height,
        maxCell: geometry.cell, gap: geometry.gap, displayShape: geometry.displayShape});
      rendered.group.setAttribute('transform', `translate(${left},${top})`);
      const pairedIndex = Math.floor(geometry.rowIndices.length / 2) * geometry.colIndices.length +
        Math.floor(geometry.colIndices.length / 2);
      rendered.group.children[pairedIndex].setAttribute('class', 'tensor-cell elementwise-matched-cell');
      const bottom = top + geometry.height, rowX = left - 12, rowY = top + geometry.height / 2;
      operand.append(el('path', {class: 'tensor-bracket',
        d: `M${left},${bottom + 4}v4h${geometry.width}v-4 M${left - 4},${top}h-4v${geometry.height}h4`}));
      operand.append(el('text', {class: 'tensor-dimension tensor-row-dimension', x: rowX, y: rowY,
        'text-anchor': 'middle', 'dominant-baseline': 'central',
        ...(geometry.height >= 60 ? {transform: `rotate(-90 ${rowX} ${rowY})`} : {})},
      geometry.height >= 60 ? rowLabel : String(sourceShape[0])));
      operand.append(el('text', {class: 'tensor-dimension tensor-column-dimension', x: center, y: bottom + 22,
        'text-anchor': 'middle'}, `Representation = ${sourceShape[1]}`));
    });
    if (result.slice) group.append(el('text', {class: 'tensor-dimension', x: result.width / 2, y: 49,
      'text-anchor': 'middle'}, 'Single-sample slice'));
    const {x, y} = result.operator;
    const operator = el('g', {class: 'elementwise-symbol', role: 'img', 'aria-label': 'Elementwise multiplication'});
    operator.append(el('circle', {cx: x, cy: y, r: 16, fill: 'none'}));
    operator.append(el('path', {d: `M${x - 6},${y - 6}l12,12 M${x + 6},${y - 6}l-12,12`, fill: 'none'}));
    operator.append(el('text', {class: 'tensor-dimension', x, y: y + 32, 'text-anchor': 'middle'}, 'Elementwise'));
    group.append(operator);
    group.append(el('text', {class: 'elementwise-equation', x: result.width / 2, y: result.height - 8,
      'text-anchor': 'middle'}, `Y[i,j] = ${result.symbols[0]}[i,j] · ${result.symbols[1]}[i,j]`));
    return {group, ...result};
  }
  const api = {plan, specs, draw, renderCells, glyphHeight, checkShape, resolveShape, equation,
    dimensionSlots, isDense, densePlan, drawDense, elementwisePlan, drawElementwise, DEFAULT_BATCH};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasTensorGlyph = api;
})(globalThis);
