import { useState } from 'react';
import { fmtDate, fmtMoney, fmtNum } from '../../engine/util';
import { game, useGame } from '../../state/gameStore';
import { ui } from '../uiStore';
import { Kpi, Modal, Money, Progress, Seg, Toggle } from './common';

const DAY_OPTIONS = [1, 3, 7, 14, 30] as const;

// Массовая симуляция: прогон нескольких игровых дней тем же движком, что и обычная игра.
// Все продажи, поставки, расходы и срабатывания автоматизации попадают в журнал и финансы.
export function SimulationModal({ onClose }: { onClose: () => void }) {
  const s = useGame();
  const sim = game.sim;
  const [days, setDays] = useState<number>(7);
  const [autoSupply, setAutoSupply] = useState(true);
  const enabledRules = s.rules.filter((r) => r.enabled).length;
  const running = !!sim?.running;
  const summary = !running ? sim?.summary : undefined;

  const close = () => {
    if (running) return; // во время прогона окно не закрывается
    game.closeSim();
    onClose();
  };

  const start = async () => {
    if (running) return;
    const res = await game.runSimulation({ days, autoSupply });
    ui.toast('ok', `Симуляция завершена: ${res.days} дн., ${fmtNum(res.operations)} операций за ${(res.ms / 1000).toFixed(1).replace('.', ',')} с`);
  };

  return (
    <Modal title="⏩ Массовая симуляция дней" onClose={close}>
      {running && sim ? (
        <div className="col gap-lg">
          <p>
            Идёт прогон: день {fmtNum(sim.done)} из {fmtNum(sim.total)}. Покупатели приходят, товары продаются, расходы списываются, правила автоматизации срабатывают — всё как в обычной игре, только без анимаций.
          </p>
          <Progress value={sim.done} max={sim.total} />
          <span className="small muted">
            Сейчас: день {s.day}, {fmtDate(s.day)} · операций в журнале: {fmtNum(s.operations.length)}
          </span>
        </div>
      ) : summary ? (
        <div className="col gap-lg">
          <div className="alert ok">
            Прогнано дней: <b>{summary.days}</b> (с {summary.fromDay}-го по {summary.toDay}-й, {fmtDate(summary.fromDay)} — {fmtDate(summary.toDay)}) за {(summary.ms / 1000).toFixed(2).replace('.', ',')} с.
          </div>
          <div className="grid g3">
            <Kpi label="💰 Выручка сети" value={fmtMoney(summary.revenue)} accent="var(--mint)" />
            <Kpi label="📊 Чистая прибыль" value={<Money k={summary.net} colored />} sub="валовая прибыль − операционные расходы" accent="var(--gold)" />
            <Kpi label="🧍 Покупателей пришло" value={fmtNum(summary.customers)} accent="var(--sky)" />
            <Kpi label="📜 Операций в журнале" value={fmtNum(summary.operations)} sub={`продаж ${fmtNum(summary.sales)} · поставок ${fmtNum(summary.purchases)} · расходов ${fmtNum(summary.expenses)}`} accent="var(--violet)" />
            <Kpi label="🤖 Автозаказов" value={fmtNum(summary.automation)} sub={summary.automationFailed ? `неудачных попыток: ${fmtNum(summary.automationFailed)}` : 'без неудач'} accent="var(--pink)" />
            <Kpi label="🏦 Деньги сети сейчас" value={fmtMoney(s.stores.reduce((a, x) => a + x.cash, 0))} accent="var(--gold)" />
          </div>
          <div className="row wrap">
            <button
              className="btn primary"
              onClick={() => {
                game.closeSim();
                onClose();
                ui.openJournal({ fromDay: summary.fromDay, toDay: summary.toDay });
              }}
            >
              📜 Операции за эти дни
            </button>
            <button
              className="btn"
              onClick={() => {
                game.closeSim();
                onClose();
                ui.go('finance');
              }}
            >
              💰 Финансы
            </button>
            {summary.automation + summary.automationFailed > 0 && (
              <button
                className="btn"
                onClick={() => {
                  game.closeSim();
                  onClose();
                  ui.go('automation');
                }}
              >
                🤖 Журнал автоматизации
              </button>
            )}
            <button className="btn ghost" onClick={() => game.closeSim()}>
              ⏩ Ещё прогон
            </button>
          </div>
        </div>
      ) : (
        <div className="col gap-lg">
          <p className="muted">
            Симуляция быстро проигрывает выбранное число дней тем же игровым движком: покупатели, продажи, обязательные расходы, адаптация спроса и правила автоматизации работают как обычно. Все операции записываются в журнал и
            учитываются в финансах. Текущий день будет доигран до закрытия.
          </p>
          <div className="field">
            <label>Сколько дней прогнать</label>
            <Seg<number> value={days} onChange={setDays} options={DAY_OPTIONS.map((d) => ({ value: d, label: `${d} дн.` }))} />
          </div>
          <div className="req">
            <div className="row between">
              <b>🧠 Умный снабженец</b>
              <Toggle on={autoSupply} onChange={setAutoSupply} title="Включить автоматические закупки на время симуляции" />
            </div>
            <span className="small muted">
              На время прогона сам дозаказывает товары витрины, у которых осталось меньше 40% от нормы, у самого выгодного доступного поставщика, оставляя резерв на дневные расходы. Товары, для которых есть ваши
              правила автоматизации, он не трогает. Поставки помечаются в журнале источником «симуляция».
            </span>
            {!autoSupply && <span className="small gold">Без снабженца работают только ваши правила ({enabledRules} включено). Товары могут закончиться, а покупатели — уйти.</span>}
          </div>
          <dl className="kv">
            <dt>Старт</dt>
            <dd>
              день {s.day}, {fmtDate(s.day)}
            </dd>
            <dt>Финиш</dt>
            <dd>
              конец дня {s.day + days - 1}, {fmtDate(s.day + days - 1)}
            </dd>
            <dt>Магазинов</dt>
            <dd>{s.stores.length}</dd>
            <dt>Правил автоматизации</dt>
            <dd>{enabledRules} включено</dd>
          </dl>
          <div className="row">
            <button className="btn primary" onClick={() => void start()}>
              ▶ Запустить на {days} дн.
            </button>
            <button className="btn" onClick={close}>
              Отмена
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
