// Короткие проверки ключевых механик. Запуск: npm run check
// Используется тот же игровой движок, что и в браузере; IndexedDB подменяется fake-indexeddb.
import 'fake-indexeddb/auto';
import { PRODUCT_MAP, SUPPLIERS } from '../src/engine/catalog';
import { resetDemand } from '../src/engine/demand';
import { computeMetrics, reconcile } from '../src/engine/finance';
import { advance, createInitialState, createRule, executePurchase, executeSale, quotePurchase, runAllRules, stockQty, withdraw } from '../src/engine/game';
import type { GameState } from '../src/engine/types';
import { fmtMoney } from '../src/engine/util';
import { loadGame } from '../src/state/persist';
import { game } from '../src/state/gameStore';

declare const process: { exit(code: number): never };
const last = <T,>(arr: T[] | undefined): T | undefined => (arr && arr.length ? arr[arr.length - 1] : undefined);

let failed = 0;
const results: string[] = [];
function check(name: string, cond: boolean, detail: string): void {
  const line = `${cond ? '✅ PASS' : '❌ FAIL'}  ${name}\n         ${detail}`;
  results.push(line);
  console.log(line);
  if (!cond) failed++;
}

const market = SUPPLIERS.find((x) => x.minOrder === 0)!; // поставщик без минимального заказа

// ─── 1. Поставка и продажа меняют остатки, деньги и журнал ───
{
  const s = createInitialState(101);
  const st = s.stores[0]!;
  const pid = 'water';
  const stock0 = stockQty(st, pid);
  const cash0 = st.cash;
  const ops0 = s.operations.length;
  const q = quotePurchase(s, { storeId: st.id, supplierId: market.id, lines: [{ productId: pid, qty: 10 }], source: 'player' });
  const buy = executePurchase(s, { storeId: st.id, supplierId: market.id, lines: [{ productId: pid, qty: 10 }], source: 'player', requestId: 't1-buy' });
  const stock1 = stockQty(st, pid);
  const cash1 = st.cash;
  const purchaseOp = s.operations.find((o) => o.id === buy.data?.opId);
  const feeOp = s.operations.find((o) => o.id === purchaseOp?.linkedOpId);
  const price = s.prices[pid]!;
  const sale = executeSale(s, { storeId: st.id, lines: [{ productId: pid, qty: 3 }], source: 'player', requestId: 't1-sale' });
  const saleOp = s.operations.find((o) => o.id === sale.data?.opId);
  check(
    '1. Поставка и продажа',
    buy.ok && sale.ok && stock1 === stock0 + 10 && cash1 === cash0 - q.total && purchaseOp?.type === 'purchase' && feeOp?.type === 'expense' && feeOp.expenseCategory === 'logistics' &&
      stockQty(st, pid) === stock1 - 3 && st.cash === cash1 + price * 3 && saleOp?.type === 'sale' && (saleOp?.cogs ?? 0) > 0 && s.operations.length === ops0 + 3,
    `остаток воды ${stock0} → ${stock1} (+10) → ${stockQty(st, pid)} (−3); деньги ${fmtMoney(cash0)} → ${fmtMoney(cash1)} (товар ${fmtMoney(q.goodsTotal)} + доставка ${fmtMoney(q.fee)}) → ${fmtMoney(st.cash)} (+${fmtMoney(price * 3)}); ` +
      `журнал +3 операции: ${purchaseOp?.id} поставка, ${feeOp?.id} логистика, ${saleOp?.id} продажа с себестоимостью ${fmtMoney(saleOp?.cogs ?? 0)}`,
  );
}

