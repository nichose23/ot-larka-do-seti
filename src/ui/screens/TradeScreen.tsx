import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, PRODUCTS, PRODUCT_MAP, STAGE_NAMES, SUPPLIERS } from '../../engine/catalog';
import {
  affordablePlan,
  capacityOf,
  executePurchase,
  executeSale,
  getStore,
  isProductUnlocked,
  isSupplierAvailable,
  quotePurchase,
  quoteSale,
  stockQty,
  stockUnits,
  supplierUnitCost,
  type LineRequest,
} from '../../engine/game';
import { fmtMoney } from '../../engine/util';
import { game, newRequestId, useGame } from '../../state/gameStore';
import { Card, Money, PageHeader } from '../components/common';
import { SUPPLIER_ICON } from '../components/entityIcons';
import { Icon } from '../components/Icon';
import { CategoryIcon, ProductIcon } from '../components/ProductIcon';
import { ui, useUi } from '../uiStore';
import { BuyerStrip } from './BuyerSettings';

export function TradeScreen() {
  const { tradePreset } = useUi();
  const [tab, setTab] = useState<'buy' | 'sell'>(tradePreset?.tab ?? 'buy');
  useEffect(() => {
    if (tradePreset?.tab) setTab(tradePreset.tab);
  }, [tradePreset?.token]);
  return (
    <div className="col gap-lg">
      <PageHeader
        icon="truck"
        kicker="Торговля"
        title="Закупки и касса"
      >
        Закупка добавляет товар на склад и списывает деньги из кассы, продажа — наоборот. Обе операции сразу попадают в журнал.
      </PageHeader>
      <BuyerStrip context="trade" />
      <div className="tabs">
        <button className={tab === 'buy' ? 'on' : ''} onClick={() => setTab('buy')}>
          <Icon name="truck" size={16} />
          Закупка
        </button>
        <button className={tab === 'sell' ? 'on' : ''} onClick={() => setTab('sell')}>
          <Icon name="cash" size={16} />
          Касса
        </button>
      </div>
      {tab === 'buy' ? <PurchasePanel presetProduct={tradePreset?.productId} presetToken={tradePreset?.token} /> : <SalePanel />}
    </div>
  );
}

