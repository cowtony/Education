/* Resolve source-declared endpoints through disclosure; containers are not tensors. */
(function(root) {
  'use strict';
  function inside(point, rect) {
    return point.x > rect.x && point.x < rect.x + rect.width &&
      point.y > rect.y && point.y < rect.y + rect.height;
  }
  function intersects(a, b, rect) {
    if (a.x === b.x) return a.x > rect.x && a.x < rect.x + rect.width &&
      Math.max(a.y, b.y) > rect.y && Math.min(a.y, b.y) < rect.y + rect.height;
    if (a.y === b.y) return a.y > rect.y && a.y < rect.y + rect.height &&
      Math.max(a.x, b.x) > rect.x && Math.min(a.x, b.x) < rect.x + rect.width;
    throw new Error('Routing requires orthogonal segments');
  }
  function compact(points) {
    const result = [];
    for (const point of points) {
      const last = result.at(-1), previous = result.at(-2);
      if (last && point.x === last.x && point.y === last.y) continue;
      if (previous && ((previous.x === last.x && last.x === point.x) ||
          (previous.y === last.y && last.y === point.y))) result.pop();
      result.push(point);
    }
    return result;
  }
  function connector(start, end, obstacles, bounds, occupied = [], directions = {}) {
    if (start.x === end.x && start.y === end.y) return [start];
    const relevant = obstacles.filter(rect => rect.x < bounds.right && rect.x + rect.width > bounds.left &&
      rect.y < bounds.bottom && rect.y + rect.height > bounds.top);
    const segmentCache = new Map();
    const clear = (a, b) => {
      const key = `${Math.min(a.x, b.x)},${Math.min(a.y, b.y)}:${Math.max(a.x, b.x)},${Math.max(a.y, b.y)}`;
      if (!segmentCache.has(key)) segmentCache.set(key, !relevant.some(rect => intersects(a, b, rect)));
      return segmentCache.get(key);
    };
    // Never retrace a docking lead, even when its expanded wrapper is not an obstacle.
    const directed = (a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      return (!(a.x === start.x && a.y === start.y && directions.from) ||
        dx * directions.from.x + dy * directions.from.y >= 0) &&
        (!(b.x === end.x && b.y === end.y && directions.to) ||
        dx * directions.to.x + dy * directions.to.y >= 0);
    };
    const candidates = [
      [start, {x: start.x, y: end.y}, end],
      [start, {x: end.x, y: start.y}, end],
    ];
    const xs = [...new Set([start.x, end.x, bounds.left, bounds.right,
      ...relevant.flatMap(rect => [rect.x - 8, rect.x - 20, rect.x + rect.width + 8, rect.x + rect.width + 20])])].filter(x => x >= bounds.left && x <= bounds.right).sort((a, b) => a - b);
    const ys = [...new Set([start.y, end.y, bounds.top, bounds.bottom,
      ...relevant.flatMap(rect => [rect.y - 8, rect.y + rect.height + 8])])].filter(y => y >= bounds.top && y <= bounds.bottom).sort((a, b) => a - b);
    xs.forEach(x => {
      candidates.push([start, {x, y: start.y}, {x, y: end.y}, end]);
      candidates.push([start, {x: start.x, y: start.y - 8}, {x, y: start.y - 8},
        {x, y: end.y + 8}, {x: end.x, y: end.y + 8}, end]);
    });
    ys.forEach(y => candidates.push([start, {x: start.x, y}, {x: end.x, y}, end]));
    const distance = points => points.slice(1).reduce((sum, point, i) => sum +
      Math.abs(point.x - points[i].x) + Math.abs(point.y - points[i].y), 0);
    function sharedLength(points) {
      let shared = 0;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        for (const route of occupied) for (let j = 1; j < route.length; j++) {
          const c = route[j - 1], d = route[j];
          if (a.x === b.x && c.x === d.x && Math.abs(a.x - c.x) < 6) {
            shared += Math.max(0, Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) -
              Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)));
          } else if (a.y === b.y && c.y === d.y && Math.abs(a.y - c.y) < 6) {
            shared += Math.max(0, Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) -
              Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)));
          }
        }
      }
      return shared;
    }
    let best = null;
    const ordered = candidates.map(points => compact(points)).map(points => ({points, length: distance(points)})).sort((a, b) => a.length - b.length);
    for (const candidate of ordered) {
      // Shared-length penalties are nonnegative: longer guides cannot beat this bound.
      if (best && candidate.length >= best.score) break;
      if (!candidate.points.slice(1).every((point, i) => directed(candidate.points[i], point) && clear(candidate.points[i], point))) continue;
      const score = candidate.length + sharedLength(candidate.points) * .8;
      if (!best || score < best.score) best = {points: candidate.points, score};
    }
    if (best) return compact(best.points);

    // Search only the connector's local rectilinear visibility grid.
    const width = xs.length, target = ys.indexOf(end.y) * width + xs.indexOf(end.x);
    const first = ys.indexOf(start.y) * width + xs.indexOf(start.x);
    const point = key => ({x: xs[key % width], y: ys[Math.floor(key / width)]});
    const costs = new Map([[first, 0]]), previous = new Map(), pending = [], done = new Set();
    function push(key, cost) {
      const p = point(key), entry = {key, score: cost + Math.abs(p.x - end.x) + Math.abs(p.y - end.y)};
      let index = pending.length;
      pending.push(entry);
      while (index) {
        const parent = Math.floor((index - 1) / 2);
        if (pending[parent].score <= entry.score) break;
        pending[index] = pending[parent]; index = parent;
      }
      pending[index] = entry;
    }
    function pop() {
      const first = pending[0], last = pending.pop();
      if (pending.length) {
        let index = 0;
        while (index * 2 + 1 < pending.length) {
          let child = index * 2 + 1;
          if (child + 1 < pending.length && pending[child + 1].score < pending[child].score) child++;
          if (last.score <= pending[child].score) break;
          pending[index] = pending[child]; index = child;
        }
        pending[index] = last;
      }
      return first.key;
    }
    push(first, 0);
    while (pending.length) {
      const key = pop();
      if (done.has(key)) continue;
      if (key === target) {
        const path = [];
        for (let cursor = key; cursor !== undefined; cursor = previous.get(cursor)) path.unshift(point(cursor));
        return compact(path);
      }
      done.add(key);
      const a = point(key), column = key % width, row = Math.floor(key / width);
      const neighbors = [];
      if (column) neighbors.push(key - 1);
      if (column + 1 < width) neighbors.push(key + 1);
      if (row) neighbors.push(key - width);
      if (row + 1 < ys.length) neighbors.push(key + width);
      for (const next of neighbors) {
        const b = point(next);
        if (done.has(next) || !directed(a, b) || relevant.some(rect => inside(b, rect)) || !clear(a, b)) continue;
        const cost = costs.get(key) + Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        if (cost >= (costs.get(next) ?? Infinity)) continue;
        costs.set(next, cost); previous.set(next, key); push(next, cost);
      }
    }
    throw new Error('Cannot route the declared connection without crossing a card');
  }
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const midpoint = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
  function lineHits(a, b, rect) {
    let begin = 0, end = 1;
    for (const [axis, size] of [['x', 'width'], ['y', 'height']]) {
      const low = rect[axis] + .001, high = rect[axis] + rect[size] - .001;
      const delta = b[axis] - a[axis];
      if (Math.abs(delta) < 1e-10) {
        if (a[axis] <= low || a[axis] >= high) return false;
      } else {
        const first = (low - a[axis]) / delta, last = (high - a[axis]) / delta;
        begin = Math.max(begin, Math.min(first, last));
        end = Math.min(end, Math.max(first, last));
        if (begin >= end) return false;
      }
    }
    return begin < end;
  }
  function cubicHits(segment, obstacles, depth = 0) {
    const left = Math.min(...segment.map(p => p.x)), right = Math.max(...segment.map(p => p.x));
    const top = Math.min(...segment.map(p => p.y)), bottom = Math.max(...segment.map(p => p.y));
    const relevant = obstacles.filter(rect => left < rect.x + rect.width && right > rect.x &&
      top < rect.y + rect.height && bottom > rect.y);
    if (!relevant.length) return false;
    const [start, a, b, end] = segment;
    if (relevant.some(rect => segment.every(p => inside(p, rect)))) return true;
    const length = distance(start, end);
    const deviation = p => length ? Math.abs((end.x - start.x) * (p.y - start.y) -
      (end.y - start.y) * (p.x - start.x)) / length : distance(start, p);
    if (depth >= 12 || Math.max(deviation(a), deviation(b)) < .15) {
      return relevant.some(rect => lineHits(start, end, rect));
    }
    const ab = midpoint(start, a), bc = midpoint(a, b), cd = midpoint(b, end);
    const abc = midpoint(ab, bc), bcd = midpoint(bc, cd), center = midpoint(abc, bcd);
    return cubicHits([start, ab, abc, center], relevant, depth + 1) ||
      cubicHits([center, bcd, cd, end], relevant, depth + 1);
  }
  const normals = {top: {x: 0, y: -1}, bottom: {x: 0, y: 1}, left: {x: -1, y: 0}, right: {x: 1, y: 0}};
  const backwards = vector => ({x: -vector.x, y: -vector.y});
  function spline(points, factor, firstNormal, lastNormal) {
    const tangents = points.map((p, index) => {
      if (!index) return firstNormal;
      if (index === points.length - 1) return lastNormal;
      const before = points[index - 1], after = points[index + 1];
      const length = distance(before, after);
      return length ? {x: (after.x - before.x) / length, y: (after.y - before.y) / length} : {x: 0, y: -1};
    });
    const handles = points.map((p, index) => factor * Math.min(
      index ? distance(points[index - 1], p) : Infinity,
      index + 1 < points.length ? distance(p, points[index + 1]) : Infinity));
    if (points.length > 2) {
      handles[0] = Math.max(handles[0], distance(points[0], points[1]) * .3);
      handles[handles.length - 1] = Math.max(handles.at(-1), distance(points.at(-2), points.at(-1)) * .3);
    }
    if (points.length === 2 && firstNormal.y === -1 && lastNormal.y === -1 && points[0].y > points[1].y) {
      const bend = Math.min(handles[0], (points[0].y - points[1].y) * .48, 180);
      handles[0] = bend; handles[1] = bend;
    }
    return points.slice(1).map((end, index) => {
      const start = points[index], first = tangents[index], last = tangents[index + 1];
      return [start, {x: start.x + first.x * handles[index], y: start.y + first.y * handles[index]},
        {x: end.x - last.x * handles[index + 1], y: end.y - last.y * handles[index + 1]}, end];
    });
  }
  function normalApproach(segments, firstNormal, lastNormal) {
    function near(segment, reverse, normal) {
      const points = reverse ? segment.slice().reverse() : segment, origin = points[0];
      const radius = Math.min(1, distance(points[0], points[3]) * .2);
      let low = 0, high = 1, p;
      for (let i = 0; i < 24; i++) {
        const t = (low + high) / 2, u = 1 - t;
        p = {x: u ** 3 * points[0].x + 3 * u ** 2 * t * points[1].x + 3 * u * t ** 2 * points[2].x + t ** 3 * points[3].x,
          y: u ** 3 * points[0].y + 3 * u ** 2 * t * points[1].y + 3 * u * t ** 2 * points[2].y + t ** 3 * points[3].y};
        if (distance(origin, p) < radius) low = t; else high = t;
      }
      const dx = p.x - origin.x, dy = p.y - origin.y;
      return Math.abs(dx * normal.y - dy * normal.x) < radius * .2 && dx * normal.x + dy * normal.y > 0;
    }
    return near(segments[0], false, firstNormal) && near(segments.at(-1), true, backwards(lastNormal));
  }
  function fitCurve(points, obstacles, firstNormal, lastNormal) {
    for (const factor of [.45, .3, .18, .08, .025]) {
      const segments = spline(points, factor, firstNormal, lastNormal);
      if (normalApproach(segments, firstNormal, lastNormal) && segments.every(segment => !cubicHits(segment, obstacles))) return segments;
    }
    const segments = spline(points, .45, firstNormal, lastNormal);
    for (const segment of segments) {
      const [start, first, last, end] = segment;
      const firstVector = {x: first.x - start.x, y: first.y - start.y};
      const lastVector = {x: last.x - end.x, y: last.y - end.y};
      let scale = 1;
      while (cubicHits(segment, obstacles) && scale > 1e-5) {
        scale /= 2;
        if (segment !== segments[0]) segment[1] = {x: start.x + firstVector.x * scale, y: start.y + firstVector.y * scale};
        if (segment !== segments.at(-1)) segment[2] = {x: end.x + lastVector.x * scale, y: end.y + lastVector.y * scale};
      }
      if (cubicHits(segment, obstacles)) return null;
    }
    return normalApproach(segments, firstNormal, lastNormal) ? segments : null;
  }
  function serialize(segments) {
    const pair = p => `${p.x},${p.y}`;
    return 'M' + pair(segments[0][0]) +
      segments.map(([, a, b, end]) => `C${pair(a)} ${pair(b)} ${pair(end)}`).join('');
  }
  function smoothPath(points, obstacles, fromSide = 'top', toSide = 'bottom') {
    const start = points[0], end = points.at(-1);
    if (points.length < 2 || !distance(start, end)) return '';
    const fit = anchors => fitCurve(anchors, obstacles, normals[fromSide], backwards(normals[toSide]));
    const direct = fit([start, end]);
    if (direct) return serialize(direct);

    // Fit across obstacle corridors, not around the old polyline's corners.
    const mids = [start, points[1]];
    for (let i = 2; i + 1 < points.length; i++) {
      const before = points[i - 1], after = points[i];
      if (before.x === after.x && distance(before, after) > 40) mids.push(midpoint(before, after));
    }
    if (points.length > 3) mids.push(points.at(-2));
    mids.push(end);
    const distinctMids = mids.filter((p, i) => !i || distance(p, mids[i - 1]) > 1e-8);
    let anchors = points.slice(), segments = fit(distinctMids);
    if (segments) anchors = distinctMids;
    else segments = fit(anchors);
    if (!segments) throw new Error('Cannot fit a normal-entry curve without crossing a card');
    for (let i = 1; i + 1 < anchors.length;) {
      const candidate = anchors.filter((_, index) => index !== i);
      const simpler = fit(candidate);
      if (simpler) { anchors = candidate; segments = simpler; i = 1; }
      else i++;
    }
    return serialize(segments);
  }
  function normalLead(port, side, obstacles) {
    const normal = normals[side], horizontal = normal.x !== 0;
    const axis = horizontal ? 'x' : 'y', cross = horizontal ? 'y' : 'x';
    const size = horizontal ? 'width' : 'height', crossSize = horizontal ? 'height' : 'width';
    let space = 32;
    for (const rect of obstacles) {
      if (port[cross] <= rect[cross] || port[cross] >= rect[cross] + rect[crossSize]) continue;
      const gap = normal[axis] < 0 ? port[axis] - rect[axis] - rect[size] : rect[axis] - port[axis];
      if (gap > .01) space = Math.min(space, gap * .45);
    }
    return {x: port.x + normal.x * Math.max(.5, space), y: port.y + normal.y * Math.max(.5, space)};
  }
  function orthogonalPoints(points) {
    const clean = [];
    for (const [index, point] of points.entries()) {
      const previous = points[index - 1];
      if (previous && previous.x !== point.x && previous.y !== point.y) throw new Error('Orthogonal paths require axis-aligned segments');
      clean.push({...point});
      // Routing leads can overshoot the chosen corridor. Collapse the retrace,
      // not just forward-collinear vertices, so no dangling spike is rendered.
      while (clean.length > 1) {
        const last = clean.at(-1), middle = clean.at(-2), first = clean.at(-3);
        if (last.x === middle.x && last.y === middle.y) clean.pop();
        else if (first && (first.x === middle.x && middle.x === last.x ||
            first.y === middle.y && middle.y === last.y)) clean.splice(-2, 1);
        else break;
      }
    }
    return clean;
  }
  function orthogonalGeometry(points, radius = 0, obstacles = []) {
    if (!Number.isFinite(radius) || radius < 0 || radius > 16) throw new Error('Invalid edge corner radius');
    const clean = orthogonalPoints(points), segments = [];
    if (!clean.length) return {path: '', points: clean, segments};
    const pair = p => `${p.x},${p.y}`;
    let path = 'M' + pair(clean[0]), cursor = clean[0];
    const line = p => {
      if (distance(cursor, p) < 1e-8) return;
      segments.push([cursor, p]); path += 'L' + pair(p); cursor = p;
    };
    for (let i = 1; i + 1 < clean.length; i++) {
      const corner = clean[i], before = clean[i - 1], after = clean[i + 1];
      const incomingLength = distance(before, corner), outgoingLength = distance(corner, after);
      const u = {x: (corner.x - before.x) / incomingLength, y: (corner.y - before.y) / incomingLength};
      const v = {x: (after.x - corner.x) / outgoingLength, y: (after.y - corner.y) / outgoingLength};
      let r = Math.min(radius, incomingLength / 2, outgoingLength / 2), bend = null;
      while (r >= .25) {
        const entry = {x: corner.x - u.x * r, y: corner.y - u.y * r};
        const exit = {x: corner.x + v.x * r, y: corner.y + v.y * r};
        const k = .5522847498307936;
        const candidate = [entry, {x: entry.x + u.x * r * k, y: entry.y + u.y * r * k},
          {x: exit.x - v.x * r * k, y: exit.y - v.y * r * k}, exit];
        if (!cubicHits(candidate, obstacles)) { bend = candidate; break; }
        r /= 2;
      }
      if (!bend) { line(corner); continue; }
      line(bend[0]); segments.push(bend);
      path += 'C' + bend.slice(1).map(pair).join(' '); cursor = bend[3];
    }
    line(clean.at(-1));
    return {path, points: clean, segments};
  }
  function orthogonalPath(points) {
    return orthogonalGeometry(points).path;
  }
  function project(scene, graph, {edgeStyle = 'curve', edgeCornerRadius = 0} = {}) {
    if (!['curve', 'orthogonal'].includes(edgeStyle)) throw new Error('Unknown edge style');
    if (!Number.isFinite(edgeCornerRadius) || edgeCornerRadius < 0 || edgeCornerRadius > 16) throw new Error('Invalid edge corner radius');
    const visible = new Map(scene.nodes.map(node => [node.id, node]));
    const resolve = id => graph.lineage(id).reverse().find(node => visible.has(node.id))?.id;
    const obstacles = scene.nodes.flatMap(node => {
      if (!node.open) return [{x: node.x, y: node.y, width: node.width, height: node.height}];
      // In a plain-line view, expanded wrappers are labels, not routing barriers.
      if (edgeStyle === 'orthogonal') return [];
      const textWidth = node.header.textWidth !== undefined ? node.header.textWidth + 12 : Math.max(120, ...(node.header.rows || []).flatMap(row =>
        row.lines.map(line => line.length * row.font.size * .64))) + 38;
      return [
        {x: node.x, y: node.y, width: Math.min(node.width - 45, textWidth), height: node.header.height},
        {x: node.x + node.width - 43, y: node.y + 6, width: 28, height: 24},
      ];
    }).concat(scene.referenceObstacles || []);
    const result = [], seen = new Map();
    for (const path of scene.paths) {
      const parts = new Map();
      for (const original of path.originals) {
        const from = resolve(original.from), to = resolve(original.to);
        if (!from || !to || from === to) continue;
        const key = `${from}>${to}:${!!original.loss}`;
        if (!parts.has(key)) parts.set(key, {from, to, originals: []});
        parts.get(key).originals.push(original);
      }
      for (const [key, part] of parts) {
        if (seen.has(key)) {
          const existing = seen.get(key);
          for (const original of part.originals) {
            if (!existing.originals.some(edge => edge.from === original.from && edge.to === original.to && edge.label === original.label)) {
              existing.originals.push(original);
            }
          }
          continue;
        }
        const edge = {...path, ...part, id: path.id + ':' + key,
          refined: part.from !== path.from || part.to !== path.to, guideFrom: path.from, guideTo: path.to};
        seen.set(key, edge); result.push(edge);
      }
    }
    const outgoing = new Map(), incoming = new Map();
    for (const edge of result) {
      for (const [direction, collection, fallback] of [['from', outgoing, 'top'], ['to', incoming, 'bottom']]) {
        const requested = original => (edge[direction] !== original[direction] ?
          original[direction + 'CollapsedSide'] : undefined) || original[direction + 'Side'] || fallback;
        const side = requested(edge.originals[0]);
        edge[direction + 'Side'] = edge.originals.every(original => requested(original) === side) ? side : fallback;
        const key = edge[direction] + ':' + edge[direction + 'Side'];
        if (!collection.has(key)) collection.set(key, []);
        collection.get(key).push(edge);
      }
    }
    function port(edge, direction) {
      const from = direction === 'from', node = visible.get(edge[direction]);
      const side = edge[direction + 'Side'], horizontal = side === 'left' || side === 'right';
      if (node.compactConcat) {
        if (from) return horizontal ?
          {x:side==='left'?node.x:node.x+node.width,y:node.y+node.height/2} :
          {x:node.x+node.width/2,y:node.y};
        const inputs = node.node.operator.inputs;
        const indices = edge.originals.map(original => inputs.indexOf(original.from));
        if (indices.some(index => index < 0)) throw new Error('Concat route has an undeclared operand');
        const index = indices.reduce((sum, value) => sum + value, 0) / indices.length;
        return {x:node.x + (index + .5) * node.width / inputs.length, y:node.y + node.height};
      }
      const siblings = (from ? outgoing : incoming).get(edge[direction] + ':' + side);
      const ordered = siblings.slice().sort((a, b) => {
        const left = visible.get(a[from ? 'to' : 'from']), right = visible.get(b[from ? 'to' : 'from']);
        return (horizontal ? left.y + left.height / 2 - right.y - right.height / 2 : left.x + left.width / 2 - right.x - right.width / 2) || a.id.localeCompare(b.id);
      });
      const gap = Math.min(18, ((horizontal ? node.height : node.width) - 44) / Math.max(1, ordered.length - 1));
      // Circle badges dock at their poles; rectangular port spreading would miss the circumference.
      const offset = node.compactActivation || node.compactOperator ? 0 :
        (ordered.indexOf(edge) - (ordered.length - 1) / 2) * gap;
      return horizontal ? {x: side === 'left' ? node.x : node.x + node.width, y: node.y + node.height / 2 + offset} :
        {x: node.x + node.width / 2 + offset, y: side === 'top' ? node.y : node.y + node.height};
    }
    const occupied = [];
    for (const edge of result) {
      const requested=edge.originals.map(e=>e.edgeStyle||edgeStyle);
      const style=requested.every(s=>s===requested[0])?requested[0]:edgeStyle;
      const start = edge.concat && !edge.refined ? edge.points[0] : port(edge, 'from');
      const end = edge.concat && !edge.refined ? edge.points.at(-1) : port(edge, 'to');
      const straight=start.x===end.x&&start.y>end.y&&edge.fromSide==='top'&&edge.toSide==='bottom'&&
        !obstacles.some(rect=>intersects(start,end,rect));
      if(straight) {
        edge.points=[start,end];edge.edgeStyle=style;
        if(style==='orthogonal') {
          const geometry=orthogonalGeometry(edge.points,edgeCornerRadius,obstacles);
          edge.segments=geometry.segments;edge.curve=geometry.path;edge.cornerRadius=edgeCornerRadius;
        } else edge.curve=smoothPath(edge.points,obstacles,edge.fromSide,edge.toSide);
        occupied.push(edge.points);continue;
      }
      const launch = normalLead(start, edge.fromSide, obstacles), approach = normalLead(end, edge.toSide, obstacles);
      const fromOwner = visible.get(edge.guideFrom), toOwner = visible.get(edge.guideTo);
      const bounds = {
        left: Math.min(fromOwner.x, toOwner.x, start.x, end.x, launch.x, approach.x) - 24,
        right: Math.max(fromOwner.x + fromOwner.width, toOwner.x + toOwner.width, start.x, end.x, launch.x, approach.x) + 24,
        top: Math.min(start.y, end.y, launch.y, approach.y) - 24,
        bottom: Math.max(start.y, end.y, launch.y, approach.y) + 24,
      };
      try {
        const between = obstacles.filter(rect => rect.y < bounds.bottom && rect.y + rect.height > bounds.top);
        const wider = {...bounds,
          left: Math.min(bounds.left, ...between.map(rect => rect.x - 24)),
          right: Math.max(bounds.right, ...between.map(rect => rect.x + rect.width + 24))};
        let guide;
        const directions = style === 'orthogonal' ? {from: normals[edge.fromSide], to: backwards(normals[edge.toSide])} : {};
        // Long plain-line bypasses need the full corridor before a narrow grid can snake between cards.
        try { guide = connector(launch, approach, obstacles, style === 'orthogonal' ? wider : bounds, occupied, directions); }
        catch (localError) {
          // Side-by-side cards can fill the shallow endpoint band. Leave room
          // above/below them rather than declaring that no path exists.
          const room = {...wider,
            top: Math.min(wider.top, ...between.map(rect => rect.y - 24)),
            bottom: Math.max(wider.bottom, ...between.map(rect => rect.y + rect.height + 24))};
          if (room.left === bounds.left && room.right === bounds.right &&
              room.top === bounds.top && room.bottom === bounds.bottom) throw localError;
          guide = connector(launch, approach, obstacles, room, occupied, directions);
        }
        edge.points = [start, ...guide, end];
        if (style === 'orthogonal') {
          const rounded = orthogonalGeometry(edge.points, edgeCornerRadius, obstacles);
          edge.points = rounded.points; edge.segments = rounded.segments;
          edge.curve = rounded.path; edge.cornerRadius = edgeCornerRadius;
        } else edge.curve = smoothPath(edge.points, obstacles, edge.fromSide, edge.toSide);
        edge.edgeStyle = style;
      }
      catch (error) { throw new Error(`${edge.from} -> ${edge.to}: ${error.message}`); }
      occupied.push(edge.points);
    }
    return {...scene, paths: result};
  }
  const api = {project, connector, intersects, smoothPath, cubicHits, orthogonalPath, orthogonalPoints, orthogonalGeometry};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasEdgeRouting = api;
})(globalThis);
