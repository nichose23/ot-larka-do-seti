// Хост игровых панелей: раздел открывается поверх мира (справа на десктопе, снизу на телефоне).
// Мир и время продолжают идти, закрытие возвращает к тому же игровому состоянию.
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

interface PanelDef {
  title: string;
  sub: string;
  icon: IconName;
  C: ComponentType;
  /** раздел про всю сеть, а не про один магазин */
  network?: boolean;
}

export const PANELS: Record<Screen, PanelDef> = {
  home: { title: 'Магазин', sub: 'Сегодня, полки и быстрые действия', icon: 'store', C: HomeScreen },
  trade: { title: 'Поставки и касса', sub: 'Заказ товара у поставщиков и ручная продажа', icon: 'truck', C: TradeScreen },
  products: { title: 'Склад', sub: 'Товары, цены и остатки', icon: 'shelves', C: ProductsScreen },
  finance: { title: 'Финансы', sub: 'Книга владельца: балансы, прибыль, переводы', icon: 'wallet', C: FinanceScreen },
  journal: { title: 'Журнал операций', sub: 'История и сверка', icon: 'journal', C: JournalScreen, network: true },
  automation: { title: 'Автозаказ', sub: 'Правила снабжения', icon: 'bot', C: AutomationScreen },
  analytics: { title: 'Аналитика', sub: 'Спрос и статистика бизнеса', icon: 'chart', C: AnalyticsScreen, network: true },
  growth: { title: 'Развитие', sub: 'План расширения: ларёк, магазин, сеть', icon: 'rocket', C: GrowthScreen, network: true },
  staff: { title: 'Персонал', sub: 'Найм, зарплаты и увольнение', icon: 'users', C: StaffScreen },
};

export function PanelHost() {
  const s = useGame();
  const { screen, storeId } = useUi();
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [screen]);
  if (!screen) return null;
  const def = PANELS[screen];
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const { C } = def;
  return (
    <>
      <div className="sheet-back panel-back" onClick={() => ui.close()} aria-hidden="true" />
      <section className="plate drawer" role="dialog" aria-label={def.title}>
        <div className="sheet-grip" aria-hidden="true" />
        <div className="drawer-head">
          <span className="drawer-ico" aria-hidden="true">
            <Icon name={def.icon} size={19} />
          </span>
          <div className="grow">
            <div className="drawer-title">{def.title}</div>
            <div className="drawer-sub">{def.network && s.stores.length > 1 ? `${def.sub} · вся сеть` : `${store.name} · ${def.sub}`}</div>
          </div>
          {s.stores.length > 1 && !def.network && (
            <select className="select sm drawer-store" value={store.id} onChange={(e) => ui.setStore(e.target.value)} aria-label="Магазин">
              {s.stores.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          )}
          <button type="button" className="icon-btn ghost" onClick={() => ui.close()} aria-label="Закрыть панель" title="Закрыть (Esc)">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="drawer-body" ref={bodyRef} key={screen}>
          <C />
        </div>
      </section>
    </>
  );
}
