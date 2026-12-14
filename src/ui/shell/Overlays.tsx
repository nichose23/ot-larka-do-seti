// Всплывающие игровые окна оболочки: выбор магазина, настройки, лист «Ещё» и чек закрытия дня.
// Лента событий живёт в EventsFeed.tsx.
import { useEffect, useMemo, useRef, useState } from 'react';
import { FORMATS, MAX_STORES } from '../../engine/catalog';
import { computeMetrics } from '../../engine/finance';
import { getStore, minutesToClose } from '../../engine/game';
import { fmtMoney, fmtNum } from '../../engine/util';
import { game, useGame } from '../../state/gameStore';
import { Modal, Seg, Toggle } from '../components/common';
import { FORMAT_ICON } from '../components/entityIcons';
import { Icon } from '../components/Icon';
import { THEME_LABEL, uiPrefs, usePrefs, type ThemePref } from '../prefs';
import { ui, useUi } from '../uiStore';
import { DOCK, DockButton, openDockItem, useDockBadges } from './Dock';
import { closeShift } from './Hud';
import { tutorial } from './tutorialStore';

// ───── Полноэкранный режим браузера (дополнительно к полноэкранной вёрстке) ─────
export function useFullscreen(): [boolean, () => void] {
  const [on, setOn] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
  useEffect(() => {
    const h = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => ui.toast('warn', 'Браузер не разрешил полноэкранный режим'));
  };
  return [on, toggle];
}

