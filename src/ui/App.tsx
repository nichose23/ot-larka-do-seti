import { useEffect, useRef, useState } from 'react';
import { CLOSE_MINUTE, OPEN_MINUTE, STAGE_NAMES } from '../engine/catalog';
import { getStore } from '../engine/game';
import { stageGoal } from '../engine/progression';
import { fmtDate, fmtMoney, fmtTime, weekday } from '../engine/util';
import { game, useGame, type Speed } from '../state/gameStore';
import { Modal, Toasts } from './components/common';
import { Icon, type IconName } from './components/Icon';
import { SimulationModal } from './components/SimulationModal';
import { THEME_LABEL, uiPrefs, usePrefs, resolveTheme } from './prefs';
import { ui, useUi, type Screen } from './uiStore';
import { HomeScreen } from './screens/HomeScreen';
import { ProductsScreen } from './screens/ProductsScreen';
import { TradeScreen } from './screens/TradeScreen';
import { FinanceScreen } from './screens/FinanceScreen';
import { JournalScreen } from './screens/JournalScreen';
import { AutomationScreen } from './screens/AutomationScreen';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { GrowthScreen } from './screens/GrowthScreen';

interface NavItem {
  id: Screen;
  label: string;
  short: string;
  icon: IconName;
}

// Разделы сгруппированы по смыслу: ежедневная торговля, деньги, управление ростом.
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Торговля',
    items: [
      { id: 'home', label: 'Магазин', short: 'Магазин', icon: 'store' },
      { id: 'trade', label: 'Закупки и касса', short: 'Закупки', icon: 'truck' },
      { id: 'products', label: 'Товары и цены', short: 'Товары', icon: 'tag' },
    ],
  },
  {
    title: 'Деньги',
    items: [
      { id: 'finance', label: 'Финансы', short: 'Финансы', icon: 'wallet' },
      { id: 'journal', label: 'Журнал операций', short: 'Журнал', icon: 'journal' },
    ],
  },
  {
    title: 'Управление',
    items: [
      { id: 'automation', label: 'Автоматизация', short: 'Автозаказ', icon: 'bot' },
      { id: 'analytics', label: 'Аналитика и спрос', short: 'Аналитика', icon: 'chart' },
      { id: 'growth', label: 'Развитие', short: 'Развитие', icon: 'rocket' },
    ],
  },
];
const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);
// На телефоне в нижней панели — 4 главных раздела, остальные в «Ещё»
const MOBILE_MAIN: Screen[] = ['home', 'trade', 'products', 'finance'];

const SPEEDS: { v: Speed; label: string; title: string; icon?: IconName }[] = [
  { v: 0, label: '', title: 'Пауза', icon: 'pause' },
  { v: 1, label: '', title: 'Обычная скорость: 1 игровая минута за 0,1 с', icon: 'play' },
  { v: 2, label: '', title: 'Скорость ×2', icon: 'forward' },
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

function useNavBadges() {
  const s = useGame();
  const goal = stageGoal(s);
  const activeRules = s.rules.filter((r) => r.enabled).length;
  return (id: Screen) => {
    if (id === 'growth' && goal?.ready) return <span className="nav-badge ready">готово</span>;
    if (id === 'automation' && activeRules > 0) return <span className="nav-badge ok" title={`Включено правил: ${activeRules}`}>{activeRules}</span>;
    return null;
  };
}

function ThemeButton({ withLabel }: { withLabel?: boolean }) {
  const { theme } = usePrefs();
  const resolved = resolveTheme(theme);
  const icon: IconName = theme === 'system' ? 'monitor' : resolved === 'dark' ? 'moon' : 'sun';
  return (
    <button
      className={withLabel ? 'nav-btn' : 'icon-btn'}
      onClick={() => uiPrefs.cycleTheme()}
      title={`Тема: ${THEME_LABEL[theme]}. Нажмите, чтобы переключить`}
      aria-label={`Тема оформления: ${THEME_LABEL[theme]}`}
    >
      <span className={withLabel ? 'nav-ico' : ''}>
        <Icon name={icon} size={18} />
      </span>
      {withLabel && <span className="nav-label">Тема: {THEME_LABEL[theme].toLowerCase()}</span>}
    </button>
  );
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
      <div className="mobile-top">
        <div className="brand-logo">🏪</div>
        <b className="grow">Копеечка</b>
        <ThemeButton />
      </div>
      <div className="clock">
        <div className="clock-face" aria-hidden="true">
          {icon}
        </div>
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
      <div className="topbar-group">
        <div className="speed" role="group" aria-label="Скорость времени">
          {SPEEDS.map((sp) => (
            <button
              key={sp.v}
              className={`${game.speed === sp.v ? 'on' : ''} ${sp.v === 0 ? 'paused' : ''}`}
              title={sp.title}
              aria-label={sp.title}
              aria-pressed={game.speed === sp.v}
              onClick={() => game.setSpeed(sp.v)}
            >
              {sp.icon ? <Icon name={sp.icon} size={15} /> : sp.label}
            </button>
          ))}
        </div>
        <button className="btn sm" onClick={() => ui.setSimOpen(true)} title="Сгенерировать операции за несколько игровых дней">
          <Icon name="sim" size={15} />
          Симуляция дней
        </button>
      </div>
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
          <span className="chip-label">Касса · {store.name}</span>
          <span className={`chip-value ${store.cash < 0 ? 'neg' : ''}`}>{fmtMoney(store.cash)}</span>
        </div>
        {s.stores.length > 1 && (
          <div className="chip" title="Сумма денег всех магазинов сети">
            <span className="chip-label">Деньги сети</span>
            <span className="chip-value">{fmtMoney(network)}</span>
          </div>
        )}
        <div className={`chip ${flashPersonal ? 'flash' : ''}`} title="Личные деньги владельца — хранятся отдельно от денег бизнеса">
          <span className="chip-label">Личные деньги</span>
          <span className="chip-value gold">{fmtMoney(s.personalCash)}</span>
        </div>
        <div className="chip desk-only" title="Текущий этап развития бизнеса">
          <span className="chip-label">Этап {s.stage} из 3</span>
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
    <span className="save-ind" title={`${text}. Прогресс автоматически сохраняется в браузере (IndexedDB)`}>
      <span className={`dot ${st === 'error' ? 'err' : st === 'saved' ? '' : 'dirty'}`} />
      <span className="save-text">{text}</span>
    </span>
  );
}

