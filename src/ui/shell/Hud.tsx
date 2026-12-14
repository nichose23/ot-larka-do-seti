// Верхний HUD игры: табличка магазина, часы со скоростью времени, деньги и служебные кнопки.
// Все плашки лежат поверх мира и не перекрывают центр сцены (камера учитывает их высоту).
import { useEffect, useRef, useState } from 'react';
import { CLOSE_MINUTE, FORMATS, OPEN_MINUTE, STAGE_NAMES } from '../../engine/catalog';
import { advance, getStore, minutesToClose } from '../../engine/game';
import { fmtDate, fmtMoney, fmtTime, weekday } from '../../engine/util';
import { game, useGame, type Speed } from '../../state/gameStore';
import { Icon, type IconName } from '../components/Icon';
import { FORMAT_ICON } from '../components/entityIcons';
import { ui, useUi } from '../uiStore';
import { EventsButton } from './EventsFeed';
import { NotificationBell } from './GameNotifications';
import { tutorial } from './tutorialStore';

const SPEEDS: { v: Speed; label?: string; title: string; icon?: IconName }[] = [
  { v: 0, title: 'Пауза', icon: 'pause' },
  { v: 1, title: 'Обычная скорость', icon: 'play' },
  { v: 2, title: 'Скорость ×2', icon: 'forward' },
  { v: 5, label: '×5', title: 'Скорость ×5' },
  { v: 10, label: '×10', title: 'Скорость ×10' },
];

export function useFlash(value: number): boolean {
  const prev = useRef(value);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (value > prev.current) {
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 800);
      prev.current = value;
      return () => clearTimeout(t);
    }
    prev.current = value;
    return undefined;
  }, [value]);
  return flash;
}

function SpeedControl({ tut, className = '' }: { tut: string; className?: string }) {
  useGame();
  return (
    <div className={`speed ${className}`} role="group" aria-label="Скорость игрового времени" data-tut={tut}>
      {SPEEDS.map((sp) => (
        <button
          key={sp.v}
          type="button"
          className={`${game.speed === sp.v ? 'on' : ''} ${sp.v === 0 ? 'paused' : ''}`}
          title={sp.v === 0 ? 'Пауза (пробел)' : sp.title}
          aria-label={sp.title}
          aria-pressed={game.speed === sp.v}
          onClick={() => game.setSpeed(sp.v)}
        >
          {sp.icon ? <Icon name={sp.icon} size={15} /> : sp.label}
        </button>
      ))}
    </div>
  );
}

export function closeShift(): void {
  const left = minutesToClose(game.state!);
  if (left <= 0) return;
  game.act((st) => advance(st, minutesToClose(st), { source: 'realtime' }));
  ui.toast('ok', 'Смена закрыта: начислены аренда, коммунальные услуги и зарплаты, пересчитан спрос');
}

function StorePlate() {
  const s = useGame();
  const { storeId, overlay, view } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const f = FORMATS[store.format];
  const mapMode = view === 'map' && s.stage >= 3;
  return (
    <div className="plate store-plate">
      <button
        type="button"
        className="store-switch"
        onClick={() => ui.setOverlay(overlay === 'stores' ? null : 'stores')}
        aria-expanded={overlay === 'stores'}
        title={s.stores.length > 1 ? 'Сменить магазин или открыть карту района' : 'Панель магазина'}
      >
        <span className="store-mark" aria-hidden="true">
          <Icon name={mapMode ? 'map' : FORMAT_ICON[store.format]} size={19} />
        </span>
        <span className="store-text">
          <span className="store-name" style={{ display: 'block' }}>
            {mapMode ? 'Карта района' : store.name}
          </span>
          <span className="store-sub" style={{ display: 'block' }}>
            Этап {s.stage} · {STAGE_NAMES[s.stage]} · {f.name}
          </span>
        </span>
        <Icon name="chevronDown" size={16} />
      </button>
    </div>
  );
}

