// Лаунчер игры. Его вызывает START_GAME.bat (Windows); на Linux и macOS можно запустить
// напрямую: node scripts/start-game.mjs.
//
// Порядок:
//   1. Версия Node.js и наличие npm.
//   2. Порт 5173: если там уже работает игра из этой папки, второй сервер не запускается
//      и новая вкладка сама не открывается. Если порт занят чем-то другим, лаунчер
//      сообщает об этом и ничего не завершает.
//   3. Зависимости: при необходимости npm install (без audit и без audit fix).
//   4. esbuild: реальная пробная компиляция; при сбое npm rebuild esbuild, затем npm install.
//   5. npm run dev (Vite, строго порт 5173), ожидание готовности, проверка, что сервер
//      отдаёт страницу игры и собирает src/main.tsx.
//   6. Одна вкладка браузера на http://localhost:5173/.
//   7. Ctrl+C: остановка Vite и выход с кодом 0.
//
// Переменные окружения для автоматических проверок (игроку не нужны):
//   OT_LARKA_LAUNCHER_OPEN_LOG=<файл>  вместо открытия браузера дописать адрес в файл;
//   OT_LARKA_LAUNCHER_READY_TIMEOUT=<сек>  сколько ждать запуска Vite (по умолчанию 120).
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { APP_ID, DEV_PORT, IDENTITY_PATH, projectFingerprint } from './launcher-identity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME_URL = `http://localhost:${DEV_PORT}/`;
const IS_WIN = process.platform === 'win32';
const MIN_NODE_MAJOR = 18;
const READY_TIMEOUT_MS = (Number(process.env.OT_LARKA_LAUNCHER_READY_TIMEOUT) || 120) * 1000;
const FINGERPRINT = projectFingerprint(ROOT);
const STAMP = path.join(ROOT, 'node_modules', '.ot-larka-launcher-installed');

// ---------- вывод ----------
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const step = (s) => console.log(paint('36', `\n> ${s}`));
const ok = (s) => console.log(paint('32', `  ✓ ${s}`));
const note = (s) => console.log(`  ${s}`);
const warn = (s) => console.log(paint('33', `  ! ${s}`));

class LauncherError extends Error {
  constructor(title, lines = []) {
    super(title);
    this.lines = lines;
  }
}
const fail = (title, ...lines) => {
  throw new LauncherError(title, lines);
};

function printError(err) {
  console.log('');
  console.log(paint('31', `[ОШИБКА] ${err.message}`));
  for (const line of err.lines ?? []) console.log(`  ${line}`);
}

// ---------- npm ----------
// По возможности npm запускается напрямую через node (npm-cli.js рядом с node.exe),
// без обёртки npm.cmd: так при Ctrl+C меньше лишних вопросов от cmd.exe.
function findNpmCli() {
  const fromEnv = process.env.npm_execpath;
  if (fromEnv && /npm-cli\.js$/i.test(fromEnv) && existsSync(fromEnv)) return fromEnv;
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}
const NPM_CLI = findNpmCli();

function npmCommand(args) {
  if (NPM_CLI) return { cmd: process.execPath, args: [NPM_CLI, ...args], shell: false };
  // Запасной путь: npm из PATH через оболочку (в Windows это npm.cmd)
  return { cmd: ['npm', ...args].join(' '), args: [], shell: true };
}

function runNpmSync(args, { quiet = false } = {}) {
  const c = npmCommand(args);
  const r = spawnSync(c.cmd, c.args, {
    cwd: ROOT,
    shell: c.shell,
    stdio: quiet ? 'pipe' : 'inherit',
    encoding: 'utf8',
    env: { ...process.env, npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' },
  });
  return { status: r.error ? -1 : r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error };
}

// ---------- 1. Node.js и npm ----------
function checkNodeAndNpm() {
  step('Проверяю Node.js и npm');
  const major = Number(process.versions.node.split('.')[0]);
  if (major < MIN_NODE_MAJOR) {
    fail(
      `Установлен Node.js ${process.version}, а игре нужен Node.js ${MIN_NODE_MAJOR} или новее.`,
      'Скачайте LTS-версию с https://nodejs.org/ , установите её и снова запустите START_GAME.bat.',
    );
  }
  ok(`Node.js ${process.version}`);
  const r = runNpmSync(['--version'], { quiet: true });
  if (r.status !== 0) {
    fail(
      'Не удалось запустить npm.',
      'npm ставится вместе с Node.js. Переустановите Node.js с https://nodejs.org/ и запустите игру снова.',
    );
  }
  ok(`npm ${r.stdout.trim()}`);
}

// ---------- 2. Порт ----------
function canConnect(host) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port: DEV_PORT });
    const done = (v) => {
      sock.destroy();
      resolve(v);
    };
    sock.setTimeout(1500, () => done(false));
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
  });
}

