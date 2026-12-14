// Снимки экрана: проходит путь «ларёк → магазин → сеть» через интерфейс собранной игры.
// Запуск: npm run build && npx vite preview --port 4173 & node scripts/screenshots.mjs
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LIMITS = { kiosk: 12, shop: 30, chain: 37 };

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ru-RU', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 960 });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => {
  if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('React DevTools')) console.log('CONSOLE', m.type(), m.text().slice(0, 300));
});

async function errToasts() {
  return page.evaluate(() => [...document.querySelectorAll('.toast.err')].map((t) => t.textContent));
}
async function dismissToasts() {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.click()));
  await sleep(100);
}
async function click(text, sel = 'button', nth = 0) {
  const ok = await page.evaluate(
    (text, sel, nth) => {
      const els = [...document.querySelectorAll(sel)].filter((e) => e.textContent.replace(/\s+/g, ' ').trim().includes(text) && !e.disabled);
      const el = els[nth];
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    },
    text,
    sel,
    nth,
  );
  if (!ok) throw new Error(`Не найдена активная кнопка: ${text}`);
  await sleep(300);
}
async function tryClick(text, sel = 'button', nth = 0) {
  try {
    await click(text, sel, nth);
    return true;
  } catch (e) {
    console.log('  (нет кнопки)', text);
    return false;
  }
}
async function nav(label) {
  await click(label, '.sidebar .nav-btn');
  await sleep(500);
}
async function speed(title) {
  await page.click(`.speed button[title^="${title}"]`);
  await sleep(100);
}
async function shot(name, fullPage = false, keepToasts = false) {
  if (!keepToasts) await dismissToasts();
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
  console.log('📸', name);
}
async function typeInto(handle, value) {
  await handle.focus();
  await handle.evaluate((el) => el.select());
  await page.keyboard.press('Backspace');
  await handle.type(String(value));
}
async function rowInput(productName, idx = 0) {
  const h = await page.evaluateHandle(
    (name, idx) => {
      const r = [...document.querySelectorAll('table.t tbody tr')].find((x) => x.textContent.includes(name));
      return r ? r.querySelectorAll('input.input')[idx] ?? null : null;
    },
    productName,
    idx,
  );
  return h.asElement();
}
async function state() {
  return page.evaluate(() => {
    const s = window.__game.state;
    return {
      day: s.day,
      time: `${Math.floor(s.minute / 60)}:${String(s.minute % 60).padStart(2, '0')}`,
      stage: s.stage,
      stores: s.stores.map((x) => `${x.id} ${x.format} cash=${Math.round(x.cash / 100)} assort=${x.assortment.length} staff=${x.staff.cashier}/${x.staff.consultant}/${x.staff.stockkeeper}`),
      personal: s.personalCash / 100,
      ops: s.operations.length,
      rules: s.rules.length,
      autoLog: s.automationLog.length,
    };
  });
}
async function simulate(days) {
  await click('Симуляция дней');
  await click(`${days} дн.`, '.modal .seg button');
  await click('▶ Запустить', '.modal button');
  await page.waitForFunction(() => document.body.textContent.includes('Прогнано дней'), { timeout: 180000 });
  await sleep(300);
}
async function closeModal() {
  await page.click('.modal button[aria-label="Закрыть"]');
  await sleep(300);
}
// Добавляет товары на витрину магазина storeId (он должен быть текущим), пока есть место
async function addProducts(storeId) {
  await nav('Товары и цены');
  await dismissToasts();
  for (let i = 0; i < 40; i++) {
    const info = await page.evaluate((id) => {
      const st = window.__game.state.stores.find((x) => x.id === id);
      return { n: st.assortment.length, f: st.format };
    }, storeId);
    if (info.n >= LIMITS[info.f]) break;
    if (!(await tryClick('➕ добавить'))) break;
    if ((await errToasts()).length) {
      console.log('  ошибка:', await errToasts());
      break;
    }
  }
}

await page.goto(BASE, { waitUntil: 'networkidle0' });
await page.waitForSelector('.topbar');
console.log('start', await state());

// 1. Ларёк в реальном времени
await speed('Скорость ×2');
await sleep(7000);
await shot('01-home-kiosk');
await speed('Пауза');

// 2. Изъятие денег владельцем (не расход бизнеса)
await nav('Финансы');
const amount = await page.$('.card input.input.num[placeholder="0"]');
// Оставляем в кассе около 5 000 ₽, чтобы следующая закупка показала нехватку денег
for (let i = 0; i < 3; i++) {
  const cashNow = await page.evaluate(() => window.__game.state.stores[0].cash / 100);
  if (cashNow <= 6000) break;
  const w = Math.floor((cashNow - 5000) / 1000) * 1000;
  console.log('  касса', cashNow, '→ забираем', w);
  await typeInto(amount, w);
  await click('Провести');
  await sleep(300);
}
console.log('after withdraw', await state());

// 3. Закупка, на которую не хватает денег, и расчёт частичной закупки
await nav('Закупки и касса');
await typeInto(await rowInput('Сок «Яблочный сад»'), 40);
await typeInto(await rowInput('Энергетик'), 30);
await typeInto(await rowInput('Шоколад'), 60);
await sleep(300);
await click('Рассчитать частичную закупку');
await sleep(300);
await shot('02-purchase-shortfall', false, true);
await click('Подтвердить частичную закупку');
console.log('after partial', await state());

