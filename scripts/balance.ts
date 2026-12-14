// Калибровка баланса: прогон симуляции и вывод дневных показателей.
import { createInitialState, advance, upgradeToShop, hireStaff, openStore, addToAssortment, getStore } from '../src/engine/game';
import { computeMetrics, reconcile } from '../src/engine/finance';
import { stageGoal } from '../src/engine/progression';
import { fmtMoney } from '../src/engine/util';
import { PRODUCTS } from '../src/engine/catalog';

const s = createInitialState(12345);
const ctx = { source: 'simulation' as const, autoSupply: true };
const t0 = Date.now();
for (let d = 1; d <= 40; d++) {
  advance(s, 14 * 60, ctx);
  const m = computeMetrics(s.operations, null, s.day - 1, s.day - 1);
  const c = s.stores.map((st) => st.counters[s.day - 1]).map((c) => c ? `${c.customers}/${c.buyers}/so${c.lostStockout}/q${c.lostQueue}` : '').join(' ');
  console.log(`day ${s.day - 1} st${s.stage} rev ${fmtMoney(m.revenue)} gross ${fmtMoney(m.gross)} opex ${fmtMoney(m.opex)} net ${fmtMoney(m.net)} cash ${s.stores.map((x) => fmtMoney(x.cash)).join(',')} cust ${c} sat ${s.stores.map((x) => x.satisfaction.toFixed(0)).join(',')}`);
  const g = stageGoal(s);
  if (g?.ready && s.stage === 1) {
    console.log('UPGRADE', upgradeToShop(s));
    for (const p of PRODUCTS) addToAssortment(s, 'S1', p.id);
    console.log('hire', hireStaff(s, 'S1', 'cashier'));
  } else if (g && s.stage === 2) {
    console.log('  goal', g.requirements.map((r) => `${r.label}:${r.done}`).join(' | '));
    if (g.ready) {
      const r = openStore(s, { locationId: 'metro', name: 'Копеечка у метро', sourceStoreId: 'S1', startCapital: 0 + Math.min(30000_00, getStore(s, 'S1')!.cash - g.cost) });
      console.log('OPEN', r);
      for (const p of PRODUCTS) addToAssortment(s, r.data!.storeId, p.id);
      hireStaff(s, r.data!.storeId, 'cashier');
    }
  }
}
console.log('ops', s.operations.length, 'time', Date.now() - t0, 'ms');
for (const c of reconcile(s, (k) => fmtMoney(k))) console.log(c.ok ? 'OK ' : 'BAD', c.title, '|', c.expected, '|', c.actual);
console.log('demand', JSON.stringify(s.demand));
console.log('json size MB', (JSON.stringify(s).length / 1e6).toFixed(1));
