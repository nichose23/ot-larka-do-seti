import { useEffect, useRef, useState } from 'react';
import { CLOSE_MINUTE, OPEN_MINUTE, STAGE_NAMES } from '../engine/catalog';
import { getStore } from '../engine/game';
import { stageGoal } from '../engine/progression';
import { fmtDate, fmtMoney, fmtTime, weekday } from '../engine/util';
import { game, useGame, type Speed } from '../state/gameStore';
import { Toasts } from './components/common';
import { SimulationModal } from './components/SimulationModal';
import { ui, useUi, type Screen } from './uiStore';
import { HomeScreen } from './screens/HomeScreen';
import { ProductsScreen } from './screens/ProductsScreen';
import { TradeScreen } from './screens/TradeScreen';
import { FinanceScreen } from './screens/FinanceScreen';
import { JournalScreen } from './screens/JournalScreen';
import { AutomationScreen } from './screens/AutomationScreen';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { GrowthScreen } from './screens/GrowthScreen';

const NAV: { id: Screen; label: string; ico: string }[] = [
  { id: 'home', label: 'Магазин', ico: '🏪' },
  { id: 'trade', label: 'Закупки и касса', ico: '🚚' },
  { id: 'products', label: 'Товары и цены', ico: '📦' },
  { id: 'finance', label: 'Финансы', ico: '💰' },
  { id: 'journal', label: 'Журнал операций', ico: '📜' },
  { id: 'automation', label: 'Автоматизация', ico: '🤖' },
  { id: 'analytics', label: 'Аналитика и спрос', ico: '📈' },
  { id: 'growth', label: 'Развитие', ico: '🚀' },
];

const SPEEDS: { v: Speed; label: string; title: string }[] = [
  { v: 0, label: '⏸', title: 'Пауза' },
  { v: 1, label: '▶', title: 'Обычная скорость: 1 игровая минута за 0,1 с' },
  { v: 2, label: '▶▶', title: 'Скорость ×2' },
  { v: 5, label: '×5', title: 'Скорость ×5' },
  { v: 10, label: '×10', title: 'Скорость ×10' },
];

function useFlash(value: number): boolean {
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
  }, [value]);
  return flash;
}