// ─── 2. Запреты: нет товара, нет денег, повторное нажатие ───
{
  const s = createInitialState(202);
  const st = s.stores[0]!;
  withdraw(s, st.id, st.cash - 3000_00); // оставляем в кассе 3 000 ₽
  const snap = JSON.stringify({ cash: st.cash, inv: st.inventory, ops: s.operations.length });
  const noStock = executeSale(s, { storeId: st.id, lines: [{ productId: 'juice', qty: 1 }], source: 'player' });
  const water = stockQty(st, 'water');
  const tooMany = executeSale(s, { storeId: st.id, lines: [{ productId: 'water', qty: water + 5 }], source: 'player' });
  const big = { storeId: st.id, supplierId: market.id, lines: [{ productId: 'chips', qty: 100 }], source: 'player' as const };
  const q = quotePurchase(s, big);
  const noMoney = executePurchase(s, big);
  // Заказ, у которого сразу две проблемы (склад и деньги): недостающая сумма всё равно сообщается
  const huge = { storeId: st.id, supplierId: market.id, lines: [{ productId: 'choco', qty: 400 }], source: 'player' as const };
  const qh = quotePurchase(s, huge);
  const both = executePurchase(s, huge);
  const unchanged = snap === JSON.stringify({ cash: st.cash, inv: st.inventory, ops: s.operations.length });
  // Повторная отправка той же команды (двойной клик) проводится один раз
  const r1 = executeSale(s, { storeId: st.id, lines: [{ productId: 'water', qty: 1 }], source: 'player', requestId: 'dup-1' });
  const r2 = executeSale(s, { storeId: st.id, lines: [{ productId: 'water', qty: 1 }], source: 'player', requestId: 'dup-1' });
  check(
    '2. Запрет продажи отсутствующего товара и закупки без денег',
    !noStock.ok && !tooMany.ok && !noMoney.ok && noMoney.shortfall === q.total - q.cash && !both.ok && both.shortfall === qh.total - qh.cash && unchanged && r1.ok && !r2.ok && stockQty(st, 'water') === water - 1,
    `продажа сока (0 шт.): «${noStock.error}»; продажа ${water + 5} шт. воды при ${water}: «${tooMany.error}»; ` +
      `закупка на ${fmtMoney(q.total)} при ${fmtMoney(q.cash)}: «${noMoney.error}», shortfall = ${fmtMoney(noMoney.shortfall ?? 0)}; ` +
      `заказ с нехваткой места и денег: shortfall = ${fmtMoney(both.shortfall ?? 0)}; состояние не изменилось: ${unchanged}; ` +
      `повтор того же запроса: первый ok=${r1.ok}, второй ok=${r2.ok} («${r2.error}»)`,
  );
}

// ─── 3. Автоматизация: успешный автозаказ и неудача с недостающей суммой ───
{
  const s = createInitialState(303);
  const st = s.stores[0]!;
  const stock = stockQty(st, 'gum');
  const okRule = createRule(s, { storeId: st.id, productId: 'gum', supplierId: market.id, minStock: stock + 1, orderQty: 20 });
  runAllRules(s, { source: 'realtime' });
  const okEntry = last(s.automationLog)!;
  const autoOp = s.operations.find((o) => o.id === okEntry.opId);
  // Забираем почти все деньги из кассы — следующее правило не сможет оплатить заказ
  const w = withdraw(s, st.id, st.cash - 100_00);
  const failRule = createRule(s, { storeId: st.id, productId: 'pie', supplierId: market.id, minStock: stockQty(st, 'pie') + 1, orderQty: 80 });
  const opsBefore = s.operations.length;
  runAllRules(s, { source: 'realtime' });
  const failEntry = last(s.automationLog)!;
  const ruleFail = s.rules.find((r) => r.id === failRule.data?.ruleId)!;
  check(
    '3. Автоматизация (успех и неудача)',
    okRule.ok && okEntry.success && autoOp?.type === 'purchase' && autoOp.ruleId === okRule.data!.ruleId && okEntry.stockAfter === stock + 20 &&
      w.ok && failRule.ok && !failEntry.success && (failEntry.shortfall ?? 0) > 0 && s.operations.length === opsBefore && ruleFail.failures === 1,
    `правило ${okRule.data?.ruleId}: остаток жвачки ${okEntry.stockBefore} < ${stock + 1} → заказ ${okEntry.qtyOrdered} шт., остаток ${okEntry.stockAfter}, деньги ${fmtMoney(okEntry.cashBefore)} → ${fmtMoney(okEntry.cashAfter)}, операция ${autoOp?.id}; ` +
      `правило ${failRule.data?.ruleId} после изъятия: неудача «${failEntry.reason}», не хватает ${fmtMoney(failEntry.shortfall ?? 0)}, новых операций: ${s.operations.length - opsBefore}`,
  );
}

