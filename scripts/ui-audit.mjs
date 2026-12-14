// Визуальный аудит игровой оболочки: обходит мир и все разделы на семи размерах экрана
// (светлая тема везде, тёмная — на 1440×900 и 390×844) и проверяет:
//  - у страницы нет прокрутки (игра занимает ровно экран);
//  - плашки HUD, dock, окно раздела, трекер цели и лента событий не выходят за экран и не перекрывают друг друга;
//  - окно раздела на десктопе лежит между HUD и dock, мир при этом не сжимается и не сдвигается, Esc закрывает окно;
//  - содержимое окна не шире самого окна, подписи dock не обрезаны;
//  - текст в интерфейсе проходит порог контраста WCAG AA (4,5 : 1, крупный — 3 : 1);
//  - в консоли нет ошибок.
// Заодно снимает скриншоты ключевых состояний в папку screenshots/.
// Запуск: npm run build && npx vite preview --port 4173 & npm run audit:ui
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? 'screenshots';
const LOG = process.env.LOG ?? 'docs/ui-audit-output.txt';
mkdirSync(SHOTS, { recursive: true });

const SECTIONS = [
  ['trade', 'Поставки'],
  ['products', 'Склад'],
  ['finance', 'Финансы'],
  ['journal', 'Журнал'],
  ['automation', 'Автозаказ'],
  ['analytics', 'Аналитика'],
  ['staff', 'Персонал'],
  ['growth', 'Развитие'],
];
const touch = { isMobile: true, hasTouch: true };
const VIEWPORTS = [
  { width: 320, height: 700, ...touch },
  { width: 390, height: 844, ...touch, dark: true },
  { width: 768, height: 1024, ...touch },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900, dark: true },
  { width: 1920, height: 1080 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ru-RU'],
});

