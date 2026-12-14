// Игровые уведомления: колокольчик в HUD, всплывающие карточки и центр уведомлений.
// Логика и стор — в notifications.ts; здесь только отображение.
import { useEffect } from 'react';
import { Icon } from '../components/Icon';
import { ui, useUi } from '../uiStore';
import { notifications, notifTime, useNotifications, useUnreadCount, type Notif, type NotifAction } from './notificationStore';
import './notifications.css';

export { useUnreadCount };

/** Кнопка уведомлений для HUD. */
export function NotificationBell() {
  const count = useUnreadCount();
  const { overlay } = useUi();
  const open = overlay === 'notifications';
  const label = count > 0 ? `Уведомления: непрочитанных ${count}` : 'Уведомления';
  return (
    <button
      type="button"
      className={`hud-btn${open ? ' on' : ''}`}
      data-tut="bell"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-haspopup="dialog"
      onClick={() => ui.setOverlay(open ? null : 'notifications')}
    >
      <Icon name="bell" />
      {count > 0 && <span className="count-badge">{count > 99 ? '99+' : count}</span>}
    </button>
  );
}

function Actions({ n, compact }: { n: Notif; compact?: boolean }) {
  if (!n.actions.length || n.resolved) return null;
  return (
    <div className="notif-actions">
      {n.actions.map((a: NotifAction, i) => (
        <button
          key={`${a.type}-${i}`}
          type="button"
          className={`btn ${compact ? 'xs' : 'sm'}${i === 0 ? ' primary' : ''}`}
          onClick={() => notifications.act(n.key, a)}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}

function NotifList({ n }: { n: Notif }) {
  if (!n.list?.length) return null;
  const shown = n.list.slice(-6);
  const more = n.list.length - shown.length;
  return (
    <ul className="notif-list">
      {shown.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
      {more > 0 && <li className="notif-list-more">и ещё {more}</li>}
    </ul>
  );
}

function PopupCard({ n }: { n: Notif }) {
  return (
    <div className={`plate notif-card ${n.kind}`} role={n.kind === 'danger' ? 'alert' : 'status'}>
      <div className="notif-top">
        <span className="notif-ico">
          <Icon name={n.icon} size={18} />
        </span>
        <div className="notif-main">
          <div className="notif-title">{n.title}</div>
          <div className="notif-body">{n.body}</div>
          {n.key.startsWith('outmany:') || n.key.startsWith('lowmany:') ? <NotifList n={n} /> : null}
          <div className="notif-meta">{notifTime(n)}</div>
        </div>
        <button type="button" className="icon-btn notif-x" aria-label="Закрыть уведомление" title="Закрыть" onClick={() => notifications.closePopup(n.key)}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <Actions n={n} />
    </div>
  );
}

function CenterRow({ n }: { n: Notif }) {
  return (
    <div className={`notif-row ${n.kind}${n.read ? '' : ' unread'}${n.resolved ? ' resolved' : ''}`} onMouseEnter={() => !n.read && notifications.markRead(n.key)}>
      <span className={`notif-ico ${n.kind}`}>
        <Icon name={n.resolved ? 'check' : n.icon} size={16} />
      </span>
      <div className="notif-main">
        <div className="notif-title">{n.title}</div>
        <div className="notif-body">{n.resolved ? `${n.body} Решено.` : n.body}</div>
        <NotifList n={n} />
        <div className="notif-meta">{notifTime(n)}</div>
        <Actions n={n} compact />
      </div>
      <button type="button" className="icon-btn notif-x" aria-label="Убрать уведомление" title="Убрать" onClick={() => notifications.dismiss(n.key)}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

function NotificationCenter() {
  const { items, unread } = useNotifications();
  const close = () => ui.setOverlay(null);
  const needs = items.filter((n) => n.actionable && !n.resolved);
  const events = items.filter((n) => !(n.actionable && !n.resolved));
  return (
    <>
      <div className="click-catch" onClick={close} />
      <div className="plate popover notif-center" role="dialog" aria-label="Уведомления">
        <div className="popover-head">
          <h2>Уведомления</h2>
          <div className="notif-head-actions">
            <button type="button" className="btn ghost xs" disabled={unread === 0} onClick={() => notifications.markAllRead()}>
              Прочитать все
            </button>
            <button type="button" className="icon-btn" aria-label="Закрыть" title="Закрыть" onClick={close}>
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
        {items.length === 0 && (
          <div className="notif-empty">
            <Icon name="check" size={18} />
            <span>Пока всё спокойно. Здесь появятся нехватка товаров, сбои автозаказа и важные события.</span>
          </div>
        )}
        {needs.length > 0 && (
          <>
            <div className="notif-group-title">Требуют действия · {needs.length}</div>
            {needs.map((n) => (
              <CenterRow key={n.key} n={n} />
            ))}
          </>
        )}
        {events.length > 0 && (
          <>
            <div className="notif-group-title">События</div>
            {events.map((n) => (
              <CenterRow key={n.key} n={n} />
            ))}
          </>
        )}
      </div>
    </>
  );
}

/** Монтируется один раз в оболочке: наблюдатель за игрой, стек карточек и центр уведомлений. */
export function NotificationsLayer() {
  const { overlay } = useUi();
  const { items, popups } = useNotifications();
  const open = overlay === 'notifications';

  useEffect(() => notifications.start(), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        ui.setOverlay(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const byKey = new Map(items.map((n) => [n.key, n]));
  // Новые карточки сверху; при открытом центре стек не показываем — всё видно в списке
  const cards = open ? [] : popups.map((k) => byKey.get(k)).filter((n): n is Notif => !!n).reverse();

  return (
    <>
      {cards.length > 0 && (
        <div className="notif-stack" aria-live="polite">
          {cards.map((n) => (
            <PopupCard key={n.key} n={n} />
          ))}
        </div>
      )}
      {open && <NotificationCenter />}
    </>
  );
}
