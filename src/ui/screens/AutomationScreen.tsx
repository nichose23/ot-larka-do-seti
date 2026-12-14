import { useMemo, useState } from 'react';
import { game, useGame } from '../../state/gameStore';
import { ui, useUi } from '../uiStore';
import {
  availableSuppliers,
  copyRuleToAllStores,
  createRule,
  deleteRule,
  getStore,
  isProductUnlocked,
  quotePurchase,
  stockQty,
  toggleRule,
  updateRule,
  type RuleInput,
} from '../../engine/game';
import { ruleLimit } from '../../engine/progression';
import { CATEGORIES, PRODUCTS, PRODUCT_MAP, SUPPLIER_MAP } from '../../engine/catalog';
import { fmtMoney, fmtTime } from '../../engine/util';
import { Card, Kpi, Money, Pager, Toggle, usePaged, PageHeader } from '../components/common';

type ResultFilter = 'all' | 'ok' | 'fail';

function intOrNaN(v: string): number {
  const t = v.trim();
  if (!/^\d+$/.test(t)) return NaN;
  return Number(t);
}

export function AutomationScreen() {
  const s = useGame();
  const { storeId: uiStoreId } = useUi();

  const limit = ruleLimit(s.stage);

  // ---- форма ----
  const defaultStore = getStore(s, uiStoreId) ? uiStoreId : s.stores[0]?.id ?? '';
  const [editId, setEditId] = useState<string | null>(null);
  const [fStore, setFStore] = useState<string>(defaultStore);
  const [fProduct, setFProduct] = useState<string>('');
  const [fSupplier, setFSupplier] = useState<string>('');
  const [fMin, setFMin] = useState<string>('5');
  const [fQty, setFQty] = useState<string>('20');
  const [fEnabled, setFEnabled] = useState<boolean>(true);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const unlocked = PRODUCTS.filter((p) => isProductUnlocked(s, p.id));
  const groups = Object.keys(CATEGORIES)
    .map((cat) => ({ cat, items: unlocked.filter((p) => p.category === cat) }))
    .filter((g) => g.items.length > 0);

  const storeSel = getStore(s, fStore) ? fStore : defaultStore;
  const productSel = unlocked.some((p) => p.id === fProduct) ? fProduct : unlocked[0]?.id ?? '';
  const product = PRODUCT_MAP[productSel];
  const suppliers = availableSuppliers(s).filter((x) => !!product && x.categories.includes(product.category));
  const supplierSel = suppliers.some((x) => x.id === fSupplier) ? fSupplier : suppliers[0]?.id ?? '';
  const minN = intOrNaN(fMin);
  const qtyN = intOrNaN(fQty);
  const formStore = getStore(s, storeSel);
  const curStock = formStore && productSel ? stockQty(formStore, productSel) : 0;

  const quote =
    storeSel && supplierSel && productSel
      ? quotePurchase(s, {
          storeId: storeSel,
          supplierId: supplierSel,
          lines: [{ productId: productSel, qty: Number.isInteger(qtyN) && qtyN > 0 ? qtyN : 0 }],
          source: 'automation',
        })
      : null;

  const resetForm = () => {
    setEditId(null);
    setFStore(defaultStore);
    setFProduct('');
    setFSupplier('');
    setFMin('5');
    setFQty('20');
    setFEnabled(true);
  };

  const submit = () => {
    if (!Number.isInteger(minN) || minN < 1) return ui.toast('err', 'Минимальный остаток — целое число от 1');
    if (!Number.isInteger(qtyN) || qtyN < 1) return ui.toast('err', 'Количество для заказа — целое число от 1');
    const input: RuleInput = { storeId: storeSel, productId: productSel, supplierId: supplierSel, minStock: minN, orderQty: qtyN, enabled: fEnabled };
    const r = editId ? game.act((st) => updateRule(st, editId, input)) : game.act((st) => createRule(st, input));
    if (!r.ok) {
      ui.toast('err', r.error ?? 'Ошибка');
      return;
    }
    ui.toast('ok', editId ? 'Правило сохранено' : 'Правило создано');
    resetForm();
  };

  const startEdit = (id: string) => {
    const r = s.rules.find((x) => x.id === id);
    if (!r) return;
    setEditId(r.id);
    setFStore(r.storeId);
    setFProduct(r.productId);
    setFSupplier(r.supplierId);
    setFMin(String(r.minStock));
    setFQty(String(r.orderQty));
    setFEnabled(r.enabled);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onDelete = (id: string) => {
    if (confirmDel !== id) {
      setConfirmDel(id);
      return;
    }
    setConfirmDel(null);
    game.act((st) => deleteRule(st, id));
    if (editId === id) resetForm();
    ui.toast('ok', 'Правило удалено');
  };

  const onCopy = (id: string) => {
    const r = game.act((st) => copyRuleToAllStores(st, id));
    if (!r.ok) ui.toast('err', r.error ?? 'Ошибка');
    else ui.toast(r.data && r.data.created > 0 ? 'ok' : 'info', `Создано правил: ${r.data?.created ?? 0}`);
  };

  const onToggle = (id: string, on: boolean) => {
    const r = game.act((st) => toggleRule(st, id, on));
    if (!r.ok) ui.toast('err', r.error ?? 'Ошибка');
  };

  // ---- журнал ----
  const [lStore, setLStore] = useState('all');
  const [lRule, setLRule] = useState('all');
  const [lRes, setLRes] = useState<ResultFilter>('all');
  const [lSearch, setLSearch] = useState('');

  const logLen = s.automationLog.length;
  const filtered = useMemo(() => {
    const q = lSearch.trim().toLowerCase();
    const out = s.automationLog.filter((e) => {
      if (lStore !== 'all' && e.storeId !== lStore) return false;
      if (lRule !== 'all' && e.ruleId !== lRule) return false;
      if (lRes === 'ok' && !e.success) return false;
      if (lRes === 'fail' && e.success) return false;
      if (q && !`${e.action} ${e.reason ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return out.slice().sort((a, b) => b.seq - a.seq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logLen, lStore, lRule, lRes, lSearch]);

  const kpi = useMemo(() => {
    let ok = 0;
    let fail = 0;
    let spent = 0;
    for (const e of s.automationLog) {
      if (e.success) {
        ok++;
        spent += -e.cashDelta;
      } else fail++;
    }
    return { total: ok + fail, ok, fail, spent };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logLen]);

  const paged = usePaged(filtered, 30, `${lStore}|${lRule}|${lRes}|${lSearch}`);

  const ruleIds = useMemo(() => {
    const set = new Set<string>(s.rules.map((r) => r.id));
    for (const e of s.automationLog) set.add(e.ruleId);
    return Array.from(set);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logLen, s.rules.length]);

  const storeName = (id: string) => getStore(s, id)?.name ?? id;
  const canCopy = s.stage === 3 && s.stores.length > 1;
  const limitReached = !editId && s.rules.length >= limit;

  return (
    <div className="col gap-lg">
      <PageHeader
        icon="bot"
        kicker="Управление"
        title="Автоматизация"
        actions={
          <div className="badge purchase">
            Правил: {s.rules.length} / {limit >= 999 ? 'без ограничений' : limit}
          </div>
        }
      >
        Правило автоматически заказывает товар, когда остаток падает НИЖЕ минимума. Если денег не хватает, закупка не проводится, а срабатывание сохраняется как неудачное с недостающей суммой. Повтор — не чаще раза в игровой час.
      </PageHeader>

      <Card title={editId ? `Редактирование правила ${editId}` : 'Новое правило'}>
        <div className="grid g3">
          <label className="field">
            <span>Магазин</span>
            <select className="select" value={storeSel} onChange={(e) => setFStore(e.target.value)}>
              {s.stores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              Товар <span className="muted small">(остаток сейчас: {curStock} шт.)</span>
            </span>
            <select className="select" value={productSel} onChange={(e) => setFProduct(e.target.value)}>
              {groups.map((g) => (
                <optgroup key={g.cat} label={`${CATEGORIES[g.cat as keyof typeof CATEGORIES].emoji} ${CATEGORIES[g.cat as keyof typeof CATEGORIES].name}`}>
                  {g.items.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.emoji} {p.name} — {formStore ? stockQty(formStore, p.id) : 0} шт.
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Поставщик</span>
            <select className="select" value={supplierSel} onChange={(e) => setFSupplier(e.target.value)}>
              {suppliers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.emoji} {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Минимальный остаток (шт.)</span>
            <input className="input num" inputMode="numeric" value={fMin} onChange={(e) => setFMin(e.target.value)} />
          </label>
          <label className="field">
            <span>Количество для заказа (шт.)</span>
            <input className="input num" inputMode="numeric" value={fQty} onChange={(e) => setFQty(e.target.value)} />
          </label>
          <div className="field">
            <span>Включено</span>
            <Toggle on={fEnabled} onChange={setFEnabled} />
          </div>
        </div>

        <div className="mt">
          <div className="bold small">Превью заказа</div>
          {quote && product ? (
            <div className="col mt">
              <div className="small">
                Правило: если «{product.name}» &lt; {Number.isFinite(minN) ? minN : '?'} шт. → заказать {Number.isFinite(qtyN) ? qtyN : '?'} шт.
              </div>
              <div className="row wrap small">
                <span>
                  Товар: <Money k={quote.goodsTotal} />
                </span>
                <span>
                  Доставка: <Money k={quote.fee} />
                </span>
                <span className="bold">
                  Итого: <Money k={quote.total} />
                </span>
                <span>
                  Деньги в кассе: <Money k={quote.cash} />
                </span>
              </div>
              {quote.shortfall > 0 && <div className="alert warn">Сейчас не хватает {fmtMoney(quote.shortfall)}</div>}
              {quote.errors.map((er, i) => (
                <div key={i} className="alert warn">
                  {er}
                </div>
              ))}
            </div>
          ) : (
            <div className="muted small mt">Выберите магазин, товар и поставщика.</div>
          )}
        </div>

        {limitReached && <div className="alert warn mt">Достигнут лимит правил для текущего этапа.</div>}

        <div className="row mt">
          <button className="btn primary" onClick={submit} disabled={limitReached || !productSel || !supplierSel}>
            {editId ? 'Сохранить' : 'Создать правило'}
          </button>
          {editId && (
            <button className="btn ghost" onClick={resetForm}>
              Отмена
            </button>
          )}
        </div>
      </Card>

      <Card title="Правила">
        {s.rules.length === 0 ? (
          <div className="empty">Правил пока нет. Создайте первое выше: выберите товар, минимальный остаток и размер заказа — склад будет пополняться сам.</div>
        ) : (
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Магазин</th>
                  <th>Товар</th>
                  <th>Условие</th>
                  <th>Заказ</th>
                  <th>Поставщик</th>
                  <th className="r">Остаток</th>
                  <th className="r">Сработало</th>
                  <th className="r">Неудач</th>
                  <th>Вкл.</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {s.rules.map((r) => {
                  const p = PRODUCT_MAP[r.productId];
                  const st = getStore(s, r.storeId);
                  const stock = st ? stockQty(st, r.productId) : 0;
                  return (
                    <tr key={r.id}>
                      <td>{storeName(r.storeId)}</td>
                      <td>
                        {p?.emoji} {p?.name ?? r.productId}
                      </td>
                      <td className="num">&lt; {r.minStock} шт.</td>
                      <td className="num">{r.orderQty} шт.</td>
                      <td>{SUPPLIER_MAP[r.supplierId]?.name ?? r.supplierId}</td>
                      <td className={`r num ${stock < r.minStock ? 'gold' : ''}`}>{stock} шт.</td>
                      <td className="r num">{r.triggers}</td>
                      <td className="r num">{r.failures}</td>
                      <td>
                        <Toggle on={r.enabled} onChange={(v) => onToggle(r.id, v)} />
                      </td>
                      <td>
                        <div className="row wrap">
                          <button className="btn xs" onClick={() => startEdit(r.id)}>
                            Изменить
                          </button>
                          <button className={`btn xs ${confirmDel === r.id ? 'danger' : ''}`} onClick={() => onDelete(r.id)} onBlur={() => setConfirmDel(null)}>
                            {confirmDel === r.id ? 'Точно удалить?' : 'Удалить'}
                          </button>
                          {canCopy && (
                            <button className="btn xs" onClick={() => onCopy(r.id)}>
                              На все точки
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Журнал автоматизации">
        <div className="grid g4 mb">
          <Kpi label="Всего срабатываний" value={kpi.total} />
          <Kpi label="Успешных" value={kpi.ok} />
          <Kpi label="Неудачных" value={kpi.fail} />
          <Kpi label="Потрачено на автозакупки" value={<Money k={kpi.spent} />} />
        </div>
        <div className="filters mb">
          <select className="select sm" value={lStore} onChange={(e) => setLStore(e.target.value)}>
            <option value="all">Все магазины</option>
            {s.stores.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
          <select className="select sm" value={lRule} onChange={(e) => setLRule(e.target.value)}>
            <option value="all">Все правила</option>
            {ruleIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <select className="select sm" value={lRes} onChange={(e) => setLRes(e.target.value as ResultFilter)}>
            <option value="all">Все результаты</option>
            <option value="ok">Успешно</option>
            <option value="fail">Неудачно</option>
          </select>
          <input className="input sm" placeholder="Поиск по действию и причине" value={lSearch} onChange={(e) => setLSearch(e.target.value)} />
        </div>
        {filtered.length === 0 ? (
          <div className="empty">Записей нет.</div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr>
                    <th>Время</th>
                    <th>Правило</th>
                    <th>Магазин</th>
                    <th>Действие</th>
                    <th className="r">Остаток</th>
                    <th className="r">Деньги</th>
                    <th className="r">Изменение</th>
                    <th>Результат</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {paged.slice.map((e) => {
                    const p = PRODUCT_MAP[e.productId];
                    return (
                      <tr key={e.id}>
                        <td className="num">
                          День {e.day}, {fmtTime(e.minute)}
                        </td>
                        <td>{e.ruleId}</td>
                        <td>{storeName(e.storeId)}</td>
                        <td>
                          <div className="cell-main">{e.action}</div>
                          <div className="cell-sub">
                            {p?.emoji} {p?.name ?? e.productId}
                          </div>
                        </td>
                        <td className="r num">
                          {e.stockBefore} → {e.stockAfter} шт.
                        </td>
                        <td className="r num">
                          {fmtMoney(e.cashBefore)} → {fmtMoney(e.cashAfter)}
                        </td>
                        <td className="r">
                          <Money k={e.cashDelta} sign colored />
                        </td>
                        <td>
                          {e.success ? (
                            <span className="badge ok">Успешно</span>
                          ) : (
                            <>
                              <span className="badge fail">Не выполнено</span>
                              {e.reason && <div className="cell-sub">{e.reason}</div>}
                              {e.shortfall ? <div className="cell-sub neg">не хватает {fmtMoney(e.shortfall)}</div> : null}
                            </>
                          )}
                        </td>
                        <td>
                          {e.opId && (
                            <button className="btn xs ghost" onClick={() => ui.openJournal({ search: e.opId })}>
                              операция
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager {...paged} />
          </>
        )}
      </Card>
    </div>
  );
}
