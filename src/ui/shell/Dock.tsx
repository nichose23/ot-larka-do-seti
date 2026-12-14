// Нижняя игровая панель разделов (dock). На телефоне — 4 главных раздела и «Ещё».
import { getStore } from '../../engine/game';
import { stageGoal, staffCount } from '../../engine/progression';
import { useGame } from '../../state/gameStore';
import { Icon, type IconName } from '../components/Icon';
import { ui, useUi, type Screen } from '../uiStore';

export interface DockItem {
  /** null — вернуться к миру магазина */
  id: Screen | null;
  label: string;
  title: string;
  icon: IconName;
  key: string;
  /** только в листе «Ещё» на телефоне */
  extra?: boolean;
  sepBefore?: boolean;
}

export const DOCK: DockItem[] = [
  { id: null, label: 'Магазин', title: 'Вернуться к магазину', icon: 'store', key: '1' },
  { id: 'trade', label: 'Поставки', title: 'Заказ товара у поставщиков и касса', icon: 'truck', key: '2' },
  { id: 'products', label: 'Склад', title: 'Товары, цены и остатки', icon: 'shelves', key: '3' },
  { id: 'finance', label: 'Финансы', title: 'Балансы, прибыль, изъятие, вложения и переводы', icon: 'wallet', key: '4' },
  { id: 'journal', label: 'Журнал', title: 'История операций и сверка', icon: 'journal', key: '5', extra: true, sepBefore: true },
  { id: 'automation', label: 'Автозаказ', title: 'Правила автоматического снабжения', icon: 'bot', key: '6', extra: true },
  { id: 'analytics', label: 'Аналитика', title: 'Спрос и статистика', icon: 'chart', key: '7', extra: true },
  { id: 'staff', label: 'Персонал', title: 'Найм и увольнение сотрудников', icon: 'users', key: '8', extra: true, sepBefore: true },
  { id: 'growth', label: 'Развитие', title: 'Расширение бизнеса и новые точки', icon: 'rocket', key: '9', extra: true },
];

export function openDockItem(it: DockItem): void {
  if (it.id === null) {
    ui.close();
    ui.setOverlay(null);
  } else ui.go(it.id);
}

/** Значки на кнопках: готовность к расширению, товары на нуле, отсутствие персонала, включённые правила. */
export function useDockBadges(): (id: Screen | null) => JSX.Element | null {
  const s = useGame();
  const { storeId } = useUi();
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const goal = stageGoal(s);
  const out = store.assortment.filter((pid) => (store.inventory[pid]?.qty ?? 0) === 0).length;
  const everStocked = store.assortment.length > 0 && Object.keys(store.inventory).length > 0;
  const rules = s.rules.filter((r) => r.enabled && r.storeId === store.id).length;
  return (id) => {
    if (id === 'growth' && goal?.ready) return <span className="dot-badge" title="Можно расширяться" />;
    if (id === 'products' && everStocked && out > 0) return <span className="num-badge" title={`Нет в наличии: ${out}`}>{out}</span>;
    if (id === 'staff' && s.stage === 2 && staffCount(s) === 0) return <span className="dot-badge" title="Для цели нужен хотя бы один сотрудник" />;
    if (id === 'automation' && rules > 0) return <span className="dot-badge ok" title={`Включено правил: ${rules}`} />;
    return null;
  };
}

export function DockButton({ it, active, badge, onClick }: { it: DockItem; active: boolean; badge: JSX.Element | null; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`dock-btn ${it.extra ? 'extra' : ''} ${active ? 'on' : ''}`}
      onClick={onClick}
      title={`${it.title} (клавиша ${it.key})`}
      aria-current={active ? 'page' : undefined}
      data-tut={it.id ? `dock-${it.id}` : 'dock-world'}
    >
      <Icon name={it.icon} size={21} />
      <span className="dock-label">{it.label}</span>
      {badge}
    </button>
  );
}

export function Dock() {
  const { screen, overlay } = useUi();
  const badge = useDockBadges();
  const extraActive = DOCK.some((d) => d.extra && d.id === screen);
  const extraBadge = DOCK.some((d) => d.extra && badge(d.id));
  return (
    <nav className="plate dock" aria-label="Разделы игры">
      {DOCK.map((it) => (
        <span key={it.label} style={{ display: 'contents' }}>
          {it.sepBefore && <span className="dock-sep" aria-hidden="true" />}
          <DockButton it={it} active={it.id === null ? screen === null || screen === 'home' : screen === it.id} badge={badge(it.id)} onClick={() => openDockItem(it)} />
        </span>
      ))}
      <button
        type="button"
        className={`dock-btn more ${overlay === 'more' || extraActive ? 'on' : ''}`}
        onClick={() => ui.setOverlay(overlay === 'more' ? null : 'more')}
        aria-expanded={overlay === 'more'}
        data-tut="dock-more"
        title="Другие разделы"
      >
        <Icon name="more" size={21} />
        <span className="dock-label">Ещё</span>
        {extraBadge && <span className="dot-badge" />}
      </button>
    </nav>
  );
}
