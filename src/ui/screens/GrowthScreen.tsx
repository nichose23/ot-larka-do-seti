import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { FORMATS, LOCATIONS, LOCATION_MAP, MARKETING_BOOST, MARKETING_DAYS, MAX_STORES, STAFF, STAGE_NAMES, UPGRADE_SHOP_COST } from '../../engine/catalog';
import { computeMetrics } from '../../engine/finance';
import { capacityOf, dailyFixedCosts, getStore, openStore, serviceCapacity, startMarketing, stockUnits, upgradeToShop } from '../../engine/game';
import { openStoreCost, stageGoal, type Requirement } from '../../engine/progression';
import type { StaffRole, StageId } from '../../engine/types';
import { fmtDate, fmtMoney, fmtNum } from '../../engine/util';
import { game, newRequestId, useGame } from '../../state/gameStore';
import { Card, Modal, Money, Progress, moneyInputToKopecks, PageHeader } from '../components/common';
import { ui, useUi } from '../uiStore';
import { Icon, type IconName } from '../components/Icon';
import { FORMAT_ICON, LOCATION_ICON, STAFF_ICON } from '../components/entityIcons';

const STAGE_INFO: Record<StageId, { icon: IconName; text: string }> = {
  1: { icon: 'store', text: '12 товаров на витрине, склад на 450 ед. За кассой вы сами.' },
  2: { icon: 'store', text: 'Новые категории, склад на 1600 ед., сотрудники и поставщик-фермер.' },
  3: { icon: 'building', text: 'До 6 магазинов, переводы денег между точками и сравнение эффективности.' },
};

/** Кнопка-подсказка «что сделать» для невыполненного требования. */
function ReqAction({ r }: { r: Requirement }) {
  if (r.done) return null;
  if (r.id === 'staff')
    return (
      <button className="btn xs" onClick={() => ui.go('staff')}>
        <Icon name="users" size={16} />
        Нанять
      </button>
    );
  if (r.id === 'rev' || r.id === 'cust')
    return (
      <button className="btn xs" onClick={() => ui.openTrade({ tab: 'buy' })}>
        <Icon name="cart" size={16} />
        Закупить товар
      </button>
    );
  if (r.id === 'cash' || r.id === 'net7' || r.kind === 'money')
    return (
      <button className="btn xs" onClick={() => ui.go('finance')}>
        <Icon name="wallet" size={16} />
        Открыть финансы
      </button>
    );
  return null;
}

function reqValue(r: Requirement): string {
  return r.kind === 'money' ? fmtMoney(r.current) : fmtNum(r.current);
}
function reqTarget(r: Requirement): string {
  return r.kind === 'money' ? fmtMoney(r.target) : fmtNum(r.target);
}

