# Задача: экран автоматизации

Прочитай `docs/SUBAGENT_BRIEF.md`, затем `src/engine/types.ts` (AutomationRule, AutomationLogEntry), функции автоматизации в `src/engine/game.ts`
(createRule, updateRule, toggleRule, deleteRule, copyRuleToAllStores, describeRule, quotePurchase, availableSuppliers, getStore, stockQty, capacityOf, isProductUnlocked),
`ruleLimit` в `src/engine/progression.ts`, и `src/ui/components/common.tsx`.

Создай ТОЛЬКО файл `src/ui/screens/AutomationScreen.tsx` с `export function AutomationScreen()`. Другие файлы не меняй.

1. Шапка «🤖 Автоматизация» с пояснением: правило автоматически заказывает товар, когда остаток падает НИЖЕ минимума; при нехватке денег закупка не проводится, срабатывание сохраняется как неудачное с недостающей суммой; повтор не чаще раза в игровой час. Показать лимит правил `s.rules.length / ruleLimit(s.stage)` (999 → «без ограничений»).
2. Форма создания/редактирования правила: магазин (select из s.stores, по умолчанию useUi().storeId), товар (только isProductUnlocked, optgroup по категориям, показывать текущий остаток в выбранном магазине), поставщик (availableSuppliers(s), поставляющие категорию товара; по умолчанию первый подходящий), минимальный остаток (целое ≥1), количество для заказа (целое ≥1), переключатель «Включено». Под формой превью: `quotePurchase(s, {storeId, supplierId, lines:[{productId, qty: orderQty}], source:'automation'})` → товар, доставка, итого, деньги в кассе; quote.errors как alert warn; если quote.shortfall>0 — «сейчас не хватает X». Кнопки «Создать правило» / «Сохранить» / «Отмена». `const r = game.act(st => createRule(st, input))`; !r.ok → ui.toast('err', r.error), иначе toast ok. Редактирование — updateRule(st, id, input).
3. Таблица правил: магазин, товар (emoji+название), условие «< min шт.», заказ «qty шт.», поставщик, текущий остаток (ниже минимума — класс gold), сработало (triggers), неудач (failures), Toggle (toggleRule), кнопки Изменить, Удалить (подтверждение вторым кликом), «На все точки» (copyRuleToAllStores, только s.stage===3 и >1 магазина; toast с числом созданных). Пустое состояние с подсказкой.
4. Журнал автоматизации (s.automationLog, новые сверху): фильтры магазин / правило / результат (все, успешно, неудачно) / поиск по action и reason. Колонки: время «День N, HH:MM», правило, магазин, действие, остаток «before → after шт.», деньги «before → after» и cashDelta (Money colored sign), результат (badge ok «Успешно» / badge fail «Не выполнено» + reason; если shortfall — «не хватает X»), ссылка «операция» при entry.opId → ui.openJournal({ search: entry.opId }). usePaged(…, 30). Над таблицей Kpi: всего срабатываний, успешных, неудачных, потрачено на автозакупки (сумма −cashDelta успешных).
Мемоизируй фильтрацию журнала по [s.automationLog.length, фильтры].

В конце: `cd /vercel/sandbox/ot-larka-do-seti && npx tsc -p tsconfig.json`, исправь ошибки в своём файле (ошибки про отсутствующие чужие экраны игнорируй). Отчитайся кратко.
