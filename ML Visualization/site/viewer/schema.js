/* The same data contract is checked in the browser and by the Node CLI. */
(function(root) {
  'use strict';
  const kinds = new Set(['feature', 'sequence', 'backbone', 'head', 'loss']);
  function check(condition, message) { if (!condition) throw new Error(message); }
  function text(value, name, nonempty = false) {
    check(typeof value === 'string' && (!nonempty || value.trim().length > 0), name + ' must be a string' + (nonempty ? ' (nonempty)' : ''));
  }
  function array(value, name) { check(Array.isArray(value), name + ' must be an array'); }
  function relativePath(value, name) {
    text(value, name, true);
    check(!/[\\?#:]/.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..'), name + ' must stay inside its root directory');
  }
  function validateCatalog(catalog) {
    array(catalog, 'catalog');
    const repos = new Set(), paths = new Set();
    catalog.forEach(entry => {
      text(entry.repo, 'catalog.repo', true); text(entry.label, 'catalog.label', true);
      relativePath(entry.path, 'catalog.path');
      check(entry.type === undefined || entry.type === 'lesson', 'Unknown catalog entry type');
      check(!repos.has(entry.repo), 'Duplicate catalog repo: ' + entry.repo);
      check(!paths.has(entry.path), 'Duplicate catalog path: ' + entry.path);
      repos.add(entry.repo); paths.add(entry.path);
    });
    return catalog;
  }
  function validateModel(model) {
    check(model && typeof model === 'object', 'model-data.js must define window.MODEL_ATLAS');
    check(model.schemaVersion === undefined || model.schemaVersion === 1, 'Unsupported schemaVersion');
    for (const key of ['repo', 'label', 'title']) text(model[key], key, true);
    for (const key of ['subtitle', 'description', 'note', 'boundary']) text(model[key], key);
    if (model.sourceSnapshot !== undefined) {
      check(model.sourceSnapshot?.sourcesIncluded === false && model.sourceSnapshot.manifest === 'snapshot.json',
        'A source snapshot must explicitly omit source files and use snapshot.json');
    }
    check(/^[a-zA-Z0-9_.-]+$/.test(model.repo), 'repo must be a directory name');
    for (const key of ['groups', 'training', 'edges', 'metrics']) array(model[key], key);
    if (model.walkthrough !== undefined) array(model.walkthrough, 'walkthrough');
    check(model.groups.length > 0, 'groups must contain at least one node');
    model.metrics.forEach(pair => { array(pair, 'metric'); check(pair.length === 2, 'metric must be [value, label]'); pair.forEach(v => text(v, 'metric value')); });
    const nodes = new Map(), training = new Set(), objects = new Set();
    function visit(node, isTraining, depth) {
      check(node && typeof node === 'object', 'node must be an object');
      check(depth < 32, 'Hierarchy depth exceeds 32');
      check(!objects.has(node), 'Reused or cyclic node object'); objects.add(node);
      text(node.id, 'node.id', true); text(node.title, node.id + '.title', true);
      check(!nodes.has(node.id), 'Duplicate node: ' + node.id); nodes.set(node.id, node);
      check(kinds.has(node.kind), 'Unknown kind on node: ' + node.id);
      if (node.semanticRole !== undefined) check(['input', 'activation', 'state', 'parameter', 'output', 'operation'].includes(node.semanticRole), 'Unknown semantic role');
      if (node.parameterType !== undefined) check(node.semanticRole === 'parameter' && ['dense', 'sparse'].includes(node.parameterType), 'Parameter subtype needs a parameter role');
      if (node.parameterRefs !== undefined) {
        array(node.parameterRefs, 'parameterRefs');
        check(new Set(node.parameterRefs).size === node.parameterRefs.length, 'Duplicate parameter reference');
      }
      for (const key of ['sub', 'shape', 'description', 'analogy', 'caution']) text(node[key], node.id + '.' + key);
      array(node.children, node.id + '.children'); array(node.sources, node.id + '.sources');
      if (node.presentation !== undefined) {
        check(node.presentation === 'collection', 'Unknown node presentation');
        check(node.children.length > 0 && !node.layout && !node.tensors && !node.tensorLayout && !node.computationTarget && !node.lossOperation,
          'Collections only organize children; they are not operations or tensors');
      }
      if (node.placement !== undefined) {
        text(node.placement.near, 'placement.near', true);
        check(['left', 'right'].includes(node.placement.side), 'Placement must name a lateral side');
      }
      if (node.operator !== undefined) {
        if (node.operator?.type === 'concat') {
          const c = node.operator;
          check(node.title === 'Concat' && node.children.length === 0 && !node.activation && !node.elementwise && !node.tensors &&
            !node.lossOperation && !node.computationTarget && !node.parameterRefs?.length,
            'Concat must be a standalone named operation, not an output-only disclosure');
          check(c.axis === -1 && Array.isArray(c.inputs) && c.inputs.length >= 2 && c.inputs.every(id => typeof id === 'string') &&
            new Set(c.inputs).size === c.inputs.length, 'Concat needs ordered source IDs and the last feature axis');
        } else if (node.operator?.type === 'layernorm') {
          const c = node.operator;
          check(node.children.length === 0 && !node.activation && !node.elementwise && !node.tensors &&
            !node.lossOperation && !node.computationTarget, 'Normalization disclosure must be a standalone leaf');
          check(Number.isSafeInteger(c.width) && c.width > 0 && c.axis === -1 &&
            Number.isFinite(c.epsilon) && c.epsilon > 0 && Number.isFinite(c.inputDivisor) && c.inputDivisor > 0 &&
            typeof c.affine === 'boolean' && ['float32', 'input dtype'].includes(c.statisticsDtype),
          'LayerNorm needs source width, last axis, epsilon, input divisor, affine flag and statistics dtype');
          check(node.shape.slice(1,-1).split(',').at(-1).trim() === String(c.width), 'LayerNorm width must match the last shape axis');
          if (c.affineTokens !== undefined) check(c.affine && Number.isSafeInteger(c.affineTokens) && c.affineTokens > 0 &&
            node.shape.replace(/\s/g, '') === `[B,${c.affineTokens},${c.width}]`,
            'Per-token LayerNorm needs a matching token axis and trainable affine parameters');
        } else check(node.operator && node.operator.type === 'add' && node.children.length === 0 &&
            !node.activation && !node.elementwise && !node.tensors && !node.lossOperation &&
            !node.computationTarget && !node.parameterRefs?.length, 'Arithmetic badge must be a parameter-free addition leaf');
        check(/^\[(?:B|P|[1-9]\d*)(?:,\s*[1-9]\d*)*\]$/.test(node.shape),
          'Arithmetic badge needs a declared output shape');
      }
      if (node.tensors !== undefined) {
        array(node.tensors, node.id + '.tensors');
        node.tensors.forEach(tensor => {
          text(tensor.label, 'tensor.label', true);
          check(Array.isArray(tensor.shape) && tensor.shape.length === 2 && tensor.shape.every((n, i) => i === 0 && n === 'B' || Number.isSafeInteger(n) && n > 0),
            'Tensor shape must be two positive integer dimensions (or B on the first axis)');
          if (tensor.axes !== undefined) check(Array.isArray(tensor.axes) && tensor.axes.length === 2 && tensor.axes.every(axis => typeof axis === 'string' && axis.trim()), 'Tensor axes must be two nonempty labels');
          if (tensor.role !== undefined) check(['input', 'output', 'weight', 'bias'].includes(tensor.role), 'Invalid tensor role');
          if (tensor.note !== undefined) text(tensor.note, 'tensor.note');
          if (tensor.symbol !== undefined) check(typeof tensor.symbol === 'string' &&
            /^[A-Za-z][A-Za-z0-9_]*$/.test(tensor.symbol), 'Tensor symbol must be an identifier');
        });
        const roles = new Map();
        node.tensors.forEach(tensor => {
          if (!tensor.role) return;
          check(!roles.has(tensor.role), 'Duplicate tensor role'); roles.set(tensor.role, tensor);
        });
        if (['input', 'weight', 'bias', 'output'].every(role => roles.has(role))) {
          const x = roles.get('input').shape, w = roles.get('weight').shape;
          const b = roles.get('bias').shape, y = roles.get('output').shape;
          check(x[1] === w[0] && x[0] === y[0] && w[1] === y[1] && b[0] === 1 && b[1] === y[1], 'Dense input, weight, bias and output shapes must align');
        }
      }
      if (node.activation !== undefined) {
        check(node.activation && ['relu', 'softmax', 'sigmoid', 'silu', 'smelu', 'tanh'].includes(node.activation.type), 'Unsupported activation type');
        if (node.activation.type === 'smelu') check(Number.isFinite(node.activation.beta) && node.activation.beta > 0,
          'SmeLU needs a finite positive beta');
        else check(node.activation.beta === undefined, 'Beta is only supported for SmeLU');
        check(node.children.length === 0, 'Activation must be a terminal operator');
        check(node.computationTarget === undefined, 'Activation cannot redirect its computation');
        const input = node.tensors?.find(tensor => tensor.role === 'input');
        const output = node.tensors?.find(tensor => tensor.role === 'output');
        if (node.tensors) check(input && output && node.tensors.length === 2 && JSON.stringify(input.shape) === JSON.stringify(output.shape),
          'Activation needs matching input/output tensor shapes and no weights');
        else check(node.activation.type !== 'softmax' && /^\[(?:[A-Z]|\d+)(?:,\s*(?:[A-Z]|\d+))*\]$/.test(node.shape),
          'Activation needs a declared tensor shape');
        if (node.activation.type === 'softmax') check(node.activation.axis === 1, 'Softmax axis must be the feature axis (1)');
        else check(node.activation.axis === undefined, 'Activation is elementwise and has no normalization axis');
        check(node.activation.style === undefined || node.activation.style === 'circle', 'Unknown activation style');
      }
      if (node.elementwise !== undefined) {
        check(node.children.length === 0 && !node.activation && !node.lossOperation &&
          !node.tensors && !node.computationTarget, 'Elementwise product must be a standalone operator');
        check(Array.isArray(node.elementwise.operands) && node.elementwise.operands.length === 2 &&
          node.elementwise.operands.every(label => typeof label === 'string' && label.trim()),
        'Elementwise product needs two operand labels');
        check(node.elementwise.style === undefined || node.elementwise.style === 'circle',
          'Unknown elementwise style');
        if (node.elementwise.symbols !== undefined) check(Array.isArray(node.elementwise.symbols) &&
          node.elementwise.symbols.length === 2 && node.elementwise.symbols.every(symbol =>
            typeof symbol === 'string' && /^[A-Za-z]$/.test(symbol)), 'Elementwise symbols must be two single-letter identifiers');
        check(/^\[(?:B|P|[1-9]\d*),\s*[1-9]\d*(?:,\s*[1-9]\d*)?\]$/.test(node.shape),
          'Elementwise product needs a shared two- or three-dimensional shape');
      }
      if (node.recurrentCell !== undefined) {
        const cell = node.recurrentCell;
        check(cell.presentation === undefined || cell.presentation === 'cell-focus' && cell.type === 'lstm', 'Unsupported recurrent cell presentation');
        check(cell.type === undefined || ['rnn', 'lstm'].includes(cell.type), 'Unsupported recurrent cell type');
        const lstm = cell.type === 'lstm', projectedWidth = (lstm ? 4 : 1) * cell.hiddenDim;
        if (lstm) {
          check(JSON.stringify(cell.gateOrder) === JSON.stringify(['f', 'i', 'g', 'o']) && cell.initialCellState === 'zeros',
            'LSTM needs packed f/i/g/o order and a zero initial cell state');
        }
        check(node.children.length === 0 && !node.computationTarget && !node.activation && !node.lossOperation,
          'Recurrent timeline must be a terminal operator');
        for (const key of ['inputDim', 'hiddenDim', 'timeSteps']) check(Number.isSafeInteger(cell[key]) && cell[key] > 0,
          'Recurrent dimensions and time steps must be positive integers');
        check(cell.activation === 'tanh' && cell.initialState === 'zeros' && cell.feedback === 'next-time-step',
          'Recurrent cell supports tanh with zero initial state and delayed feedback');
        check(cell.timeDirection === 'left-to-right', 'Recurrent timeline must advance left to right');
        check(Number.isSafeInteger(cell.batchSize) && cell.batchSize >= 1 && cell.batchSize <= 16,
          'Recurrent example batch size must be between 1 and 16');
        check(Array.isArray(cell.tokenSequences) && cell.tokenSequences.length === cell.batchSize &&
          cell.tokenSequences.every(sentence => Array.isArray(sentence) && sentence.length === cell.timeSteps &&
            sentence.every(token => typeof token === 'string' && token.trim())),
          'Token sequences must match batch rows and time steps');
        check(cell.tokenEmbeddings && typeof cell.tokenEmbeddings === 'object', 'Token embeddings must be declared');
        for (const token of cell.tokenSequences.flat()) {
          const vector = Object.prototype.hasOwnProperty.call(cell.tokenEmbeddings, token) && cell.tokenEmbeddings[token];
          check(Array.isArray(vector) && vector.length === cell.inputDim && vector.every(value => typeof value === 'number' && Number.isFinite(value)),
            'Each token needs an embedding matching the input dimension');
        }
        check(node.parameterRefs?.length === 1 && node.parameterRefs[0] === cell.parameter,
          'Recurrent cell must reference one shared parameter definition');
        const roles = new Map((node.tensors || []).map(tensor => [tensor.role, tensor.shape]));
        check(JSON.stringify(roles.get('input')) === JSON.stringify([cell.batchSize, cell.inputDim + cell.hiddenDim]) &&
          JSON.stringify(roles.get('weight')) === JSON.stringify([cell.inputDim + cell.hiddenDim, projectedWidth]) &&
          JSON.stringify(roles.get('bias')) === JSON.stringify([1, projectedWidth]) &&
          JSON.stringify(roles.get('output')) === JSON.stringify([cell.batchSize, projectedWidth]),
          'Recurrent concat, weight, bias and hidden shapes must align');
      }
      if (node.recurrentStack !== undefined) {
        const stack = node.recurrentStack;
        check(!node.recurrentCell && node.children.length === 0 && !node.computationTarget && !node.activation && !node.lossOperation,
          'Recurrent network must be a terminal operator');
        check(['rnn', 'lstm'].includes(stack.type) && stack.initialState === 'zeros', 'Unsupported stacked cell or initialization');
        check(stack.timeSteps === 3 && Number.isSafeInteger(stack.batchSize) && stack.batchSize > 0 && stack.batchSize <= 16,
          'Recurrent network needs three time steps and a valid batch');
        check([stack.inputDim, stack.hiddenDim].every(value => Number.isSafeInteger(value) && value > 0), 'Invalid network dimensions');
        check(JSON.stringify(stack.gateOrder) === JSON.stringify(stack.type === 'lstm' ? ['f', 'i', 'g', 'o'] : []), 'Invalid network gate order');
        check(Array.isArray(stack.tokenSequences) && stack.tokenSequences.length === stack.batchSize &&
          stack.tokenSequences.every(sentence => Array.isArray(sentence) && sentence.length === stack.timeSteps), 'Invalid network sentence rows');
        for (const token of stack.tokenSequences.flat()) {
          const vector = stack.tokenEmbeddings?.[token];
          check(typeof token === 'string' && token.trim() && Array.isArray(vector) && vector.length === stack.inputDim &&
            vector.every(value => typeof value === 'number' && Number.isFinite(value)), 'Invalid network token embedding');
        }
        check(Array.isArray(stack.layers) && [1, 2].includes(stack.layers.length), 'Recurrent network supports one or two layers');
        const bankIds = new Set(), parameterIds = [], count = stack.layers[0].directions?.length;
        check([1, 2].includes(count), 'Recurrent network needs one or two directions');
        if (stack.presentation !== undefined) check(stack.type === 'rnn' &&
          (stack.presentation === 'bidirectional' && count === 2 && stack.layers.length === 1 ||
           stack.presentation === 'stacked' && count === 1 && stack.layers.length === 2), 'A focused lesson must teach one concept, not a combined architecture');
        stack.layers.forEach((layer, index) => {
          check(layer.index === index + 1 && layer.inputDim === (index ? stack.hiddenDim * count : stack.inputDim) &&
            layer.outputDim === stack.hiddenDim * count, 'Stacking must use the same-position lower-layer hidden output');
          check(Array.isArray(layer.directions) && JSON.stringify(layer.directions.map(bank => bank.direction)) ===
            JSON.stringify(count === 2 ? ['forward', 'reverse'] : ['forward']), 'Direction order must be forward then reverse');
          for (const bank of layer.directions) {
            const times = Array.from({length: stack.timeSteps}, (_, i) => i + 1);
            if (bank.direction === 'reverse') times.reverse();
            check(JSON.stringify(bank.traversal) === JSON.stringify(times) && bank.finalTime === times.at(-1),
              'Direction traversal and terminal state must match original token positions');
            check(typeof bank.id === 'string' && bank.id && !bankIds.has(bank.id), 'Direction banks need unique IDs');
            bankIds.add(bank.id); parameterIds.push(bank.parameter);
          }
        });
        check(new Set(parameterIds).size === parameterIds.length && JSON.stringify(parameterIds) === JSON.stringify(node.parameterRefs),
          'Different layers and directions must have independent parameter identities');
        const finals = stack.layers.at(-1).directions.map(bank => ({bank: bank.id, time: bank.finalTime}));
        check(stack.readout?.width === stack.hiddenDim * count && JSON.stringify(stack.readout.sources) === JSON.stringify(finals),
          'Readout must concatenate top forward last and reverse first, not last-position output');
      }
      if (node.lossOperation !== undefined) {
        const loss = node.lossOperation;
        check(loss && loss.type === 'categorical_cross_entropy' && loss.reduction === 'sum', 'Unsupported loss operation or reduction');
        check(isTraining && node.kind === 'loss' && node.children.length === 0 && node.computationTarget === undefined,
          'Loss operation must be a terminal supervision node');
        check(Array.isArray(loss.shape) && loss.shape.length === 2 && loss.shape[0] === 'B' &&
          Number.isSafeInteger(loss.shape[1]) && loss.shape[1] > 0, 'Loss input shape must be [B,classes]');
        check(node.tensors === undefined, 'Loss scalar must not use matrix tensor metadata');
      }
      if (node.facts !== undefined) {
        array(node.facts, node.id + '.facts');
        node.facts.forEach(pair => { array(pair, 'fact'); check(pair.length === 2, 'fact must be [label, value]'); pair.forEach(v => text(v, 'fact value')); });
      }
      if (node.feature !== undefined) {
        check(node.kind === 'feature', 'Feature card must have feature kind');
        text(node.feature.name, 'feature.name', true);
        for (const key of ['hashBuckets', 'embeddingDim']) check(Number.isInteger(node.feature[key]) && node.feature[key] > 0, 'feature.' + key + ' must be a positive integer');
      }
      if (node.layout !== undefined) {
        check(['grid', 'concat', 'spine', 'stages'].includes(node.layout.type), 'Unknown node layout');
        check(node.children.length > 0, 'Layout must have children');
        if (node.layout.type === 'grid') {
          check(Number.isInteger(node.layout.columns) && node.layout.columns >= 1 && node.layout.columns <= 6, 'Grid columns must be between 1 and 6');
          check(Array.isArray(node.internalEdges) && node.internalEdges.length === 0, 'Parallel grid requires explicit empty internalEdges');
        } else if (node.layout.type === 'concat') text(node.layout.output, 'concat layout.output', true);
        else if (node.layout.type === 'stages') {
          array(node.layout.stages, node.id + '.layout.stages');
        } else {
          array(node.layout.order, 'spine.order'); array(node.layout.inputs, 'spine.inputs');
          check(node.layout.order.length > 0, 'Spine requires a main chain');
          const ids = [...node.layout.order, ...node.layout.inputs.map(input => input.node)];
          check(new Set(ids).size === ids.length && ids.length === node.children.length &&
            ids.every(id => node.children.some(child => child.id === id)), 'Spine must place each child exactly once');
          function contains(parent, id) { return parent.id === id || parent.children.some(child => contains(child, id)); }
          const attached = new Set();
          node.layout.inputs.forEach(input => {
            const owner = node.children.find(child => node.layout.order.includes(child.id) && contains(child, input.target));
            check(owner, 'Side input must target the main chain');
            check(!attached.has(owner.id), 'Spine currently supports one side input per main-chain node');
            attached.add(owner.id);
          });
        }
      }
      node.sources.forEach(source => {
        relativePath(source.p, 'source.p');
        check(/^L[1-9]\d*(?:-L[1-9]\d*)?$/.test(source.lines), 'Source lines must use L12 or L12-L34');
      });
      if (isTraining) training.add(node.id);
      node.children.forEach(child => visit(child, isTraining, depth + 1));
      if (node.internalEdges !== undefined) {
        array(node.internalEdges, node.id + '.internalEdges');
        const children = new Set();
        function descendants(child) {
          children.add(child.id); child.children.forEach(descendants);
        }
        node.children.forEach(descendants);
        node.internalEdges.forEach(edge => validateEdge(edge, children, node.id));
      }
    }
    function validateEdge(edge, ids, scope) {
      check(edge && ids.has(edge.from) && ids.has(edge.to), 'Unknown edge endpoint in ' + scope);
      check(edge.from !== edge.to, 'Self edge in ' + scope);
      if (edge.label !== undefined) text(edge.label, 'edge.label');
      if (edge.loss !== undefined) check(typeof edge.loss === 'boolean', 'edge.loss must be boolean');
      if (edge.reference !== undefined) {
        check(typeof edge.reference === 'boolean', 'edge.reference must be boolean');
        check(!edge.reference || scope === 'model.edges', 'Input references must be declared in model.edges');
        check(!edge.reference || !edge.loss, 'Supervision must remain an explicit loss connection');
        check(!edge.reference || nodes.get(edge.to)?.operator?.type !== 'concat', 'Concat operands need ordered explicit connections');
      }
      if(edge.edgeStyle!==undefined)check(['curve','orthogonal'].includes(edge.edgeStyle),'Invalid edge style');
      for (const key of ['fromSide', 'toSide', 'fromCollapsedSide', 'toCollapsedSide']) if (edge[key] !== undefined)
        check(['top', 'bottom', 'left', 'right'].includes(edge[key]), 'Invalid edge side');
    }
    model.groups.forEach(node => visit(node, false, 0));
    model.training.forEach(node => visit(node, true, 0));
    const parameters = new Set();
    if (model.parameters !== undefined) {
      array(model.parameters, 'parameters');
      model.parameters.forEach(node => {
        visit(node, false, 0); parameters.add(node.id);
        check(node.semanticRole === 'parameter' && node.children.length === 0 && !node.parameterRefs, 'Parameter definitions must be terminal parameters');
      });
    }
    for (const node of nodes.values()) (node.parameterRefs || []).forEach(id => check(parameters.has(id), 'Unknown parameter definition: ' + id));
    for (const node of nodes.values()) {
      if (node.recurrentStack) {
        const stack = node.recurrentStack;
        const output = stack.hiddenDim * (stack.type === 'lstm' ? 4 : 1);
        for (const layer of stack.layers) for (const bank of layer.directions) {
          const definition = nodes.get(bank.parameter);
          check(JSON.stringify(definition.tensors?.find(tensor => tensor.role === 'weight')?.shape) === JSON.stringify([layer.inputDim + stack.hiddenDim, output]) &&
            JSON.stringify(definition.tensors?.find(tensor => tensor.role === 'bias')?.shape) === JSON.stringify([1, output]),
            'Direction parameter shapes must match layer input plus its own hidden state');
        }
      }
      if (!node.recurrentCell) continue;
      const definition = nodes.get(node.recurrentCell.parameter);
      for (const role of ['weight', 'bias']) {
        check(JSON.stringify(definition.tensors?.find(tensor => tensor.role === role)?.shape) ===
          JSON.stringify(node.tensors.find(tensor => tensor.role === role).shape), 'Shared cell parameter shapes must match the use');
      }
    }
    for (const node of nodes.values()) {
      if (node.computationTarget === undefined) continue;
      text(node.computationTarget, 'computationTarget', true);
      const target = nodes.get(node.computationTarget);
      check(target && target !== node, 'Computation target must exist and differ from its parent');
      function contains(parent, id) { return parent.children.some(child => child.id === id || contains(child, id)); }
      check(contains(node, target.id), 'Computation target must be a descendant');
      check(target.computationTarget === undefined, 'Computation targets cannot form redirect chains');
      check(target.children.length === 0, 'Computation target must be a terminal node');
      check(Array.isArray(target.tensors) && target.tensors.length > 0, 'Computation target needs explicit tensor metadata');
      if (node.tensors) {
        const signature = tensor => JSON.stringify({role: tensor.role, shape: tensor.shape});
        check(node.tensors.length === target.tensors.length &&
          node.tensors.every(tensor => target.tensors.some(other => signature(other) === signature(tensor))),
        'Parent and target tensor contracts must agree');
      }
    }
    model.edges.forEach(edge => validateEdge(edge, nodes, 'model.edges'));
    for (const node of nodes.values()) if (node.operator?.type === 'concat') {
      const shape = node.shape.replace(/\s/g, '').slice(1,-1).split(',');
      const shapes = node.operator.inputs.map(id => nodes.get(id)?.shape.replace(/\s/g, '').slice(1,-1).split(','));
      check(shapes.every(s => s && s.length === shape.length && s.slice(0,-1).join(',') === shape.slice(0,-1).join(',') &&
        /^[1-9]\d*$/.test(s.at(-1))), 'Concat input shapes must agree outside the last axis');
      check(shapes.reduce((sum, s) => sum + Number(s.at(-1)), 0) === Number(shape.at(-1)), 'Concat widths must sum to the output width');
      const edges = model.edges.concat([...nodes.values()].flatMap(n => n.internalEdges || []));
      const incoming = edges.filter(e => e.to === node.id);
      check(incoming.length === node.operator.inputs.length && node.operator.inputs.every(id => incoming.some(e => e.from === id)) &&
        incoming.every(e => !e.toSide || e.toSide === 'bottom') &&
        edges.filter(e => e.from === node.id).every(e => !e.fromSide || ['top','left','right'].includes(e.fromSide)),
        'Concat needs one bottom input per ordered source and top/side outputs');
    }
    function validateStages(layout, roots, scope) {
      array(layout.stages, scope + '.layout.stages');
      check(layout.align === undefined || ['center', 'top'].includes(layout.align), 'Unknown stage alignment');
      const rendered = children => children.flatMap(node => node.presentation === 'collection' ? rendered(node.children) : [node.id]);
      const expected = rendered(roots), ids = layout.stages.flat();
      check(layout.stages.every(stage => Array.isArray(stage) && stage.length > 0), 'Stages must be nonempty arrays');
      check(new Set(ids).size === ids.length && ids.length === expected.length && ids.every(id => expected.includes(id)),
        'Stages must place every canvas root exactly once');
      if (layout.alignColumns !== undefined) check(Array.isArray(layout.alignColumns) &&
        layout.alignColumns.every(pair => Array.isArray(pair) && pair.length === 2 &&
          pair.every(id => expected.includes(id)) && pair[0] !== pair[1]), 'Invalid column alignment');
      const owner = new Map(), rank = new Map();
      ids.forEach(id => {
        function own(node) { owner.set(node.id, id); node.children.forEach(own); }
        own(nodes.get(id));
      });
      layout.stages.forEach((stage, index) => stage.forEach(id => rank.set(id, index)));
      for (const edge of model.edges) {
        const from = owner.get(edge.from), to = owner.get(edge.to);
        if (!from || !to || from === to) continue;
        check(rank.get(from) < rank.get(to), 'Stages must follow the actual dataflow: ' + edge.from + ' -> ' + edge.to);
      }
    }
    if (model.layout !== undefined) validateStages(model.layout, model.groups, 'model');
    for (const node of nodes.values()) {
      if (node.layout?.type === 'stages') validateStages(node.layout, node.children, node.id);
      if (node.presentation === 'collection') check(!model.edges.some(edge => edge.from === node.id || edge.to === node.id),
        'Collection endpoints must name actual producers and consumers');
      if (node.placement) {
        check(nodes.has(node.placement.near) && node.placement.near !== node.id, 'Unknown placement target');
        function contains(parent, id) { return parent.id === id || parent.children.some(child => contains(child, id)); }
        check(!contains(node, node.placement.near), 'Placement target cannot belong to its input subtree');
        check(model.edges.some(edge => contains(node, edge.from) && contains(nodes.get(node.placement.near), edge.to)),
          'Local placement must follow an actual data dependency');
      }
    }
    model.edges.forEach(edge => check(!parameters.has(edge.from) && !parameters.has(edge.to), 'Parameter definitions use references, not activation edges'));
    for (const node of nodes.values()) {
      if (!node.tensorLayout) continue;
      const tensor = node.tensorLayout;
      check(tensor.axis === 1, 'Only feature-axis concat is supported');
      check(Number.isInteger(tensor.size) && tensor.size > 0, 'Concat size must be positive');
      array(tensor.segments, 'tensorLayout.segments');
      const seen = new Set(); let offset = 0;
      for (const segment of tensor.segments) {
        check(nodes.has(segment.source) && nodes.get(segment.source).feature, 'Concat segment needs a feature source');
        check(!seen.has(segment.source), 'Duplicate concat source'); seen.add(segment.source);
        check(Number.isInteger(segment.begin) && Number.isInteger(segment.end) && segment.begin === offset, 'Concat segments must be contiguous');
        check(segment.end - segment.begin === nodes.get(segment.source).feature.embeddingDim, 'Concat width must match source embedding');
        offset = segment.end;
      }
      check(offset === tensor.size, 'Concat segments must cover the output');
    }
    for (const node of nodes.values()) {
      if (node.layout?.type === 'spine') {
        node.layout.inputs.forEach(input => check(model.edges.some(edge => edge.from === input.node && edge.to === input.target && edge.fromSide === 'right' && edge.toSide === 'left'), 'Side layout must match a right-to-left input edge'));
      }
      if (node.layout?.type !== 'concat') continue;
      const output = node.children.find(n => n.id === node.layout.output);
      check(output?.tensorLayout, 'Concat output must be a direct child with tensorLayout');
      const sources = output.tensorLayout.segments.map(segment => segment.source);
      check(node.children.length === sources.length + 1 && sources.every(id => node.children.some(n => n.id === id)), 'Concat children must match segment sources');
      sources.forEach((id, index) => {
        const input = nodes.get(id), segment = output.tensorLayout.segments[index];
        check(input.concatOrder === index + 1 && Array.isArray(input.concatSlice) && input.concatSlice[0] === segment.begin && input.concatSlice[1] === segment.end, 'Feature concat position disagrees with its segment');
      });
      const owner = new Map();
      function own(child, id) { owner.set(child.id, id); child.children.forEach(n => own(n, id)); }
      node.children.forEach(child => own(child, child.id));
      const connected = new Set();
      for (const edge of node.internalEdges || model.edges) {
        const from = owner.get(edge.from), to = owner.get(edge.to);
        if (!from || !to || from === to) continue;
        check(sources.includes(from) && to === output.id && !edge.loss, 'Concat layout only supports feature-to-output edges');
        connected.add(from);
      }
      check(connected.size === sources.length, 'Every concat input must connect to output');
    }
    for (const node of nodes.values()) {
      if (node.layout?.type !== 'grid') continue;
      const owner = new Map();
      function own(child, id) { owner.set(child.id, id); child.children.forEach(n => own(n, id)); }
      node.children.forEach(child => own(child, child.id));
      for (const edge of model.edges) {
        check(!(owner.has(edge.from) && owner.has(edge.to) && owner.get(edge.from) !== owner.get(edge.to)), 'Grid children must be parallel: ' + node.id);
      }
    }
    if (model.view !== undefined) {
      if(model.view.batchSizes!==undefined) {
        const cell=model.groups.find(n=>n.recurrentCell&&!n.recurrentCell.type);
        check(JSON.stringify(model.view.batchSizes)==='[1,2]'&&cell&&cell.recurrentCell.batchSize<=2,
          'Batch selector requires the one/two-sentence Simple RNN fixture');
      }
      check(model.view.edgeStyle === undefined || ['curve', 'orthogonal'].includes(model.view.edgeStyle), 'Unknown edge style');
      if (model.view.edgeCornerRadius !== undefined) check(model.view.edgeStyle === 'orthogonal' &&
        Number.isFinite(model.view.edgeCornerRadius) && model.view.edgeCornerRadius >= 0 && model.view.edgeCornerRadius <= 16,
        'Corner radius requires orthogonal style and a finite radius from 0 to 16');
      check(model.view.activationStyle === undefined || model.view.activationStyle === 'circle', 'Unknown activation style');
      if (model.view.flowHint !== undefined) text(model.view.flowHint, 'view.flowHint', true);
      if (model.view.collapsedRecurrent !== undefined) {
        array(model.view.collapsedRecurrent, 'view.collapsedRecurrent');
        model.view.collapsedRecurrent.forEach(id => check(nodes.get(id)?.recurrentCell, 'Invalid initially collapsed recurrent operator'));
      }
      check(model.view.edgeLabels === undefined || model.view.edgeLabels === 'focus', 'Unknown edge label mode');
      if (model.view.training !== undefined) check(typeof model.view.training === 'boolean', 'view.training must be boolean');
      array(model.view.expanded, 'view.expanded');
      model.view.expanded.forEach(id => check(nodes.has(id) && nodes.get(id).children.length > 0, 'Invalid initial expanded node: ' + id));
      if (model.view.focus !== undefined) check(nodes.has(model.view.focus) && !training.has(model.view.focus), 'Invalid initial focus');
    }
    const steps = new Set();
    (model.walkthrough || []).forEach(id => {
      check(nodes.has(id), 'Unknown walkthrough node: ' + id);
      check(!training.has(id), 'Walkthrough must use forward nodes, not supervision nodes: ' + id);
      check(!steps.has(id), 'Duplicate walkthrough node: ' + id); steps.add(id);
    });
    return {nodeCount: nodes.size, nodes};
  }
  const api = {validateCatalog, validateModel};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasSchema = api;
})(globalThis);
