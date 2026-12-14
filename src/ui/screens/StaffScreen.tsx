import { useEffect, useRef, useState } from 'react';
import { FORMATS, STAFF } from '../../engine/catalog';
import { dailyFixedCosts, fireStaff, getStore, hireStaff } from '../../engine/game';
import { stageGoal } from '../../engine/progression';
import type { StaffRole, Store } from '../../engine/types';
import { fmtMoney } from '../../engine/util';
import { game, newRequestId, useGame } from '../../state/gameStore';
import { Card, Kpi, Modal, PageHeader } from '../components/common';
import { STAFF_ICON } from '../components/entityIcons';
import { Icon } from '../components/Icon';
import { ui, useUi } from '../uiStore';
import { BuyerSettings } from './BuyerSettings';
import './StaffScreen.css';

const ROLES = Object.keys(STAFF) as StaffRole[];

function staffTotal(st: Store): number {
  return ROLES.reduce((a, r) => a + st.staff[r], 0);
}

/** «1 сотрудник», «2 сотрудника», «5 сотрудников» */
function peopleWord(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'сотрудник';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'сотрудника';
  return 'сотрудников';
}

export function StaffScreen() {
  const s = useGame();
  const { storeId, staffPreset } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const f = FORMATS[store.format];
  const limit = f.staffLimit;
  const buyerRef = useRef<HTMLDivElement>(null);
  // «Настроить закупщика» из поставок, автозаказа или уведомления: окно прокручивается к настройкам
  useEffect(() => {
    if (staffPreset?.focus !== 'buyer') return undefined;
    const t = setTimeout(() => buyerRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    return () => clearTimeout(t);
  }, [staffPreset?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const toBuyer = () => buyerRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  const locked = limit === 0;
  const fixed = dailyFixedCosts(store);
  const total = staffTotal(store);
  const fixedTotal = fixed.rent + fixed.utilities + fixed.salary;
  const [fireRole, setFireRole] = useState<StaffRole | null>(null);
  const busy = useRef(false);

  const goal = s.stage === 2 ? stageGoal(s) : null;
  const staffReq = goal?.requirements.find((r) => r.id === 'staff');

  const hire = (role: StaffRole) => {
    if (busy.current) return;
    busy.current = true;
    const r = game.act((st) => hireStaff(st, store.id, role, newRequestId()));
    busy.current = false;
    if (r.ok) ui.toast('ok', `${STAFF[role].name}: нанят за ${fmtMoney(STAFF[role].hireCost)}, зарплата ${fmtMoney(STAFF[role].salary)} в день`);
    else ui.toast('err', r.error ?? 'Не удалось нанять сотрудника');
  };

  const fire = (role: StaffRole) => {
    const r = game.act((st) => fireStaff(st, store.id, role));
    setFireRole(null);
    if (r.ok) ui.toast('ok', `${STAFF[role].name} уволен, расчёт ${fmtMoney(STAFF[role].salary)} выплачен`);
    else ui.toast('err', r.error ?? 'Не удалось уволить сотрудника');
  };

  return (
    <div className="col gap-lg">
      <PageHeader icon="users" kicker={store.name} title="Персонал">
        Сотрудники ускоряют кассу, поднимают средний чек, расширяют склад и сами заказывают товар. Найм оплачивается из кассы магазина сразу, зарплата списывается при закрытии дня.
      </PageHeader>

      {locked && (
        <div className="alert info staff-lock">
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <Icon name="lock" size={18} />
            <div className="grow">
              <b>Найм откроется после переезда в магазин у дома.</b>
              <div className="small muted">В ларьке нет места для сотрудников: вы работаете за прилавком сами. В магазине у дома можно нанять до {FORMATS.shop.staffLimit} человек на каждую роль.</div>
            </div>
          </div>
          <button className="btn sm mt" onClick={() => ui.go('growth')}>
            <Icon name="rocket" size={16} />
            Условия переезда
          </button>
        </div>
      )}

      {staffReq && (
        <div className={`alert ${staffReq.done ? 'ok' : 'warn'} row`} style={{ alignItems: 'flex-start' }}>
          <Icon name={staffReq.done ? 'check' : 'target'} size={18} />
          <div className="grow">
            <b>Цель «{goal!.title}»:</b> {staffReq.label.toLowerCase()} — {staffReq.current} из {staffReq.target}.{' '}
            {staffReq.done ? 'Выполнено.' : 'Не выполнено: наймите хотя бы одного сотрудника.'}
          </div>
          <button className="btn xs ghost" onClick={() => ui.go('growth')}>
            Развитие
          </button>
        </div>
      )}

      <div className="grid g3">
        <Kpi label="Сотрудников" value={locked ? '—' : `${total}`} sub={locked ? 'недоступно в ларьке' : `до ${limit} на каждую роль`} accent="var(--sky)" />
        <Kpi label="Зарплаты в день" value={fmtMoney(fixed.salary)} sub="списываются в 22:00" accent="var(--violet)" />
        <Kpi
          label="Постоянные расходы в день"
          value={fmtMoney(fixedTotal)}
          sub={`аренда ${fmtMoney(fixed.rent)} + коммуналка ${fmtMoney(fixed.utilities)} + зарплаты ${fmtMoney(fixed.salary)}`}
          accent="var(--warn)"
          onClick={() => ui.go('finance')}
          title="Открыть финансы"
        />
      </div>

      {!locked && total > 0 && (
        <Card title="Команда" sub={`${store.name}: ${total} ${peopleWord(total)}`}>
          <div className="staff-roster">
            {ROLES.flatMap((role) =>
              Array.from({ length: store.staff[role] }, (_, i) => (
                <span key={`${role}-${i}`} className="staff-chip">
                  <span className="av">
                    <Icon name={STAFF_ICON[role]} size={14} />
                  </span>
                  {STAFF[role].name} {store.staff[role] > 1 ? i + 1 : ''}
                </span>
              )),
            )}
          </div>
        </Card>
      )}

      <div className="col">
        {ROLES.map((role) => {
          const def = STAFF[role];
          const n = store.staff[role];
          const roleLimit = Math.min(limit, def.maxPerStore ?? limit);
          const full = !locked && n >= roleLimit;
          const short = def.hireCost - store.cash;
          const noMoney = !locked && !full && short > 0;
          return (
            <section key={role} className="card staff-card">
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <span className="staff-ico">
                  <Icon name={STAFF_ICON[role]} size={22} />
                </span>
                <div className="grow">
                  <div className="row between wrap">
                    <h3>{def.name}</h3>
                    {!locked && <span className={`badge ${n > 0 ? 'ok' : ''}`}>нанято {n} из {roleLimit}</span>}
                  </div>
                  <div className="small muted">{def.effect}</div>
                </div>
              </div>
              <dl className="kv staff-kv">
                <dt>Найм, разово</dt>
                <dd className="num">{fmtMoney(def.hireCost)}</dd>
                <dt>Зарплата</dt>
                <dd className="num">{fmtMoney(def.salary)} в день</dd>
                {n > 0 && (
                  <>
                    <dt>Сейчас платите</dt>
                    <dd className="num">{fmtMoney(def.salary * n)} в день</dd>
                  </>
                )}
              </dl>
              {locked ? (
                <div className="small dim row">
                  <Icon name="lock" size={14} />
                  Найм откроется после переезда в магазин у дома
                </div>
              ) : (
                <>
                  <div className="row wrap">
                    <button className="btn primary sm" disabled={full || noMoney} onClick={() => hire(role)}>
                      <Icon name="plus" size={16} />
                      Нанять за {fmtMoney(def.hireCost)}
                    </button>
                    <button className="btn danger sm" disabled={n === 0} onClick={() => setFireRole(role)}>
                      <Icon name="minus" size={16} />
                      Уволить
                    </button>
                    {role === 'buyer' && (
                      <button className="btn sm" onClick={toBuyer}>
                        <Icon name="settings" size={16} />
                        Настроить
                      </button>
                    )}
                  </div>
                  {full && (
                    <span className="small muted">
                      {roleLimit === 1 ? 'В точке нужен только один такой сотрудник.' : `Достигнут лимит: в формате «${f.name}» — до ${limit} на роль.`}
                    </span>
                  )}
                  {noMoney && (
                    <div className="row wrap small">
                      <span className="neg">Не хватает {fmtMoney(short)} в кассе магазина.</span>
                      <button className="btn xs" onClick={() => ui.go('finance')}>
                        <Icon name="wallet" size={14} />
                        Вложить личные деньги
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>

      <div ref={buyerRef} className="buyer-anchor">
        <BuyerSettings onHire={() => hire('buyer')} />
      </div>

      {s.stores.length > 1 && <NetworkStaff />}

      {fireRole && <FireModal store={store} role={fireRole} onCancel={() => setFireRole(null)} onConfirm={() => fire(fireRole)} />}
    </div>
  );
}

function FireModal({ store, role, onCancel, onConfirm }: { store: Store; role: StaffRole; onCancel: () => void; onConfirm: () => void }) {
  const def = STAFF[role];
  const gap = def.salary - store.cash;
  return (
    <Modal title={`Уволить: ${def.name.toLowerCase()}?`} onClose={onCancel}>
      <div className="col">
        <p>
          Расчёт при увольнении — зарплата за сегодня <b className="num">{fmtMoney(def.salary)}</b>. Она спишется из кассы магазина «{store.name}» сразу.
        </p>
        <p className="small muted">Разовая стоимость найма не возвращается. Эффект сотрудника пропадёт: {def.effect.charAt(0).toLowerCase() + def.effect.slice(1)}.</p>
        {gap > 0 && <div className="alert warn small">В кассе {fmtMoney(store.cash)}: недостающие {fmtMoney(gap)} будут покрыты из личных денег, а если их нет — возникнет кассовый разрыв.</div>}
        <div className="row wrap">
          <button className="btn danger" onClick={onConfirm}>
            Уволить и выплатить {fmtMoney(def.salary)}
          </button>
          <button className="btn" onClick={onCancel}>
            Отмена
          </button>
        </div>
      </div>
    </Modal>
  );
}

function NetworkStaff() {
  const s = useGame();
  const { storeId } = useUi();
  const rows = s.stores.map((st) => ({ st, n: staffTotal(st), salary: dailyFixedCosts(st).salary }));
  const sumN = rows.reduce((a, r) => a + r.n, 0);
  const sumSalary = rows.reduce((a, r) => a + r.salary, 0);
  return (
    <Card title="Персонал сети" sub="Нажмите на магазин, чтобы управлять его сотрудниками">
      <div className="col staff-net">
        <div className="network-row tiny dim">
          <span>Магазин</span>
          <span className="r">Сотрудников</span>
          <span className="r">Зарплаты в день</span>
        </div>
        {rows.map(({ st, n, salary }) => (
          <button key={st.id} className={`network-row staff-net-row ${st.id === storeId ? 'on' : ''}`} onClick={() => ui.setStore(st.id)}>
            <span className="grow">
              <b>{st.name}</b>
              <span className="tiny dim"> · {FORMATS[st.format].name}</span>
            </span>
            <span className="num r">{FORMATS[st.format].staffLimit === 0 ? '—' : n}</span>
            <span className="num r">{fmtMoney(salary)}</span>
          </button>
        ))}
        <div className="network-row small bold staff-net-total">
          <span>Вся сеть</span>
          <span className="num r">{sumN}</span>
          <span className="num r">{fmtMoney(sumSalary)}</span>
        </div>
      </div>
    </Card>
  );
}
