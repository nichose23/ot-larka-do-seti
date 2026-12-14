import { useEffect, useMemo, useState } from 'react';
import { CATEGORIES, FORMATS, PRODUCTS, PRODUCT_MAP, STAGE_NAMES } from '../../engine/catalog';
import { demandMult } from '../../engine/demand';
import { firstIndexOfDay } from '../../engine/finance';
import {
  addToAssortment,
  availableSuppliers,
  capacityOf,
  getStore,
  isProductUnlocked,
  priceAttractiveness,
  removeFromAssortment,
  setPrice,
  stockUnits,
  supplierUnitCost,
} from '../../engine/game';
import type { CategoryId, GameState, Kopecks } from '../../engine/types';
import { fmtMoney, fmtNum } from '../../engine/util';
import { game, useGame } from '../../state/gameStore';
import { Card, Kpi, Seg, SortTh, moneyInputToKopecks, useDebounced, type SortState, PageHeader } from '../components/common';
import { Icon } from '../components/Icon';
import { CategoryIcon, ProductIcon } from '../components/ProductIcon';
import { ui, useUi } from '../uiStore';

type Scope = 'store' | 'network';
type View = 'all' | 'assortment' | 'out' | 'low' | 'outside';
type SortKey = 'name' | 'stock' | 'cost' | 'price' | 'markup' | 'demand' | 'sold' | 'revenue';

interface Row {
  id: string;
  name: string;
  category: CategoryId;
  unlocked: boolean;
  inAssortment: boolean;
  stock: number;
  avgCost: number | null; // себестоимость единицы на складе (средневзвешенная)
  bestCost: number | null; // лучшая закупочная цена у доступных поставщиков
  price: Kopecks;
  markup: number | null; // наценка к лучшей закупочной цене, %
  demand: number;
  sold7: number;
  revenue7: Kopecks;
  attract: number;
}

const LOW_STOCK = 10;

// Продажи за последние 7 дней (включая текущий) по журналу операций — для магазина или всей сети.
function salesLast7(s: GameState, storeId: string | null): Map<string, { units: number; revenue: number }> {
  const from = Math.max(1, s.day - 6);
  const res = new Map<string, { units: number; revenue: number }>();
  for (let i = firstIndexOfDay(s.operations, from); i < s.operations.length; i++) {
    const op = s.operations[i]!;
    if (op.type !== 'sale' || (storeId && op.storeId !== storeId)) continue;
    for (const l of op.lines) {
      const r = res.get(l.productId) ?? { units: 0, revenue: 0 };
      r.units += l.qty;
      r.revenue += l.amount;
      res.set(l.productId, r);
    }
  }
  return res;
}

