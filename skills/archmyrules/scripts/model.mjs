import { createHash } from 'node:crypto';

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

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cell = (s) => esc(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const glob = (p) => (p.includes('*') ? p : `${p.replace(/\/+$/, '')}/**`);
const list = (xs) => (xs?.length ? xs.map((x) => `\`${cell(x)}\``).join(', ') : '');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)];
const modPaths = (m) => (m.paths?.length ? m.paths : [m.path]);
const label = (s) => String(s).replace(/"/g, "'");

function groupOf(mod, root) {
  let p = modPaths(mod)[0];
  if (root && root !== '.' && p.startsWith(`${root}/`)) p = p.slice(root.length + 1);
  const segs = p.split('/');
  return segs.length > 1 ? segs[0] : '(top)';
}

function layerDiagram(s) {
  const layers = s.layers ?? [];
  const ids = new Map(layers.map((l, i) => [l.name, `l${i}`]));
  const out = ['```mermaid', 'flowchart LR', ...layers.map((l) => `  ${ids.get(l.name)}["${label(l.name)}"]`)];
  for (const l of layers) for (const d of l.mayDependOn ?? []) if (ids.has(d)) out.push(`  ${ids.get(l.name)} --> ${ids.get(d)}`);
  out.push('```');
  return out;
}

function moduleDiagram(s) {
  const node = (m, i, ind) => `${ind}m${i}["${label(m.name)}"]`;
  const out = ['```mermaid', 'flowchart LR'];
  if (s.modules.length > FOLD_ABOVE) {
    const groups = new Map();
    s.modules.forEach((m, i) => {
      const g = groupOf(m, s.root);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push([m, i]);
    });
    let gi = 0;
    for (const [g, ms] of groups) {
      out.push(`  subgraph g${gi++}["${label(g)}"]`, ...ms.map(([m, i]) => node(m, i, '    ')), '  end');
    }
  } else {
    out.push(...s.modules.map((m, i) => node(m, i, '  ')));
  }
  out.push('```');
  return out;
}

function renderSection(s) {
  const out = [`## ${s.root} (${s.stack})`, '', '### Layers diagram', '', 'An arrow means: may depend on.', '', ...layerDiagram(s), '',
    '### Modules diagram', '', 'Modules are grouped by folder when there are many.', '', ...moduleDiagram(s), ''];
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

const HASH_RE = /^<!-- archmyrules:views sha256=([0-9a-f]{64}) -->\r?\n/m;
const sha = (t) => createHash('sha256').update(t).digest('hex');

// Everything outside the model block, without the hash line, line endings as \n.
function outside(markdown) {
  const a = markdown.indexOf(OPEN);
  const b = markdown.indexOf(CLOSE, a + OPEN.length);
  const rest = a < 0 || b < 0 ? markdown : markdown.slice(0, a) + markdown.slice(b + CLOSE.length);
  return rest.replace(HASH_RE, '').replace(/\r\n/g, '\n');
}

// True when the text outside the block still hashes to the stored value; a doc without the hash line counts as edited.
export function viewsIntact(markdown) {
  const m = HASH_RE.exec(markdown);
  return !!m && m[1] === sha(outside(markdown));
}

export function renderDoc(model) {
  const out = ['---', `status: ${model.status}`, '---', '', '# Architecture', ''];
  for (const s of model.sections) out.push(...renderSection(s));
  const block = [OPEN, '```json', JSON.stringify(model, null, 2).replace(/</g, '\\u003c').replace(/>/g, '\\u003e'), '```', CLOSE, ''];
  const hash = sha(outside([...out, ...block].join('\n')));
  return [...out, `<!-- archmyrules:views sha256=${hash} -->`, ...block].join('\n');
}
