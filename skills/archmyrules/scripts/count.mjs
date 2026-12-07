import { moduleOf } from './modules.mjs';

const EVIDENCE_MAX = 20;
const pathUnder = (path, file) => path === '' || file.startsWith(`${path}/`);

// Import edges between groups. Edges inside one group, unresolved and external edges are skipped.
export function directions(edges, groupOf) {
  const map = new Map();
  for (const e of edges) {
    if (!e.to || e.external) continue;
    const from = groupOf(e.from);
    const to = groupOf(e.to);
    if (from == null || to == null || from === to) continue;
    const key = JSON.stringify([from, to]);
    if (!map.has(key)) map.set(key, { from, to, count: 0, edges: [] });
    const d = map.get(key);
    d.count++;
    d.edges.push({ from: e.from, to: e.to, line: e.line });
  }
  return [...map.values()].sort((a, b) => (a.from + '\0' + a.to < b.from + '\0' + b.to ? -1 : 1));
}

// Shares are compared with integer math: 95 of 100 is a rule, 80 of 100 is a question.
export function statusOf(follow, against) {
  const total = follow + against;
  if (follow * 100 >= 95 * total) return 'rule';
  if (follow * 100 >= 80 * total) return 'ask';
  return 'none';
}

// With `full`, `violations` holds every edge against the proposal; `evidence` stays capped either way.
const proposal = (kind, from, to, follow, against, evidence, full) => ({
  kind, from, to, follow, against, share: follow / (follow + against),
  status: statusOf(follow, against), evidence: evidence.slice(0, EVIDENCE_MAX),
  ...(full ? { violations: [...evidence] } : {}),
});

// One proposal per layer pair, oriented along the majority direction (the earlier layer on a tie).
export function layerProposals(dirs, layers, { full = false } = {}) {
  const find = (from, to) => dirs.find((d) => d.from === from && d.to === to);
  const out = [];
  for (let i = 0; i < layers.length; i++) {
    for (let j = i + 1; j < layers.length; j++) {
      const ab = find(layers[i].name, layers[j].name);
      const ba = find(layers[j].name, layers[i].name);
      const a = ab?.count ?? 0;
      const b = ba?.count ?? 0;
      if (a + b === 0) continue;
      out.push(a >= b
        ? proposal('layer', layers[i].name, layers[j].name, a, b, ba?.edges ?? [], full)
        : proposal('layer', layers[j].name, layers[i].name, b, a, ab?.edges ?? [], full));
    }
  }
  return out;
}

// The layer order the `rule` and `ask` layer proposals imply, top layer first; null unless they form one chain.
export function layerOrder(proposals) {
  const kept = proposals.filter((p) => p.kind === 'layer' && p.status !== 'none');
  const names = [...new Set(kept.flatMap((p) => [p.from, p.to]))].sort();
  const order = [];
  const left = new Set(names);
  while (left.size) {
    const tops = [...left].filter((n) => !kept.some((p) => p.to === n && left.has(p.from)));
    if (tops.length !== 1) return null;
    order.push(tops[0]);
    left.delete(tops[0]);
  }
  return order.length ? order : null;
}

// Edges that go down one layer follow the strict order; edges that go down over a layer or more are against it.
// With `capAsk` (the order uses an `ask` pair) the status is at most `ask`. With `full`, `pairs` splits `violations` per layer pair two or more apart.
export function skipProposal(edges, layerOf, order, { full = false, capAsk = false } = {}) {
  if (!order || order.length < 3) return null;
  let follow = 0;
  const against = [];
  for (const e of edges) {
    if (!e.to || e.external) continue;
    const a = order.indexOf(layerOf(e.from));
    const b = order.indexOf(layerOf(e.to));
    if (a < 0 || b < 0) continue;
    const gap = b - a;
    if (gap === 1) follow++;
    else if (gap > 1) against.push({ from: e.from, to: e.to, line: e.line });
  }
  if (follow + against.length === 0) return null;
  const p = proposal('skip', order[0], order[order.length - 1], follow, against.length, against, full);
  if (capAsk && p.status === 'rule') p.status = 'ask';
  if (full) {
    p.pairs = [];
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 2; j < order.length; j++) {
        p.pairs.push({ from: order[i], to: order[j], violations: against.filter((x) => layerOf(x.from) === order[i] && layerOf(x.to) === order[j]) });
      }
    }
  }
  return p;
}

// Modules without a public API are skipped: every import into them would count as internal.
export function boundaryProposals(edges, modules, { full = false } = {}) {
  const tally = new Map();
  for (const e of edges) {
    if (!e.to || e.external) continue;
    const target = moduleOf(e.to, modules);
    if (!target || !target.publicApi.length || target === moduleOf(e.from, modules)) continue;
    if (!tally.has(target)) tally.set(target, { follow: 0, against: [] });
    const t = tally.get(target);
    if (target.publicApi.includes(e.to)) t.follow++;
    else t.against.push({ from: e.from, to: e.to, line: e.line });
  }
  return modules.filter((m) => tally.has(m)).map((m) => {
    const t = tally.get(m);
    return proposal('boundary', '*', m.path, t.follow, t.against.length, t.against, full);
  });
}