export function ProductsScreen() {
  const s = useGame();
  const { storeId, productsPreset } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const [scope, setScope] = useState<Scope>('store');
  const [view, setView] = useState<View>('all');
  const [cat, setCat] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showLocked, setShowLocked] = useState(false);
  const [sort, setSort] = useState<SortState<SortKey>>({ key: 'sold', dir: 'desc' });
  const q = useDebounced(search.trim().toLowerCase(), 150);

  // Переход к товару извне (полка, уведомление): поиск по названию и сброс фильтров, чтобы товар был виден.
  useEffect(() => {
    const pid = productsPreset?.productId;
    if (!pid) return;
    const p = PRODUCT_MAP[pid];
    if (!p) return;
    setSearch(p.name);
    setView('all');
    setCat((c) => (c === 'all' || c === p.category ? c : 'all'));
    if (!isProductUnlocked(s, pid)) setShowLocked(true);
  }, [productsPreset?.token]);

  // Пересчитываем продажи не на каждом тике, а при смене дня/магазина/количества операций (с шагом)
  const opsBucket = Math.floor(s.operations.length / 25);
  const sales = useMemo(() => salesLast7(s, scope === 'store' ? store.id : null), [s.day, opsBucket, scope, store.id]);
  const suppliers = availableSuppliers(s);

  const rows: Row[] = useMemo(() => {
    return PRODUCTS.map((p) => {
      let qty = 0;
      let value = 0;
      if (scope === 'store') {
        const it = store.inventory[p.id];
        qty = it?.qty ?? 0;
        value = it?.value ?? 0;
      } else {
        for (const st of s.stores) {
          qty += st.inventory[p.id]?.qty ?? 0;
          value += st.inventory[p.id]?.value ?? 0;
        }
      }
      const costs = suppliers.filter((x) => x.categories.includes(p.category)).map((x) => supplierUnitCost(x, p.id));
      const bestCost = costs.length ? Math.min(...costs) : null;
      const price = s.prices[p.id] ?? p.baseRetail;
      const sl = sales.get(p.id);
      return {
        id: p.id,
        name: p.name,
        category: p.category,
        unlocked: isProductUnlocked(s, p.id),
        inAssortment: scope === 'store' ? store.assortment.includes(p.id) : s.stores.some((st) => st.assortment.includes(p.id)),
        stock: qty,
        avgCost: qty > 0 ? Math.round(value / qty) : null,
        bestCost,
        price,
        markup: bestCost ? ((price - bestCost) / bestCost) * 100 : null,
        demand: demandMult(s, p.id),
        sold7: sl?.units ?? 0,
        revenue7: sl?.revenue ?? 0,
        attract: priceAttractiveness(s, p.id),
      };
    });
  }, [s, game.version, scope, store.id, sales]);

  const filtered = useMemo(() => {
    const list = rows.filter((r) => {
      if (!showLocked && !r.unlocked) return false;
      if (cat !== 'all' && r.category !== cat) return false;
      if (q && !r.name.toLowerCase().includes(q) && !CATEGORIES[r.category].name.toLowerCase().includes(q)) return false;
      if (view === 'assortment' && !r.inAssortment) return false;
      if (view === 'outside' && (r.inAssortment || !r.unlocked)) return false;
      if (view === 'out' && !(r.inAssortment && r.stock === 0)) return false;
      if (view === 'low' && !(r.inAssortment && r.stock > 0 && r.stock < LOW_STOCK)) return false;
      return true;
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    const val = (r: Row): number | string => {
      switch (sort.key) {
        case 'name':
          return r.name;
        case 'stock':
          return r.stock;
        case 'cost':
          return r.avgCost ?? -1;
        case 'price':
          return r.price;
        case 'markup':
          return r.markup ?? -1e9;
        case 'demand':
          return r.demand;
        case 'sold':
          return r.sold7;
        case 'revenue':
          return r.revenue7;
      }
    };
    return [...list].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (typeof va === 'string' && typeof vb === 'string') return va.localeCompare(vb, 'ru') * dir;
      return ((va as number) - (vb as number)) * dir || a.name.localeCompare(b.name, 'ru');
    });
  }, [rows, showLocked, cat, q, view, sort]);

  const assortmentRows = rows.filter((r) => r.inAssortment);
  const outCount = assortmentRows.filter((r) => r.stock === 0).length;
  const lowCount = assortmentRows.filter((r) => r.stock > 0 && r.stock < LOW_STOCK).length;
  const stockValue = scope === 'store'
    ? Object.values(store.inventory).reduce((a, it) => a + it.value, 0)
    : s.stores.reduce((a, st) => a + Object.values(st.inventory).reduce((b, it) => b + it.value, 0), 0);
  const units = scope === 'store' ? stockUnits(store) : s.stores.reduce((a, st) => a + stockUnits(st), 0);
  const cap = scope === 'store' ? capacityOf(store) : s.stores.reduce((a, st) => a + capacityOf(st), 0);
  const limit = FORMATS[store.format].assortmentLimit;

  const toggleAssortment = (r: Row) => {
    const res = game.act((st) => (r.inAssortment ? removeFromAssortment(st, store.id, r.id) : addToAssortment(st, store.id, r.id)));
    if (res.ok) ui.toast('ok', r.inAssortment ? `«${r.name}» убран с витрины «${store.name}»` : `«${r.name}» добавлен на витрину «${store.name}». Закажите его у поставщика.`);
    else ui.toast('err', res.error ?? 'Ошибка');
  };

  return (
    <div className="col gap-lg">
      <PageHeader
        icon="tag"
        kicker="Торговля"
        title="Товары и цены"
        actions={
          <Seg<Scope>
            value={scope}
            onChange={setScope}
            options={[
              {
                value: 'store',
                label: (
                  <span className="row" style={{ gap: 4 }}>
                    <Icon name="store" size={16} />
                    {store.name}
                  </span>
                ),
              },
              {
                value: 'network',
                label: (
                  <span className="row" style={{ gap: 4 }}>
                    <Icon name="network" size={16} />
                    Вся сеть ({s.stores.length})
                  </span>
                ),
              },
            ]}
          />
        }
      >
        Цены общие для сети, остатки и витрина — у каждого магазина свои. Наценка считается к лучшей закупочной цене, спрос меняет модель из «Аналитики».
      </PageHeader>

      <div className="grid g4">
        <Kpi label="На витрине" value={scope === 'store' ? `${store.assortment.length} / ${limit}` : assortmentRows.length} sub={scope === 'store' ? 'товаров / максимум' : 'товаров во всех магазинах'} accent="var(--sky)" />
        <Kpi label="Склад" value={`${fmtNum(units)} / ${fmtNum(cap)}`} sub="единиц / вместимость" accent="var(--violet)" />
        <Kpi label="Запасы" value={fmtMoney(stockValue)} sub="по себестоимости закупки" accent="var(--gold)" />
        <Kpi
          label="Нет / мало"
          value={
            <span>
              <span className={outCount ? 'neg' : ''}>{outCount}</span> / <span className={lowCount ? 'gold' : ''}>{lowCount}</span>
            </span>
          }
          sub={`0 шт. / меньше ${LOW_STOCK} шт.`}
          accent="var(--red)"
          onClick={() => setView(outCount ? 'out' : 'low')}
          title="Показать проблемные товары"
        />
      </div>

      <Card
        title="Каталог"
        sub={`Найдено: ${filtered.length}. Новая цена действует во всех магазинах для будущих продаж, прошлые операции не меняются.`}
        actions={
          <button className="btn sm" onClick={() => ui.openTrade({ tab: 'buy' })}>
            <Icon name="truck" size={16} />
            Закупить
          </button>
        }
      >
        <div className="filters">
          <div className="field">
            <label>Поиск</label>
            <input className="input" placeholder="Название или категория" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="field">
            <label>Категория</label>
            <select className="select" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">Все категории</option>
              {(Object.keys(CATEGORIES) as CategoryId[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORIES[c].name}
                  {CATEGORIES[c].stage > s.stage ? ' (закрыта)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Показать</label>
            <Seg<View>
              value={view}
              onChange={setView}
              options={[
                { value: 'all', label: 'Все' },
                { value: 'assortment', label: 'На витрине' },
                { value: 'outside', label: 'Не на витрине' },
                { value: 'out', label: `Нет в наличии${outCount ? ` (${outCount})` : ''}` },
                { value: 'low', label: `Мало${lowCount ? ` (${lowCount})` : ''}` },
              ]}
            />
          </div>
          <label className="row small" style={{ paddingBottom: 8 }}>
            <input type="checkbox" checked={showLocked} onChange={(e) => setShowLocked(e.target.checked)} /> Закрытые категории
          </label>
        </div>

        <div className="table-wrap" style={{ maxHeight: 640 }}>
          <table className="t">
            <thead>
              <tr>
                <SortTh k="name" sort={sort} setSort={setSort}>
                  Товар
                </SortTh>
                <SortTh k="stock" sort={sort} setSort={setSort} right>
                  Остаток
                </SortTh>
                <SortTh k="cost" sort={sort} setSort={setSort} right>
                  Себест. ед.
                </SortTh>
                <th className="r">Закупка от</th>
                <SortTh k="price" sort={sort} setSort={setSort} right>
                  Цена, ₽
                </SortTh>
                <SortTh k="markup" sort={sort} setSort={setSort} right>
                  Наценка
                </SortTh>
                <SortTh k="demand" sort={sort} setSort={setSort} right>
                  Спрос ×
                </SortTh>
                <SortTh k="sold" sort={sort} setSort={setSort} right>
                  Продано 7 дн.
                </SortTh>
                <SortTh k="revenue" sort={sort} setSort={setSort} right>
                  Выручка 7 дн.
                </SortTh>
                <th>{scope === 'store' ? 'Витрина' : 'Магазины'}</th>
                <th className="r">Действия</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} style={{ opacity: r.unlocked ? 1 : 0.45 }}>
                  <td>
                    <div className="cell-main row" style={{ gap: 6 }}>
                      <ProductIcon id={r.id} size={20} />
                      {r.name}
                    </div>
                    <div className="cell-sub row" style={{ gap: 4 }}>
                      <CategoryIcon id={r.category} size={18} />
                      {CATEGORIES[r.category].name}
                      {!r.unlocked && (
                        <>
                          <Icon name="lock" size={14} />этап «{STAGE_NAMES[CATEGORIES[r.category].stage]}»
                        </>
                      )}
                    </div>
                  </td>
                  <td className={`r num ${r.inAssortment && r.stock === 0 ? 'neg bold' : r.inAssortment && r.stock < LOW_STOCK ? 'gold' : ''}`}>{r.stock}</td>
                  <td className="r num muted">{r.avgCost !== null ? fmtMoney(r.avgCost) : '—'}</td>
                  <td className="r num muted">{r.bestCost !== null ? fmtMoney(r.bestCost) : '—'}</td>
                  <td className="r">
                    <PriceInput productId={r.id} price={r.price} disabled={!r.unlocked} />
                    <div className="cell-sub" title="Привлекательность цены для покупателя: (рекомендованная цена / ваша цена)^1,6">
                      {r.attract >= 1.15 ? (
                        <span className="pos">дёшево</span>
                      ) : r.attract >= 0.9 ? (
                        'норма'
                      ) : r.attract >= 0.6 ? (
                        <span className="gold">дороговато</span>
                      ) : (
                        <span className="neg">дорого</span>
                      )}
                    </div>
                  </td>
                  <td className={`r num ${r.markup !== null && r.markup < 0 ? 'neg' : ''}`}>{r.markup !== null ? `${Math.round(r.markup)}%` : '—'}</td>
                  <td className={`r num ${r.demand > 1.02 ? 'pos' : r.demand < 0.98 ? 'neg' : 'muted'}`}>{r.demand.toFixed(2).replace('.', ',')}</td>
                  <td className="r num">{r.sold7 || <span className="dim">0</span>}</td>
                  <td className="r num">{r.revenue7 ? fmtMoney(r.revenue7) : <span className="dim">—</span>}</td>
                  <td>
                    {scope === 'store' ? (
                      <button className={`btn xs ${r.inAssortment ? '' : 'ghost'}`} disabled={!r.unlocked} onClick={() => toggleAssortment(r)} title={r.inAssortment ? 'Убрать с витрины (только при нулевом остатке)' : 'Добавить на витрину'}>
                        {r.inAssortment ? (
                          <>
                            <Icon name="check" size={14} />
                            На витрине
                          </>
                        ) : (
                          <>
                            <Icon name="plus" size={14} />
                            Добавить
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="small muted">
                        {s.stores.filter((st) => st.assortment.includes(r.id)).length} из {s.stores.length}
                      </span>
                    )}
                  </td>
                  <td className="r">
                    <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                      <button className="btn xs" disabled={!r.unlocked} onClick={() => ui.openTrade({ tab: 'buy', productId: r.id })} title="Заказать у поставщика" aria-label="Заказать у поставщика">
                        <Icon name="truck" size={16} />
                      </button>
                      <button className="btn xs" onClick={() => ui.openJournal({ search: r.name, storeId: scope === 'store' ? store.id : undefined })} title="Операции с товаром в журнале" aria-label="Операции с товаром в журнале">
                        <Icon name="journal" size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr>
                  <td colSpan={11} className="empty">
                    Ничего не найдено. Измените фильтры.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="row wrap small muted mt">
          <span>
            <b>Себест. ед.</b> — средневзвешенная закупочная цена единицы на складе, списывается при продаже.
          </span>
          <span>
            <b>Цена</b> — введите и нажмите Enter. Допустимо от 50% базовой закупочной цены до трёх рекомендованных розничных.
          </span>
        </div>
      </Card>
    </div>
  );
}

function PriceInput({ productId, price, disabled }: { productId: string; price: Kopecks; disabled?: boolean }) {
  const [v, setV] = useState((price / 100).toFixed(2).replace('.', ','));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setV((price / 100).toFixed(2).replace('.', ','));
  }, [price, focus]);
  const p = PRODUCT_MAP[productId]!;
  const commit = () => {
    const k = moneyInputToKopecks(v);
    if (!Number.isFinite(k) || k === price) {
      setV((price / 100).toFixed(2).replace('.', ','));
      return;
    }
    const r = game.act((st) => setPrice(st, productId, k));
    if (r.ok) ui.toast('ok', `Цена «${p.name}»: ${fmtMoney(price)} → ${fmtMoney(k)}`);
    else {
      ui.toast('err', r.error ?? 'Ошибка');
      setV((price / 100).toFixed(2).replace('.', ','));
    }
  };
  return (
    <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
      {price !== p.baseRetail && !disabled && (
        <button
          className="btn xs ghost"
          title={`Вернуть рекомендованную цену ${fmtMoney(p.baseRetail)}`}
          onClick={() => {
            const r = game.act((st) => setPrice(st, productId, p.baseRetail));
            if (r.ok) ui.toast('ok', `Цена «${p.name}» возвращена к рекомендованной: ${fmtMoney(p.baseRetail)}`);
          }}
          aria-label="Вернуть рекомендованную цену"
        >
          <Icon name="refresh" size={14} />
        </button>
      )}
      <input
        className="input num sm"
        style={{ width: 76 }}
        inputMode="decimal"
        disabled={disabled}
        value={v}
        onFocus={() => setFocus(true)}
        onBlur={() => {
          setFocus(false);
          commit();
        }}
        onChange={(e) => setV(e.target.value.replace(/[^\d.,]/g, ''))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setV((price / 100).toFixed(2).replace('.', ','));
            setFocus(false);
          }
        }}
      />
    </div>
  );
}
