# Бриф для субагентов (UI-экраны)

Проект: `/vercel/sandbox/ot-larka-do-seti` — браузерная игра на Vite + React 18 + TypeScript (strict). Весь интерфейс на русском.
Архитектура уже есть — НЕ меняй файлы движка (`src/engine/*`), состояния (`src/state/*`), `App.tsx`, `styles.css`, `common.tsx`.
Пиши ТОЛЬКО в свой файл экрана. Если очень нужен новый CSS — добавь его внутри своего файла через `<style>{`...`}</style>` с префиксом классов своего экрана (лучше обходиться существующими классами).

## Как читать и менять состояние
```ts
import { game, useGame, newRequestId } from '../../state/gameStore';
const s = useGame();               // GameState, компонент перерисовывается на каждое изменение
game.act((st) => createRule(st, {...}));  // ВСЕ изменения состояния только через game.act — так работает сохранение
import { ui, useUi } from '../uiStore';
const { storeId } = useUi();       // текущий выбранный магазин
ui.toast('ok' | 'err' | 'warn' | 'info', 'текст');
ui.openJournal({ search: 'OP-000123' }); // открыть журнал операций с фильтром
```
Тяжёлые вычисления оборачивай в `useMemo(..., [s.operations.length, s.day, ...])` — состояние мутируется на месте, поэтому зависимости должны быть числами/версиями, а не объектом `s`.
Можно использовать `useGameVersion()` из gameStore как зависимость, но учти, что версия меняется 10 раз в секунду.

## Деньги
Все суммы — в копейках (целые). Вывод: `fmtMoney(k)` из `../../engine/util` или `<Money k={...} />`. Ввод рублей → копейки: `moneyInputToKopecks(str)` из common.

## Общие компоненты (`../components/common`)
`Card({title, sub, actions, children})`, `Kpi({label, value, sub, accent, onClick})`, `Modal({title, onClose, children, wide})`,
`Seg({value, options:[{value,label}], onChange})`, `Toggle({on, onChange})`, `Progress({value,max})`, `Money({k, sign, colored})`,
`SortTh`, `usePaged(items, pageSize, resetKey)` + `<Pager {...paged} />`, `BarChart({labels, series:[{name,color,values}], format})`, `shortMoneyAxis`, `useDebounced`.

## CSS-классы (styles.css)
Раскладка: `grid g2 g3 g4`, `row`, `row wrap`, `row between`, `col`, `grow`, `mt`, `mb`. Страница: обёртка `<div className="col gap-lg">`, шапка `<div className="page-head"><div><h1>…</h1><p>…</p></div>…</div>`.
Кнопки: `btn`, `btn primary`, `btn green`, `btn danger`, `btn ghost`, размеры `sm`, `xs`. Поля: `field` (label + input), `input`, `input num`, `select`, `sm`.
Таблицы: `<div className="table-wrap"><table className="t">…`, ячейки справа `td.r`, `.cell-main`, `.cell-sub`, `tr.clickable`; фильтры — `<div className="filters">`.
Бейджи: `badge ok`, `badge fail`, `badge purchase`, `badge sale`, `badge expense`. Подсказки: `alert info|warn|err|ok`. Текст: `muted`, `dim`, `small`, `tiny`, `pos`, `neg`, `gold`, `num`, `bold`. Формула: `formula`. Вкладки: `<div className="tabs"><button className="on">`.
Пустое состояние: `<div className="empty">`.

## Справочники (`../../engine/catalog`)
`PRODUCTS`, `PRODUCT_MAP[id]` → `{id,name,category,emoji,baseCost,baseRetail,popularity}`, `CATEGORIES[cat]` → `{name, emoji, color, stage}`,
`SUPPLIERS`, `SUPPLIER_MAP[id]` → `{id,name,emoji,priceFactor,deliveryFee,minOrder,categories,minStage}`, `STAGE_NAMES`, `FORMATS`.

## Утилиты (`../../engine/util`)
`fmtMoney(k,{sign})`, `fmtTime(minute)`, `fmtDate(day)`, `fmtNum(n, digits)`, `pct(x)`.

## Проверка
`cd /vercel/sandbox/ot-larka-do-seti && npx tsc -p tsconfig.json` — должно проходить без ошибок в твоём файле.
Игру запускать не нужно. Не пиши тесты. Не трогай чужие файлы.