// Modules without a public API: imports that leave a module go to shared code (follow) or into another such module
// (against). One proposal for all of them, "modules do not import each other"; null with fewer than 2 such modules.
export function isolationProposal(edges, modules, root, { full = false } = {}) {
  const closed = modules.filter((m) => !m.publicApi.length);
  if (closed.length < 2) return null;
  let follow = 0;
  const against = [];
  for (const e of edges) {
    if (!e.to || e.external) continue;
    const source = moduleOf(e.from, modules);
    if (!source || !closed.includes(source)) continue;
    const target = moduleOf(e.to, modules);
    if (target === source || (target && target.publicApi.length)) continue;
    if (target) against.push({ from: e.from, to: e.to, line: e.line });
    else follow++;
  }
  if (follow + against.length === 0) return null;
  return proposal('isolation', '*', root ?? '', follow, against.length, against, full);
}

// Strongly connected components with more than one member (Tarjan), each sorted, list sorted.
export function moduleCycles(dirs) {
  const next = new Map();
  for (const d of dirs) {
    if (!next.has(d.from)) next.set(d.from, []);
    next.get(d.from).push(d.to);
    if (!next.has(d.to)) next.set(d.to, []);
  }
  const index = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const out = [];
  let n = 0;
  const visit = (v) => {
    index.set(v, n); low.set(v, n); n++;
    stack.push(v); onStack.add(v);
    for (const w of next.get(v)) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) === index.get(v)) {
      const comp = [];
      for (let w; w !== v;) { w = stack.pop(); onStack.delete(w); comp.push(w); }
      if (comp.length > 1) out.push(comp.sort());
    }
  };
  for (const v of [...next.keys()].sort()) if (!index.has(v)) visit(v);
  return out.sort((a, b) => (a.join('\0') < b.join('\0') ? -1 : 1));
}

// The import edges between the members of each cycle, in the order of `dirs` (sorted by from, to).
export function cycleEdges(cycles, dirs) {
  return cycles.map((c) => dirs.filter((d) => c.includes(d.from) && c.includes(d.to)).flatMap((d) => d.edges));
}

// Longest matching layer folder wins (layer folders can nest).
export function layerOf(file, layers) {
  let best = null;
  let len = -1;
  for (const l of layers) for (const p of l.paths) if (pathUnder(p, file) && p.length > len) { best = l.name; len = p.length; }
  return best;
}

// One section per package. Cross-package edges only feed packageDirections.
export function countSections(scan, packages, files, { findModules, findLayers }, { full = false } = {}) {
  const pkgOf = (f) => packages.filter((p) => pathUnder(p.path, f)).sort((a, b) => b.path.length - a.path.length)[0];
  const allPkgDirs = [];
  const sections = packages.map((pkg) => {
    const mine = files.filter((f) => pkgOf(f) === pkg);
    const edges = scan.edges.filter((e) => pkgOf(e.from) === pkg && (!e.to || pkgOf(e.to) === pkg));
    const found = findModules(pkg, mine);
    const layers = findLayers(pkg, mine);
    const moduleDirs = directions(edges, (f) => moduleOf(f, found.modules)?.path ?? null);
    const layerProps = layerProposals(directions(edges, (f) => layerOf(f, layers)), layers, { full });
    const order = layerOrder(layerProps);
    const skip = skipProposal(edges, (f) => layerOf(f, layers), order, { full, capAsk: layerProps.some((p) => p.status === 'ask') });
    const proposals = [
      ...layerProps,
      ...(skip ? [skip] : []),
      ...boundaryProposals(edges, found.modules, { full }),
      ...[isolationProposal(edges, found.modules, found.root, { full })].filter(Boolean),
    ];
    const pkgDirs = directions(scan.edges.filter((e) => pkgOf(e.from) === pkg), (f) => pkgOf(f)?.path ?? null);
    allPkgDirs.push(...pkgDirs);
    const packageDirections = pkgDirs.map(({ from, to, count }) => ({ from, to, count }));
    const cycles = moduleCycles(moduleDirs);
    return {
      root: pkg.path, stack: pkg.stack, packages: [{ name: pkg.name, path: pkg.path }],
      modules: found.modules, guessed: found.guessed, layers, layerOrder: order, proposals,
      cycles,
      ...(full ? { cycleEdges: cycleEdges(cycles, moduleDirs) } : {}),
      unresolved: edges.filter((e) => !e.to && !e.external).length,
      noPublicApi: found.modules.filter((m) => !m.publicApi.length).map((m) => m.path),
      packageDirections,
    };
  });
  const cycles = moduleCycles(sections.flatMap((s) => s.packageDirections));
  return { sections, cycles, ...(full ? { cycleEdges: cycleEdges(cycles, allPkgDirs) } : {}) };
}
