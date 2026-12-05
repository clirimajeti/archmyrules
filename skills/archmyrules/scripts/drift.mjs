import { moduleOf } from './modules.mjs';

const modPaths = (m) => (m.paths?.length ? m.paths : [m.path]);
const clean = (p) => p.replace(/\/\*\*$/, '').replace(/\/+$/, '');
const under = (dir, file) => dir === '' || dir === '.' || file === dir || file.startsWith(`${dir}/`);
const key = (set) => JSON.stringify([...set].sort());

// Compare a confirmed model with the current count. `scan` is { files, edges } of the same run:
// dead paths and fixed violations need the file list and the edges, which `count` does not carry.
export function drift(model, current, scan) {
  const files = scan?.files ?? [];
  const edgeKeys = new Set((scan?.edges ?? []).filter((e) => e.to).map((e) => JSON.stringify([e.from, e.to])));
  const out = { uncovered: [], deadPaths: [], fixed: [], newCycles: [] };
  const listed = [];
  for (const s of model.sections ?? []) {
    const known = new Set((s.modules ?? []).flatMap(modPaths).map(clean));
    const cur = (current.sections ?? []).find((c) => c.root === s.root);
    for (const m of cur?.modules ?? []) {
      if (!modPaths(m).some((p) => known.has(clean(p)))) out.uncovered.push({ section: s.root, path: m.path });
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
      if (r.kind === 'cycle') {
        const owner = (f) => moduleOf(f, s.modules ?? [])?.path ?? f;
        listed.push(new Set((r.violations ?? []).flatMap((v) => [owner(v.from), owner(v.to)])));
      }
    }
  }
  const covered = (cycle) => listed.some((set) => cycle.every((p) => set.has(p)));
  const all = [...(current.sections ?? []).flatMap((c) => c.cycles ?? []), ...(current.cycles ?? [])];
  out.newCycles = all.map((c) => [...c].sort()).filter((c) => !covered(c));
  return out;
}
