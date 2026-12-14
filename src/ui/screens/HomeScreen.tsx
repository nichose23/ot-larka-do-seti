import { useMemo, useState } from 'react';
import { FORMATS, MARKETING_BOOST, MARKETING_DAYS, PRODUCT_MAP, STAGE_NAMES } from '../../engine/catalog';
import { computeMetrics } from '../../engine/finance';
import { advance, capacityOf, getStore, minutesToClose, startMarketing, stockUnits } from '../../engine/game';
import type { GameEvent } from '../../engine/types';
import { fmtMoney, fmtNum, fmtTime } from '../../engine/util';
import { game, newRequestId, useGame } from '../../state/gameStore';
import { Card, Kpi, Money, PageHeader } from '../components/common';
import { Icon, type IconName } from '../components/Icon';
import { ProductIcon } from '../components/ProductIcon';
import { ui, useUi } from '../uiStore';
import './HomeScreen.css';

/** Остаток, ниже которого полка считается «почти пустой» */
const LOW_QTY = 12;
/** Сколько полок показывать до «Показать все» */
const SHELVES_PREVIEW = 10;

const EVENT_ICON: Record<GameEvent['kind'], IconName> = {
  sale: 'cash',
  stockout: 'alert',
  queue: 'users',
  delivery: 'truck',
  automation: 'bot',
  automation_fail: 'alert',
  buyer: 'cart',
  buyer_fail: 'alert',
  expense: 'receipt',
  day: 'calendar',
  stage: 'rocket',
  store: 'store',
  info: 'info',
  warning: 'alert',
  demand: 'trendUp',
};