function TopBar() {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const network = s.stores.reduce((a, x) => a + x.cash, 0);
  const dayProgress = (s.minute - OPEN_MINUTE) / (CLOSE_MINUTE - OPEN_MINUTE);
  const hour = Math.floor(s.minute / 60);
  const icon = hour < 10 ? '🌅' : hour < 17 ? '☀️' : hour < 20 ? '🌇' : '🌙';
  const flashStore = useFlash(store.cash);
  const flashPersonal = useFlash(s.personalCash);
  return (
    <header className="topbar">
      <div className="clock">
        <div className="clock-face">{icon}</div>
        <div>
          <div className="clock-time">{fmtTime(s.minute)}</div>
          <div className="clock-day">
            День {s.day} · {fmtDate(s.day)}, {weekday(s.day)}
          </div>
          <div className="daybar" title="Прогресс рабочего дня 08:00–22:00">
            <div style={{ width: `${Math.max(0, Math.min(1, dayProgress)) * 100}%` }} />
          </div>
        </div>
      </div>
      <div className="speed" role="group" aria-label="Скорость времени">
        {SPEEDS.map((sp) => (
          <button key={sp.v} className={game.speed === sp.v ? 'on' : ''} title={sp.title} onClick={() => game.setSpeed(sp.v)}>
            {sp.label}
          </button>
        ))}
      </div>
      <button className="btn sm" onClick={() => ui.setSimOpen(true)} title="Сгенерировать операции за несколько игровых дней">
        ⏩ Симуляция дней
      </button>
      {s.stores.length > 1 && (
        <select className="select sm" value={store.id} onChange={(e) => ui.setStore(e.target.value)} aria-label="Текущий магазин">
          {s.stores.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      )}
      <div className="chips">
        <div className={`chip ${flashStore ? 'flash' : ''}`} title={`Деньги в кассе магазина «${store.name}»`}>
          <span className="chip-label">Касса · {store.name.length > 18 ? store.name.slice(0, 17) + '…' : store.name}</span>
          <span className={`chip-value ${store.cash < 0 ? 'neg' : ''}`}>{fmtMoney(store.cash)}</span>
        </div>
        {s.stores.length > 1 && (
          <div className="chip" title="Сумма денег всех магазинов сети">
            <span className="chip-label">Деньги сети</span>
            <span className="chip-value">{fmtMoney(network)}</span>
          </div>
        )}
        <div className={`chip ${flashPersonal ? 'flash' : ''}`} title="Личные деньги владельца — хранятся отдельно от денег бизнеса">
          <span className="chip-label">👤 Личные деньги</span>
          <span className="chip-value gold">{fmtMoney(s.personalCash)}</span>
        </div>
        <div className="chip" title="Текущий этап развития бизнеса">
          <span className="chip-label">Этап {s.stage}/3</span>
          <span className="chip-value">{STAGE_NAMES[s.stage]}</span>
        </div>
        <SaveIndicator />
      </div>
    </header>
  );
}

function SaveIndicator() {
  const st = game.saveStatus;
  const text = st === 'saved' ? 'Сохранено' : st === 'saving' ? 'Сохранение…' : st === 'dirty' ? 'Есть изменения' : 'Ошибка сохранения';
  return (
    <span className="save-ind" title="Прогресс автоматически сохраняется в браузере (IndexedDB)">
      <span className={`dot ${st === 'error' ? 'err' : st === 'saved' ? '' : 'dirty'}`} />
      {text}
    </span>
  );
}

function Sidebar() {
  const { screen } = useUi();
  const s = useGame();
  const goal = stageGoal(s);
  const fails = s.rules.filter((r) => r.enabled).length;
  const [confirm, setConfirm] = useState(false);
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-logo">🏪</div>
        <div>
          <div className="brand-title">Копеечка</div>
          <div className="brand-sub">От ларька до торговой сети</div>
        </div>
      </div>
      {NAV.map((n) => (
        <button key={n.id} className={`nav-btn ${screen === n.id ? 'active' : ''}`} onClick={() => ui.go(n.id)}>
          <span className="nav-ico">{n.ico}</span>
          {n.label}
          {n.id === 'growth' && goal?.ready && <span className="nav-badge ok">готово</span>}
          {n.id === 'automation' && fails > 0 && <span className="nav-badge ok">{fails}</span>}
        </button>
      ))}
      <div className="sidebar-foot">
        {confirm ? (
          <div className="alert warn small">
            Начать заново? Весь прогресс будет удалён.
            <div className="row mt">
              <button
                className="btn danger sm"
                onClick={() => {
                  setConfirm(false);
                  void game.newGame().then(() => {
                    ui.setStore('S1');
                    ui.go('home');
                    ui.toast('ok', 'Новая игра начата');
                  });
                }}
              >
                Да, начать
              </button>
              <button className="btn sm" onClick={() => setConfirm(false)}>
                Отмена
              </button>
            </div>
          </div>
        ) : (
          <button className="btn ghost sm" onClick={() => setConfirm(true)}>
            🔄 Новая игра
          </button>
        )}
        <div className="tiny dim">Автосохранение каждые 2 с и после каждого действия</div>
      </div>
    </aside>
  );
}

function MobileNav() {
  const { screen } = useUi();
  return (
    <nav className="mobile-nav">
      {NAV.map((n) => (
        <button key={n.id} className={screen === n.id ? 'active' : ''} onClick={() => ui.go(n.id)}>
          <span className="nav-ico">{n.ico}</span>
          {n.label.split(' ')[0]}
        </button>
      ))}
    </nav>
  );
}

export function App() {
  const s = useGame();
  const { screen, storeId, simOpen } = useUi();
  useEffect(() => {
    if (!getStore(s, storeId)) ui.setStore(s.stores[0]!.id);
  }, [s, storeId]);
  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <TopBar />
        {game.loadError && <div className="alert err">{game.loadError}</div>}
        <main className="content">
          {screen === 'home' && <HomeScreen />}
          {screen === 'products' && <ProductsScreen />}
          {screen === 'trade' && <TradeScreen />}
          {screen === 'finance' && <FinanceScreen />}
          {screen === 'journal' && <JournalScreen />}
          {screen === 'automation' && <AutomationScreen />}
          {screen === 'analytics' && <AnalyticsScreen />}
          {screen === 'growth' && <GrowthScreen />}
        </main>
      </div>
      <MobileNav />
      {simOpen && <SimulationModal onClose={() => ui.setSimOpen(false)} />}
      <Toasts />
    </div>
  );
}
