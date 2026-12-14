// Лента событий: история того, что происходило в магазине (продажи, поставки, работа закупщика и автозаказа).
// По умолчанию закрыта и не занимает места на экране; открывается кнопкой «События» в HUD.
// Срочное (нехватка денег, пустые полки) приходит в центр уведомлений, а здесь остаётся история.
import { useEffect, useState } from 'react';
import { getStore } from '../../engine/game';
import type { GameEvent, GameState } from '../../engine/types';
import { fmtTime } from '../../engine/util';
import { useGame } from '../../state/gameStore';
import { Money, Seg } from '../components/common';
import { Icon } from '../components/Icon';
import { ui, useUi } from '../uiStore';

/** События, о которых стоит знать: по ним на кнопке появляется отметка «есть новое». */
const IMPORTANT: ReadonlySet<GameEvent['kind']> = new Set(['stockout', 'automation_fail', 'buyer_fail', 'warning', 'stage', 'store']);
/** Частые события, которые можно скрыть фильтром «Без продаж». */
const ROUTINE: ReadonlySet<GameEvent['kind']> = new Set(['sale', 'queue', 'demand']);
const LIMIT = 80;

type Scope = 'store' | 'all';
type Kind = 'all' | 'main';

function lastEventId(s: GameState): number {
  return s.events.length ? s.events[s.events.length - 1]!.id : 0;
}

function forStore(s: GameState, e: GameEvent, storeId: string): boolean {
  return s.stores.length === 1 || !e.storeId || e.storeId === storeId;
}

/** Есть ли важные события выбранной точки, которых игрок ещё не видел в ленте. */
export function useEventsUnread(): boolean {
  const s = useGame();
  const { storeId, eventsSeen } = useUi();
  const maxId = lastEventId(s);
  useEffect(() => {
    // При запуске и после новой игры всё, что уже было, считается просмотренным
    if (eventsSeen === null || maxId < eventsSeen) ui.setEventsSeen(maxId);
  }, [eventsSeen, maxId]);
  if (eventsSeen === null || maxId <= eventsSeen) return false;
  return s.events.some((e) => e.id > eventsSeen && IMPORTANT.has(e.kind) && forStore(s, e, storeId));
}

export function EventsButton() {
  const { overlay } = useUi();
  const unread = useEventsUnread();
  const open = overlay === 'events';
  const label = unread ? 'События: есть новые важные' : 'События';
  return (
    <button
      type="button"
      className={`hud-btn hud-btn-text${open ? ' on' : ''}`}
      data-tut="events"
      aria-label={label}
      title="Лента событий: продажи, поставки, работа закупщика"
      aria-expanded={open}
      aria-haspopup="dialog"
      onClick={() => ui.setOverlay(open ? null : 'events')}
    >
      <Icon name="list" size={18} />
      <span className="hud-btn-label">События</span>
      {unread && <span className="unread-dot" aria-hidden="true" />}
    </button>
  );
}

export function EventsFeed() {
  const s = useGame();
  const { overlay, storeId } = useUi();
  const [scope, setScope] = useState<Scope>('store');
  const [kind, setKind] = useState<Kind>('all');
  const open = overlay === 'events';
  const maxId = lastEventId(s);
  useEffect(() => {
    if (open) ui.markEventsSeen(maxId);
  }, [open, maxId]);
  if (!open) return null;

  const store = getStore(s, storeId) ?? s.stores[0]!;
  const multi = s.stores.length > 1;
  const all = multi && scope === 'all';
  const names = new Map(s.stores.map((x) => [x.id, x.name]));
  const list = s.events
    .filter((e) => (all || forStore(s, e, store.id)) && (kind === 'all' || !ROUTINE.has(e.kind)))
    .slice(-LIMIT)
    .reverse();

  return (
    <>
      <div className="click-catch" onClick={() => ui.setOverlay(null)} />
      <div className="plate popover events-pop" role="dialog" aria-label="Лента событий">
        <div className="popover-head">
          <div style={{ minWidth: 0 }}>
            <h2>События</h2>
            <div className="tiny dim ellipsis">{all ? 'Вся сеть' : store.name} · сначала новые</div>
          </div>
          <button type="button" className="icon-btn ghost" onClick={() => ui.setOverlay(null)} aria-label="Закрыть ленту событий" title="Закрыть (Esc)">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="events-filters">
          {multi && (
            <Seg<Scope>
              value={scope}
              onChange={setScope}
              options={[
                { value: 'store', label: 'Эта точка' },
                { value: 'all', label: 'Вся сеть' },
              ]}
            />
          )}
          <Seg<Kind>
            value={kind}
            onChange={setKind}
            options={[
              { value: 'all', label: 'Все' },
              { value: 'main', label: 'Без продаж' },
            ]}
          />
        </div>
        <div className="events-list">
          {list.length === 0 && <div className="tiny dim events-empty">Пока тихо. Закупите товар и запустите время.</div>}
          {list.map((e) => (
            <div key={e.id} className={`event-row ${e.kind}`}>
              <span className="t">
                {e.day === s.day ? fmtTime(e.minute) : `Д${e.day} ${fmtTime(e.minute)}`}
              </span>
              <span className="txt">
                {all && e.storeId && <b className="event-store">{names.get(e.storeId) ?? e.storeId} · </b>}
                {e.text}
              </span>
              {e.amount !== undefined && e.kind !== 'day' ? <Money k={e.amount} sign colored className="tiny" /> : <span />}
            </div>
          ))}
        </div>
        <div className="events-foot">
          <span className="tiny dim">Последние {LIMIT} событий. Полная история — в журнале.</span>
          <button type="button" className="btn xs" onClick={() => ui.openJournal({})}>
            <Icon name="journal" size={14} />
            Журнал
          </button>
        </div>
      </div>
    </>
  );
}