function httpGet(host, pathname, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const req = http.get({ host, port: DEV_PORT, path: pathname, timeout: timeoutMs }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => {
        if (body.length < 200_000) body += d;
      });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

// Кто слушает порт: 'free' | 'this' | 'other-copy' | 'foreign'
async function whoIsOnPort() {
  const hosts = [];
  for (const h of ['127.0.0.1', '::1']) if (await canConnect(h)) hosts.push(h);
  if (hosts.length === 0) return { kind: 'free' };
  for (const h of hosts) {
    const r = await httpGet(h, IDENTITY_PATH);
    if (!r || r.status !== 200) continue;
    try {
      const id = JSON.parse(r.body);
      if (id?.app === APP_ID) return { kind: id.project === FINGERPRINT ? 'this' : 'other-copy', host: h };
    } catch {
      // не JSON: это не наш сервер
    }
  }
  return { kind: 'foreign', host: hosts[0] };
}

function portBusyError(kind) {
  if (kind === 'other-copy') {
    fail(
      `На порту ${DEV_PORT} уже работает игра из другой папки.`,
      'Закройте окно того сервера (или нажмите в нём Ctrl+C) и снова запустите START_GAME.bat.',
    );
  }
  fail(
    `Порт ${DEV_PORT} занят другой программой.`,
    'Чаще всего это другой проект на Vite, который тоже запущен в режиме разработки.',
    'Закройте его окно (или остановите его через Ctrl+C) и снова запустите START_GAME.bat.',
    'Лаунчер сам не завершает чужие программы.',
  );
}

// ---------- 3. Зависимости ----------
function readPackageJson() {
  const file = path.join(ROOT, 'package.json');
  if (!existsSync(file)) {
    fail(
      'Не найден package.json рядом с START_GAME.bat.',
      'Похоже, игра запущена прямо из ZIP-архива или файл скопирован отдельно.',
      'Распакуйте архив целиком в обычную папку и запустите START_GAME.bat оттуда.',
    );
  }
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    fail('Файл package.json повреждён.', 'Скачайте проект заново.');
  }
}

function missingPackages(pkg) {
  const names = Object.keys({ ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) });
  return names.filter((n) => !existsSync(path.join(ROOT, 'node_modules', ...n.split('/'), 'package.json')));
}

function mtime(p) {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
}

function installReason(pkg) {
  if (!existsSync(path.join(ROOT, 'node_modules'))) return 'папки node_modules ещё нет';
  const missing = missingPackages(pkg);
  if (missing.length > 0) {
    const shown = missing.slice(0, 4).join(', ') + (missing.length > 4 ? ` и ещё ${missing.length - 4}` : '');
    return `не хватает пакетов: ${shown}`;
  }
  // Отметка последней установки: служебный node_modules/.package-lock.json от npm или наш STAMP.
  // Если package.json или package-lock.json новее, список зависимостей мог измениться (например, после git pull).
  const installed = Math.max(mtime(path.join(ROOT, 'node_modules', '.package-lock.json')), mtime(STAMP));
  const declared = Math.max(mtime(path.join(ROOT, 'package.json')), mtime(path.join(ROOT, 'package-lock.json')));
  if (installed === 0) return 'нет отметки о последней установке';
  if (declared > installed + 1000) return 'список зависимостей изменился после последней установки';
  return null;
}

function npmInstall(reason) {
  note(`Устанавливаю зависимости (${reason}). Первый раз это может занять несколько минут…`);
  // --loglevel=error: игрок видит только ошибки, без предупреждений о пакетах для разработчиков
  const r = runNpmSync(['install', '--no-audit', '--no-fund', '--loglevel=error']);
  if (r.status === 0) {
    // npm не всегда перезаписывает свою отметку, если всё уже установлено («up to date»).
    // Своя отметка не даёт запускать npm install при каждом старте.
    try {
      writeFileSync(STAMP, `${new Date().toISOString()}\n`);
    } catch {
      // не удалось записать: в следующий раз npm install просто запустится снова
    }
    return;
  }
  fail(
    'Не удалось установить зависимости (npm install завершился с ошибкой, подробности выше).',
    'Что проверить:',
    '  • есть ли подключение к интернету (и не мешает ли прокси или VPN);',
    '  • не запущено ли ещё одно окно игры: закройте его, оно может держать файлы;',
    '  • не блокирует ли антивирус папку проекта.',
    'Затем снова запустите START_GAME.bat. Если не поможет, удалите папку node_modules и повторите.',
  );
}

