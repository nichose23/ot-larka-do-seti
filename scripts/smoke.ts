// Короткие проверки ключевых механик. Запуск: npm run check
// Используется тот же игровой движок, что и в браузере; IndexedDB подменяется fake-indexeddb.
import 'fake-indexeddb/auto';
import { PRODUCT_MAP, SUPPLIERS } from '../src/engine/catalog';
import { resetDemand } from '../src/engine/demand';
import { computeMetrics, reconcile } from '../src/engine/finance';
import { advance, capacityOf, createInitialState, createRule, executePurchase, executeSale, fireStaff, hireStaff, migrateState, openStore, quotePurchase, runAllRules, stockQty, stockUnits, withdraw } from '../src/engine/game';
import { runBuyer, setBuyerConfig, shelfTarget } from '../src/engine/procurement';
import { sceneKind } from '../src/ui/world/layouts';
import type { GameState, Store } from '../src/engine/types';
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

// ─── Общее для проверок закупщика: магазин у дома с деньгами и нанятым закупщиком ───
/** Подготовка сценария: переводим стартовый ларёк в формат «магазин» напрямую (без выполнения цели этапа). */
function shopState(seed: number): { s: GameState; st: Store } {
  const s = createInitialState(seed);
  const st = s.stores[0]!;
  st.format = 'shop';
  s.stage = 2;
  st.cash = 200_000_00;
  return { s, st };
}
/** Выставить остаток товара (себестоимость пропорционально) — имитация продаж для сценария. */
function setStock(st: Store, pid: string, qty: number): void {
  const it = st.inventory[pid] ?? { qty: 0, value: 0 };
  const unit = it.qty > 0 ? it.value / it.qty : 2000;
  st.inventory[pid] = { qty, value: Math.round(unit * qty) };
}

// ─── 6. Закупщик: найм, партия 30, без дублей, без денег, без места, режим «до полной витрины» ───
{
  const pid = 'water';
  // а) найм и партия 30 шт. при остатке не больше порога
  const { s, st } = shopState(606);
  const cfg = setBuyerConfig(s, st.id, { scope: 'selected', products: [pid], supplierId: market.id, mode: 'fixed', fixedQty: 30, minStock: 10 });
  const hire1 = hireStaff(s, st.id, 'buyer');
  const hire2 = hireStaff(s, st.id, 'buyer');
  setStock(st, pid, 8);
  const cash0 = st.cash;
  const ops0 = s.operations.length;
  const e1 = runBuyer(s, st, undefined, [pid]);
  const ok1 = e1.length === 1 && e1[0]!.success && stockQty(st, pid) === 38 && st.cash === cash0 - e1[0]!.total;
  const op = s.operations.find((o) => o.id === e1[0]?.opId);
  const inJournal = op?.type === 'purchase' && op.source === 'buyer' && s.operations.length === ops0 + 2;

  // б) без дублей: партия не подняла остаток выше порога — повторные проверки в тот же час ничего не заказывают
  setBuyerConfig(s, st.id, { fixedQty: 5 });
  setStock(st, pid, 0);
  const first = runBuyer(s, st, undefined, [pid]).length;
  const logLen = s.buyerLog.length;
  for (let i = 0; i < 5; i++) runBuyer(s, st, undefined, [pid]);
  const noDup = first === 1 && stockQty(st, pid) === 5 && s.buyerLog.length === logLen;

  // в) нет денег: попытка в журнале закупщика, деньги и склад не меняются
  const m = shopState(607);
  setBuyerConfig(m.s, m.st.id, { scope: 'selected', products: [pid], supplierId: market.id, fixedQty: 30, minStock: 10 });
  hireStaff(m.s, m.st.id, 'buyer');
  withdraw(m.s, m.st.id, m.st.cash - 50_00);
  setStock(m.st, pid, 3);
  const mCash = m.st.cash;
  const mOps = m.s.operations.length;
  const mFail = runBuyer(m.s, m.st, undefined, [pid]);
  const noMoney = mFail.length === 1 && !mFail[0]!.success && mFail[0]!.code === 'money' && m.st.cash === mCash && stockQty(m.st, pid) === 3 && m.s.operations.length === mOps;
  const mEvent = m.s.events.some((e) => e.kind === 'buyer_fail' && e.code === 'money');

  // г) нет места на складе для фиксированной партии
  const sp = shopState(608);
  setBuyerConfig(sp.s, sp.st.id, { scope: 'selected', products: [pid], supplierId: market.id, fixedQty: 30, minStock: 10 });
  hireStaff(sp.s, sp.st.id, 'buyer');
  setStock(sp.st, pid, 5);
  setStock(sp.st, 'cola', stockQty(sp.st, 'cola') + capacityOf(sp.st) - stockUnits(sp.st) - 10); // свободно 10 шт.
  const spCash = sp.st.cash;
  const spFail = runBuyer(sp.s, sp.st, undefined, [pid]);
  const noSpace = spFail.length === 1 && spFail[0]!.code === 'space' && sp.st.cash === spCash && stockQty(sp.st, pid) === 5;

  // д) режим «Пополнять полки полностью»: до целевого запаса формата
  const f = shopState(609);
  setBuyerConfig(f.s, f.st.id, { scope: 'selected', products: [pid], supplierId: market.id, mode: 'fill', minStock: 10 });
  hireStaff(f.s, f.st.id, 'buyer');
  setStock(f.st, pid, 4);
  const fe = runBuyer(f.s, f.st, undefined, [pid]);
  const target = shelfTarget(f.st);
  const fill = fe.length === 1 && fe[0]!.success && fe[0]!.lines[0]!.qty === target - 4 && stockQty(f.st, pid) === target;

  // е) увольнение останавливает закупщика, настройки сохраняются
  fireStaff(f.s, f.st.id, 'buyer');
  setStock(f.st, pid, 2);
  const stopped = runBuyer(f.s, f.st, undefined, [pid]).length === 0 && stockQty(f.st, pid) === 2 && f.st.buyer.mode === 'fill' && f.s.events.some((e) => e.kind === 'buyer_fail' && e.code === 'nostaff');

  check(
    '6. Закупщик: найм, два режима, защита от дублей, нет денег и места',
    cfg.ok && hire1.ok && !hire2.ok && ok1 && inJournal && noDup && noMoney && mEvent && noSpace && fill && stopped,
    `найм: ${hire1.ok}, второй найм отклонён: «${hire2.error}»; партия 30: остаток 8 → ${stockQty(st, pid) === 5 ? 38 : '?'}, ${e1[0]?.id} → операция ${op?.id} (источник ${op?.source}), итого ${fmtMoney(e1[0]?.total ?? 0)}; ` +
      `дубли: после заказа 5 шт. и ещё 5 проверок в тот же час — новых записей ${s.buyerLog.length - logLen}; ` +
      `нет денег: «${mFail[0]?.reason}», касса и склад без изменений: ${noMoney}; нет места: «${spFail[0]?.reason}»; ` +
      `режим «до полной витрины»: 4 + ${fe[0]?.lines[0]?.qty} = ${stockQty(f.st, pid) === 2 ? target : '?'} (цель ${target}); после увольнения заказов нет: ${stopped}`,
  );
}

