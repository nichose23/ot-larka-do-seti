// Статическая проверка лаунчера START_GAME.bat (запускается на любой ОС: npm run check:launcher).
// Проверяет то, что ломает .bat в Windows, но незаметно в других системах:
//   • кодировка UTF-8 без BOM (BOM ломает первую строку в cmd.exe);
//   • окончания строк только CRLF (с LF cmd.exe может не находить метки goto);
//   • до «chcp 65001» только ASCII (эти строки cmd.exe читает ещё в кодировке 866);
//   • у каждого goto и call есть метка;
//   • в строках echo нет неэкранированных & | < > (cmd.exe принял бы их за команды);
//   • в блоках if ( … ) нет echo с круглыми скобками;
//   • .gitattributes не даёт git превратить CRLF в LF;
//   • в лаунчере нет «npm audit fix --force» и завершения процессов по имени.
import { readFileSync, existsSync } from 'node:fs';

const problems = [];
const BAT = 'START_GAME.bat';
const raw = readFileSync(BAT);

if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) problems.push(`${BAT}: файл начинается с BOM`);
let text;
try {
  text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
} catch {
  problems.push(`${BAT}: файл не в кодировке UTF-8`);
  text = raw.toString('latin1');
}

const lfOnly = text.split('\r\n').join('').includes('\n');
const crOnly = text.split('\r\n').join('').includes('\r');
if (lfOnly || crOnly) problems.push(`${BAT}: есть строки без окончания CRLF`);
if (!text.endsWith('\r\n')) problems.push(`${BAT}: последняя строка без перевода строки CRLF`);

const lines = text.split('\r\n');
const chcpIndex = lines.findIndex((l) => /^\s*chcp\s+65001\b/i.test(l));
if (chcpIndex < 0) problems.push(`${BAT}: нет «chcp 65001», русский текст в окне будет нечитаем`);
for (let i = 0; i < (chcpIndex < 0 ? lines.length : chcpIndex); i++) {
  if (/[^\x00-\x7f]/.test(lines[i])) problems.push(`${BAT}:${i + 1}: не-ASCII символ до chcp 65001`);
}

const labels = new Set(
  lines.map((l) => l.match(/^\s*:([A-Za-z0-9_]+)\s*$/)?.[1]?.toLowerCase()).filter(Boolean),
);
let depth = 0;
lines.forEach((line, i) => {
  const n = i + 1;
  const t = line.trim();
  if (/^(rem\b|::)/i.test(t) || t === '') return;
  for (const m of t.matchAll(/\b(?:goto|call)\s+:?([A-Za-z0-9_]+)/gi)) {
    const target = m[1].toLowerCase();
    if (target === 'eof') continue;
    if (/^call\s+(?!:)/i.test(m[0])) continue; // call внешней команды
    if (!labels.has(target)) problems.push(`${BAT}:${n}: нет метки «:${m[1]}»`);
  }
  // Текст строки без содержимого кавычек
  const bare = t.replace(/"[^"]*"/g, '""');
  const echo = bare.match(/^(?:if\b.*?\s)?echo(?:\.|\s)(.*)$/i);
  if (echo) {
    const body = echo[1].replace(/\^./g, '');
    if (/[&|<>]/.test(body)) problems.push(`${BAT}:${n}: в echo неэкранированный символ & | < >`);
    if (depth > 0 && /[()]/.test(body)) problems.push(`${BAT}:${n}: echo со скобками внутри блока ( … )`);
  } else {
    for (const ch of bare.replace(/\^./g, '').replace(/%%?~?[^%\s]*%?/g, '')) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
    }
    if (depth < 0) {
      problems.push(`${BAT}:${n}: лишняя закрывающая скобка`);
      depth = 0;
    }
  }
});
if (depth !== 0) problems.push(`${BAT}: незакрытый блок ( … )`);

if (!/^\s*cd \/d "%~dp0"/m.test(text)) problems.push(`${BAT}: корень проекта не берётся из расположения файла (cd /d "%~dp0")`);
if (!/node "%~dp0scripts\\start-game\.mjs"/.test(text)) problems.push(`${BAT}: не вызывается scripts\\start-game.mjs`);
if (!existsSync('scripts/start-game.mjs')) problems.push('нет scripts/start-game.mjs');

const attrs = existsSync('.gitattributes') ? readFileSync('.gitattributes', 'utf8') : '';
if (!/^\*\.bat\s+(?:.*\s)?(-text|binary|eol=crlf)\b/m.test(attrs)) {
  problems.push('.gitattributes: для *.bat не запрещено преобразование CRLF → LF');
}

for (const f of [BAT, 'scripts/start-game.mjs']) {
  const src = readFileSync(f, 'utf8');
  if (/audit\s+fix/i.test(src.replace(/^\s*(\/\/|rem\b|::).*$/gim, ''))) problems.push(`${f}: вызывает npm audit fix`);
  if (/taskkill[^\n]*\/im\b/i.test(src) || /\b(pkill|killall)\b/.test(src)) problems.push(`${f}: завершает процессы по имени`);
}

if (problems.length) {
  console.log(`check:launcher — найдено проблем: ${problems.length}`);
  for (const p of problems) console.log(`  ✗ ${p}`);
  process.exit(1);
}
console.log(`check:launcher — ${BAT}: ${lines.length - 1} строк, UTF-8 без BOM, CRLF, ASCII до chcp, ${labels.size} меток, ошибок нет`);