/** Все проверки текущего состояния экрана выполняются внутри страницы. */
function inspect() {
  const W = innerWidth;
  const H = innerHeight;
  const issues = [];
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) issues.push(`страница шире экрана на ${doc.scrollWidth - doc.clientWidth}px`);
  if (doc.scrollHeight > doc.clientHeight + 1) issues.push(`страница выше экрана на ${doc.scrollHeight - doc.clientHeight}px`);

  const vis = (el) => {
    if (!el) return null;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  };
  const boxes = [];
  const add = (name, el) => {
    const r = vis(el);
    if (r) boxes.push({ name, r });
  };
  document.querySelectorAll('.hud .plate').forEach((el, i) => add(`hud:${el.classList[1] ?? i}`, el));
  add('dock', document.querySelector('.dock'));
  add('window', document.querySelector('.game-window'));
  add('goal', document.querySelector('.goal-tracker'));
  add('goal-pill', document.querySelector('.goal-pill'));
  add('events', document.querySelector('.events-pop'));
  // Мир всегда на весь экран: окна и лента не сжимают и не сдвигают его
  const world = document.querySelector('.world')?.getBoundingClientRect();
  if (world && (Math.abs(world.left) > 1 || Math.abs(world.top) > 1 || Math.abs(world.width - W) > 1 || Math.abs(world.height - H) > 1))
    issues.push(`мир сжат или сдвинут: ${Math.round(world.left)},${Math.round(world.top)} ${Math.round(world.width)}×${Math.round(world.height)}`);
  for (const b of boxes) {
    const { r } = b;
    if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)
      issues.push(`${b.name} выходит за экран (${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)})`);
  }
  const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const pair = a.name + ' ' + b.name;
      // окно раздела лежит поверх притемнённой цели; на телефоне оно на весь экран и по задумке закрывает HUD и dock
      if (/window/.test(pair) && (/goal/.test(pair) || W <= 899)) continue;
      // выпадающая лента событий временно лежит поверх цели
      if (/events/.test(pair) && /goal/.test(pair)) continue;
      if (overlap(a.r, b.r)) issues.push(`перекрытие: ${a.name} × ${b.name}`);
    }

  const body = document.querySelector('.win-body');
  if (vis(body) && body.scrollWidth > body.clientWidth + 1) issues.push(`содержимое окна шире окна на ${body.scrollWidth - body.clientWidth}px`);
  const list = document.querySelector('.events-list');
  if (vis(list) && list.getBoundingClientRect().bottom > H - 4) issues.push('лента событий уходит за нижний край экрана');
  document.querySelectorAll('.dock .dock-label').forEach((el) => {
    if (vis(el) && el.scrollWidth > el.clientWidth + 1) issues.push(`подпись dock обрезана: «${el.textContent}»`);
  });

  // Контраст текста (фон — смешение полупрозрачных подложек вплоть до фона игры)
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const gameBg = parse(getComputedStyle(document.querySelector('.game')).backgroundColor);
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e && !e.classList.contains('game'); e = e.parentElement) {
      const st = getComputedStyle(e);
      if (st.backgroundImage !== 'none' && !e.classList.contains('kpi') && !e.classList.contains('select')) return null;
      const c = parse(st.backgroundColor);
      if (c && c.a > 0) {
        stack.push(c);
        if (c.a >= 1) break;
      }
    }
    let base = gameBg;
    for (let i = stack.length - 1; i >= 0; i--) {
      const c = stack[i];
      base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
    }
    return base;
  };
  const fails = [];
  const walker = document.createTreeWalker(document.querySelector('.game'), NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode;
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el) || el.closest('.world, svg, .toast, .scene-fx, button:disabled, [disabled], [aria-disabled="true"]')) continue;
    seen.add(el);
    const st = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || st.visibility === 'hidden' || Number(st.opacity) < 1) continue;
    if (rect.bottom < 0 || rect.top > H) continue;
    let faded = false;
    for (let e = el; e; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 1) faded = true;
    if (faded) continue;
    const fg = parse(st.color);
    const bg = bgOf(el);
    if (!fg || !bg) continue;
    const L1 = lum(fg) * fg.a + lum(bg) * (1 - fg.a);
    const L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(st.fontSize);
    const bold = Number(st.fontWeight) >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    if (ratio < need) fails.push(`контраст ${ratio.toFixed(2)} «${t.textContent.trim().slice(0, 32)}» (${String(el.className).slice(0, 40) || el.tagName})`);
  }
  return [...issues, ...[...new Set(fails)].slice(0, 6)];
}

let total = 0;
let withIssues = 0;
const log = [];
const out = (line) => {
  console.log(line);
  log.push(line);
};

async function openSection(page, id) {
  await page.evaluate((id) => {
    const direct = document.querySelector(`.dock [data-tut="dock-${id}"]`);
    if (direct && direct.offsetParent !== null) return direct.click();
    document.querySelector('.dock [data-tut="dock-more"]')?.click();
  }, id);
  await sleep(120);
  await page.evaluate((id) => document.querySelector(`.more-sheet [data-tut="dock-${id}"]`)?.click(), id);
  await sleep(450);
}

