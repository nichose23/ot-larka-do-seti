import { Fragment, useMemo, useState } from 'react';
import { game, useGame } from '../../state/gameStore';
import { ui } from '../uiStore';
import { Icon } from '../components/Icon';
import { CategoryIcon, ProductIcon } from '../components/ProductIcon';
import { CATEGORIES, FORMATS, PRODUCT_MAP, PRODUCTS } from '../../engine/catalog';
import { ADAPT_MAX, ADAPT_MAX_STEP, ADAPT_MIN, ADAPT_RATE, ADAPT_WINDOW, demandStats, resetDemand } from '../../engine/demand';
import { computeMetrics, dailySeries, firstIndexOfDay } from '../../engine/finance';
import { fmtNum, pct } from '../../engine/util';
import type { CategoryId, StoreDayCounters } from '../../engine/types';
import { BarChart, Card, Money, Pager, Seg, SortTh, shortMoneyAxis, useDebounced, usePaged, type SortState, PageHeader } from '../components/common';

type Tab = 'demand' | 'compare' | 'sales';
type DemandSortKey = 'name' | 'category' | 'units' | 'availDays' | 'rate' | 'avg' | 'ratio' | 'mult' | 'target' | 'impact';

const f1 = (x: number) => fmtNum(x, 1);
const f2 = (x: number) => fmtNum(x, 2);
const f3 = (x: number) => fmtNum(x, 3);

export function AnalyticsScreen() {
  const [tab, setTab] = useState<Tab>('demand');
  return (
    <div className="col gap-lg">
      <PageHeader
        icon="chart"
        kicker="Управление"
        title="Аналитика и адаптивный спрос"
      >
        Спрос на товары, сравнение точек и структура продаж.
      </PageHeader>
      <div className="tabs">
        <button className={tab === 'demand' ? 'on' : ''} onClick={() => setTab('demand')}>
          Адаптивный спрос
        </button>
        <button className={tab === 'compare' ? 'on' : ''} onClick={() => setTab('compare')}>
          Сравнение точек
        </button>
        <button className={tab === 'sales' ? 'on' : ''} onClick={() => setTab('sales')}>
          Продажи
        </button>
      </div>
      {tab === 'demand' && <DemandTab />}
      {tab === 'compare' && <CompareTab />}
      {tab === 'sales' && <SalesTab />}
    </div>
  );
}

// ---------- Адаптивный спрос ----------

