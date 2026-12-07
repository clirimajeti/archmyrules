import { moduleOf } from './modules.mjs';

const modPaths = (m) => (m.paths?.length ? m.paths : [m.path]);
const clean = (p) => p.replace(/\/\*\*$/, '').replace(/\/+$/, '');
const under = (dir, file) => dir === '' || dir === '.' || file === dir || file.startsWith(`${dir}/`);

// Compare a confirmed model with the current count. `scan` is { files, edges } of the same run:
// dead paths and fixed violations need the file list and the edges, which `count` does not carry.
export function drift(model, current, scan) {
  const files = scan?.files ?? [];
  const edgeKeys = new Set((scan?.edges ?? []).filter((e) => e.to).map((e) => JSON.stringify([e.from, e.to])));
  const out = { uncovered: [], deadPaths: [], fixed: [], newCycles: [], newPackageCycles: [], missingSections: [] };
  const modelSections = model.sections ?? [];
  const curSections = current.sections ?? [];
  const roots = [...new Set([...modelSections.map((s) => s.root), ...curSections.map((s) => s.root)])];
  const listed = [];
  const listedPackages = [];
  const rootOf = (f) => roots.filter((r) => under(r, f)).sort((a, b) => b.length - a.length)[0] ?? f;

  for (const root of roots) {
    const s = modelSections.find((x) => x.root === root);
    const cur = curSections.find((x) => x.root === root);
    if (!s) {
      for (const m of cur.modules ?? []) out.uncovered.push({ section: root, path: m.path });
      continue;
    }
    if (!cur) out.missingSections.push(root);
    const known = new Set((s.modules ?? []).flatMap(modPaths).map(clean));
    for (const m of cur?.modules ?? []) {
      if (!modPaths(m).some((p) => known.has(clean(p)))) out.uncovered.push({ section: root, path: m.path });
    }
    const dead = (name, path) => {
      if (!files.some((f) => under(clean(path), f))) out.deadPaths.push({ ruleOrLayer: name, path });
    };
    for (const l of s.layers ?? []) for (const p of l.paths ?? []) dead(l.name, p);
    for (const m of s.modules ?? []) for (const p of modPaths(m)) dead(m.name, p);
    for (const r of s.rules ?? []) {
      for (const v of r.violations ?? []) {
        if (!edgeKeys.has(JSON.stringify([v.from, v.to]))) out.fixed.push({ ruleId: r.id, from: v.from, to: v.to });
      }
      if (r.kind === 'isolation') {
        // Modules that may not import each other cannot form a cycle among themselves: the rule covers every such cycle.
        listed.push(new Set((s.modules ?? []).filter((m) => !m.publicApi?.length).map((m) => m.path)));
      }
      if (r.kind === 'cycle') {
        const owner = (f) => moduleOf(f, s.modules ?? [])?.path ?? f;
        listed.push(new Set((r.violations ?? []).flatMap((v) => [owner(v.from), owner(v.to)])));
        listedPackages.push(new Set((r.violations ?? []).flatMap((v) => [rootOf(v.from), rootOf(v.to)])));
      }
    }
  }

  // One key per model module: a current module path maps to the model module that owns it.
  const canon = (mods, p) => {
    const hit = (mods ?? []).find((m) => modPaths(m).some((q) => clean(q) === clean(p))) ?? moduleOf(`${clean(p)}/x`, mods ?? []);
    return hit ? hit.path : p;
  };
  const covered = (sets, cycle) => sets.some((set) => cycle.every((p) => set.has(p)));
  for (const cur of curSections) {
    const s = modelSections.find((x) => x.root === cur.root);
    for (const c of cur.cycles ?? []) {
      const keys = [...new Set(c.map((p) => canon(s?.modules, p)))].sort();
      if (!covered(listed, keys)) out.newCycles.push(keys);
    }
  }
  for (const c of current.cycles ?? []) {
    const keys = [...c].sort();
    if (!covered(listedPackages, keys)) out.newPackageCycles.push(keys);
  }
  return out;
}