for (const vp of VIEWPORTS) {
  for (const theme of vp.dark ? ['light', 'dark'] : ['light']) {
    const size = `${vp.width}x${vp.height}`;
    const tag = theme === 'dark' ? `${size}-dark` : size;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.setViewport(vp);
    await page.goto(BASE, { waitUntil: 'networkidle0' });
    await page.evaluate((theme) => localStorage.setItem('ot-larka-do-seti:ui', JSON.stringify({ theme })), theme);
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('.game .dock');
    await sleep(600);

    const check = async (name, shot) => {
      const issues = await page.evaluate(inspect);
      total++;
      if (issues.length) withIssues++;
      out(`${issues.length ? '⚠️ ' : '✅ '} ${tag.padEnd(15)} ${name.padEnd(20)} ${issues.length ? issues.length + ' замеч.' : 'без замечаний'}`);
      for (const i of issues) out(`      ${i}`);
      if (shot) await page.screenshot({ path: `${SHOTS}/${tag}-${shot}.png` });
    };

    // 1. Первый запуск: карточка обучения поверх мира
    await check('обучение', theme === 'light' && (vp.width === 1440 || vp.width === 390) ? 'tutorial' : null);
    await page.evaluate(() => [...document.querySelectorAll('.tut-card button')].find((b) => /Пропустить/.test(b.textContent))?.click());
    await sleep(300);

    // 2. Немного жизни: два игровых дня без автоснабжения (появятся продажи, нехватки и уведомления), затем реальное время
    await page.evaluate(() => window.__game.runSimulation({ days: 2, autoSupply: false }).then(() => window.__game.closeSim()));
    await page.evaluate(() => window.__game.setSpeed(10));
    await sleep(1800);
    await page.evaluate(() => window.__game.setSpeed(0));
    await sleep(400);
    await check('мир', 'world');

    // 3. Центр уведомлений
    await page.evaluate(() => document.querySelector('[data-tut="bell"]')?.click());
    await sleep(300);
    await check('уведомления', vp.width === 1440 || vp.width === 390 ? 'notifications' : null);
    await page.keyboard.press('Escape');
    await sleep(200);

    // 3а. Лента событий: закрыта по умолчанию, открывается кнопкой «События», Esc закрывает
    if (await page.$('.events-pop')) out(`⚠️  ${tag}: лента событий открыта без запроса`);
    await page.evaluate(() => document.querySelector('[data-tut="events"]')?.click());
    await sleep(300);
    await check('события', vp.width === 1440 || vp.width === 390 ? 'events' : null);
    await page.keyboard.press('Escape');
    await sleep(200);
    if (await page.$('.events-pop')) {
      withIssues++;
      out(`⚠️  ${tag}: Esc не закрыл ленту событий`);
    }

    // 3б. Настройки с переключателем «Скрывать итоги дня»
    await page.evaluate(() => document.querySelector('.hud-icons [aria-label="Настройки"]')?.click());
    await sleep(250);
    await check('настройки', theme === 'light' && (vp.width === 1440 || vp.width === 390) ? 'settings' : null);
    await page.keyboard.press('Escape');
    await sleep(200);

    // 4. Все разделы
    for (const [id, label] of SECTIONS) {
      await openSection(page, id);
      const shot = (id === 'trade' && theme === 'light') || (id === 'staff' && theme === 'light') || (id === 'finance' && (theme === 'dark' || vp.width === 1920)) ? `panel-${id}` : null;
      await check(label, shot);
    }
    await page.keyboard.press('Escape');
    await sleep(250);
    if (await page.$('.game-window')) {
      withIssues++;
      out(`⚠️  ${tag}: Esc не закрыл окно раздела`);
    }

    // 5. Лист «Ещё» и меню магазинов
    if (vp.width <= 899) {
      await page.evaluate(() => document.querySelector('.dock [data-tut="dock-more"]')?.click());
      await sleep(300);
      await check('лист «Ещё»', theme === 'light' && vp.width === 390 ? 'more' : null);
      await page.keyboard.press('Escape');
      await sleep(200);
    }
    await page.evaluate(() => document.querySelector('.store-switch')?.click());
    await sleep(250);
    await check('меню магазина', null);
    await page.keyboard.press('Escape');

    if (errors.length) {
      withIssues++;
      out(`⛔  ${tag}: ошибки консоли: ${errors.slice(0, 4).join(' | ')}`);
    }
    await ctx.close();
  }
}
await browser.close();
out(`\nИтог: ${total} проверок состояний, с замечаниями: ${withIssues}`);
writeFileSync(LOG, `Визуальный аудит (scripts/ui-audit.mjs), ${new Date().toISOString().slice(0, 10)}\n\n${log.join('\n')}\n`);
process.exit(withIssues ? 1 : 0);
