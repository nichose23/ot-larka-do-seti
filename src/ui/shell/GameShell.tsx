// Полноэкранная игровая оболочка: мир магазина на весь экран и слои интерфейса поверх него.
// Слои: мир → HUD → цель → dock → окно раздела → уведомления → обучение → модальные окна.
// Окно раздела и лента событий не резервируют место: мир всегда занимает весь экран.
import { useEffect, useMemo, useState } from 'react';
import { getStore } from '../../engine/game';
import { game, useGame } from '../../state/gameStore';
import { Toasts } from '../components/common';
import { SimulationModal } from '../components/SimulationModal';
import { ui, useUi } from '../uiStore';
import { World, type Insets } from '../world/World';
import { DOCK, Dock, openDockItem } from './Dock';
import { GoalTracker, StageBanner } from './GoalTracker';
import { Hud } from './Hud';
import { NotificationsLayer } from './GameNotifications';
import { EventsFeed } from './EventsFeed';
import { DayReceipt, MoreSheet, SettingsPopover, StoresMenu } from './Overlays';
import { PANELS, PanelHost } from './PanelHost';
import { TutorialLayer } from './GameTutorialLayer';

/** Размер окна для раскладки слоёв (значения совпадают с медиазапросами в styles.css). */
function useViewport(): { w: number; h: number } {
  const [v, setV] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const h = () => setV((p) => (p.w === window.innerWidth && p.h === window.innerHeight ? p : { w: window.innerWidth, h: window.innerHeight }));
    window.addEventListener('resize', h);
    window.visualViewport?.addEventListener('resize', h);
    return () => {
      window.removeEventListener('resize', h);
      window.visualViewport?.removeEventListener('resize', h);
    };
  }, []);
  return v;
}

/** Какая часть мира перекрыта HUD, целью и dock — камера сцены вписывает здание в оставшееся место.
 *  Окна разделов и лента событий открываются поверх мира и не уменьшают его. */
function worldInsets(w: number): Insets {
  const mobile = w <= 899;
  const gap = mobile ? 8 : 12;
  const hudH = mobile ? 92 : 64;
  const dockH = mobile ? 60 : 72;
  const goalW = w <= 1100 ? 252 : 288;
  return {
    top: hudH + gap + (mobile ? 44 : 4),
    bottom: mobile ? dockH + 4 : dockH + gap * 2,
    left: mobile ? 0 : goalW + gap * 2,
    right: 0,
  };
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/** Клавиши: Esc закрывает окно или панель, 1–9 открывают разделы, пробел — пауза. */
function useHotkeys(): void {
  useEffect(() => {
    let lastSpeed = game.speed || 1;
    const h = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const st = ui.get();
      if (e.key === 'Escape') {
        if (st.overlay) ui.setOverlay(null);
        else if (st.screen) ui.close();
        return;
      }
      if (isTyping(e.target) || document.querySelector('.modal-back')) return;
      const item = DOCK.find((d) => d.key === e.key);
      if (item) {
        e.preventDefault();
        if (item.id !== null && st.screen === item.id) ui.close();
        else openDockItem(item);
        return;
      }
      if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (game.speed === 0) game.setSpeed(lastSpeed as typeof game.speed);
        else {
          lastSpeed = game.speed;
          game.setSpeed(0);
        }
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
}

export function GameShell() {
  const s = useGame();
  const { screen, storeId, simOpen, overlay } = useUi();
  const { w } = useViewport();
  const panelOpen = screen !== null;
  const ins = worldInsets(w);
  const insets = useMemo(() => ins, [ins.top, ins.right, ins.bottom, ins.left]); // eslint-disable-line react-hooks/exhaustive-deps
  useHotkeys();

  useEffect(() => {
    if (!getStore(s, storeId)) ui.setStore(s.stores[0]!.id);
  }, [s, storeId]);
  useEffect(() => {
    document.title = screen ? `${PANELS[screen].title} · Копеечка` : 'Копеечка — от ларька до торговой сети';
  }, [screen]);

  return (
    // hud-pop: открыто окно HUD (уведомления, события, настройки, магазины) — HUD поднимается над подложкой окна,
    // чтобы одним нажатием переключаться между «Уведомлениями» и «Событиями» или закрыть окно его же кнопкой
    <div className={`game${panelOpen ? ' panel-open' : ''}${overlay && overlay !== 'more' ? ' hud-pop' : ''}`}>
      <div className="world">
        <World insets={insets} />
      </div>
      <Hud />
      <GoalTracker />
      <Dock />
      <PanelHost />
      {game.loadError && <div className="alert err app-alert">{game.loadError}</div>}
      <DayReceipt />
      <NotificationsLayer />
      <StoresMenu />
      <EventsFeed />
      <SettingsPopover />
      <MoreSheet />
      <TutorialLayer />
      <StageBanner />
      {simOpen && <SimulationModal onClose={() => ui.setSimOpen(false)} />}
      <Toasts />
    </div>
  );
}
