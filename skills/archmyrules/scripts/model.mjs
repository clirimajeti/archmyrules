// The model block is the source of truth; tables and diagram are views rendered from it.
const OPEN = '<!-- archmyrules:model -->';
const CLOSE = '<!-- /archmyrules:model -->';
const FOLD_ABOVE = 30;

export const ruleAnchor = (id) => `rule-${id}`;

export function readModel(markdown) {
  const a = markdown.indexOf(OPEN);
  const b = markdown.indexOf(CLOSE, a + OPEN.length);
  if (a < 0 || b < 0) return null;
  const body = markdown.slice(a + OPEN.length, b).replace(/^\s*```(?:json)?\s*\n?/, '').replace(/\n?\s*```\s*$/, '');
  try {
    return JSON.parse(body);
  } catch (e) {
    throw new Error(`archmyrules: the model block is not valid JSON: ${e.message}`);
  }
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const glob = (p) => (p.includes('*') ? p : `${p.replace(/\/+$/, '')}/**`);
const list = (xs) => (xs?.length ? xs.map((x) => `\`${cell(x)}\``).join(', ') : '');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)];
const modPaths = (m) => (m.paths?.length ? m.paths : [m.path]);
const label = (s) => String(s).replace(/"/g, "'");

function layerOf(mod, layers) {
  const paths = modPaths(mod);
  return layers.find((l) => l.paths.some((lp) => {
    const d = lp.replace(/\/?\*\*$/, '').replace(/\/+$/, '');
    return paths.some((p) => p === d || p.startsWith(`${d}/`));
  }));
}

function groupOf(mod, root) {
  let p = modPaths(mod)[0];
  if (root && root !== '.' && p.startsWith(`${root}/`)) p = p.slice(root.length + 1);
  const segs = p.split('/');
  return segs.length > 1 ? segs[0] : '(top)';
}

function diagram(s) {
  const ids = new Map(s.modules.map((m, i) => [m, `m${i}`]));
  const node = (m, ind) => `${ind}${ids.get(m)}["${label(m.name)}"]`;
  const out = ['```mermaid', 'flowchart LR'];
  if (s.modules.length > FOLD_ABOVE) {
    const groups = new Map();
    for (const m of s.modules) {
      const g = groupOf(m, s.root);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(m);
    }
    let gi = 0;
    for (const [g, ms] of groups) {
      out.push(`  subgraph g${gi++}["${label(g)}"]`, ...ms.map((m) => node(m, '    ')), '  end');
    }
  } else {
    out.push(...s.modules.map((m) => node(m, '  ')));
  }
  const layers = s.layers ?? [];
  const lay = new Map(s.modules.map((m) => [m, layerOf(m, layers)?.name]));
  const may = new Map(layers.map((l) => [l.name, new Set(l.mayDependOn ?? [])]));
  for (const a of s.modules) {
    for (const b of s.modules) {
      if (a !== b && lay.get(a) && lay.get(b) && may.get(lay.get(a)).has(lay.get(b))) out.push(`  ${ids.get(a)} --> ${ids.get(b)}`);
    }
  }
  out.push('```');
  return out;
}

function renderSection(s) {
  const out = [`## ${s.root} (${s.stack})`, '', ...diagram(s), ''];
  out.push('### Layers', '', ...table(['Layer', 'Paths', 'May depend on'],
    (s.layers ?? []).map((l) => [cell(l.name), list(l.paths.map(glob)), list(l.mayDependOn)])), '');
  out.push('### Modules', '', ...table(['Module', 'Path', 'Public API'],
    s.modules.map((m) => [cell(m.name), list(modPaths(m).map(glob)), list(m.publicApi)])), '');
  out.push('### Rules', '', ...table(['Id', 'Rule', 'Reason', 'Tool', 'Violations'],
    (s.rules ?? []).map((r) => [`<a id="${ruleAnchor(r.id)}"></a>\`${cell(r.id)}\``, cell(r.text), cell(r.reason), cell(r.tool), String(r.violations?.length ?? 0)])), '');
  if (s.conflicts?.length) {
    out.push('### Conflicts', '', ...table(['Doc', 'The doc says', 'The code does'],
      s.conflicts.map((c) => [cell(c.doc), cell(c.says), cell(c.code)])), '');
  }
  return out;
}

export function renderDoc(model) {
  const out = ['---', `status: ${model.status}`, '---', '', '# Architecture', ''];
  for (const s of model.sections) out.push(...renderSection(s));
  out.push(OPEN, '```json', JSON.stringify(model, null, 2), '```', CLOSE, '');
  return out.join('\n');
}