function ClockPlate() {
  const s = useGame();
  const dayProgress = Math.max(0, Math.min(1, (s.minute - OPEN_MINUTE) / (CLOSE_MINUTE - OPEN_MINUTE)));
  const open = s.minute >= OPEN_MINUTE && s.minute < CLOSE_MINUTE;
  const left = minutesToClose(s);
  return (
    <div className="plate clock-plate" data-tut="clock">
      <div style={{ minWidth: 0 }}>
        <div className="clock-time" title={open ? 'Магазин открыт до 22:00' : 'Магазин закрыт, откроется в 8:00'}>
          {fmtTime(s.minute)}
        </div>
        <div className="clock-day">
          День {s.day}
          <span className="long">
            {' '}
            · {fmtDate(s.day)}, {weekday(s.day)}
          </span>
        </div>
        <div className="daybar" title="Рабочий день 8:00–22:00">
          <div style={{ width: `${dayProgress * 100}%` }} />
        </div>
      </div>
      <SpeedControl tut="speed" />
      <button type="button" className="hud-btn skip-btn" onClick={closeShift} disabled={left <= 0} title={`Закрыть смену: промотать время до 22:00 (осталось ${left} мин)`} aria-label="Закрыть смену">
        <Icon name="skip" size={18} />
      </button>
      <button type="button" className="hud-btn sim-btn" onClick={() => ui.setSimOpen(true)} title="Симуляция нескольких игровых дней" aria-label="Симуляция дней">
        <Icon name="sim" size={18} />
      </button>
    </div>
  );
}

function MoneyPlate() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const network = s.stores.reduce((a, x) => a + x.cash, 0);
  const flashStore = useFlash(store.cash);
  const flashPersonal = useFlash(s.personalCash);
  return (
    <div className="plate money-plate" data-tut="money">
      <button type="button" className={`money-cell ${flashStore ? 'flash' : ''}`} onClick={() => ui.go('finance')} title={`Деньги в кассе магазина «${store.name}». Открыть финансы`}>
        <span className="money-label">Касса</span>
        <span className={`money-value ${store.cash < 0 ? 'neg' : ''}`}>{fmtMoney(store.cash)}</span>
      </button>
      {s.stores.length > 1 && (
        <button type="button" className="money-cell network" onClick={() => ui.go('finance')} title="Сумма денег всех магазинов сети">
          <span className="money-label">Сеть</span>
          <span className="money-value">{fmtMoney(network)}</span>
        </button>
      )}
      <button type="button" className={`money-cell personal ${flashPersonal ? 'flash' : ''}`} onClick={() => ui.go('finance')} title="Личные деньги владельца — хранятся отдельно от денег бизнеса">
        <span className="money-label">Личные</span>
        <span className="money-value gold">{fmtMoney(s.personalCash)}</span>
      </button>
    </div>
  );
}

export function SaveDot() {
  useGame();
  const st = game.saveStatus;
  const text = st === 'saved' ? 'Прогресс сохранён' : st === 'saving' ? 'Сохранение…' : st === 'dirty' ? 'Есть несохранённые изменения' : 'Ошибка сохранения';
  return <span className={`save-dot hud-save ${st === 'error' ? 'err' : st === 'saved' ? '' : 'dirty'}`} title={text} aria-label={text} role="status" />;
}

function HudIcons() {
  const { overlay } = useUi();
  return (
    <div className="plate hud-icons">
      <EventsButton />
      <NotificationBell />
      <button type="button" className="hud-btn help-btn" onClick={() => tutorial.restart()} title="Помощь: пройти обучение заново" aria-label="Помощь">
        <Icon name="help" size={19} />
      </button>
      <button
        type="button"
        className={`hud-btn ${overlay === 'settings' ? 'on' : ''}`}
        onClick={() => ui.setOverlay(overlay === 'settings' ? null : 'settings')}
        title="Настройки, сохранение, новая игра"
        aria-label="Настройки"
        aria-expanded={overlay === 'settings'}
      >
        <Icon name="settings" size={19} />
        <SaveDot />
      </button>
    </div>
  );
}

export function Hud() {
  return (
    <header className="hud">
      <div className="hud-left">
        <StorePlate />
        <div className="plate speed-mobile" style={{ padding: 3 }}>
          <SpeedControl tut="speed-mobile" className="flat" />
        </div>
      </div>
      <div className="hud-center">
        <ClockPlate />
      </div>
      <div className="hud-right">
        <MoneyPlate />
        <HudIcons />
      </div>
    </header>
  );
}
