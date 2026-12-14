// Настройка закупщика точки: что, у кого, когда и сколько заказывать; кто отвечает за каждый товар;
// журнал работы закупщика. Настройки у каждой точки свои и сохраняются вместе с игрой.
import { useEffect, useMemo, useState } from 'react';
import { FORMATS, PRODUCT_MAP, SUPPLIER_MAP } from '../../engine/catalog';
import { availableSuppliers, capacityOf, getStore, stockQty, stockUnits } from '../../engine/game';
import { BUYER_FORMAT_NOTE, BUYER_ROLE, buyerBudget, describeBuyer, hasBuyer, setBuyerConfig, shelfTarget, supplyOwner, validateBuyerConfig } from '../../engine/procurement';
import type { BuyerConfig, BuyerLogEntry, BuyerMode, GameState, Store } from '../../engine/types';
import { fmtDate, fmtMoney, fmtTime } from '../../engine/util';
import { game, useGame } from '../../state/gameStore';
import { Card, Seg, Toggle, moneyInputToKopecks } from '../components/common';
import { Icon } from '../components/Icon';
import { ProductIcon } from '../components/ProductIcon';
import { ui, useUi } from '../uiStore';

interface Draft {
  enabled: boolean;
  scope: 'all' | 'selected';
  products: string[];
  supplierId: string;
  mode: BuyerMode;
  fixedQty: string;
  minStock: string;
  keepReserve: boolean;
  maxOrderRub: string;
}

const LOG_PAGE = 20;

function toDraft(c: BuyerConfig): Draft {
  return {
    enabled: c.enabled,
    scope: c.scope,
    products: [...c.products],
    supplierId: c.supplierId,
    mode: c.mode,
    fixedQty: String(c.fixedQty),
    minStock: String(c.minStock),
    keepReserve: c.keepReserve,
    maxOrderRub: c.maxOrder > 0 ? String(c.maxOrder / 100) : '',
  };
}

function intOrNaN(v: string): number {
  const t = v.trim();
  return /^\d+$/.test(t) ? Number(t) : NaN;
}

/** Черновик формы → настройки движка (или текст ошибки ввода). */
function fromDraft(d: Draft): BuyerConfig | string {
  const fixedQty = intOrNaN(d.fixedQty);
  const minStock = intOrNaN(d.minStock);
  const maxOrder = d.maxOrderRub.trim() === '' ? 0 : moneyInputToKopecks(d.maxOrderRub);
  if (!Number.isFinite(minStock)) return 'Порог — целое число штук';
  if (d.mode === 'fixed' && !Number.isFinite(fixedQty)) return 'Партия — целое число штук';
  if (!Number.isFinite(maxOrder) || maxOrder < 0) return 'Предел заказа — сумма в рублях или пусто';
  return {
    enabled: d.enabled,
    scope: d.scope,
    products: d.scope === 'selected' ? d.products : [],
    supplierId: d.supplierId,
    mode: d.mode,
    fixedQty: Number.isFinite(fixedQty) ? fixedQty : 30,
    minStock,
    keepReserve: d.keepReserve,
    maxOrder,
  };
}

function sameConfig(a: BuyerConfig, b: BuyerConfig): boolean {
  return JSON.stringify({ ...a, products: [...a.products].sort() }) === JSON.stringify({ ...b, products: [...b.products].sort() });
}

/** Состояние закупщика точки одной фразой для полосок в других разделах. */
export function buyerStatus(st: Store): { tone: 'ok' | 'off' | 'none' | 'locked'; text: string } {
  if (FORMATS[st.format].staffLimit === 0) return { tone: 'locked', text: 'Закупщик появится после переезда в магазин у дома' };
  if (!hasBuyer(st)) return { tone: 'none', text: 'Закупщик не нанят: товар заказываете вы или правила автозаказа' };
  if (!st.buyer.enabled) return { tone: 'off', text: 'Для этой точки закупщик отключён' };
  return { tone: 'ok', text: `Закупщик работает. ${describeBuyer(st)}` };
}

