// Проверка вёрстки после редизайна: обходит все экраны в светлой и тёмной теме
// на трёх ширинах и ищет горизонтальную прокрутку страницы, ошибки в консоли
// и текст с недостаточным контрастом (WCAG AA: 4,5 : 1 для обычного текста, 3 : 1 для крупного).
// Запуск: npm run build && npx vite preview --port 4173 & node scripts/ui-audit.mjs
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
// на телефоне в нижней панели короткие подписи: «Закупки», «Товары» — ищем по первому слову
const SCREENS = ['Магазин', 'Закупки и касса', 'Товары и цены', 'Финансы', 'Журнал операций', 'Автоматизация', 'Аналитика и спрос', 'Развитие'];
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 960 },
  { name: 'tablet', width: 1024, height: 800 },
  { name: 'mobile', width: 390, height: 844, isMobile: true, hasTouch: true },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ru-RU'],
});

let problems = 0;
const report = [];
for (const theme of ['light', 'dark']) {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.setViewport(vp);
    await page.goto(BASE, { waitUntil: 'networkidle0' });
    await page.evaluate((theme) => localStorage.setItem('ot-larka-do-seti:ui', JSON.stringify({ theme, collapsed: false })), theme);
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('.topbar');
    // Немного игрового времени, чтобы появились продажи и события
    await page.evaluate(() => window.__game.setSpeed(10));
    await sleep(1500);
    await page.evaluate(() => window.__game.setSpeed(0));
    for (const label of SCREENS) {
      await page.evaluate((label) => {
        const all = [...document.querySelectorAll('.sidebar .nav-btn, .mobile-nav button, .sheet .nav-btn')];
        const first = label.split(' ')[0];
        let b = all.find((x) => x.offsetParent !== null && (x.textContent.includes(label) || (x.closest('.mobile-nav') && x.textContent.trim() === first)));
        if (!b) {
          // раздел спрятан в «Ещё» на телефоне
          [...document.querySelectorAll('.mobile-nav button')].find((x) => x.textContent.includes('Ещё'))?.click();
        }
        b = b ?? [...document.querySelectorAll('.sheet .nav-btn')].find((x) => x.textContent.includes(label));
        b?.click();
      }, label);
      await sleep(80);
      // если панель «Ещё» осталась открытой — повторить клик по разделу
      await page.evaluate((label) => [...document.querySelectorAll('.sheet .nav-btn')].find((x) => x.textContent.includes(label))?.click(), label);
      await sleep(350);
      const r = await page.evaluate(() => {
        const doc = document.documentElement;
        const overflowX = doc.scrollWidth - doc.clientWidth;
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
        const bgOf = (el) => {
          // смешиваем полупрозрачные фоны предков до непрозрачного
          const stack = [];
          for (let e = el; e; e = e.parentElement) {
            const st = getComputedStyle(e);
            if (st.backgroundImage !== 'none' && !e.classList.contains('kpi')) return null; // градиент/картинка — пропускаем
            const c = parse(st.backgroundColor);
            if (c && c.a > 0) {
              stack.push(c);
              if (c.a >= 1) break;
            }
          }
          let base = { r: 255, g: 255, b: 255 };
          if (document.documentElement.dataset.theme === 'dark') base = { r: 14, g: 15, b: 17 };
          for (let i = stack.length - 1; i >= 0; i--) {
            const c = stack[i];
            base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
          }
          return base;
        };
        const fails = [];
        const walker = document.createTreeWalker(document.querySelector('.app'), NodeFilter.SHOW_TEXT);
        const seen = new Set();
        while (walker.nextNode()) {
          const t = walker.currentNode;
          if (!t.textContent.trim()) continue;
          const el = t.parentElement;
          if (!el || seen.has(el) || el.closest('.scene, svg, .toast, button:disabled, [disabled], tr[style*="opacity"]')) continue;
          seen.add(el);
          const st = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || st.visibility === 'hidden' || Number(st.opacity) < 1) continue;
          const fg = parse(st.color);
          const bg = bgOf(el);
          if (!fg || !bg) continue;
          const L1 = lum(fg) * fg.a + lum(bg) * (1 - fg.a);
          const L2 = lum(bg);
          const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
          const size = parseFloat(st.fontSize);
          const bold = Number(st.fontWeight) >= 700;
          const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
          if (ratio < need) fails.push(`${ratio.toFixed(2)} «${t.textContent.trim().slice(0, 40)}» (${el.className || el.tagName})`);
        }
        return { overflowX, fails: [...new Set(fails)].slice(0, 8), failCount: fails.length };
      });
      const line = `${theme.padEnd(5)} ${vp.name.padEnd(7)} ${label.padEnd(18)} overflowX=${r.overflowX} contrastFails=${r.failCount}`;
      report.push(line);
      if (r.overflowX > 0 || r.failCount > 0) {
        problems++;
        console.log('⚠️ ', line);
        for (const f of r.fails) console.log('     ', f);
      } else console.log('✅ ', line);
    }
    if (errors.length) {
      problems++;
      console.log('⛔ ошибки консоли', theme, vp.name, errors.slice(0, 5));
    }
    await page.close();
  }
}
await browser.close();
console.log(`\nИтог: ${report.length} проверок экранов, с замечаниями: ${problems}`);
process.exit(problems ? 1 : 0);