export function GrowthScreen() {
  const s = useGame();
  const { storeId, growthPreset } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const goal = stageGoal(s);
  const [confirmUpgrade, setConfirmUpgrade] = useState(false);
  const [openModal, setOpenModal] = useState(false);
  const [presetLoc, setPresetLoc] = useState<string | undefined>(undefined);
  const busy = useRef(false);

  // Открытие точки с карты района
  useEffect(() => {
    const pr = growthPreset;
    if (!pr?.token || !pr.openStore) return;
    if (s.stage === 1) {
      ui.toast('info', 'Новые точки откроются после переезда в магазин у дома');
      return;
    }
    if (s.stores.length >= MAX_STORES) {
      ui.toast('info', `В сети уже ${MAX_STORES} магазинов — это максимум`);
      return;
    }
    const free = !!pr.locationId && !!LOCATION_MAP[pr.locationId] && !s.stores.some((st) => st.locationId === pr.locationId);
    if (pr.locationId && !free) ui.toast('info', 'Эта локация занята — выберите другую');
    setPresetLoc(free ? pr.locationId : undefined);
    setOpenModal(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [growthPreset?.token]);

  const doUpgrade = () => {
    if (busy.current) return;
    busy.current = true;
    const r = game.act((st) => upgradeToShop(st, newRequestId()));
    busy.current = false;
    setConfirmUpgrade(false);
    if (r.ok) ui.toast('ok', `Ларёк превратился в магазин. Списано ${fmtMoney(UPGRADE_SHOP_COST)} (капвложения).`);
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
        Каждый этап открывает новые товары и поставщиков. Расширение — капвложения: уменьшают деньги магазина, но не входят в операционные расходы.
      </PageHeader>

      <div className="grid g3">
        {([1, 2, 3] as StageId[]).map((id) => {
          const reached = s.stageHistory.find((h) => h.stage === id);
          const cls = s.stage === id ? 'current' : s.stage > id ? 'done' : '';
          return (
            <div key={id} className={`stage-card ${cls}`}>
              <div className="row between">
                <Icon name={STAGE_INFO[id].icon} size={28} />
                <span className={`badge ${s.stage > id ? 'ok' : s.stage === id ? 'withdrawal' : ''}`}>
                  {s.stage > id ? <Icon name="check" size={14} /> : s.stage < id ? <Icon name="lock" size={14} /> : null}
                  {s.stage > id ? 'Пройден' : s.stage === id ? 'Текущий' : 'Впереди'}
                </span>
              </div>
              <h3 className="mt">
                Этап {id}. {STAGE_NAMES[id]}
              </h3>
              <p className="small muted mt">{STAGE_INFO[id].text}</p>
              {reached && <p className="tiny dim mt">С дня {reached.day} ({fmtDate(reached.day)})</p>}
            </div>
          );
        })}
      </div>

      {goal ? (
        <Card title={`Следующая цель: ${goal.title}`} sub={`Этап «${STAGE_NAMES[goal.toStage]}», стоимость ${fmtMoney(goal.cost)}`}>
          <div className="grid g2">
            <div className="col">
              {goal.requirements.map((r) => (
                <div key={r.id} className="req">
                  <div className="row between">
                    <b className="row" style={{ gap: 6 }}>
                      <Icon name={r.done ? 'check' : 'clock'} size={16} className={r.done ? 'pos' : 'muted'} />
                      {r.label}
                    </b>
                    <span className="num small">
                      <span className={r.done ? 'pos' : ''}>{reqValue(r)}</span> / {reqTarget(r)}
                    </span>
                  </div>
                  <Progress value={r.current} max={r.target} />
                  <div className="row between wrap">
                    <span className="tiny dim">{r.hint}</span>
                    <ReqAction r={r} />
                  </div>
                </div>
              ))}
            </div>
            <div className="col">
              <div className="req">
                <b>Что откроется</b>
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {goal.unlocks.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
              <div className="req">
                <b>Что это даст</b>
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {goal.benefits.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
              {goal.toStage === 2 ? (
                <button className="btn primary" disabled={!goal.ready} onClick={() => setConfirmUpgrade(true)}>
                  {goal.action} за {fmtMoney(goal.cost)}
                </button>
              ) : (
                <button
                  className="btn primary"
                  disabled={!nonCashReady}
                  onClick={() => {
                    setPresetLoc(undefined);
                    setOpenModal(true);
                  }}
                >
                  <Icon name="plus" size={16} />
                  {goal.action}
                </button>
              )}
              {goal.toStage === 2
                ? !goal.ready && (
                    <span className="small muted">
                      Не выполнено: {goal.requirements.filter((r) => !r.done).map((r) => r.label.toLowerCase()).join(', ')}.
                    </span>
                  )
                : !nonCashReady && (
                    <span className="small muted">
                      Не выполнено: {goal.requirements.filter((r) => !r.done && r.id !== 'cash').map((r) => r.label.toLowerCase()).join(', ')}.
                    </span>
                  )}
            </div>
          </div>
        </Card>
      ) : (
        <Card title="Ваша торговая сеть" sub={`Магазинов: ${s.stores.length} из ${MAX_STORES}. Каждая следующая точка дороже на 25%.`}>
          <div className="row wrap between">
            <div className="col">
              <span>
                Открытие: <b>{fmtMoney(openStoreCost(s))}</b> + стартовый капитал из выбранного магазина.
              </span>
              <span className="small muted">Свободных локаций: {LOCATIONS.filter((l) => !s.stores.some((st) => st.locationId === l.id)).length}</span>
            </div>
            <button
              className="btn primary"
              disabled={s.stores.length >= MAX_STORES}
              onClick={() => {
                setPresetLoc(undefined);
                setOpenModal(true);
              }}
            >
              <Icon name="plus" size={16} />
              Открыть точку
            </button>
            {s.stores.length >= MAX_STORES && <span className="small muted">Достигнут максимум магазинов в сети.</span>}
          </div>
        </Card>
      )}

      <div className="grid g2">
        <StaffSummary />
        <MarketingCard />
      </div>

      <StoresTable />

      {confirmUpgrade && (
        <Modal title="Переезд в магазин у дома" onClose={() => setConfirmUpgrade(false)}>
          <div className="col">
            <p>
              Из кассы «{s.stores[0]!.name}» спишется <b>{fmtMoney(UPGRADE_SHOP_COST)}</b> на ремонт и оборудование. В журнале это «Капвложения».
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
            <div className="row wrap mt">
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
      {openModal && <OpenStoreModal key={growthPreset?.token ?? 0} onClose={() => setOpenModal(false)} defaultSource={store.id} initialLocation={presetLoc} />}
    </div>
  );
}

const DEFAULT_CAPITAL = 2_000_000; // 20 000 ₽ в копейках

function OpenStoreModal({ onClose, defaultSource, initialLocation }: { onClose: () => void; defaultSource: string; initialLocation?: string }) {
  const s = useGame();
  const free = LOCATIONS.filter((l) => !s.stores.some((st) => st.locationId === l.id));
  const first = (initialLocation && free.find((l) => l.id === initialLocation)) || free[0];
  const cost = openStoreCost(s);
  // Стартовый капитал по умолчанию: min(20 000 ₽, max(0, касса источника − стоимость открытия)), целые рубли
  const defaultCapital = (srcId: string) => {
    const st = getStore(s, srcId) ?? s.stores[0]!;
    const k = Math.min(DEFAULT_CAPITAL, Math.max(0, st.cash - cost));
    return String(Math.floor(k / 100));
  };
  const [loc, setLoc] = useState(first?.id ?? '');
  const [name, setName] = useState(`Копеечка — ${first?.name.replace(/[«»]/g, '') ?? ''}`);
  const [nameTouched, setNameTouched] = useState(false);
  const [source, setSource] = useState(defaultSource);
  const [capital, setCapital] = useState(() => defaultCapital(defaultSource));
  const [capitalTouched, setCapitalTouched] = useState(false);
  const busy = useRef(false);
  const changeSource = (id: string) => {
    setSource(id);
    if (!capitalTouched) setCapital(defaultCapital(id));
  };
  const cap = moneyInputToKopecks(capital || '0');
  const src = getStore(s, source) ?? s.stores[0]!;
  const need = cost + (Number.isFinite(cap) ? cap : 0);
  const shortfall = Math.max(0, need - Math.max(0, src.cash));
  const l = LOCATION_MAP[loc];
  const fixed = l ? Math.round((FORMATS.chain.rent * l.rent) / 100) * 100 + FORMATS.chain.utilities : 0;
  const blockReason = !loc
    ? 'Выберите свободную локацию.'
    : !name.trim()
      ? 'Введите название магазина.'
      : shortfall > 0
        ? `Кнопка неактивна: в кассе «${src.name}» не хватает ${fmtMoney(shortfall)}.`
        : null;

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
      ui.toast('ok', `Открыт магазин «${name.trim()}». Ассортимент скопирован из «${src.name}», полки пустые — закажите первую поставку.`);
      ui.setStore(r.data!.storeId);
      onClose();
    } else ui.toast('err', r.error ?? 'Ошибка');
  };

  return (
    <Modal title="Открытие новой точки" onClose={onClose} wide>
      <div className="col gap-lg">
        <div>
          <h3 className="mb">1. Локация</h3>
          <div className="loc-grid">
            {LOCATIONS.map((x) => {
              const taken = s.stores.find((st) => st.locationId === x.id);
              return (
                <button key={x.id} className={`loc ${loc === x.id ? 'on' : ''}`} disabled={!!taken} onClick={() => pick(x.id)}>
                  <div className="row" style={{ gap: 6 }}>
                    <Icon name={LOCATION_ICON} size={16} />
                    <b>{x.name}</b>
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
            <select className="select" value={source} onChange={(e) => changeSource(e.target.value)}>
              {s.stores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} — {fmtMoney(st.cash)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>4. Стартовый капитал, ₽</label>
            <input
              className="input num"
              inputMode="decimal"
              value={capital}
              onChange={(e) => {
                setCapital(e.target.value.replace(/[^\d.,]/g, ''));
                setCapitalTouched(true);
              }}
            />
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
          <dt>Постоянные расходы</dt>
          <dd className="num">≈ {fmtMoney(fixed)} в день (аренда и коммунальные)</dd>
        </dl>
        {Number.isFinite(cap) && cap === 0 && (
          <div className="alert warn">
            <Icon name="alert" size={16} /> Новая точка откроется без денег: закупать товар будет не на что, пока не переведёте деньги.
          </div>
        )}
        {shortfall > 0 && (
          <div className="alert err">
            <b>Не хватает {fmtMoney(shortfall)}.</b> Уменьшите стартовый капитал, выберите другой магазин или вложите личные деньги в разделе «Финансы».
          </div>
        )}
        <div className="alert info small">
          Точка получит ассортимент магазина-источника, полки пустые до первой поставки. Открытие — «Капвложения» источника, стартовый капитал — перевод между точками: деньги сети не меняются.
        </div>
        {blockReason && <span className="small muted">{blockReason}</span>}
        <div className="row wrap">
          <button className="btn primary" disabled={!!blockReason} onClick={submit}>
            <Icon name="check" size={16} />
            Открыть магазин
          </button>
          <button className="btn" onClick={onClose}>
            Отмена
          </button>
        </div>
      </div>
    </Modal>
  );
}

function StaffSummary() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const fixed = dailyFixedCosts(store);
  const roles = Object.keys(STAFF) as StaffRole[];
  const total = roles.reduce((a, r) => a + store.staff[r], 0);
  return (
    <Card title={`Персонал — ${store.name}`} sub="Зарплата списывается при закрытии дня.">
      <div className="col">
        {s.stage === 1 ? (
          <div className="alert info">
            <Icon name="lock" size={16} /> Найм откроется после переезда в магазин у дома.
          </div>
        ) : (
          <dl className="kv">
            {roles.map((role) => (
              <Fragment key={role}>
                <dt>
                  <span className="row" style={{ gap: 6 }}>
                    <Icon name={STAFF_ICON[role]} size={16} />
                    {STAFF[role].name}
                  </span>
                </dt>
                <dd className="num">{store.staff[role]}</dd>
              </Fragment>
            ))}
            <dt className="bold">Зарплата</dt>
            <dd className="num bold">{fmtMoney(fixed.salary)} в день</dd>
            <dt>Пропускная способность</dt>
            <dd className="num">{serviceCapacity(store)} покупателей в час</dd>
          </dl>
        )}
        {s.stage > 1 && total === 0 && <span className="small muted">Сотрудников пока нет.</span>}
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => ui.go('staff')}>
          <Icon name="users" size={16} />
          Открыть персонал
        </button>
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
    if (r.ok) ui.toast('ok', `Реклама запущена: −${fmtMoney(cost)}, поток покупателей +${Math.round(MARKETING_BOOST * 100)}%`);
    else ui.toast('err', r.error ?? 'Ошибка');
  };
  return (
    <Card title={`Реклама и расходы — ${store.name}`} sub="Аренда и коммунальные списываются в 22:00.">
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
            <Icon name="megaphone" size={16} />
            Запустить за {fmtMoney(cost)}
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
          <Icon name="journal" size={16} />
          Расходы в журнале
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
    <Card title="Магазины" sub="Нажмите на строку, чтобы сделать магазин текущим. Показатели за 7 дней.">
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
              const staff = (Object.keys(STAFF) as StaffRole[]).reduce((a, r) => a + (st.staff[r] ?? 0), 0);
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
                    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <Icon name={FORMAT_ICON[st.format]} size={16} />
                      {FORMATS[st.format].name}
                    </span>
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