// ───── Выбор магазина и карта района ─────
export function StoresMenu() {
  const s = useGame();
  const { overlay, storeId, view } = useUi();
  if (overlay !== 'stores') return null;
  const pick = (id: string) => {
    ui.setStore(id);
    ui.setView('store');
    ui.setOverlay(null);
  };
  return (
    <>
      <div className="click-catch" onClick={() => ui.setOverlay(null)} />
      <div className="plate popover stores-pop" role="dialog" aria-label="Магазины">
        <div className="popover-head">
          <h2>{s.stores.length > 1 ? 'Торговая сеть' : 'Магазин'}</h2>
          <button type="button" className="icon-btn ghost" onClick={() => ui.setOverlay(null)} aria-label="Закрыть">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="col" style={{ gap: 6 }}>
          {s.stores.map((st) => (
            <button key={st.id} type="button" className={`loc store-row ${st.id === storeId && view !== 'map' ? 'on' : ''}`} onClick={() => pick(st.id)}>
              <span className="row" style={{ gap: 10 }}>
                <span className="store-mark sm" aria-hidden="true">
                  <Icon name={FORMAT_ICON[st.format]} size={16} />
                </span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <b className="ellipsis">{st.name}</b>
                  <span className="tiny dim ellipsis" style={{ display: 'block' }}>
                    {FORMATS[st.format].name} · {st.district}
                  </span>
                </span>
                <span className="num small">{fmtMoney(st.cash)}</span>
              </span>
            </button>
          ))}
          {s.stage >= 3 && (
            <button type="button" className={`btn ${view === 'map' ? 'primary' : ''}`} onClick={() => (ui.setView(view === 'map' ? 'store' : 'map'), ui.setOverlay(null))}>
              <Icon name="map" size={16} />
              {view === 'map' ? 'Вернуться в магазин' : 'Карта района'}
            </button>
          )}
          <div className="row wrap">
            <button type="button" className="btn sm" onClick={() => ui.go('home')}>
              <Icon name="store" size={15} />
              Панель магазина
            </button>
            {s.stage >= 3 && s.stores.length < MAX_STORES && (
              <button type="button" className="btn sm" onClick={() => ui.openGrowth({})}>
                <Icon name="plus" size={15} />
                Новая точка
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ───── Настройки ─────
function NewGameRow() {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="settings-row">
      <div>
        <div className="bold">Новая игра</div>
        <div className="tiny dim">Удаляет весь прогресс</div>
      </div>
      <button type="button" className="btn sm danger" onClick={() => setConfirm(true)}>
        <Icon name="reset" size={15} />
        Начать заново
      </button>
      {confirm && (
        <Modal title="Начать новую игру?" onClose={() => setConfirm(false)}>
          <div className="alert warn">Весь прогресс будет удалён: магазины, деньги, журнал операций и правила автоматизации. Обучение начнётся заново.</div>
          <div className="row mt" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setConfirm(false)}>
              Отмена
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                setConfirm(false);
                ui.setOverlay(null);
                ui.close();
                void game.newGame().then(() => {
                  ui.setStore('S1');
                  ui.setView('store');
                  tutorial.restart();
                  ui.toast('ok', 'Новая игра начата');
                });
              }}
            >
              Да, начать
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function SettingsPopover() {
  useGame();
  const { overlay } = useUi();
  const { theme, hideDayReceipt } = usePrefs();
  const [fs, toggleFs] = useFullscreen();
  if (overlay !== 'settings') return null;
  const st = game.saveStatus;
  const saveText = st === 'saved' ? 'Сохранено' : st === 'saving' ? 'Сохранение…' : st === 'dirty' ? 'Есть изменения' : 'Ошибка сохранения';
  return (
    <>
      <div className="click-catch" onClick={() => ui.setOverlay(null)} />
      <div className="plate popover" role="dialog" aria-label="Настройки">
        <div className="popover-head">
          <h2>Настройки</h2>
          <button type="button" className="icon-btn ghost" onClick={() => ui.setOverlay(null)} aria-label="Закрыть">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="settings-list">
          <div className="settings-row">
            <div className="bold">Тема</div>
            <Seg<ThemePref>
              value={theme}
              onChange={(v) => uiPrefs.setTheme(v)}
              options={(['system', 'light', 'dark'] as ThemePref[]).map((v) => ({ value: v, label: v === 'system' ? 'Авто' : THEME_LABEL[v] }))}
            />
          </div>
          <div className="settings-row">
            <div>
              <div className="bold">Полноэкранный режим</div>
              <div className="tiny dim">Скрыть панели браузера</div>
            </div>
            <Toggle on={fs} onChange={() => toggleFs()} label="Полноэкранный режим" />
          </div>
          <div className="settings-row">
            <div>
              <div className="bold" id="pref-hide-receipt">
                Скрывать итоги дня
              </div>
              <div className="tiny dim">Не показывать всплывающий чек после завершения игрового дня. Та же галочка есть в самом чеке</div>
            </div>
            <Toggle on={hideDayReceipt} onChange={(v) => uiPrefs.setHideDayReceipt(v)} label="Скрывать итоги дня" />
          </div>
          <div className="settings-row">
            <div>
              <div className="bold">Автосохранение</div>
              <div className="tiny dim">
                {saveText}
                {game.lastSavedAt ? ` · ${new Date(game.lastSavedAt).toLocaleTimeString('ru-RU')}` : ''} · в браузере, каждые 2 с
              </div>
            </div>
            <button type="button" className="btn sm" onClick={() => void game.flush().then(() => ui.toast('ok', 'Прогресс сохранён'))}>
              Сохранить
            </button>
          </div>
          <div className="settings-row">
            <div>
              <div className="bold">Обучение</div>
              <div className="tiny dim">Пять коротких шагов о главном</div>
            </div>
            <button type="button" className="btn sm" onClick={() => (ui.setOverlay(null), tutorial.restart())}>
              <Icon name="help" size={15} />
              Пройти
            </button>
          </div>
          <div className="settings-row">
            <div>
              <div className="bold">Закрыть смену</div>
              <div className="tiny dim">Промотать время до 22:00</div>
            </div>
            <button type="button" className="btn sm" disabled={minutesToClose(game.state!) <= 0} onClick={() => (ui.setOverlay(null), closeShift())}>
              <Icon name="skip" size={15} />
              Закрыть
            </button>
          </div>
          <div className="settings-row">
            <div>
              <div className="bold">Симуляция дней</div>
              <div className="tiny dim">Прогнать несколько дней без анимаций</div>
            </div>
            <button type="button" className="btn sm" onClick={() => ui.setSimOpen(true)}>
              <Icon name="sim" size={15} />
              Открыть
            </button>
          </div>
          <NewGameRow />
        </div>
      </div>
    </>
  );
}

// ───── Лист «Ещё» (телефон) ─────
export function MoreSheet() {
  const { overlay, screen } = useUi();
  const badge = useDockBadges();
  if (overlay !== 'more') return null;
  const items = DOCK.filter((d) => d.extra);
  return (
    <>
      <div className="sheet-back" onClick={() => ui.setOverlay(null)} />
      <div className="plate more-sheet" role="dialog" aria-label="Другие разделы">
        <div className="sheet-grip" />
        <div className="more-grid">
          {items.map((it) => (
            <DockButton key={it.label} it={{ ...it, extra: false }} active={screen === it.id} badge={badge(it.id)} onClick={() => (ui.setOverlay(null), openDockItem(it))} />
          ))}
        </div>
        <div className="row mt" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="btn sm ghost" onClick={() => (ui.setOverlay(null), tutorial.restart())}>
            <Icon name="help" size={15} />
            Помощь
          </button>
          <button type="button" className="btn sm ghost" onClick={() => ui.setOverlay('settings')}>
            <Icon name="settings" size={15} />
            Настройки
          </button>
        </div>
      </div>
    </>
  );
}

// ───── Чек закрытия дня ─────
// «Скрывать итоги дня» — одна настройка uiPrefs.hideDayReceipt: галочку в чеке и переключатель в настройках
// читают через usePrefs() и меняют через uiPrefs.setHideDayReceipt, своего состояния у чека нет.
// Настройка решает только, всплывёт ли чек при закрытии следующего дня; уже открытый чек остаётся на экране,
// чтобы игрок видел, что галочка поставлена. Расчёт итогов и события дня от настройки не зависят.
export function DayReceipt() {
  const s = useGame();
  const { storeId } = useUi();
  const { hideDayReceipt } = usePrefs();
  const lastId = useRef<number | null>(null);
  const [day, setDay] = useState<number | null>(null);
  // Игрок навёл курсор или коснулся чека: автозакрытие отменяется, чек закрывается кнопкой
  const [hold, setHold] = useState(false);
  const created = s.createdAt;
  useEffect(() => {
    lastId.current = null;
    setDay(null);
  }, [created]);
  useEffect(() => {
    const evs = s.events;
    const maxId = evs.length ? evs[evs.length - 1]!.id : 0;
    if (lastId.current === null || game.sim) {
      lastId.current = maxId;
      return;
    }
    if (maxId <= lastId.current) return;
    const fresh = evs.filter((e) => e.id > lastId.current! && e.kind === 'day');
    lastId.current = maxId;
    const last = fresh[fresh.length - 1];
    // «Скрывать итоги дня»: чек не всплывает, итоги остаются в журнале, финансах и ленте событий
    if (!last || uiPrefs.get().hideDayReceipt) return;
    const m = /День (\d+)/.exec(last.text);
    if (m) {
      setHold(false);
      setDay(Number(m[1]));
    }
  });
  useEffect(() => {
    if (day === null || hold) return undefined;
    const t = setTimeout(() => setDay(null), game.speed >= 5 ? 6000 : 12000);
    return () => clearTimeout(t);
  }, [day, hold]);
  const opsLen = s.operations.length;
  const data = useMemo(() => {
    if (day === null) return null;
    const m = computeMetrics(s.operations, null, day, day);
    const buyers = s.stores.reduce((a, st) => a + (st.counters[day]?.buyers ?? 0), 0);
    const lost = s.stores.reduce((a, st) => a + (st.counters[day]?.lostStockout ?? 0) + (st.counters[day]?.lostQueue ?? 0), 0);
    return { m, buyers, lost };
  }, [day, opsLen]); // eslint-disable-line react-hooks/exhaustive-deps
  if (day === null || !data) return null;
  const store = getStore(s, storeId) ?? s.stores[0]!;
  const { m } = data;
  return (
    <div className="receipt" role="status" aria-live="polite" data-testid="day-receipt" onPointerEnter={() => setHold(true)} onFocus={() => setHold(true)}>
      <h3>{s.stores.length > 1 ? 'СЕТЬ «КОПЕЕЧКА»' : store.name.toUpperCase()}</h3>
      <div className="rc-sub">Смена закрыта · день {day}</div>
      <div className="rc-line">
        <span>Чеков</span>
        <span>{fmtNum(m.salesCount)}</span>
      </div>
      <div className="rc-line">
        <span>Покупателей</span>
        <span>{fmtNum(data.buyers)}</span>
      </div>
      {data.lost > 0 && (
        <div className="rc-line">
          <span>Ушли без покупки</span>
          <span>{fmtNum(data.lost)}</span>
        </div>
      )}
      <div className="rc-line">
        <span>Выручка</span>
        <span>{fmtMoney(m.revenue)}</span>
      </div>
      <div className="rc-line">
        <span>Себестоимость</span>
        <span>−{fmtMoney(m.revenue - m.gross)}</span>
      </div>
      <div className="rc-line">
        <span>Расходы</span>
        <span>−{fmtMoney(m.opex)}</span>
      </div>
      <div className="rc-line rc-total">
        <span>{m.net >= 0 ? 'ПРИБЫЛЬ' : 'УБЫТОК'}</span>
        <span>{fmtMoney(m.net)}</span>
      </div>
      <label className="rc-hide">
        <input type="checkbox" checked={hideDayReceipt} onChange={(e) => uiPrefs.setHideDayReceipt(e.target.checked)} data-testid="receipt-hide" />
        <span>Скрывать итоги дня</span>
      </label>
      {hideDayReceipt && <div className="rc-note">Итоги следующих дней не будут всплывать. Вернуть показ можно здесь или в настройках.</div>}
      <div className="rc-actions">
        <button type="button" className="btn sm" onClick={() => (setDay(null), ui.openJournal({ fromDay: day, toDay: day }))}>
          Журнал дня
        </button>
        <button type="button" className="btn sm primary" onClick={() => setDay(null)}>
          Дальше
        </button>
      </div>
    </div>
  );
}
