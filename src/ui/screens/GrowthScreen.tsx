import { useMemo, useRef, useState } from 'react';
import { FORMATS, LOCATIONS, LOCATION_MAP, MARKETING_BOOST, MARKETING_DAYS, MAX_STORES, STAFF, STAGE_NAMES, UPGRADE_SHOP_COST } from '../../engine/catalog';
import { computeMetrics } from '../../engine/finance';
import { capacityOf, dailyFixedCosts, fireStaff, getStore, hireStaff, openStore, serviceCapacity, startMarketing, stockUnits, upgradeToShop } from '../../engine/game';
import { openStoreCost, stageGoal, type Requirement } from '../../engine/progression';
import type { StaffRole, StageId } from '../../engine/types';
import { fmtDate, fmtMoney, fmtNum } from '../../engine/util';
import { game, newRequestId, useGame } from '../../state/gameStore';
import { Card, Modal, Money, Progress, moneyInputToKopecks, PageHeader } from '../components/common';
import { ui, useUi } from '../uiStore';

const STAGE_INFO: Record<StageId, { emoji: string; text: string }> = {
  1: { emoji: '🛖', text: 'Маленький ларёк у остановки: 12 товаров на витрине, склад на 450 единиц, вы сами стоите за кассой.' },
  2: { emoji: '🏪', text: 'Магазин у дома: новые категории, склад на 1600 единиц, сотрудники и поставщик-фермер.' },
  3: { emoji: '🏬', text: 'Торговая сеть: до 6 магазинов в разных районах, переводы денег между точками и сравнение эффективности.' },
};

function reqValue(r: Requirement): string {
  return r.kind === 'money' ? fmtMoney(r.current) : fmtNum(r.current);
}
function reqTarget(r: Requirement): string {
  return r.kind === 'money' ? fmtMoney(r.target) : fmtNum(r.target);
}