/** Полоска состояния закупщика в поставках и автозаказе: кто сейчас заказывает товар и переход к настройкам. */
export function BuyerStrip({ context }: { context: 'trade' | 'automation' }) {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const st = buyerStatus(store);
  if (st.tone === 'locked') return null;
  const note = context === 'automation' && st.tone === 'ok' ? ' Правило автозаказа главнее: товары с правилом закупщик не заказывает.' : '';
  return (
    <div className={`buyer-strip ${st.tone}`}>
      <Icon name="cart" size={18} />
      <span className="grow">
        {st.text}
        {note}
      </span>
      <button type="button" className="btn sm" onClick={() => ui.openStaff({ storeId: store.id, focus: 'buyer' })}>
        {st.tone === 'none' ? 'Нанять закупщика' : 'Настроить закупщика'}
      </button>
    </div>
  );
}

export function BuyerSettings({ onHire }: { onHire: () => void }) {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const locked = FORMATS[store.format].staffLimit === 0;
  const saved = store.buyer;
  const savedKey = `${store.id}|${JSON.stringify(saved)}`;
  const [draft, setDraft] = useState<Draft>(() => toDraft(saved));
  useEffect(() => setDraft(toDraft(saved)), [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = fromDraft(draft);
  const error = typeof parsed === 'string' ? parsed : validateBuyerConfig(s, store, parsed);
  const dirty = typeof parsed === 'string' || !sameConfig(parsed, saved);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const save = () => {
    if (typeof parsed === 'string' || error) return;
    const r = game.act((st) => setBuyerConfig(st, store.id, parsed));
    if (r.ok) ui.toast('ok', `${store.name}: настройки закупщика сохранены`);
    else ui.toast('err', r.error ?? 'Не удалось сохранить настройки закупщика');
  };

  if (locked) {
    return (
      <Card title="Закупщик" sub="Сам заказывает товар по вашим правилам">
        <div className="alert info row" style={{ alignItems: 'flex-start' }}>
          <Icon name="lock" size={18} />
          <div className="grow">
            <b>В ларьке закупщика нет.</b> {BUYER_FORMAT_NOTE}.
          </div>
        </div>
      </Card>
    );
  }

  const hired = hasBuyer(store);
  const status = buyerStatus(store);
  const suppliers = availableSuppliers(s);
  const sup = draft.supplierId === 'auto' ? null : SUPPLIER_MAP[draft.supplierId] ?? null;
  const assortment = store.assortment.filter((pid) => PRODUCT_MAP[pid]);
  const watched = draft.scope === 'all' ? assortment : draft.products.filter((pid) => assortment.includes(pid));
  const notCarried = sup ? watched.filter((pid) => !sup.categories.includes(PRODUCT_MAP[pid]!.category)) : [];
  const ruled = watched.filter((pid) => supplyOwner(s, store, pid).kind === 'rule');
  const { reserve } = buyerBudget(store);
  const cap = capacityOf(store);
  const target = shelfTarget(store);

  return (
    <Card
      title="Закупщик точки"
      sub={store.name}
      className="buyer-card"
      actions={<span className={`badge ${status.tone === 'ok' ? 'ok' : status.tone === 'off' ? 'fail' : ''}`}>{status.tone === 'ok' ? 'Работает' : status.tone === 'off' ? 'Отключён' : 'Не нанят'}</span>}
    >
      <div className="col">
        {!hired && (
          <div className="alert warn row wrap" style={{ alignItems: 'center' }}>
            <span className="grow">Закупщик не нанят. Настройки сохранятся и начнут работать сразу после найма.</span>
            <button type="button" className="btn sm primary" onClick={onHire} disabled={store.cash < BUYER_ROLE.hireCost}>
              <Icon name="plus" size={15} />
              Нанять за {fmtMoney(BUYER_ROLE.hireCost)}
            </button>
          </div>
        )}
        {hired && <p className="small muted">{status.text}</p>}

        <div className="buyer-form">
          <div className="buyer-row">
            <div>
              <div className="bold" id="buyer-enabled">
                Закупщик работает в этой точке
              </div>
              <div className="tiny dim">Выключите, чтобы снова заказывать товар самостоятельно. Настройки сохранятся.</div>
            </div>
            <Toggle on={draft.enabled} onChange={(v) => set({ enabled: v })} label="Закупщик работает в этой точке" />
          </div>

          <div className="field">
            <span>Какие товары</span>
            <Seg<Draft['scope']>
              value={draft.scope}
              onChange={(v) => set({ scope: v, products: v === 'selected' && draft.products.length === 0 ? [...assortment] : draft.products })}
              options={[
                { value: 'all', label: 'Весь ассортимент' },
                { value: 'selected', label: 'Только выбранные' },
              ]}
            />
          </div>
          {draft.scope === 'selected' && (
            <div className="buyer-products" role="group" aria-label="Товары закупщика">
              {assortment.map((pid) => {
                const on = draft.products.includes(pid);
                const rule = supplyOwner(s, store, pid).kind === 'rule';
                return (
                  <label key={pid} className={`buyer-prod${on ? ' on' : ''}`}>
                    <input type="checkbox" checked={on} onChange={() => set({ products: on ? draft.products.filter((x) => x !== pid) : [...draft.products, pid] })} />
                    <ProductIcon id={pid} size={20} />
                    <span className="grow ellipsis">{PRODUCT_MAP[pid]!.name}</span>
                    {rule && <span className="badge purchase" title="Включено правило автозаказа: закупщик этот товар не заказывает">правило</span>}
                  </label>
                );
              })}
            </div>
          )}

          <div className="grid g2">
            <label className="field">
              <span>Поставщик</span>
              <select className="select" value={draft.supplierId} onChange={(e) => set({ supplierId: e.target.value })}>
                <option value="auto">Автовыбор: самый выгодный подходящий</option>
                {suppliers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · заказ от {fmtMoney(x.minOrder)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Заказывать, когда остаток не больше, шт.</span>
              <input className="input num" inputMode="numeric" value={draft.minStock} onChange={(e) => set({ minStock: e.target.value })} />
            </label>
          </div>
          {notCarried.length > 0 && (
            <div className="alert warn small">
              «{sup!.name}» не возит: {notCarried.map((pid) => PRODUCT_MAP[pid]!.name).join(', ')}. По этим товарам закупщик сообщит об ошибке. Выберите автовыбор или другого поставщика.
            </div>
          )}

          <div className="field">
            <span>Сколько заказывать</span>
            <Seg<BuyerMode>
              value={draft.mode}
              onChange={(v) => set({ mode: v })}
              options={[
                { value: 'fixed', label: 'Фиксированная партия' },
                { value: 'fill', label: 'Пополнять полки полностью' },
              ]}
            />
          </div>
          {draft.mode === 'fixed' ? (
            <label className="field buyer-qty">
              <span>Партия одного товара, шт.</span>
              <input className="input num" inputMode="numeric" value={draft.fixedQty} onChange={(e) => set({ fixedQty: e.target.value })} />
              <span className="tiny dim">Если на складе нет места на всю партию, заказ не оформляется (склад: {stockUnits(store)} из {cap} шт.).</span>
            </label>
          ) : (
            <p className="small muted">
              Закупщик дозаказывает товар до {target} шт. на месте витрины (формат «{FORMATS[store.format].name}»). Если места или денег не хватает на всё, партия уменьшается.
            </p>
          )}

          <div className="buyer-row">
            <div>
              <div className="bold">Оставлять резерв на обязательные платежи</div>
              <div className="tiny dim">Аренда, коммунальные услуги и зарплаты за сегодня: {fmtMoney(reserve > 0 ? reserve : 0)}. Закупщик не тратит эти деньги.</div>
            </div>
            <Toggle on={draft.keepReserve} onChange={(v) => set({ keepReserve: v })} label="Оставлять резерв на обязательные платежи" />
          </div>
          <label className="field buyer-qty">
            <span>Предел одного заказа, ₽</span>
            <input className="input num" inputMode="decimal" placeholder="без предела" value={draft.maxOrderRub} onChange={(e) => set({ maxOrderRub: e.target.value })} />
          </label>

          {ruled.length > 0 && (
            <div className="alert info small">
              Для {ruled.length === 1 ? 'товара' : 'товаров'} {ruled.map((pid) => PRODUCT_MAP[pid]!.name).join(', ')} включено правило автозаказа. Правило главнее: закупщик эти товары не заказывает, двойных заказов не будет.
            </div>
          )}
          {error && <div className="alert err small">{error}</div>}
          <div className="row wrap">
            <button type="button" className="btn primary" disabled={!dirty || !!error} onClick={save}>
              <Icon name="check" size={16} />
              Сохранить настройки
            </button>
            <button type="button" className="btn" disabled={!dirty} onClick={() => setDraft(toDraft(saved))}>
              Отменить изменения
            </button>
          </div>
        </div>

        <SupplyOwners s={s} store={store} />
        <BuyerLog s={s} store={store} />
      </div>
    </Card>
  );
}

/** Кто отвечает за каждый товар точки: правило автозаказа, закупщик или игрок. */
function SupplyOwners({ s, store }: { s: GameState; store: Store }) {
  const rows = store.assortment.filter((pid) => PRODUCT_MAP[pid]).map((pid) => ({ pid, owner: supplyOwner(s, store, pid), qty: stockQty(store, pid) }));
  if (!rows.length) return null;
  return (
    <details className="buyer-section">
      <summary>Кто заказывает товары точки</summary>
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>Товар</th>
              <th className="r">Остаток</th>
              <th>Кто заказывает</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ pid, owner, qty }) => (
              <tr key={pid}>
                <td>
                  <span className="row" style={{ gap: 8 }}>
                    <ProductIcon id={pid} size={18} />
                    {PRODUCT_MAP[pid]!.name}
                  </span>
                </td>
                <td className="r num">{qty}</td>
                <td>
                  {owner.kind === 'rule' ? (
                    <button type="button" className="btn xs" onClick={() => ui.openAutomation({ productId: pid, storeId: store.id })} title="Открыть правило автозаказа">
                      <Icon name="bot" size={13} />
                      Автозаказ
                    </button>
                  ) : owner.kind === 'buyer' ? (
                    <span className="badge ok">Закупщик</span>
                  ) : (
                    <span className="badge">Вручную</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function lineText(e: BuyerLogEntry): string {
  return e.lines.map((l) => `${PRODUCT_MAP[l.productId]?.name ?? l.productId} ×${l.qty}`).join(', ') || '—';
}

/** Журнал закупщика точки: и заказы, и неудачные попытки с причиной. */
function BuyerLog({ s, store }: { s: GameState; store: Store }) {
  const [limit, setLimit] = useState(LOG_PAGE);
  const all = useMemo(() => s.buyerLog.filter((e) => e.storeId === store.id).reverse(), [s.buyerLog, s.buyerLog.length, store.id]);
  const list = all.slice(0, limit);
  return (
    <div className="buyer-section">
      <div className="row between wrap">
        <h3>Журнал закупщика</h3>
        <span className="tiny dim">Успешные закупки также проведены в общем журнале операций</span>
      </div>
      {all.length === 0 ? (
        <p className="small muted">Закупщик ещё ничего не заказывал в этой точке.</p>
      ) : (
        <div className="table-wrap buyer-log">
          <table className="t">
            <thead>
              <tr>
                <th>Когда</th>
                <th>Товары</th>
                <th>Поставщик</th>
                <th className="r">Товар</th>
                <th className="r">Доставка</th>
                <th className="r">Итого</th>
                <th>Результат</th>
                <th>Операция</th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">
                    {fmtDate(e.day)} {fmtTime(e.minute)}
                    <div className="tiny dim">день {e.day}</div>
                  </td>
                  <td>{lineText(e)}</td>
                  <td>{e.supplierId ? SUPPLIER_MAP[e.supplierId]?.name ?? e.supplierId : '—'}</td>
                  <td className="r num">{e.goods ? fmtMoney(e.goods) : '—'}</td>
                  <td className="r num">{e.fee ? fmtMoney(e.fee) : '—'}</td>
                  <td className="r num">{e.total ? fmtMoney(e.total) : '—'}</td>
                  <td>
                    {e.success ? <span className="badge ok">Заказано</span> : <span className="badge fail">Не заказано</span>}
                    {!e.success && e.reason && <div className="tiny buyer-reason">{e.reason}</div>}
                    {e.source === 'simulation' && <div className="tiny dim">симуляция</div>}
                  </td>
                  <td>
                    {e.opId ? (
                      <button type="button" className="btn xs ghost mono" onClick={() => ui.openJournal({ search: e.opId })} title="Найти операцию в журнале">
                        {e.opId}
                      </button>
                    ) : (
                      <span className="tiny dim">{e.id}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {all.length > limit && (
        <button type="button" className="btn sm" onClick={() => setLimit((n) => n + LOG_PAGE)}>
          Показать ещё ({all.length - limit})
        </button>
      )}
    </div>
  );
}