// ─── 7. Формат точки не зависит от этапа сети, у точек разный вид, миграция старого сохранения ───
{
  const build = (seed: number) => {
    const { s, st } = shopState(seed);
    st.cash = 2_000_000_00;
    s.stage = 3; // сеть уже открыта — именно здесь старый магазин раньше «превращался» в супермаркет
    const r2 = openStore(s, { locationId: 'metro', name: 'Копеечка у метро', sourceStoreId: st.id, startCapital: 0 });
    const r3 = openStore(s, { locationId: 'sleep', name: 'Копеечка в бору', sourceStoreId: st.id, startCapital: 0 });
    return { s, ok: r2.ok && r3.ok };
  };
  const a = build(707);
  const b = build(707);
  const kinds = a.s.stores.map((x) => sceneKind(x));
  const looks = a.s.stores.map((x) => x.look);
  const stable = JSON.stringify(looks) === JSON.stringify(b.s.stores.map((x) => x.look));
  const distinct = new Set(looks).size === looks.length;

  // Старое сохранение (версия 1): без закупщика, профиля и журнала закупщика
  const old = JSON.parse(JSON.stringify(a.s)) as GameState & Record<string, unknown>;
  old.version = 1;
  delete (old as Partial<GameState>).buyerLog;
  delete (old.seq as Partial<GameState['seq']>).buyer;
  for (const x of old.stores as (Store & Record<string, unknown>)[]) {
    delete (x as Partial<Store>).look;
    delete (x as Partial<Store>).buyer;
    delete (x as Partial<Store>).buyerState;
    delete (x.staff as Partial<Store['staff']>).buyer;
  }
  const old2 = JSON.parse(JSON.stringify(old)) as GameState;
  const changed1 = migrateState(old);
  const snap = JSON.stringify(old);
  const changed2 = migrateState(old);
  migrateState(old2);
  const migrated = changed1 && !changed2 && snap === JSON.stringify(old) && JSON.stringify(old2) === snap;
  const fields = old.stores.every((x) => typeof x.look === 'number' && x.buyer?.mode === 'fixed' && x.buyer.fixedQty === 30 && x.staff.buyer === 0) && Array.isArray(old.buyerLog);
  const formatsKept = old.stores.map((x) => x.format).join(',') === a.s.stores.map((x) => x.format).join(',');
  const opsKept = old.operations.length === a.s.operations.length;

  check(
    '7. Формат точек, индивидуальный вид и миграция сохранения',
    a.ok && a.s.stage === 3 && kinds.join(',') === 'shop,super,super' && distinct && stable && migrated && fields && formatsKept && opsKept,
    `этап ${a.s.stage}, форматы ${a.s.stores.map((x) => x.format).join(', ')} → сцены ${kinds.join(', ')}; профили вида ${looks.join(', ')} (разные: ${distinct}, повторяются при тех же данных: ${stable}); ` +
      `миграция v1 → v${old.version}: первый запуск изменил данные: ${changed1}, повторный: ${changed2}, результат одинаковый: ${migrated}; форматы сохранены: ${formatsKept}, журнал не изменился: ${opsKept}`,
  );
}

console.log(`\nИтог: ${results.length - failed} из ${results.length} проверок пройдено`);
process.exit(failed ? 1 : 0);