// ─── 4. Массовая симуляция 14 дней + сверка журнала + адаптивный спрос и его сброс ───
let simState: GameState | null = null;
{
  const s = createInitialState(404);
  game.state = s;
  const day0 = s.day;
  const summary = await game.runSimulation({ days: 14, autoSupply: true });
  const checks = reconcile(s, (k) => fmtMoney(k));
  const bad = checks.filter((c) => !c.ok);
  const all = computeMetrics(s.operations, null, 1, s.day);
  const initial = s.stores.reduce((a, x) => a + x.initialCash, 0);
  const cashNow = s.stores.reduce((a, x) => a + x.cash, 0);
  // Баланс = начальный + выручка − оплата поставок − операционные расходы − изъятия + вложения − капвложения ± переводы
  const formula = initial + all.revenue - all.purchases - all.opex - all.withdrawals + all.investments - all.capex + all.transfersIn - all.transfersOut;
  const adapted = s.demandLog.filter((d) => d.kind === 'adapt').length;
  const changed = Object.values(s.demand).filter((v) => Math.abs(v - 1) > 1e-9).length;
  const opsHash = JSON.stringify(s.operations).length + ':' + s.operations.length;
  game.act((st) => resetDemand(st));
  const afterReset = Object.values(s.demand).every((v) => v === 1) || Object.keys(s.demand).length === 0;
  const opsSame = opsHash === JSON.stringify(s.operations).length + ':' + s.operations.length;
  check(
    '4. Массовая симуляция, сверка и адаптивный спрос',
    summary.days === 14 && s.day === day0 + 14 && bad.length === 0 && formula === cashNow && adapted > 0 && changed > 0 && afterReset && opsSame,
    `14 дней за ${summary.ms} мс: ${summary.operations} операций (продаж ${summary.sales}, поставок ${summary.purchases}, расходов ${summary.expenses}), выручка ${fmtMoney(summary.revenue)}, чистая прибыль ${fmtMoney(summary.net)}; ` +
      `сверка: ${checks.length - bad.length}/${checks.length} проверок OK${bad.length ? ' — ' + bad.map((b) => b.title).join(', ') : ''}; ` +
      `формула баланса ${fmtMoney(formula)} = деньги сети ${fmtMoney(cashNow)}; пересчётов спроса: ${adapted}, изменено множителей: ${changed}; после сброса все множители = 1: ${afterReset}, журнал не изменился: ${opsSame}`,
  );
  simState = s;
}

// ─── 5. Сохранение и загрузка (IndexedDB) ───
{
  const s = simState!;
  await game.flush();
  const loaded1 = await loadGame();
  const same1 = !!loaded1 && JSON.stringify(loaded1.state) === JSON.stringify(s);
  // Ещё одна операция после сохранения — проверяем инкрементальную дозапись журнала
  const pid = s.stores[0]!.assortment.find((p) => stockQty(s.stores[0]!, p) > 0)!;
  const r = game.act((st) => executeSale(st, { storeId: st.stores[0]!.id, lines: [{ productId: pid, qty: 1 }], source: 'player' }));
  advance(s, 30, { source: 'realtime' });
  game.markDirty();
  await game.flush();
  const loaded2 = await loadGame();
  const same2 = !!loaded2 && JSON.stringify(loaded2.state) === JSON.stringify(s);
  const lastId = last(s.operations)!.id;
  check(
    '5. Сохранение и загрузка прогресса',
    same1 && r.ok && same2 && last(loaded2!.state.operations)!.id === lastId,
    `после симуляции: загружено ${loaded1?.state.operations.length} операций, состояние совпадает побайтно: ${same1}; ` +
      `после продажи ${r.data?.opId} («${PRODUCT_MAP[pid]!.name}») и ещё 30 игровых минут: загружено ${loaded2?.state.operations.length} операций, последняя ${last(loaded2?.state.operations)?.id}, деньги ${fmtMoney(loaded2?.state.stores[0]!.cash ?? 0)} = ${fmtMoney(s.stores[0]!.cash)}, совпадает: ${same2}`,
  );
}

console.log(`\nИтог: ${results.length - failed} из ${results.length} проверок пройдено`);
process.exit(failed ? 1 : 0);