export function GrowthScreen() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const goal = stageGoal(s);
  const [confirmUpgrade, setConfirmUpgrade] = useState(false);
  const [openModal, setOpenModal] = useState(false);
  const busy = useRef(false);

  const doUpgrade = () => {
    if (busy.current) return;
    busy.current = true;
    const r = game.act((st) => upgradeToShop(st, newRequestId()));
    busy.current = false;
    setConfirmUpgrade(false);
    if (r.ok) ui.toast('ok', `🎉 Ларёк превратился в магазин! Списано ${fmtMoney(UPGRADE_SHOP_COST)} (капвложения).`);
    else ui.toast('err', r.error ?? 'Ошибка');
  };

  const nonCashReady = goal ? goal.requirements.filter((r) => r.id !== 'cash').every((r) => r.done) : true;

  return (
    <div className="col gap-lg">
      <PageHeader
        icon="rocket"
        kicker="Управление"
        title="Развитие бизнеса"
      >
        Путь от ларька до торговой сети. Каждый этап открывает новые товары, поставщиков и инструменты управления. Расширение — это капитальные вложения: они уменьшают деньги магазина, но не входят в операционные расходы.
      </PageHeader>

      <div className="stages">
        {([1, 2, 3] as StageId[]).map((id) => {
          const reached = s.stageHistory.find((h) => h.stage === id);
          const cls = s.stage === id ? 'current' : s.stage > id ? 'done' : '';
          return (
            <div key={id} className={`stage-card ${cls}`}>
              <div className="row between">
                <span className="big">{STAGE_INFO[id].emoji}</span>
                <span className={`badge ${s.stage > id ? 'ok' : s.stage === id ? 'withdrawal' : ''}`}>{s.stage > id ? '✓ пройден' : s.stage === id ? '● текущий' : '🔒 впереди'}</span>
              </div>
              <h3 className="mt">
                Этап {id}. {STAGE_NAMES[id]}
              </h3>
              <p className="small muted mt">{STAGE_INFO[id].text}</p>
              {reached && <p className="tiny dim mt">Достигнут в день {reached.day} ({fmtDate(reached.day)})</p>}
            </div>
          );
        })}
      </div>

      {goal ? (
        <Card title={`🎯 Следующая цель: ${goal.title}`} sub={`Этап «${STAGE_NAMES[goal.toStage]}». Стоимость: ${fmtMoney(goal.cost)}`}>
          <div className="grid g2">
            <div className="col">
              {goal.requirements.map((r) => (
                <div key={r.id} className="req">
                  <div className="row between">
                    <b>
                      {r.done ? '✅' : '⏳'} {r.label}
                    </b>
                    <span className="num small">
                      <span className={r.done ? 'pos' : ''}>{reqValue(r)}</span> / {reqTarget(r)}
                    </span>
                  </div>
                  <Progress value={r.current} max={r.target} />
                  <span className="tiny dim">{r.hint}</span>
                </div>
              ))}
            </div>
            <div className="col">
              <div className="req">
                <b>🔓 Что откроется</b>
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {goal.unlocks.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
              <div className="req">
                <b>📈 Что это даст</b>
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {goal.benefits.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
              {goal.toStage === 2 ? (
                <button className="btn primary" disabled={!goal.ready} onClick={() => setConfirmUpgrade(true)}>
                  🏪 {goal.action} за {fmtMoney(goal.cost)}
                </button>
              ) : (
                <button className="btn primary" disabled={!nonCashReady} onClick={() => setOpenModal(true)}>
                  🏬 {goal.action}…
                </button>
              )}
              {!goal.ready && <span className="small muted">Кнопка станет активной, когда все условия будут выполнены.</span>}
            </div>
          </div>
        </Card>
      ) : (
        <Card title="🏬 Ваша торговая сеть" sub={`Магазинов: ${s.stores.length} из ${MAX_STORES}. Стоимость следующей точки растёт на 25% с каждой новой.`}>
          <div className="row wrap between">
            <div className="col">
              <span>
                Открытие следующей точки: <b>{fmtMoney(openStoreCost(s))}</b> + стартовый капитал (переводится из выбранного магазина).
              </span>
              <span className="small muted">Свободных локаций: {LOCATIONS.filter((l) => !s.stores.some((st) => st.locationId === l.id)).length}</span>
            </div>
            <button className="btn primary" disabled={s.stores.length >= MAX_STORES} onClick={() => setOpenModal(true)}>
              ➕ Открыть новую точку
            </button>
          </div>
        </Card>
      )}

      <div className="grid g2">
        <StaffCard />
        <MarketingCard />
      </div>

      <StoresTable />

      {confirmUpgrade && (
        <Modal title="🏪 Переезд в магазин у дома" onClose={() => setConfirmUpgrade(false)}>
          <div className="col">
            <p>
              Из кассы «{s.stores[0]!.name}» будет списано <b>{fmtMoney(UPGRADE_SHOP_COST)}</b> на ремонт, холодильники, стеллажи и кассу. Операция попадёт в журнал как «Капвложения».
            </p>
            <dl className="kv">
              <dt>В кассе сейчас</dt>
              <dd className="num">{fmtMoney(s.stores[0]!.cash)}</dd>
              <dt>Останется</dt>
              <dd className="num">
                <Money k={s.stores[0]!.cash - UPGRADE_SHOP_COST} colored />
              </dd>
              <dt>Аренда и коммуналка</dt>
              <dd className="num">
                {fmtMoney(FORMATS.kiosk.rent + FORMATS.kiosk.utilities)} → {fmtMoney(FORMATS.shop.rent + FORMATS.shop.utilities)} в день
              </dd>
              <dt>Склад</dt>
              <dd className="num">
                {FORMATS.kiosk.capacity} → {FORMATS.shop.capacity} ед.
              </dd>
            </dl>
            <div className="row mt">
              <button className="btn primary" onClick={doUpgrade}>
                Подтвердить переезд
              </button>
              <button className="btn" onClick={() => setConfirmUpgrade(false)}>
                Отмена
              </button>
            </div>
          </div>
        </Modal>
      )}
      {openModal && <OpenStoreModal onClose={() => setOpenModal(false)} defaultSource={store.id} />}
    </div>
  );
}

function OpenStoreModal({ onClose, defaultSource }: { onClose: () => void; defaultSource: string }) {
  const s = useGame();
  const free = LOCATIONS.filter((l) => !s.stores.some((st) => st.locationId === l.id));
  const [loc, setLoc] = useState(free[0]?.id ?? '');
  const [name, setName] = useState(`Копеечка — ${free[0]?.name.replace(/[«»]/g, '') ?? ''}`);
  const [nameTouched, setNameTouched] = useState(false);
  const [source, setSource] = useState(defaultSource);
  const [capital, setCapital] = useState('20000');
  const busy = useRef(false);
  const cost = openStoreCost(s);
  const cap = moneyInputToKopecks(capital || '0');
  const src = getStore(s, source) ?? s.stores[0]!;
  const need = cost + (Number.isFinite(cap) ? cap : 0);
  const shortfall = Math.max(0, need - Math.max(0, src.cash));
  const l = LOCATION_MAP[loc];
  const fixed = l ? Math.round((FORMATS.chain.rent * l.rent) / 100) * 100 + FORMATS.chain.utilities : 0;

  const pick = (id: string) => {
    setLoc(id);
    if (!nameTouched) setName(`Копеечка — ${LOCATION_MAP[id]!.name.replace(/[«»]/g, '')}`);
  };

  const submit = () => {
    if (busy.current) return;
    busy.current = true;
    const r = game.act((st) => openStore(st, { locationId: loc, name, sourceStoreId: source, startCapital: Number.isFinite(cap) ? cap : -1, requestId: newRequestId() }));
    busy.current = false;
    if (r.ok) {
      ui.toast('ok', `🎉 Открыт магазин «${name.trim()}». Ассортимент скопирован из «${src.name}» — полки пустые, закажите первую поставку.`);
      ui.setStore(r.data!.storeId);
      onClose();
    } else ui.toast('err', r.error ?? 'Ошибка');
  };

  return (
    <Modal title="🏬 Открытие новой точки" onClose={onClose} wide>
      <div className="col gap-lg">
        <div>
          <h3 className="mb">1. Локация</h3>
          <div className="loc-grid">
            {LOCATIONS.map((x) => {
              const taken = s.stores.find((st) => st.locationId === x.id);
              return (
                <button key={x.id} className={`loc ${loc === x.id ? 'on' : ''}`} disabled={!!taken} onClick={() => pick(x.id)}>
                  <div className="row between">
                    <b>
                      {x.emoji} {x.name}
                    </b>
                  </div>
                  <div className="tiny dim">{x.district}</div>
                  <div className="small muted mt">{x.description}</div>
                  <div className="small mt">
                    Поток ×{x.traffic.toFixed(2).replace('.', ',')} · аренда ×{x.rent.toFixed(2).replace('.', ',')}
                  </div>
                  {taken && <div className="tiny gold">Уже есть: {taken.name}</div>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid g3">
          <div className="field">
            <label>2. Название магазина</label>
            <input
              className="input"
              value={name}
              maxLength={40}
              onChange={(e) => {
                setName(e.target.value);
                setNameTouched(true);
              }}
            />
          </div>
          <div className="field">
            <label>3. Откуда взять деньги</label>
            <select className="select" value={source} onChange={(e) => setSource(e.target.value)}>
              {s.stores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} — {fmtMoney(st.cash)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>4. Стартовый капитал новой точки, ₽</label>
            <input className="input num" inputMode="decimal" value={capital} onChange={(e) => setCapital(e.target.value.replace(/[^\d.,]/g, ''))} />
          </div>
        </div>
        <dl className="kv">
          <dt>Открытие (капвложения)</dt>
          <dd className="num">{fmtMoney(cost)}</dd>
          <dt>Стартовый капитал (перевод)</dt>
          <dd className="num">{Number.isFinite(cap) ? fmtMoney(cap) : '—'}</dd>
          <dt className="bold">Всего спишется из «{src.name}»</dt>
          <dd className="num bold">{fmtMoney(need)}</dd>
          <dt>В кассе «{src.name}»</dt>
          <dd className="num">{fmtMoney(src.cash)}</dd>
          <dt>Постоянные расходы новой точки</dt>
          <dd className="num">≈ {fmtMoney(fixed)} в день (аренда + коммунальные)</dd>
        </dl>
        {shortfall > 0 && (
          <div className="alert err">
            <b>Не хватает {fmtMoney(shortfall)}.</b> Уменьшите стартовый капитал, выберите другой магазин-источник или вложите личные деньги на экране «Финансы».
          </div>
        )}
        <div className="alert info small">
          Новая точка получит ассортимент (список товаров витрины) магазина-источника, но полки будут пустыми до первой поставки. Открытие записывается в журнал как «Капвложения» магазина-источника. Стартовый капитал — это пара операций «Перевод в другую точку» / «Перевод из другой точки»: деньги сети не меняются, меняется только их распределение.
        </div>
        <div className="row">
          <button className="btn primary" disabled={!loc || shortfall > 0 || !name.trim()} onClick={submit}>
            ✅ Открыть магазин
          </button>
          <button className="btn" onClick={onClose}>
            Отмена
          </button>
        </div>
      </div>
    </Modal>
  );
}

function StaffCard() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const limit = FORMATS[store.format].staffLimit;
  const fixed = dailyFixedCosts(store);
  const act = (role: StaffRole, hire: boolean) => {
    const r = game.act((st) => (hire ? hireStaff(st, store.id, role) : fireStaff(st, store.id, role)));
    if (r.ok) ui.toast('ok', hire ? `Нанят: ${STAFF[role].name}. Зарплата ${fmtMoney(STAFF[role].salary)} в день, списывается при закрытии дня.` : `${STAFF[role].name}: сотрудник уволен`);
    else ui.toast('err', r.error ?? 'Ошибка');
  };
  return (
    <Card title={`👥 Персонал — ${store.name}`} sub={limit ? `До ${limit} сотрудников каждой роли. Зарплата — операционный расход «Зарплаты», списывается при закрытии дня.` : 'В ларьке нет места для сотрудников: вы работаете сами.'}>
      <div className="col">
        {(Object.keys(STAFF) as StaffRole[]).map((role) => {
          const d = STAFF[role];
          const n = store.staff[role];
          return (
            <div key={role} className="req">
              <div className="row between wrap">
                <b>
                  {d.emoji} {d.name} <span className="muted">× {n}</span>
                </b>
                <div className="row">
                  <button className="btn xs" disabled={n <= 0} onClick={() => act(role, false)}>
                    − Уволить
                  </button>
                  <button className="btn xs green" disabled={limit === 0 || n >= limit} onClick={() => act(role, true)}>
                    + Нанять
                  </button>
                </div>
              </div>
              <span className="small muted">
                {d.effect} · {fmtMoney(d.salary)} в день
              </span>
            </div>
          );
        })}
        <dl className="kv mt">
          <dt>Пропускная способность кассы</dt>
          <dd className="num">{serviceCapacity(store)} покупателей в час</dd>
          <dt>Вместимость склада</dt>
          <dd className="num">{fmtNum(capacityOf(store))} ед.</dd>
          <dt>Фонд оплаты труда</dt>
          <dd className="num">{fmtMoney(fixed.salary)} в день</dd>
        </dl>
      </div>
    </Card>
  );
}

function MarketingCard() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const cost = FORMATS[store.format].marketingCost;
  const active = store.marketingUntilDay >= s.day;
  const busy = useRef(false);
  const fixed = dailyFixedCosts(store);
  const run = () => {
    if (busy.current) return;
    busy.current = true;
    const r = game.act((st) => startMarketing(st, store.id, newRequestId()));
    busy.current = false;
    if (r.ok) ui.toast('ok', `📣 Реклама запущена: −${fmtMoney(cost)}, поток покупателей +${Math.round(MARKETING_BOOST * 100)}%`);
    else ui.toast('err', r.error ?? 'Ошибка');
  };
  return (
    <Card title={`📣 Реклама и постоянные расходы — ${store.name}`} sub="Реклама — операционный расход «Реклама». Аренда и коммунальные услуги списываются автоматически в 22:00.">
      <div className="col">
        <div className="req">
          <div className="row between wrap">
            <b>Рекламная кампания на {MARKETING_DAYS} дня</b>
            <span className={`badge ${active ? 'ok' : ''}`}>{active ? `активна до конца дня ${store.marketingUntilDay}` : 'не активна'}</span>
          </div>
          <span className="small muted">
            +{Math.round(MARKETING_BOOST * 100)}% к потоку покупателей. Стоимость {fmtMoney(cost)}. Повторный запуск продлевает кампанию.
          </span>
          <button className="btn primary sm" style={{ alignSelf: 'flex-start' }} onClick={run} disabled={store.cash < cost}>
            📣 Запустить за {fmtMoney(cost)}
          </button>
          {store.cash < cost && <span className="small neg">Не хватает {fmtMoney(cost - Math.max(0, store.cash))} в кассе магазина</span>}
        </div>
        <dl className="kv">
          <dt>Аренда</dt>
          <dd className="num">{fmtMoney(fixed.rent)} в день</dd>
          <dt>Коммунальные услуги</dt>
          <dd className="num">{fmtMoney(fixed.utilities)} в день</dd>
          <dt>Зарплаты</dt>
          <dd className="num">{fmtMoney(fixed.salary)} в день</dd>
          <dt className="bold">Итого постоянных</dt>
          <dd className="num bold">{fmtMoney(fixed.rent + fixed.utilities + fixed.salary)} в день</dd>
        </dl>
        <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => ui.openJournal({ storeId: store.id, type: 'expense' })}>
          📜 Все расходы магазина в журнале
        </button>
      </div>
    </Card>
  );
}

function StoresTable() {
  const s = useGame();
  const { storeId } = useUi();
  const from = Math.max(1, s.day - 6);
  const bucket = Math.floor(s.operations.length / 50);
  const metrics = useMemo(() => new Map(s.stores.map((st) => [st.id, computeMetrics(s.operations, st.id, from, s.day)])), [s.day, bucket, s.stores.length]);
  return (
    <Card title="🗺️ Магазины" sub="Нажмите на строку, чтобы сделать магазин текущим для всех экранов. Показатели — за последние 7 дней.">
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>Магазин</th>
              <th>Формат</th>
              <th className="r">Деньги</th>
              <th className="r">Склад</th>
              <th className="r">Персонал</th>
              <th className="r">Удовл.</th>
              <th className="r">Выручка 7 дн.</th>
              <th className="r">Чистая прибыль 7 дн.</th>
              <th className="r">Постоянные/день</th>
            </tr>
          </thead>
          <tbody>
            {s.stores.map((st) => {
              const m = metrics.get(st.id);
              const f = dailyFixedCosts(st);
              const staff = st.staff.cashier + st.staff.consultant + st.staff.stockkeeper;
              return (
                <tr
                  key={st.id}
                  className="clickable"
                  style={st.id === storeId ? { boxShadow: 'inset 3px 0 0 var(--gold)' } : undefined}
                  onClick={() => {
                    ui.setStore(st.id);
                    ui.toast('info', `Текущий магазин: ${st.name}`);
                  }}
                >
                  <td>
                    <div className="cell-main">{st.name}</div>
                    <div className="cell-sub">
                      {st.district} · с дня {st.openedDay}
                    </div>
                  </td>
                  <td>
                    {FORMATS[st.format].emoji} {FORMATS[st.format].name}
                  </td>
                  <td className="r">
                    <Money k={st.cash} colored={st.cash < 0} />
                  </td>
                  <td className="r num">
                    {fmtNum(stockUnits(st))} / {fmtNum(capacityOf(st))}
                  </td>
                  <td className="r num">{staff}</td>
                  <td className={`r num ${st.satisfaction < 50 ? 'neg' : st.satisfaction > 75 ? 'pos' : ''}`}>{Math.round(st.satisfaction)}%</td>
                  <td className="r num">{m ? fmtMoney(m.revenue) : '—'}</td>
                  <td className="r">{m ? <Money k={m.net} colored /> : '—'}</td>
                  <td className="r num">{fmtMoney(f.rent + f.utilities + f.salary)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