function PurchasePanel({ presetProduct, presetToken }: { presetProduct?: string; presetToken?: number }) {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const [supplierId, setSupplierId] = useState('sibopt');
  const [qty, setQty] = useState<Record<string, string>>({});
  const [catFilter, setCatFilter] = useState<string>('all');
  const [onlyAssortment, setOnlyAssortment] = useState(false);
  const [partial, setPartial] = useState<LineRequest[] | null>(null);
  const busy = useRef(false);
  const sup = SUPPLIERS.find((x) => x.id === supplierId)!;

  useEffect(() => {
    if (!presetProduct) return;
    const p = PRODUCT_MAP[presetProduct];
    if (!p) return;
    const best = SUPPLIERS.find((x) => isSupplierAvailable(s, x) && x.categories.includes(p.category) && x.id === supplierId)
      ?? SUPPLIERS.filter((x) => isSupplierAvailable(s, x) && x.categories.includes(p.category)).sort((a, b) => a.minOrder - b.minOrder)[0];
    if (best) setSupplierId(best.id);
    setQty((q) => ({ ...q, [presetProduct]: q[presetProduct] || '30' }));
  }, [presetToken]);

  const lines: LineRequest[] = Object.entries(qty)
    .map(([productId, v]) => ({ productId, qty: Math.floor(Number(v)) }))
    .filter((l) => l.qty > 0 && sup.categories.includes(PRODUCT_MAP[l.productId]!.category));
  const req = { storeId: store.id, supplierId, lines, source: 'player' as const };
  const quote = quotePurchase(s, req);
  const products = PRODUCTS.filter((p) => sup.categories.includes(p.category) && (catFilter === 'all' || p.category === catFilter) && (!onlyAssortment || store.assortment.includes(p.id)));
  const cap = capacityOf(store);
  const used = stockUnits(store);

  useEffect(() => setPartial(null), [JSON.stringify(lines), supplierId, store.id]);

  const submit = (plan: LineRequest[]) => {
    if (busy.current) return; // защита от двойного клика: одна поставка — одна проводка
    busy.current = true;
    const r = game.act((st) => executePurchase(st, { ...req, lines: plan, requestId: newRequestId() }));
    busy.current = false;
    if (r.ok) {
      ui.toast('ok', `Поставка ${r.data!.opId} проведена: списано ${fmtMoney(r.data!.total)}`);
      setQty({});
      setPartial(null);
    } else ui.toast('err', r.error ?? 'Ошибка');
  };

  const blocking = quote.errors.length > 0;
  const fillToLevel = () => {
    const free = cap - used;
    const targets = store.assortment.filter((pid) => sup.categories.includes(PRODUCT_MAP[pid]!.category));
    if (!targets.length) return;
    const per = Math.floor((cap * 0.8) / Math.max(1, store.assortment.length));
    const next: Record<string, string> = {};
    let budget = free;
    for (const pid of targets) {
      const need = Math.max(0, Math.min(per - stockQty(store, pid), budget));
      if (need > 0) {
        next[pid] = String(need);
        budget -= need;
      }
    }
    setQty(next);
  };

  return (
    <div className="grid split">
      <div className="col gap-lg">
        <Card title="1. Поставщик" sub="Цена закупки — базовая цена × коэффициент поставщика. Доставка идёт в расход «Логистика».">
          <div className="supplier-grid">
            {SUPPLIERS.map((x) => {
              const avail = isSupplierAvailable(s, x);
              return (
                <button key={x.id} className={`supplier ${x.id === supplierId ? 'on' : ''}`} disabled={!avail} onClick={() => setSupplierId(x.id)}>
                  <b className="row" style={{ gap: 6 }}>
                    <Icon name={SUPPLIER_ICON[x.id] ?? 'truck'} size={18} />
                    {x.name}
                  </b>
                  <span className="small muted">{x.description}</span>
                  <span className="small">
                    Цены: {x.priceFactor === 1 ? 'базовые' : x.priceFactor < 1 ? `−${Math.round((1 - x.priceFactor) * 100)}%` : `+${Math.round((x.priceFactor - 1) * 100)}%`} · доставка {fmtMoney(x.deliveryFee)}
                  </span>
                  <span className="row wrap tiny dim" style={{ gap: 4 }} title={x.categories.map((c) => CATEGORIES[c].name).join(', ')}>
                    {x.categories.map((c) => (
                      <CategoryIcon key={c} id={c} size={18} />
                    ))}
                  </span>
                  {!avail && (
                    <span className="row tiny gold" style={{ gap: 4 }}>
                      <Icon name="lock" size={14} />С этапа «{STAGE_NAMES[x.minStage]}»
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Card>
        <Card
          title="2. Товары"
          sub={`Склад: ${used} / ${cap} ед. · Витрина: ${store.assortment.length} товаров`}
          actions={
            <>
              <select className="select sm" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="all">Все категории</option>
                {sup.categories.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORIES[c].name}
                  </option>
                ))}
              </select>
              <label className="row small">
                <input type="checkbox" checked={onlyAssortment} onChange={(e) => setOnlyAssortment(e.target.checked)} /> Только ассортимент
              </label>
              <button className="btn sm" onClick={fillToLevel} title="Подставить количества, чтобы довести товары витрины до ~80% склада">
                <Icon name="shelves" size={16} />
                Дозаполнить полки
              </button>
            </>
          }
        >
          <div className="table-wrap" style={{ maxHeight: 520 }}>
            <table className="t">
              <thead>
                <tr>
                  <th>Товар</th>
                  <th className="r">Остаток</th>
                  <th className="r">Закупка</th>
                  <th className="r">Розница</th>
                  <th className="r">Наценка</th>
                  <th className="r">Количество</th>
                  <th className="r">Сумма</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const unlocked = isProductUnlocked(s, p.id);
                  const cost = supplierUnitCost(sup, p.id);
                  const price = s.prices[p.id] ?? p.baseRetail;
                  const q = Math.floor(Number(qty[p.id] || 0));
                  return (
                    <tr key={p.id} style={{ opacity: unlocked ? 1 : 0.45 }}>
                      <td>
                        <div className="cell-main row" style={{ gap: 6 }}>
                          <ProductIcon id={p.id} size={20} />
                          {p.name}
                        </div>
                        <div className="cell-sub">
                          {CATEGORIES[p.category].name}
                          {!store.assortment.includes(p.id) && unlocked && ' · не на витрине'}
                          {!unlocked && ` · закрыто до этапа «${STAGE_NAMES[CATEGORIES[p.category].stage]}»`}
                        </div>
                      </td>
                      <td className={`r num ${stockQty(store, p.id) === 0 ? 'neg' : ''}`}>{stockQty(store, p.id)}</td>
                      <td className="r num">{fmtMoney(cost)}</td>
                      <td className="r num">{fmtMoney(price)}</td>
                      <td className="r num muted">{Math.round(((price - cost) / cost) * 100)}%</td>
                      <td className="r">
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                          {[10, 50].map((d) => (
                            <button key={d} className="btn xs" disabled={!unlocked} onClick={() => setQty({ ...qty, [p.id]: String(q + d) })}>
                              +{d}
                            </button>
                          ))}
                          <input
                            className="input num sm"
                            style={{ width: 64 }}
                            inputMode="numeric"
                            disabled={!unlocked}
                            value={qty[p.id] ?? ''}
                            placeholder="0"
                            onChange={(e) => setQty({ ...qty, [p.id]: e.target.value.replace(/[^\d]/g, '') })}
                          />
                        </div>
                      </td>
                      <td className="r num">{q > 0 ? fmtMoney(cost * q) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="col gap-lg sticky-side">
        <Card title="3. Итог заказа" sub={`Магазин: ${store.name}`}>
          <dl className="kv">
            <dt>Позиций / единиц</dt>
            <dd className="num">
              {quote.lines.length} / {quote.units}
            </dd>
            <dt>Товары</dt>
            <dd className="num">{fmtMoney(quote.goodsTotal)}</dd>
            <dt>Доставка (логистика)</dt>
            <dd className="num">{fmtMoney(quote.fee)}</dd>
            <dt className="bold">Итого к оплате</dt>
            <dd className="num bold">{fmtMoney(quote.total)}</dd>
            <dt>В кассе магазина</dt>
            <dd className="num">{fmtMoney(store.cash)}</dd>
            <dt>Останется</dt>
            <dd className="num">
              <Money k={store.cash - quote.total} colored />
            </dd>
            <dt>Место на складе</dt>
            <dd className="num">
              {quote.units} из {quote.freeCapacity} свободных
            </dd>
          </dl>
          {quote.lines.length > 0 && quote.errors.length > 0 && (
            <div className="alert warn mt">
              {quote.errors.map((e) => (
                <div key={e}>• {e}</div>
              ))}
            </div>
          )}
          {quote.lines.length > 0 && quote.shortfall > 0 && (
            <div className="alert err mt">
              <b>Не хватает {fmtMoney(quote.shortfall)}.</b> Нужно {fmtMoney(quote.total)}, в кассе {fmtMoney(store.cash)}.
              <div className="row wrap mt">
                <button className="btn sm" disabled={blocking} title={blocking ? 'Сначала исправьте ошибки заказа выше' : undefined} onClick={() => setPartial(affordablePlan(s, req))}>
                  Рассчитать частичную закупку
                </button>
                <button className="btn sm" onClick={() => ui.go('finance')} title={s.personalCash > 0 ? 'Вложить личные деньги или взять кредит' : 'Взять кредит в разделе «Финансы»'}>
                  <Icon name="wallet" size={16} />
                  Пополнить кассу
                </button>
              </div>
            </div>
          )}
          {partial !== null && (
            <div className="alert info mt">
              {partial.length === 0 ? (
                'Частичная закупка невозможна: денег не хватает на минимальный заказ и доставку.'
              ) : (
                <>
                  <b>Вариант на доступные деньги</b> — подтвердите:
                  <ul style={{ margin: '6px 0', paddingLeft: 18 }}>
                    {partial.map((l) => (
                      <li key={l.productId}>
                        {PRODUCT_MAP[l.productId]!.name}: {l.qty} шт. вместо {lines.find((x) => x.productId === l.productId)?.qty}
                      </li>
                    ))}
                  </ul>
                  Итого: {fmtMoney(quotePurchase(s, { ...req, lines: partial }).total)}
                  <div className="row wrap mt">
                    <button className="btn primary sm" onClick={() => submit(partial)}>
                      Подтвердить закупку
                    </button>
                    <button className="btn sm" onClick={() => setPartial(null)}>
                      Отмена
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          <button className="btn primary block mt" disabled={!lines.length || blocking || quote.shortfall > 0} onClick={() => submit(lines)}>
            <Icon name="check" size={16} />
            Оформить поставку
          </button>
          {lines.length > 0 && (
            <button className="btn ghost block mt" onClick={() => setQty({})}>
              Очистить
            </button>
          )}
        </Card>
      </div>
    </div>
  );
}

function SalePanel() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customer, setCustomer] = useState('');
  const busy = useRef(false);
  const lines = Object.entries(cart)
    .filter(([, q]) => q > 0)
    .map(([productId, qty]) => ({ productId, qty }));
  const q = useMemo(() => quoteSale(s, { storeId: store.id, lines, source: 'player' }), [s.operations.length, JSON.stringify(lines), store.id]);
  const cogsPreview = lines.reduce((a, l) => {
    const inv = store.inventory[l.productId];
    if (!inv || inv.qty === 0) return a;
    return a + Math.round((inv.value * Math.min(l.qty, inv.qty)) / inv.qty);
  }, 0);

  const sell = () => {
    if (busy.current) return;
    busy.current = true;
    const r = game.act((st) =>
      executeSale(st, {
        storeId: store.id,
        lines,
        source: 'player',
        requestId: newRequestId(),
        customer: { kind: 'customer', id: 'manual', name: customer.trim() || 'Покупатель у кассы' },
      }),
    );
    busy.current = false;
    if (r.ok) {
      ui.toast('ok', `Чек ${r.data!.opId}: продано на ${fmtMoney(r.data!.total)}`);
      setCart({});
      setCustomer('');
    } else ui.toast('err', r.error ?? 'Ошибка');
  };

  const items = store.assortment.map((pid) => PRODUCT_MAP[pid]!);
  return (
    <div className="grid split">
      <Card title="Товары на витрине" sub="Для разовых заказов, например от соседнего кафе. Обычные покупатели приходят сами.">
        {items.length === 0 ? (
          <div className="empty">На витрине пусто</div>
        ) : (
          <div className="shelf-grid">
            {items.map((p) => {
              const have = stockQty(store, p.id);
              const inCart = cart[p.id] ?? 0;
              return (
                <div key={p.id} className={`shelf ${have === 0 ? 'out' : ''}`}>
                  <div className="row between">
                    <ProductIcon id={p.id} size={22} />
                    <span className="small num">{have} шт.</span>
                  </div>
                  <div className="name">{p.name}</div>
                  <div className="small num gold">{fmtMoney(s.prices[p.id] ?? p.baseRetail)}</div>
                  <div className="row between">
                    <button className="btn xs" aria-label="Убрать одну" onClick={() => setCart({ ...cart, [p.id]: Math.max(0, inCart - 1) })} disabled={inCart === 0}>
                      <Icon name="minus" size={14} />
                    </button>
                    <b className="num">{inCart}</b>
                    <button className="btn xs" aria-label="Добавить одну" onClick={() => setCart({ ...cart, [p.id]: inCart + 1 })}>
                      <Icon name="plus" size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <Card title="Чек" sub={store.name}>
        <div className="field">
          <label>Покупатель</label>
          <input className="input" value={customer} placeholder="Покупатель у кассы" onChange={(e) => setCustomer(e.target.value)} />
        </div>
        <div className="col mt" style={{ gap: 6 }}>
          {lines.length === 0 && <div className="dim small">Добавьте товары кнопкой «+»</div>}
          {lines.map((l) => {
            const p = PRODUCT_MAP[l.productId]!;
            const price = s.prices[p.id] ?? p.baseRetail;
            return (
              <div key={l.productId} className="row between small">
                <span className="row" style={{ gap: 6 }}>
                  <ProductIcon id={p.id} size={20} />
                  {p.name} × {l.qty}
                </span>
                <span className="num">{fmtMoney(price * l.qty)}</span>
              </div>
            );
          })}
        </div>
        <dl className="kv mt">
          <dt className="bold">Сумма чека</dt>
          <dd className="num bold">{fmtMoney(q.total)}</dd>
          <dt>Себестоимость (оценка)</dt>
          <dd className="num">{fmtMoney(cogsPreview)}</dd>
          <dt>Валовая прибыль</dt>
          <dd className="num">
            <Money k={q.total - cogsPreview} colored />
          </dd>
        </dl>
        {lines.length > 0 && q.errors.length > 0 && (
          <div className="alert err mt">
            <b>Продажа невозможна:</b>
            {q.errors.map((e) => (
              <div key={e}>• {e}</div>
            ))}
          </div>
        )}
        <button className="btn green block mt" disabled={!lines.length || q.errors.length > 0} onClick={sell}>
          Пробить чек
        </button>
      </Card>
    </div>
  );
}