// 4. Правила автоматизации: одно сработает, второму сначала не хватит денег
await nav('Автоматизация');
async function createRule(productId, supplierId, min, qty) {
  const sel = await page.$$('.card select.select');
  await sel[1].select(productId);
  await sleep(150);
  const sel2 = await page.$$('.card select.select');
  await sel2[2].select(supplierId);
  const inputs = await page.$$('.card input.input.num');
  await typeInto(inputs[0], min);
  await typeInto(inputs[1], qty);
  await click('Создать правило');
}
await createRule('water', 'market', 45, 60);
await createRule('choco', 'sibopt', 30, 80);
await speed('Скорость ×10');
await sleep(6000);
await speed('Пауза');
console.log('after rules', await state());
await shot('03-automation', true);

// 5. Массовая симуляция
await click('Симуляция дней');
await click('14 дн.', '.modal .seg button');
await shot('04-simulation-setup');
await click('▶ Запустить', '.modal button');
await page.waitForFunction(() => document.body.textContent.includes('Прогнано дней'), { timeout: 180000 });
await sleep(300);
await shot('05-simulation-result');
await click('📜 Операции за эти дни', '.modal button');
await sleep(600);
await shot('06-journal');
await page.click('table.t tbody tr.clickable');
await sleep(500);
await shot('07-journal-details');
await closeModal();
console.log('after sim1', await state());

// 6. Переход в магазин
await nav('Развитие');
for (let i = 0; i < 4; i++) {
  const ready = await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Открыть магазин за') && !b.disabled));
  if (ready) break;
  console.log('  этап 1 ещё не готов — ещё 7 дней');
  await simulate(7);
  await closeModal();
  await nav('Развитие');
}
await shot('08-growth-stage1', true);
await click('🏪 Открыть магазин за');
await click('Подтвердить переезд', '.modal button');
for (let i = 0; i < 3; i++) await tryClick('+ Нанять', 'button', i);
await addProducts('S1');
await typeInto(await rowInput('Вода «Чистый исток»'), '39');
await page.keyboard.press('Enter');
await sleep(300);
await shot('09-products', false, true);
console.log('after upgrade', await state());

// 7. Рост магазина и открытие торговой сети
for (let i = 0; i < 5; i++) {
  await simulate(7);
  await closeModal();
  await nav('Развитие');
  const ready = await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Открыть вторую точку') && !b.disabled));
  console.log('  день', (await state()).day, 'готово к сети:', ready);
  if (ready) break;
}
await click('🏬 Открыть вторую точку');
await sleep(400);
await shot('10-open-store');
await click('✅ Открыть магазин', '.modal button');
await tryClick('+ Нанять');
const s2 = (await state()).stores.length;
await addProducts(`S${s2}`);
console.log('after store 2', await state());
await simulate(7);
await closeModal();
await nav('Развитие');
if (await tryClick('➕ Открыть новую точку')) {
  await sleep(300);
  await tryClick('Академгородок', '.modal .loc');
  if (await tryClick('✅ Открыть магазин', '.modal button')) {
    await tryClick('+ Нанять');
    await addProducts(`S${(await state()).stores.length}`);
  } else await closeModal();
}
await simulate(7);
await closeModal();
console.log('network', await state());

// 8. Итоговые экраны сети
const storeSel = await page.$('.topbar select');
if (storeSel) await storeSel.select('S1');
await nav('Магазин');
await speed('Скорость ×2');
await sleep(6000);
await shot('11-home-network');
await speed('Пауза');
await nav('Финансы');
await tryClick('Неделя');
await shot('12-finance', true);
await nav('Журнал операций');
await click('Сверка с журналом', '.tabs button');
await shot('13-reconcile');
await nav('Аналитика и спрос');
await shot('14-analytics-demand', true);
await click('Сравнение точек', '.tabs button');
await shot('15-analytics-compare', true);
await nav('Развитие');
await shot('16-growth-network', true);
console.log('final', await state());

// 9. Тёмная тема (выбирается кнопкой в боковой панели: как в системе → светлая → тёмная)
async function setTheme(p, theme) {
  await p.evaluate((theme) => {
    localStorage.setItem('ot-larka-do-seti:ui', JSON.stringify({ theme, collapsed: false }));
    document.documentElement.dataset.theme = theme;
  }, theme);
  await sleep(300);
}
await setTheme(page, 'dark');
await nav('Магазин');
await speed('Скорость ×2');
await sleep(5000);
await shot('19-dark-home');
await speed('Пауза');
await nav('Финансы');
await shot('20-dark-finance');
await setTheme(page, 'light');
await nav('Магазин');

// 10. Мобильная версия (сохранение подхватывается из IndexedDB)
await sleep(2500);
const m = await browser.newPage();
await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await m.goto(BASE, { waitUntil: 'networkidle0' });
await m.waitForSelector('.mobile-nav');
await sleep(800);
await m.screenshot({ path: `${OUT}/17-mobile-home.png` });
console.log('📸 17-mobile-home');
await m.evaluate(() => [...document.querySelectorAll('.mobile-nav button')].find((b) => b.textContent.includes('Финансы'))?.click());
await sleep(600);
await m.screenshot({ path: `${OUT}/18-mobile-finance.png` });
console.log('📸 18-mobile-finance');
await m.evaluate(() => [...document.querySelectorAll('.mobile-nav button')].find((b) => b.textContent.includes('Ещё'))?.click());
await sleep(500);
await m.screenshot({ path: `${OUT}/21-mobile-more.png` });
console.log('📸 21-mobile-more');
await browser.close();