function fmtLeft(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} ч ${m} мин` : `${m} мин`;
}

export function HomeScreen() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const opsLen = s.operations.length;
  const today = useMemo(() => computeMetrics(s.operations, store.id, s.day, s.day), [opsLen, store.id, s.day]);
  const c = store.counters[s.day] ?? { customers: 0, buyers: 0, lostStockout: 0, lostQueue: 0, lostUnits: 0 };
  const cap = capacityOf(store);
  const used = stockUnits(store);
  const f = FORMATS[store.format];
  const marketingCost = f.marketingCost;
  const marketingActive = store.marketingUntilDay >= s.day;
  const adsShort = marketingCost - store.cash;
  const leftMin = minutesToClose(s);
  const [allShelves, setAllShelves] = useState(false);

  const shelves = store.assortment
    .filter((pid) => PRODUCT_MAP[pid])
    .map((pid) => ({ p: PRODUCT_MAP[pid]!, qty: store.inventory[pid]?.qty ?? 0 }))
    .sort((a, b) => a.qty - b.qty);
  const rulesFor = new Set(s.rules.filter((r) => r.storeId === store.id && r.enabled).map((r) => r.productId));
  const outCount = shelves.filter((x) => x.qty === 0).length;
  const lowCount = shelves.filter((x) => x.qty > 0 && x.qty < LOW_QTY).length;
  const shownShelves = allShelves ? shelves : shelves.slice(0, SHELVES_PREVIEW);
  const target = Math.max(20, Math.floor((cap * 0.85) / Math.max(1, store.assortment.length)));

  const events = s.events.filter((e) => !e.storeId || e.storeId === store.id || s.stores.length === 1).slice(-40).reverse();

  const closeShift = () => {
    game.act((st) => advance(st, minutesToClose(st), { source: 'realtime' }));
    ui.toast('ok', 'Смена закрыта: начислены аренда, коммунальные услуги и зарплаты, пересчитан спрос');
  };
  const runAds = () => {
    const r = game.act((st) => startMarketing(st, store.id, newRequestId()));
    if (r.ok) ui.toast('ok', `Реклама запущена: +${Math.round(MARKETING_BOOST * 100)}% покупателей на ${MARKETING_DAYS} дня`);
    else ui.toast('err', r.error ?? 'Не удалось запустить рекламу');
  };

  return (
    <div className="col gap-lg">
      <PageHeader
        icon="store"
        kicker={`${f.name} · ${store.district}`}
        title={store.name}
        actions={
          <button className="btn sm ghost" onClick={() => ui.go('growth')}>
            <Icon name="rocket" size={16} />
            Развитие
          </button>
        }
      >
        {f.name} · {store.district}. Этап «{STAGE_NAMES[s.stage]}», открыт с дня {store.openedDay}, работает 8:00–22:00.
      </PageHeader>

      <div className="grid g4">
        <Kpi
          label="Выручка сегодня"
          value={fmtMoney(today.revenue)}
          sub={`${today.salesCount} чеков · ${today.unitsSold} шт.`}
          accent="var(--pos)"
          onClick={() => ui.openJournal({ storeId: store.id, type: 'sale', fromDay: s.day, toDay: s.day })}
          title="Открыть продажи за сегодня в журнале"
        />
        <Kpi
          label="Чистая прибыль сегодня"
          value={<Money k={today.net} colored />}
          sub={`Валовая ${fmtMoney(today.gross)} − расходы ${fmtMoney(today.opex)}`}
          accent="var(--accent)"
          onClick={() => ui.go('finance')}
          title="Открыть финансы"
        />
        <Kpi label="Покупатели" value={`${c.buyers} / ${c.customers}`} sub={`купили / пришли · ушли: ${c.lostStockout + c.lostQueue}`} accent="var(--info)" />
        <Kpi
          label="Склад"
          value={`${fmtNum(used)} / ${fmtNum(cap)}`}
          sub={`${cap > 0 ? Math.round((used / cap) * 100) : 0}% заполнено · ${store.assortment.length}/${f.assortmentLimit} товаров`}
          accent="var(--warn)"
          onClick={() => ui.go('products')}
          title="Открыть склад"
        />
      </div>

      <Card title="Быстрые действия">
        <div className="grid g2 home-actions">
          <button className="btn" onClick={() => ui.openTrade({ tab: 'sell' })}>
            <Icon name="cash" size={17} />
            Касса
          </button>
          <button className="btn primary" onClick={() => ui.openTrade({ tab: 'buy' })}>
            <Icon name="truck" size={17} />
            Заказать товар
          </button>
          <button className="btn" onClick={() => ui.go('finance')}>
            <Icon name="wallet" size={17} />
            Забрать деньги
          </button>
          <button
            className="btn"
            onClick={runAds}
            disabled={adsShort > 0}
            title={adsShort > 0 ? `Не хватает ${fmtMoney(adsShort)} в кассе магазина` : `Реклама на ${MARKETING_DAYS} дня: +${Math.round(MARKETING_BOOST * 100)}% к потоку покупателей`}
          >
            <Icon name="megaphone" size={17} />
            Реклама за {fmtMoney(marketingCost)}
          </button>
          <button className="btn" onClick={() => ui.go('automation')}>
            <Icon name="bot" size={17} />
            Автозаказ
          </button>
          <button className="btn" onClick={() => ui.go('staff')}>
            <Icon name="users" size={17} />
            Персонал
          </button>
          <button className="btn home-close" onClick={closeShift} title="Промотать время до 22:00 и подвести итоги дня">
            <Icon name="skip" size={17} />
            Закрыть смену
            <span className="home-close-left">до 22:00 — {fmtLeft(leftMin)}</span>
          </button>
        </div>
        <div className="col home-actions-notes">
          {marketingActive && (
            <span className="small row">
              <Icon name="megaphone" size={14} className="pos" />
              Реклама действует до конца дня {store.marketingUntilDay}. Повторный запуск продлит её на {MARKETING_DAYS} дня.
            </span>
          )}
          {adsShort > 0 && <span className="small neg">На рекламу не хватает {fmtMoney(adsShort)} в кассе магазина.</span>}
        </div>
      </Card>

      <Card
        title="Полки и остатки"
        sub={
          shelves.length === 0
            ? 'Ассортимент пуст'
            : outCount + lowCount === 0
              ? 'Все товары в наличии'
              : `Нет в наличии: ${outCount} · заканчивается: ${lowCount}`
        }
        actions={
          <button className="btn sm" onClick={() => ui.go('products')}>
            Склад
            <Icon name="chevronRight" size={15} />
          </button>
        }
      >
        {shelves.length === 0 ? (
          <div className="empty">Ассортимент пуст — закажите товары у поставщика</div>
        ) : (
          <div className="col home-shelves">
            {shownShelves.map(({ p, qty }) => {
              const cls = qty === 0 ? 'out' : qty < LOW_QTY ? 'low' : '';
              const auto = rulesFor.has(p.id);
              return (
                <div key={p.id} className={`home-shelf ${cls}`}>
                  <ProductIcon id={p.id} size={28} />
                  <div className="grow home-shelf-main">
                    <div className="row between">
                      <span className="home-shelf-name" title={p.name}>
                        {p.name}
                      </span>
                      <span className="small num bold">{qty} шт.</span>
                    </div>
                    <div className="home-shelf-bar">
                      <div style={{ width: `${Math.min(100, (qty / target) * 100)}%` }} />
                    </div>
                    <div className="row wrap tiny">
                      {qty === 0 && <span className="badge expense">нет</span>}
                      {qty > 0 && qty < LOW_QTY && <span className="badge withdrawal">мало</span>}
                      {auto && (
                        <span className="badge purchase" title="Включено правило автозаказа">
                          авто
                        </span>
                      )}
                      <span className="dim num">{fmtMoney(s.prices[p.id] ?? p.baseRetail)}</span>
                    </div>
                  </div>
                  <button className={`btn xs ${qty < LOW_QTY ? 'primary' : ''}`} onClick={() => ui.openTrade({ tab: 'buy', productId: p.id })}>
                    Заказать
                  </button>
                </div>
              );
            })}
            {shelves.length > SHELVES_PREVIEW && (
              <button className="btn sm ghost" onClick={() => setAllShelves(!allShelves)}>
                {allShelves ? 'Свернуть' : `Показать все (${shelves.length})`}
              </button>
            )}
          </div>
        )}
      </Card>

      <Card title="События магазина" sub={`Сейчас ${fmtTime(s.minute)}, день ${s.day}`}>
        <div className="feed">
          {events.length === 0 && <div className="empty">Пока тихо</div>}
          {events.map((e) => (
            <FeedItem key={e.id} e={e} today={s.day} />
          ))}
        </div>
      </Card>

      {s.stores.length > 1 && <NetworkStrip />}
    </div>
  );
}

function FeedItem({ e, today }: { e: GameEvent; today: number }) {
  return (
    <div className={`feed-item ${e.kind}`}>
      <span className="t">{e.day === today ? fmtTime(e.minute) : `Д${e.day}`}</span>
      <Icon name={EVENT_ICON[e.kind] ?? 'info'} size={14} className="home-feed-ico" />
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
    <Card title="Торговая сеть сегодня" sub="Нажмите на магазин, чтобы переключиться">
      <div className="loc-grid">
        {rows.map(({ st, m }) => (
          <button key={st.id} className={`loc ${st.id === storeId ? 'on' : ''}`} onClick={() => ui.setStore(st.id)} aria-pressed={st.id === storeId}>
            <div className="row between">
              <b className="home-loc-name">{st.name}</b>
              <span className="badge" title="Удовлетворённость покупателей">
                {Math.round(st.satisfaction)}%
              </span>
            </div>
            <div className="small muted">
              {FORMATS[st.format].name} · {st.district}
            </div>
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
