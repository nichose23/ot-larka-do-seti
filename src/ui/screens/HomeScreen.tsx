import { useMemo } from 'react';
import { FORMATS, PRODUCT_MAP, STAGE_NAMES } from '../../engine/catalog';
import { computeMetrics } from '../../engine/finance';
import { advance, capacityOf, getStore, minutesToClose, startMarketing, stockUnits } from '../../engine/game';
import { stageGoal } from '../../engine/progression';
import type { GameEvent } from '../../engine/types';
import { fmtMoney, fmtNum, fmtTime } from '../../engine/util';
import { game, newRequestId, useGame } from '../../state/gameStore';
import { Card, Kpi, Money, PageHeader, Progress } from '../components/common';
import { Icon } from '../components/Icon';
import { StoreScene } from '../components/StoreScene';
import { ui, useUi } from '../uiStore';

export function HomeScreen() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const opsLen = s.operations.length;
  const today = useMemo(() => computeMetrics(s.operations, store.id, s.day, s.day), [opsLen, store.id, s.day]);
  const c = store.counters[s.day] ?? { customers: 0, buyers: 0, lostStockout: 0, lostQueue: 0, lostUnits: 0 };
  const goal = stageGoal(s);
  const cap = capacityOf(store);
  const used = stockUnits(store);
  const f = FORMATS[store.format];
  const marketingCost = f.marketingCost;

  const shelves = store.assortment
    .map((pid) => ({ p: PRODUCT_MAP[pid]!, qty: store.inventory[pid]?.qty ?? 0 }))
    .sort((a, b) => a.qty - b.qty);
  const rulesFor = new Set(s.rules.filter((r) => r.storeId === store.id && r.enabled).map((r) => r.productId));

  const events = s.events.filter((e) => !e.storeId || e.storeId === store.id || s.stores.length === 1).slice(-40).reverse();

  const closeShift = () => {
    game.act((st) => advance(st, minutesToClose(st), { source: 'realtime' }));
    ui.toast('ok', 'Смена закрыта: начислены аренда, коммунальные услуги и зарплаты, пересчитан спрос');
  };
  const runAds = () => {
    const r = game.act((st) => startMarketing(st, store.id, newRequestId()));
    if (r.ok) ui.toast('ok', `Реклама запущена: +35% покупателей на 3 дня`);
    else ui.toast('err', r.error ?? 'Ошибка');
  };

  return (
    <div className="col gap-lg">
      <PageHeader
        icon="store"
        kicker={`${f.name} · ${store.district}`}
        title={store.name}
        actions={
          <>
            <button className="btn" onClick={() => ui.openTrade({ tab: 'sell' })}>
              <Icon name="cash" size={17} />
              Касса
            </button>
            <button className="btn primary" onClick={() => ui.openTrade({ tab: 'buy' })}>
              <Icon name="truck" size={17} />
              Заказать товар
            </button>
          </>
        }
      >
        Этап «{STAGE_NAMES[s.stage]}» · открыт с дня {store.openedDay} · время работы 8:00–22:00
      </PageHeader>

      {!s.tutorialDismissed && <Tutorial />}

      <div className="home-grid">
        <div className="col gap-lg">
          <Card className="tight">
            <StoreScene s={s} store={store} />
            <div className="grid g4 mt">
              <Kpi label="💵 Выручка сегодня" value={fmtMoney(today.revenue)} sub={`${today.salesCount} чеков · ${today.unitsSold} шт.`} accent="var(--mint)" onClick={() => ui.openJournal({ storeId: store.id, type: 'sale', fromDay: s.day, toDay: s.day })} />
              <Kpi
                label="📊 Чистая прибыль сегодня"
                value={<Money k={today.net} colored />}
                sub={`Валовая ${fmtMoney(today.gross)} − расходы ${fmtMoney(today.opex)}`}
                accent="var(--gold)"
                onClick={() => ui.go('finance')}
              />
              <Kpi label="🧍 Покупатели" value={`${c.buyers} / ${c.customers}`} sub={`купили / пришли · ушли: ${c.lostStockout + c.lostQueue}`} accent="var(--sky)" />
              <Kpi label="📦 Склад" value={`${fmtNum(used)} / ${fmtNum(cap)}`} sub={`${Math.round((used / cap) * 100)}% заполнено · ${store.assortment.length}/${f.assortmentLimit} товаров`} accent="var(--violet)" />
            </div>
          </Card>

          <Card
            title="🗄️ Полки и остатки"
            sub="Отсортировано от самых пустых. Жёлтый — заканчивается, красный — нет в наличии"
            actions={
              <button className="btn sm" onClick={() => ui.go('products')}>
                Все товары →
              </button>
            }
          >
            {shelves.length === 0 ? (
              <div className="empty">Ассортимент пуст — закажите товары у поставщика</div>
            ) : (
              <div className="shelf-grid">
                {shelves.map(({ p, qty }) => {
                  const cls = qty === 0 ? 'out' : qty < 12 ? 'low' : '';
                  const target = Math.max(20, Math.floor((cap * 0.85) / Math.max(1, store.assortment.length)));
                  return (
                    <div key={p.id} className={`shelf ${cls}`} title={p.name}>
                      <div className="row between">
                        <span style={{ fontSize: 20 }}>{p.emoji}</span>
                        <span className="small num bold">{qty} шт.</span>
                      </div>
                      <div className="name">{p.name}</div>
                      <div className="bar">
                        <div style={{ width: `${Math.min(100, (qty / target) * 100)}%` }} />
                      </div>
                      <div className="row between tiny">
                        <span className="dim">{rulesFor.has(p.id) ? '🤖 авто' : fmtMoney(s.prices[p.id] ?? p.baseRetail)}</span>
                        {qty < 12 && (
                          <button className="btn xs" onClick={() => ui.openTrade({ tab: 'buy', productId: p.id })}>
                            + заказать
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <div className="col gap-lg">
          {goal ? (
            <Card title={`🎯 Цель: ${goal.title}`} sub={`Стоимость: ${fmtMoney(goal.cost)}`}>
              <div className="col">
                {goal.requirements.map((r) => (
                  <div key={r.id} className="col" style={{ gap: 4 }}>
                    <div className="row between small">
                      <span>
                        {r.done ? '✅' : '⬜'} {r.label}
                      </span>
                      <span className="num muted">
                        {r.kind === 'money' ? `${fmtMoney(r.current)} / ${fmtMoney(r.target)}` : `${fmtNum(r.current)} / ${fmtNum(r.target)}`}
                      </span>
                    </div>
                    <Progress value={r.current} max={r.target} />
                  </div>
                ))}
                <button className={`btn ${goal.ready ? 'green' : ''} block mt`} onClick={() => ui.go('growth')}>
                  {goal.ready ? `🚀 ${goal.action}!` : 'Подробнее о развитии →'}
                </button>
              </div>
            </Card>
          ) : (
            <Card title="🏆 Торговая сеть">
              <p className="muted">
                У вас {s.stores.length} магазин(а). Открывайте новые точки в разделе «Развитие» и сравнивайте их эффективность в «Аналитике».
              </p>
              <button className="btn block mt" onClick={() => ui.go('growth')}>
                Открыть новую точку →
              </button>
            </Card>
          )}

          <Card title="⚡ Быстрые действия">
            <div className="grid g2" style={{ gap: 8 }}>
              <button className="btn" onClick={() => ui.go('finance')}>
                💸 Забрать деньги
              </button>
              <button className="btn" onClick={runAds} disabled={store.cash < marketingCost} title={`Реклама на 3 дня: +35% к потоку покупателей`}>
                📣 Реклама {fmtMoney(marketingCost)}
              </button>
              <button className="btn" onClick={() => ui.go('automation')}>
                🤖 Автозаказ
              </button>
              <button className="btn" onClick={closeShift} title={`Промотать время до 22:00 (осталось ${minutesToClose(s)} мин)`}>
                ⏭ Закрыть смену
              </button>
            </div>
          </Card>

          <Card title="📰 События" sub={`Сейчас ${fmtTime(s.minute)}, день ${s.day}`}>
            <div className="feed">
              {events.length === 0 && <div className="empty">Пока тихо…</div>}
              {events.map((e) => (
                <FeedItem key={e.id} e={e} today={s.day} />
              ))}
            </div>
          </Card>
        </div>
      </div>

      {s.stores.length > 1 && <NetworkStrip />}
    </div>
  );
}

function FeedItem({ e, today }: { e: GameEvent; today: number }) {
  return (
    <div className={`feed-item ${e.kind}`}>
      <span className="t">{e.day === today ? fmtTime(e.minute) : `Д${e.day}`}</span>
      <span className="grow">{e.text}</span>
      {e.amount !== undefined && e.kind !== 'day' && <Money k={e.amount} sign colored className="small" />}
    </div>
  );
}

function NetworkStrip() {
  const s = useGame();
  const { storeId } = useUi();
  const opsLen = s.operations.length;
  const rows = useMemo(() => s.stores.map((st) => ({ st, m: computeMetrics(s.operations, st.id, s.day, s.day) })), [opsLen, s.stores.length, s.day]);
  return (
    <Card title="🏬 Торговая сеть сегодня" sub="Нажмите на магазин, чтобы переключиться">
      <div className="grid g3">
        {rows.map(({ st, m }) => (
          <button key={st.id} className={`loc ${st.id === storeId ? 'on' : ''}`} onClick={() => ui.setStore(st.id)}>
            <div className="row between">
              <b>
                {FORMATS[st.format].emoji} {st.name}
              </b>
              <span className="badge">{Math.round(st.satisfaction)} 😊</span>
            </div>
            <div className="small muted">{st.district}</div>
            <div className="row between mt small">
              <span>
                Касса <b className="num">{fmtMoney(st.cash)}</b>
              </span>
              <span>
                Выручка <b className="num pos">{fmtMoney(m.revenue)}</b>
              </span>
            </div>
          </button>
        ))}
      </div>
    </Card>
  );
}

function Tutorial() {
  return (
    <Card
      className="tutorial"
      title="👋 Как играть"
      actions={
        <button className="btn sm" onClick={() => game.act((st) => (st.tutorialDismissed = true))}>
          Понятно, скрыть
        </button>
      }
    >
      <div className="steps">
        <div className="step">
          <b>1</b> Время идёт само: покупатели приходят с 8:00 до 22:00 и покупают то, что есть на полках. Скорость — вверху.
        </div>
        <div className="step">
          <b>2</b> Следите за остатками и заказывайте товары в «Закупках». Пустая полка = ушедший покупатель.
        </div>
        <div className="step">
          <b>3</b> Настройте автозаказ, чтобы популярные товары не заканчивались, и цены в «Товарах».
        </div>
        <div className="step">
          <b>4</b> Вечером списываются аренда и прочие расходы. Прибыль копится в кассе — её можно забрать себе.
        </div>
        <div className="step">
          <b>5</b> Выполните условия в «Развитии»: ларёк → магазин → торговая сеть.
        </div>
      </div>
    </Card>
  );
}
