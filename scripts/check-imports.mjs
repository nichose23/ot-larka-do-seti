// Проверка совместимости импортов с Windows (регистронезависимая файловая система).
// 1. В одной папке нет файлов, имена которых различаются только регистром (Panel.tsx и panel.ts).
// 2. Нет модулей с одинаковым именем без расширения, отличающихся регистром (Tutorial.tsx и tutorial.ts).
// 3. Каждый относительный импорт указывает на существующий файл с точным совпадением регистра.
// Запуск: npm run check:imports. Именованные экспорты проверяет TypeScript: npm run check:exports.
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, dirname, resolve, relative, basename, extname } from 'node:path';

const ROOTS = ['src', 'scripts'];
const EXT = ['.ts', '.tsx', '.mjs', '.js', '.css', '.json', '.svg'];
const problems = [];

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = ROOTS.flatMap((r) => walk(r, []));

// 1–2. Коллизии регистра в каждой папке
const byDir = new Map();
for (const f of files) {
  const d = dirname(f);
  if (!byDir.has(d)) byDir.set(d, []);
  byDir.get(d).push(basename(f));
}
for (const [d, names] of byDir) {
  const seenFull = new Map();
  const seenStem = new Map();
  for (const n of names) {
    const low = n.toLowerCase();
    if (seenFull.has(low)) problems.push(`${d}: «${seenFull.get(low)}» и «${n}» различаются только регистром`);
    seenFull.set(low, n);
    const ext = extname(n);
    if (!['.ts', '.tsx', '.js', '.mjs'].includes(ext)) continue;
    const stem = n.slice(0, -ext.length);
    const prev = seenStem.get(stem.toLowerCase());
    if (prev && prev !== stem) problems.push(`${d}: модули «${prev}» и «${stem}» различаются только регистром — импорт без расширения неоднозначен в Windows`);
    seenStem.set(stem.toLowerCase(), stem);
  }
}

// 3. Относительные импорты с точным регистром
const exact = (p) => {
  const d = dirname(p);
  try {
    return readdirSync(d).includes(basename(p));
  } catch {
    return false;
  }
};
function resolveImport(from, spec) {
  const base = resolve(dirname(from), spec);
  const cands = [base, ...EXT.map((e) => base + e), ...['index.ts', 'index.tsx'].map((i) => join(base, i))];
  // './x.js' в TypeScript указывает на './x.ts'
  if (/\.js$/.test(spec)) cands.push(base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx'));
  for (const c of cands) {
    try {
      if (statSync(c).isFile()) return { path: c, exact: exact(c) && exact(dirname(c)) };
    } catch {
      /* следующий вариант */
    }
  }
  return null;
}
const IMPORT_RE = /(?:import|export)\s[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\s*['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
let imports = 0;
for (const f of files) {
  if (!/\.(tsx?|mjs|js)$/.test(f)) continue;
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(IMPORT_RE)) {
    const spec = m[1] ?? m[2] ?? m[3];
    imports++;
    const r = resolveImport(f, spec);
    if (!r) problems.push(`${f}: импорт «${spec}» не найден`);
    else if (!r.exact) problems.push(`${f}: импорт «${spec}» совпадает с «${relative('.', r.path)}» только без учёта регистра`);
  }
}

if (problems.length) {
  console.error(`❌ Проблемы импорта (${problems.length}):\n` + problems.map((p) => '  • ' + p).join('\n'));
  process.exit(1);
}
console.log(`✅ Импорты в порядке: ${files.length} файлов, ${imports} относительных импортов, коллизий регистра нет`);