function NewGameButton({ compact }: { compact?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <button className="nav-btn" onClick={() => setConfirm(true)} title="Новая игра">
        <span className="nav-ico">
          <Icon name="reset" size={18} />
        </span>
        {!compact && <span className="nav-label">Новая игра</span>}
      </button>
      {confirm && (
        <Modal title="Начать новую игру?" onClose={() => setConfirm(false)}>
          <div className="alert warn">Весь прогресс будет удалён: магазины, деньги, журнал операций и правила автоматизации.</div>
          <div className="row mt" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirm(false)}>
              Отмена
            </button>
            <button
              className="btn danger"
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
          </div>
        </Modal>
      )}
    </>
  );
}

function Sidebar() {
  const { screen } = useUi();
  const { collapsed } = usePrefs();
  const badge = useNavBadges();
  return (
    <aside className="sidebar" aria-label="Разделы игры">
      <div className="brand">
        <div className="brand-logo">🏪</div>
        <div className="brand-text">
          <div className="brand-title">Копеечка</div>
          <div className="brand-sub">От ларька до торговой сети</div>
        </div>
      </div>
      <nav>
        {NAV_GROUPS.map((g, gi) => (
          <div key={g.title}>
            <div className="nav-group">{g.title}</div>
            {gi > 0 && <div className="nav-sep" />}
            {g.items.map((n) => (
              <button
                key={n.id}
                className={`nav-btn ${screen === n.id ? 'active' : ''}`}
                onClick={() => ui.go(n.id)}
                aria-current={screen === n.id ? 'page' : undefined}
                title={collapsed ? n.label : undefined}
              >
                <span className="nav-ico">
                  <Icon name={n.icon} size={19} />
                </span>
                <span className="nav-label">{n.label}</span>
                {badge(n.id)}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <ThemeButton withLabel={!collapsed} />
        <NewGameButton compact={collapsed} />
        <button className="nav-btn" onClick={() => uiPrefs.toggleCollapsed()} title={collapsed ? 'Развернуть панель' : 'Свернуть панель'} aria-label={collapsed ? 'Развернуть панель' : 'Свернуть панель'}>
          <span className="nav-ico">
            <Icon name="panel" size={18} />
          </span>
          <span className="nav-label">Свернуть панель</span>
        </button>
        <div className="sidebar-note">Автосохранение каждые 2 с и после каждого действия</div>
      </div>
    </aside>
  );
}

function MobileNav() {
  const { screen } = useUi();
  const [more, setMore] = useState(false);
  const badge = useNavBadges();
  const main = NAV.filter((n) => MOBILE_MAIN.includes(n.id));
  const rest = NAV.filter((n) => !MOBILE_MAIN.includes(n.id));
  const restActive = rest.some((n) => n.id === screen);
  const go = (id: Screen) => {
    setMore(false);
    ui.go(id);
  };
  return (
    <>
      {more && (
        <>
          <div className="sheet-back" onClick={() => setMore(false)} />
          <div className="sheet" role="dialog" aria-label="Другие разделы">
            <div className="sheet-grip" />
            <div className="sheet-grid">
              {rest.map((n) => (
                <button key={n.id} className={`nav-btn ${screen === n.id ? 'active' : ''}`} onClick={() => go(n.id)}>
                  <span className="nav-ico">
                    <Icon name={n.icon} size={19} />
                  </span>
                  <span className="nav-label">{n.label}</span>
                  {badge(n.id)}
                </button>
              ))}
            </div>
            <div className="col mt">
              <NewGameButton />
            </div>
          </div>
        </>
      )}
      <nav className="mobile-nav" aria-label="Разделы игры">
        {main.map((n) => (
          <button key={n.id} className={screen === n.id && !more ? 'active' : ''} onClick={() => go(n.id)} aria-current={screen === n.id ? 'page' : undefined}>
            <span className="nav-ico">
              <Icon name={n.icon} size={21} />
            </span>
            <span className="lbl">{n.short}</span>
          </button>
        ))}
        <button className={restActive || more ? 'active' : ''} onClick={() => setMore((v) => !v)} aria-expanded={more}>
          <span className="nav-ico">
            <Icon name="more" size={21} />
          </span>
          <span className="lbl">Ещё</span>
          {rest.some((n) => badge(n.id)) && <span className="nav-badge ready" />}
        </button>
      </nav>
    </>
  );
}

export function App() {
  const s = useGame();
  const { screen, storeId, simOpen } = useUi();
  const { collapsed } = usePrefs();
  useEffect(() => {
    if (!getStore(s, storeId)) ui.setStore(s.stores[0]!.id);
  }, [s, storeId]);
  useEffect(() => {
    const n = NAV.find((x) => x.id === screen);
    document.title = n ? `${n.label} · От ларька до торговой сети` : 'От ларька до торговой сети';
  }, [screen]);
  return (
    <div className={`app ${collapsed ? 'collapsed' : ''}`}>
      <Sidebar />
      <div className="main">
        <TopBar />
        {game.loadError && <div className="alert err app-alert">{game.loadError}</div>}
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