function ensureDependencies() {
  step('Проверяю зависимости проекта');
  const pkg = readPackageJson();
  const reason = installReason(pkg);
  if (!reason) {
    ok('Зависимости установлены');
    return;
  }
  npmInstall(reason);
  const still = missingPackages(pkg);
  if (still.length > 0) {
    fail(`После установки всё ещё нет пакетов: ${still.join(', ')}.`, 'Удалите папку node_modules и снова запустите START_GAME.bat.');
  }
  ok('Зависимости установлены');
}

// ---------- 4. esbuild ----------
// Vite компилирует TypeScript через esbuild, у которого своя программа под каждую ОС.
// Частая поломка: папку node_modules скопировали с другого компьютера или ОС.
// Проверка делает настоящую пробную компиляцию в отдельном процессе.
function probeEsbuild() {
  let esbuildPath;
  try {
    const viteRequire = createRequire(path.join(ROOT, 'node_modules', 'vite', 'package.json'));
    esbuildPath = viteRequire.resolve('esbuild');
  } catch {
    return { ok: false, detail: 'пакет esbuild не найден' };
  }
  const code = [
    'const e = require(process.env.OT_LARKA_ESBUILD);',
    "const r = e.transformSync('const a: number = 1', { loader: 'ts' });",
    "if (!r.code.includes('const a = 1')) throw new Error('неожиданный результат компиляции');",
    'process.stdout.write(e.version);',
  ].join('\n');
  const r = spawnSync(process.execPath, ['-e', code], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 60_000,
    env: { ...process.env, OT_LARKA_ESBUILD: esbuildPath },
  });
  if (r.status === 0) return { ok: true, version: r.stdout.trim() };
  const lines = `${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('at ') && !/^node:|^\^+$|^throw |^\d+ errors?$|:\d+$/.test(s));
  // Первая строка обычно и есть причина, например «Host version "0.21.5" does not match binary version»
  return { ok: false, detail: lines[0] || `код выхода ${r.status}` };
}

function ensureEsbuild() {
  step('Проверяю esbuild (компилятор, через который Vite собирает игру)');
  let probe = probeEsbuild();
  if (probe.ok) {
    ok(`esbuild ${probe.version} работает`);
    return;
  }
  warn(`esbuild не работает: ${probe.detail}`);
  note('Переустанавливаю esbuild под эту систему (npm rebuild esbuild)…');
  // Тихо: если пересборка не поможет, дальше будет npm install, а подробности npm игроку не нужны
  runNpmSync(['rebuild', 'esbuild', '--loglevel=error'], { quiet: true });
  probe = probeEsbuild();
  if (!probe.ok) {
    warn(`После npm rebuild esbuild всё ещё не работает: ${probe.detail}`);
    npmInstall('восстановление esbuild');
    probe = probeEsbuild();
  }
  if (!probe.ok) {
    fail(
      'esbuild не запускается на этом компьютере, без него игра не соберётся.',
      `Подробности: ${probe.detail}`,
      'Как исправить:',
      '  1. Закройте все окна игры.',
      '  2. Удалите папку node_modules в папке игры.',
      '  3. Снова запустите START_GAME.bat: зависимости установятся заново под эту систему.',
      'Если ошибка повторится, проверьте, не помещает ли антивирус esbuild.exe в карантин.',
    );
  }
  ok(`esbuild ${probe.version} работает`);
}

// ---------- 5. Vite ----------
function startVite() {
  // --strictPort: если порт внезапно занят, Vite не уйдёт на 5174, а сообщит об ошибке
  const c = npmCommand(['run', 'dev', '--', '--port', String(DEV_PORT), '--strictPort']);
  return spawn(c.cmd, c.args, {
    cwd: ROOT,
    shell: c.shell,
    stdio: 'inherit',
    // В Linux и macOS свой номер группы процессов, чтобы остановить Vite вместе с npm.
    // В Windows отдельная консоль не нужна: Ctrl+C в этом окне и так получат все процессы.
    detached: !IS_WIN,
    env: { ...process.env, BROWSER: 'none', npm_config_update_notifier: 'false' },
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUntilReady(child) {
  const started = Date.now();
  while (Date.now() - started < READY_TIMEOUT_MS) {
    if (child.exitCode !== null || child.signalCode !== null) return 'exited';
    const who = await whoIsOnPort();
    if (who.kind === 'this') return { host: who.host };
    if (who.kind === 'other-copy' || who.kind === 'foreign') {
      // Кто-то занял порт раньше нашего Vite: дождёмся, пока Vite завершится с ошибкой strictPort
      await sleep(500);
    }
    await sleep(400);
  }
  return 'timeout';
}

// Убедиться, что игра действительно собирается: страница с #root и скомпилированный src/main.tsx
async function verifyGame(host) {
  const page = await httpGet(host, '/', 30_000);
  if (!page || page.status !== 200 || !page.body.includes('id="root"')) {
    return `главная страница не открылась (HTTP ${page?.status ?? 'нет ответа'})`;
  }
  const entry = await httpGet(host, '/src/main.tsx', 60_000);
  if (!entry || entry.status !== 200) {
    return `не удалось собрать src/main.tsx (HTTP ${entry?.status ?? 'нет ответа'})`;
  }
  if (/\bfunction\s+\w+\s*\(|import\s/.test(entry.body) === false) {
    return 'src/main.tsx собран с неожиданным результатом';
  }
  return null;
}

// ---------- 6. Браузер ----------
function openBrowser(url) {
  const log = process.env.OT_LARKA_LAUNCHER_OPEN_LOG;
  if (log) {
    appendFileSync(log, `${url}\n`);
    return;
  }
  let cmd;
  let args;
  if (IS_WIN) {
    // Открывает адрес в браузере по умолчанию, без промежуточного окна cmd
    cmd = 'rundll32.exe';
    args = ['url.dll,FileProtocolHandler', url];
  } else if (process.platform === 'darwin') {
    cmd = 'open';
    args = [url];
  } else {
    cmd = 'xdg-open';
    args = [url];
  }
  try {
    const p = spawn(cmd, args, { stdio: 'ignore', detached: !IS_WIN, windowsHide: true });
    p.on('error', () => warn(`Не удалось открыть браузер автоматически. Откройте адрес вручную: ${url}`));
    p.unref();
  } catch {
    warn(`Не удалось открыть браузер автоматически. Откройте адрес вручную: ${url}`);
  }
}

function askYesNo(question, timeoutMs) {
  if (!process.stdin.isTTY) return Promise.resolve(false);
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const timer = setTimeout(() => {
      console.log('');
      rl.close();
      resolve(false);
    }, timeoutMs);
    rl.question(question, (answer) => {
      clearTimeout(timer);
      rl.close();
      // «l» — буква «д» на английской раскладке
      resolve(['д', 'да', 'y', 'yes', 'l'].includes(answer.trim().toLowerCase()));
    });
  });
}

async function alreadyRunning() {
  console.log('');
  ok(`Игра из этой папки уже запущена в другом окне: ${GAME_URL}`);
  note('Второй сервер не нужен, поэтому новый не запускаю.');
  const open = await askYesNo('  Открыть игру в браузере ещё раз? [Д/Н, через 20 секунд: Н] ', 20_000);
  if (open) {
    openBrowser(GAME_URL);
    ok('Открываю игру в браузере');
  } else {
    note('Новую вкладку не открываю. Игра открыта в браузере с прошлого запуска.');
  }
  note('Сервер работает в первом окне. Остановить его можно там же, клавишами Ctrl+C.');
  return 0;
}

// ---------- 7. Работа и остановка ----------
function stopChildTree(child, force) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (IS_WIN) {
      // Только наш собственный процесс npm и его дочерние (Vite). Чужие процессы не трогаем.
      if (force) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-child.pid, force ? 'SIGKILL' : 'SIGINT');
    }
  } catch {
    // процесс уже завершился
  }
}

async function runServer() {
  step(`Запускаю игру (npm run dev, порт ${DEV_PORT})`);
  const child = startVite();
  let stopping = false;
  let ready = false;

  const exited = new Promise((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.once('error', (error) => resolve({ code: -1, error }));
  });

  const onStop = () => {
    if (stopping) return;
    stopping = true;
    console.log('');
    note('Останавливаю сервер игры…');
    // В Windows Ctrl+C уже получили все процессы этого окна; в Linux и macOS пересылаем сами
    if (!IS_WIN) stopChildTree(child, false);
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        warn('Сервер не остановился за 8 секунд, завершаю его процесс.');
        stopChildTree(child, true);
      }
    }, 8000).unref();
  };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
    try {
      process.on(sig, onStop);
    } catch {
      // сигнал не поддерживается этой ОС
    }
  }

  const readiness = await Promise.race([waitUntilReady(child), exited.then(() => 'exited')]);

  if (stopping) {
    await exited;
    ok('Сервер остановлен');
    return 0;
  }

  if (readiness === 'exited' || readiness === 'timeout') {
    if (readiness === 'timeout') stopChildTree(child, false);
    // Два двойных щелчка подряд: второй Vite не занял порт, потому что его занял первый
    await sleep(500);
    const who = await whoIsOnPort();
    if (who.kind === 'this') {
      stopChildTree(child, true);
      console.log('');
      note(`Ошибку Vite выше о занятом порте ${DEV_PORT} можно не учитывать: порт занят игрой, запущенной в соседнем окне.`);
      return alreadyRunning();
    }
    if (who.kind === 'other-copy' || who.kind === 'foreign') portBusyError(who.kind);
    if (readiness === 'timeout') {
      stopChildTree(child, true);
      fail(
        `Сервер игры не ответил за ${Math.round(READY_TIMEOUT_MS / 1000)} секунд.`,
        'Посмотрите сообщения Vite выше. Закройте окно и запустите START_GAME.bat ещё раз.',
      );
    }
    const res = await exited;
    fail(
      `Сервер игры (Vite) завершился при запуске${res.code !== null && res.code !== -1 ? ` с кодом ${res.code}` : ''}.`,
      'Причина обычно видна в сообщениях выше.',
      'Если в них упоминается esbuild или «Cannot find module», удалите папку node_modules и запустите START_GAME.bat снова.',
    );
  }

  step('Проверяю, что игра открывается');
  const problem = await verifyGame(readiness.host);
  if (problem) {
    stopping = true;
    stopChildTree(child, false);
    setTimeout(() => stopChildTree(child, true), 5000).unref();
    await exited;
    fail(
      `Сервер запустился, но игра не собирается: ${problem}.`,
      'Посмотрите сообщения Vite выше. Если в них упоминается esbuild, удалите папку node_modules и запустите START_GAME.bat снова.',
    );
  }
  ok('Сервер отдаёт страницу игры, код игры собирается');
  ready = true;

  openBrowser(GAME_URL);
  console.log('');
  console.log(paint('32', '  ==============================================================='));
  console.log(paint('32', `   Игра запущена: ${GAME_URL}`));
  console.log(paint('32', '   Браузер должен открыться сам. Если нет, откройте адрес вручную.'));
  console.log(paint('32', '   Не закрывайте это окно, пока играете.'));
  console.log(paint('32', '   Чтобы остановить игру, нажмите здесь Ctrl+C.'));
  console.log(paint('32', '  ==============================================================='));
  console.log('');

  const res = await exited;
  if (stopping) {
    ok('Сервер остановлен');
    return 0;
  }
  fail(
    `Сервер игры неожиданно остановился${res.code !== null && res.code !== -1 ? ` (код ${res.code})` : ''}${ready ? '' : ' при запуске'}.`,
    'Причина обычно видна в сообщениях выше. Запустите START_GAME.bat ещё раз.',
  );
}

// ---------- main ----------
async function main() {
  console.log(paint('1', 'Копеечка: от ларька до торговой сети. Запуск игры'));
  note(`Папка игры: ${ROOT}`);

  checkNodeAndNpm();

  step(`Проверяю порт ${DEV_PORT}`);
  const who = await whoIsOnPort();
  if (who.kind === 'this') return alreadyRunning();
  if (who.kind !== 'free') portBusyError(who.kind);
  ok('Порт свободен');

  ensureDependencies();
  ensureEsbuild();
  return runServer();
}

main().then(
  (code) => process.exit(code ?? 0),
  (err) => {
    if (err instanceof LauncherError) printError(err);
    else printError(new LauncherError('Непредвиденная ошибка лаунчера.', [String(err?.stack ?? err)]));
    process.exit(1);
  },
);
