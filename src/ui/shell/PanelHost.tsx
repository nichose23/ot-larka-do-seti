// Хост игровых панелей: раздел открывается окном по центру свободной области сцены
// (между HUD и dock), мир под ним не сжимается и не сдвигается, только притемняется.
// На телефоне окно занимает весь экран с учётом безопасных зон.
// Одновременно открыто одно окно, Esc и кнопка «Закрыть» возвращают к миру.
import { useEffect, useRef, type ComponentType } from 'react';
import { getStore } from '../../engine/game';
import { useGame } from '../../state/gameStore';
import { Icon, type IconName } from '../components/Icon';
import { ui, useUi, type Screen } from '../uiStore';
import { AnalyticsScreen } from '../screens/AnalyticsScreen';
import { AutomationScreen } from '../screens/AutomationScreen';
import { FinanceScreen } from '../screens/FinanceScreen';
import { GrowthScreen } from '../screens/GrowthScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { JournalScreen } from '../screens/JournalScreen';
import { ProductsScreen } from '../screens/ProductsScreen';
import { StaffScreen } from '../screens/StaffScreen';
import { TradeScreen } from '../screens/TradeScreen';

/** md — карточки и формы, lg — разделы с таблицами (окно занимает всю высоту свободной области). */
export type WindowSize = 'md' | 'lg';

interface PanelDef {
  title: string;
  sub: string;
  icon: IconName;
  C: ComponentType;
  size: WindowSize;
  /** раздел про всю сеть, а не про один магазин */
  network?: boolean;
}

export const PANELS: Record<Screen, PanelDef> = {
  home: { title: 'Магазин', sub: 'Сегодня, полки и быстрые действия', icon: 'store', C: HomeScreen, size: 'md' },
  trade: { title: 'Поставки и касса', sub: 'Заказ товара у поставщиков и ручная продажа', icon: 'truck', C: TradeScreen, size: 'lg' },
  products: { title: 'Склад', sub: 'Товары, цены и остатки', icon: 'shelves', C: ProductsScreen, size: 'lg' },
  finance: { title: 'Финансы', sub: 'Книга владельца: балансы, прибыль, переводы', icon: 'wallet', C: FinanceScreen, size: 'lg' },
  journal: { title: 'Журнал операций', sub: 'История и сверка', icon: 'journal', C: JournalScreen, size: 'lg', network: true },
  automation: { title: 'Автозаказ', sub: 'Правила снабжения', icon: 'bot', C: AutomationScreen, size: 'lg' },
  analytics: { title: 'Аналитика', sub: 'Спрос и статистика бизнеса', icon: 'chart', C: AnalyticsScreen, size: 'lg', network: true },
  growth: { title: 'Развитие', sub: 'План расширения: ларёк, магазин, сеть', icon: 'rocket', C: GrowthScreen, size: 'lg', network: true },
  staff: { title: 'Персонал', sub: 'Найм, зарплаты и закупщик', icon: 'users', C: StaffScreen, size: 'md' },
};

export function PanelHost() {
  const s = useGame();
  const { screen, storeId } = useUi();
  const bodyRef = useRef<HTMLDivElement>(null);
  const winRef = useRef<HTMLElement>(null);
  const open = screen !== null;

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [screen]);

  // Фокус переходит в окно при открытии и возвращается на прежний элемент после закрытия
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement as HTMLElement | null;
    winRef.current?.focus({ preventScroll: true });
    return () => {
      if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
    };
  }, [open]);

  if (!screen) return null;
  const def = PANELS[screen];
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const { C } = def;
  return (
    <>
      <div className="window-back" onClick={() => ui.close()} aria-hidden="true" />
      <div className="window-layer">
        <section ref={winRef} tabIndex={-1} className={`plate game-window ${def.size}`} role="dialog" aria-modal="false" aria-labelledby="win-title" data-panel={screen}>
          <div className="win-head">
            <span className="win-ico" aria-hidden="true">
              <Icon name={def.icon} size={19} />
            </span>
            <div className="grow" style={{ minWidth: 0 }}>
              <h2 className="win-title" id="win-title">
                {def.title}
              </h2>
              <div className="win-sub">{def.network && s.stores.length > 1 ? `${def.sub} · вся сеть` : `${store.name} · ${def.sub}`}</div>
            </div>
            {s.stores.length > 1 && !def.network && (
              <select className="select sm win-store" value={store.id} onChange={(e) => ui.setStore(e.target.value)} aria-label="Магазин">
                {s.stores.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="icon-btn ghost win-close" onClick={() => ui.close()} aria-label="Закрыть окно" title="Закрыть (Esc)">
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="win-body" ref={bodyRef} key={screen}>
            <C />
          </div>
        </section>
      </div>
    </>
  );
}