function DemandTab() {
  const s = useGame();
  const [sort, setSort] = useState<SortState<DemandSortKey>>({ key: 'units', dir: 'desc' });
  const [cat, setCat] = useState<'all' | CategoryId>('all');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim().toLowerCase(), 200);
  const [open, setOpen] = useState<string | null>(null);

  const stats = useMemo(() => demandStats(s, Math.max(1, s.day - 1)), [s.day, s.demandLog.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const list = stats
      .map((st) => {
        const p = PRODUCT_MAP[st.productId]!;
        const mult = s.demand[st.productId] ?? 1;
        return { st, p, mult, impact: (mult - 1) * 100 };
      })
      .filter((r) => CATEGORIES[r.p.category].stage <= s.stage)
      .filter((r) => cat === 'all' || r.p.category === cat)
      .filter((r) => !q || r.p.name.toLowerCase().includes(q));
    const dir = sort.dir === 'desc' ? -1 : 1;
    const val = (r: (typeof list)[number]): number | string => {
      switch (sort.key) {
        case 'name': return r.p.name;
        case 'category': return CATEGORIES[r.p.category].name;
        case 'units': return r.st.units;
        case 'availDays': return r.st.availDays;
        case 'rate': return r.st.rate;
        case 'avg': return r.st.categoryAvg;
        case 'ratio': return r.st.ratio;
        case 'mult': return r.mult;
        case 'target': return r.st.eligible ? r.st.target : -1;
        case 'impact': return r.impact;
      }
    };
    return list.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (typeof x === 'string' ? x.localeCompare(y as string, 'ru') : x - (y as number)) * dir;
    });
  }, [stats, s.stage, s.day, s.demandLog.length, cat, q, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  const pagedRows = usePaged(rows, 25, `${cat}|${q}|${sort.key}|${sort.dir}`);

  const log = useMemo(() => [...s.demandLog].reverse(), [s.demandLog.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const pagedLog = usePaged(log, 15);

  const catOptions = Object.entries(CATEGORIES).filter(([, c]) => c.stage <= s.stage);

  const doReset = () => {
    if (!window.confirm('Сбросить все множители спроса к 1,0? История операций не изменится.')) return;
    game.act((st) => resetDemand(st));
    ui.toast('ok', 'Множители спроса возвращены к 1,0. История операций не изменена');
  };

  return (
    <>
      <Card title="Как это работает" actions={
          <button className="btn danger sm" onClick={doReset}>
            <Icon name="refresh" size={16} />
            Сбросить адаптацию
          </button>
        }>
        <div className="col">
          <p className="muted small">
            Товары, которые покупают чаще среднего по своей категории, постепенно становятся популярнее, залежавшиеся — менее популярными.
          </p>
          <div className="formula">
            окно = последние {ADAPT_WINDOW} дн.
            <br />
            темп = (продано + упущено из-за нехватки) шт. / дни, когда товар был в наличии
            <br />
            отношение = темп / средний темп товаров той же категории
            <br />
            цель = √отношение (в пределах {f1(ADAPT_MIN)}…{f1(ADAPT_MAX)})
            <br />
            каждый вечер в 22:00 множитель сдвигается к цели на {ADAPT_RATE * 100}% (не больше ±{f2(ADAPT_MAX_STEP)} за день)
            <br />
            вероятность выбора товара будущим покупателем × множитель
          </div>
          <div className="alert info">
            Проведённые операции не меняются: адаптация влияет только на будущих покупателей и симуляцию. Множители хранятся в сохранении.
          </div>
        </div>
      </Card>

      <Card title="Спрос по товарам" sub={`Данные за окно ${ADAPT_WINDOW} дн. по завершённым дням`}>
        <div className="filters">
          <select className="select sm" value={cat} onChange={(e) => setCat(e.target.value as 'all' | CategoryId)}>
            <option value="all">Все категории</option>
            {catOptions.map(([id, c]) => (
              <option key={id} value={id}>
                {c.name}
              </option>
            ))}
          </select>
          <input className="input sm" placeholder="Поиск товара" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <SortTh k="name" sort={sort} setSort={setSort}>Товар</SortTh>
                <SortTh k="category" sort={sort} setSort={setSort}>Категория</SortTh>
                <SortTh k="units" sort={sort} setSort={setSort} right>Продано за окно</SortTh>
                <SortTh k="availDays" sort={sort} setSort={setSort} right>Дней в наличии</SortTh>
                <SortTh k="rate" sort={sort} setSort={setSort} right>Темп спроса, шт./день</SortTh>
                <SortTh k="avg" sort={sort} setSort={setSort} right>Среднее по категории</SortTh>
                <SortTh k="ratio" sort={sort} setSort={setSort} right>Отношение</SortTh>
                <SortTh k="mult" sort={sort} setSort={setSort} right>Множитель</SortTh>
                <SortTh k="target" sort={sort} setSort={setSort} right>Цель</SortTh>
                <SortTh k="impact" sort={sort} setSort={setSort} right>Влияние</SortTh>
                <th>Примечание</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.slice.map(({ st, p, mult, impact }) => (
                <tr key={p.id}>
                  <td>
                    <div className="cell-main row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <ProductIcon id={p.id} size={20} />
                      {p.name}
                    </div>
                  </td>
                  <td>
                    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <CategoryIcon id={p.category} size={18} />
                      {CATEGORIES[p.category].name}
                    </span>
                  </td>
                  <td className="r num">{st.units}</td>
                  <td className="r num">{st.availDays}</td>
                  <td className="r num">{f1(st.rate)}</td>
                  <td className="r num">{f1(st.categoryAvg)}</td>
                  <td className="r num">{st.eligible ? `×${f2(st.ratio)}` : '—'}</td>
                  <td className={`r num bold ${mult > 1 ? 'pos' : mult < 1 ? 'neg' : ''}`}>×{f3(mult)}</td>
                  <td className="r num">{st.eligible ? `×${f3(st.target)}` : '—'}</td>
                  <td className={`r num ${impact > 0.05 ? 'pos' : impact < -0.05 ? 'neg' : ''}`}>
                    ≈ {impact > 0 ? '+' : ''}{fmtNum(impact, 1)}% к выбору товара
                  </td>
                  <td className="small muted">{st.note}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={11}>
                    <div className="empty">Нет товаров по выбранным условиям</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pagedRows} />
      </Card>

      <Card title="Журнал адаптации" sub="Новые сверху. Нажмите на строку, чтобы увидеть изменения">
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>День</th>
                <th>Окно</th>
                <th>Тип</th>
                <th className="r">Изменений</th>
              </tr>
            </thead>
            <tbody>
              {pagedLog.slice.map((e) => (
                <Fragment key={e.id}>
                  <tr className="clickable" onClick={() => setOpen(open === e.id ? null : e.id)}>
                    <td>
                      <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                        <Icon name={open === e.id ? 'chevronDown' : 'chevronRight'} size={14} />
                        День {e.day}
                      </span>
                    </td>
                    <td>дни {e.windowFrom}–{e.windowTo}</td>
                    <td>
                      <span className={`badge ${e.kind === 'adapt' ? 'ok' : 'withdrawal'}`}>{e.kind === 'adapt' ? 'адаптация' : 'сброс'}</span>
                    </td>
                    <td className="r num">{e.changes.length}</td>
                  </tr>
                  {open === e.id && (
                    <tr key={`${e.id}-d`}>
                      <td colSpan={4}>
                        {e.changes.length === 0 ? (
                          <div className="muted small">Нечего менять: все множители уже равны 1,0</div>
                        ) : (
                          <div className="table-wrap">
                          <table className="t">
                            <thead>
                              <tr>
                                <th>Товар</th>
                                <th className="r">Было → стало</th>
                                <th>Причина</th>
                              </tr>
                            </thead>
                            <tbody>
                              {e.changes.map((c) => (
                                <tr key={c.productId}>
                                  <td>
                                    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                                      {PRODUCT_MAP[c.productId] && <ProductIcon id={c.productId} size={20} />}
                                      {PRODUCT_MAP[c.productId]?.name ?? c.productId}
                                    </span>
                                  </td>
                                  <td className={`r num ${c.after > c.before ? 'pos' : 'neg'}`}>
                                    ×{f3(c.before)} → ×{f3(c.after)}
                                  </td>
                                  <td className="small muted">{c.reason}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {!log.length && (
                <tr>
                  <td colSpan={4}>
                    <div className="empty">Адаптаций пока не было. Первая — в 22:00, когда накопится достаточно данных</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pagedLog} />
      </Card>
    </>
  );
}

// ---------- Сравнение точек ----------

type Period = 'today' | 'w' | 'm' | 'all';

function CompareTab() {
  const s = useGame();
  const [period, setPeriod] = useState<Period>('w');
  const to = s.day;
  const from = period === 'today' ? s.day : period === 'w' ? Math.max(1, s.day - 6) : period === 'm' ? Math.max(1, s.day - 29) : 1;

  const data = useMemo(() => {
    const rows = s.stores.map((st) => {
      const m = computeMetrics(s.operations, st.id, from, to);
      let customers = 0, buyers = 0, lostStockout = 0, lostQueue = 0;
      for (let d = from; d <= to; d++) {
        const c = st.counters[d];
        if (!c) continue;
        customers += c.customers;
        buyers += c.buyers;
        lostStockout += c.lostStockout;
        lostQueue += c.lostQueue;
      }
      return { st, m, customers, buyers, lost: lostStockout + lostQueue };
    });
    const tot = rows.reduce(
      (a, r) => ({
        revenue: a.revenue + r.m.revenue,
        gross: a.gross + r.m.gross,
        opex: a.opex + r.m.opex,
        net: a.net + r.m.net,
        sales: a.sales + r.m.salesCount,
        buyers: a.buyers + r.buyers,
        lost: a.lost + r.lost,
      }),
      { revenue: 0, gross: 0, opex: 0, net: 0, sales: 0, buyers: 0, lost: 0 },
    );
    const best = rows.length > 1 ? rows.reduce((b, r) => (r.m.net > b.m.net ? r : b), rows[0]!).st.id : null;
    return { rows, tot, best };
  }, [s.operations.length, s.stores.length, from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const avgCheck = (rev: number, n: number) => (n > 0 ? <Money k={Math.round(rev / n)} /> : '—');

  return (
    <>
      <div className="row between wrap">
        <Seg<Period>
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'today', label: 'Сегодня' },
            { value: 'w', label: '7 дней' },
            { value: 'm', label: '30 дней' },
            { value: 'all', label: 'Всё время' },
          ]}
        />
        <span className="muted small">Дни {from}–{to}</span>
      </div>
      {s.stores.length < 2 && (
        <div className="alert info">У вас одна точка. Сравнение пригодится на этапе «Торговая сеть».</div>
      )}
      <Card title="Сравнение точек">
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Магазин</th>
                <th>Формат</th>
                <th className="r">Выручка</th>
                <th className="r">Валовая</th>
                <th className="r">Опер. расходы</th>
                <th className="r">Чистая</th>
                <th className="r">Маржа</th>
                <th className="r">Покупателей</th>
                <th className="r">Средний чек</th>
                <th className="r">Упущено</th>
                <th className="r">Удовлетворённость</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map(({ st, m, buyers, lost }) => (
                <tr key={st.id} className={data.best === st.id ? 'hl' : undefined}>
                  <td>
                    <div className="cell-main row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      {data.best === st.id && <Icon name="trophy" size={16} title="Лучшая точка" />}
                      {st.name}
                    </div>
                    <div className="cell-sub">{st.district}</div>
                  </td>
                  <td>{FORMATS[st.format].name}</td>
                  <td className="r"><Money k={m.revenue} /></td>
                  <td className="r"><Money k={m.gross} colored /></td>
                  <td className="r"><Money k={m.opex} /></td>
                  <td className="r"><Money k={m.net} colored /></td>
                  <td className="r num">{m.revenue > 0 ? pct(m.net / m.revenue) : '—'}</td>
                  <td className="r num">{fmtNum(buyers)}</td>
                  <td className="r">{avgCheck(m.revenue, m.salesCount)}</td>
                  <td className="r num">{fmtNum(lost)}</td>
                  <td className="r num">{fmtNum(st.satisfaction)}%</td>
                </tr>
              ))}
              <tr className="bold">
                <td>Итого по сети</td>
                <td />
                <td className="r"><Money k={data.tot.revenue} /></td>
                <td className="r"><Money k={data.tot.gross} colored /></td>
                <td className="r"><Money k={data.tot.opex} /></td>
                <td className="r"><Money k={data.tot.net} colored /></td>
                <td className="r num">{data.tot.revenue > 0 ? pct(data.tot.net / data.tot.revenue) : '—'}</td>
                <td className="r num">{fmtNum(data.tot.buyers)}</td>
                <td className="r">{avgCheck(data.tot.revenue, data.tot.sales)}</td>
                <td className="r num">{fmtNum(data.tot.lost)}</td>
                <td className="r num">
                  {s.stores.length ? `${fmtNum(s.stores.reduce((a, x) => a + x.satisfaction, 0) / s.stores.length)}%` : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        {data.best && (
          <p className="muted small mt row" style={{ gap: 6 }}>
            <Icon name="trophy" size={16} />
            Лучшая точка по чистой прибыли выделена.
          </p>
        )}
      </Card>
      <Card title="Выручка и чистая прибыль по точкам">
        <BarChart
          labels={data.rows.map((r) => r.st.name)}
          series={[
            { name: 'Выручка', color: 'var(--chart-1)', values: data.rows.map((r) => r.m.revenue) },
            { name: 'Чистая прибыль', color: 'var(--chart-2)', values: data.rows.map((r) => r.m.net) },
          ]}
          format={shortMoneyAxis}
        />
      </Card>
    </>
  );
}

// ---------- Продажи ----------

function SalesTab() {
  const s = useGame();
  const to = s.day;
  const from30 = Math.max(1, s.day - 29);
  const from7 = Math.max(1, s.day - 6);

  const series = useMemo(() => dailySeries(s.operations, null, from30, to), [s.operations.length, from30, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const top = useMemo(() => {
    const acc = new Map<string, { qty: number; revenue: number; cogs: number }>();
    const ops = s.operations;
    for (let i = firstIndexOfDay(ops, from7); i < ops.length; i++) {
      const op = ops[i]!;
      if (op.day > to) break;
      if (op.type !== 'sale') continue;
      for (const l of op.lines) {
        const a = acc.get(l.productId) ?? { qty: 0, revenue: 0, cogs: 0 };
        a.qty += l.qty;
        a.revenue += l.amount;
        a.cogs += l.cogs ?? 0;
        acc.set(l.productId, a);
      }
    }
    return [...acc.entries()].map(([id, a]) => ({ id, ...a, gross: a.revenue - a.cogs })).sort((x, y) => y.revenue - x.revenue).slice(0, 10);
  }, [s.operations.length, from7, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const lost = useMemo(() => {
    return s.stores.map((st) => {
      const t: StoreDayCounters = { customers: 0, buyers: 0, lostStockout: 0, lostQueue: 0, lostUnits: 0 };
      for (let d = from7; d <= to; d++) {
        const c = st.counters[d];
        if (!c) continue;
        t.customers += c.customers;
        t.buyers += c.buyers;
        t.lostStockout += c.lostStockout;
        t.lostQueue += c.lostQueue;
        t.lostUnits += c.lostUnits;
      }
      return { st, t };
    });
  }, [s.operations.length, s.stores.length, from7, to, s.minute]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <Card title="Динамика сети по дням" sub={`Последние ${series.length} дн.`}>
        <BarChart
          labels={series.map((p) => `Д${p.day}`)}
          series={[
            { name: 'Выручка', color: 'var(--chart-1)', values: series.map((p) => p.revenue) },
            { name: 'Валовая', color: 'var(--chart-3)', values: series.map((p) => p.gross) },
            { name: 'Чистая', color: 'var(--chart-2)', values: series.map((p) => p.net) },
          ]}
          format={shortMoneyAxis}
        />
      </Card>

      <Card title="Топ-10 товаров по выручке за 7 дней" sub={`Дни ${from7}–${to}`}>
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Товар</th>
                <th className="r">Шт.</th>
                <th className="r">Выручка</th>
                <th className="r">Валовая прибыль</th>
                <th className="r">Маржа</th>
              </tr>
            </thead>
            <tbody>
              {top.map((r) => {
                const p = PRODUCT_MAP[r.id] ?? PRODUCTS.find((x) => x.id === r.id);
                return (
                  <tr key={r.id}>
                    <td>
                      <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        {p && <ProductIcon id={p.id} size={20} />}
                        {p?.name ?? r.id}
                      </span>
                    </td>
                    <td className="r num">{fmtNum(r.qty)}</td>
                    <td className="r"><Money k={r.revenue} /></td>
                    <td className="r"><Money k={r.gross} colored /></td>
                    <td className="r num">{r.revenue > 0 ? pct(r.gross / r.revenue) : '—'}</td>
                  </tr>
                );
              })}
              {!top.length && (
                <tr>
                  <td colSpan={5}>
                    <div className="empty">За последние 7 дней продаж не было</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Упущенный спрос за 7 дней" sub="То, что магазин не смог продать">
        <p className="muted small mb">
          «Нет в наличии» — покупатели, ушедшие или недополучившие товар из-за пустых полок. «Очередь» — ушли из-за очереди на кассе.
          «Недопродано» — непроданные единицы. Это возможная выручка при хорошем снабжении и достаточном числе кассиров.
        </p>
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Магазин</th>
                <th className="r">Нет в наличии</th>
                <th className="r">Недопродано, шт.</th>
                <th className="r">Очередь</th>
              </tr>
            </thead>
            <tbody>
              {lost.map(({ st, t }) => (
                <tr key={st.id}>
                  <td>
                    <div className="cell-main">{st.name}</div>
                    <div className="cell-sub">{st.district}</div>
                  </td>
                  <td className="r num">{fmtNum(t.lostStockout)}</td>
                  <td className="r num">{fmtNum(t.lostUnits)}</td>
                  <td className="r num">{fmtNum(t.lostQueue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

