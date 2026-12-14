# Задача: экран аналитики и адаптивного спроса

Прочитай `docs/SUBAGENT_BRIEF.md`, затем `src/engine/demand.ts` (demandStats, resetDemand, константы ADAPT_*), `src/engine/types.ts` (DemandLogEntry, DemandChange, Store.counters),
`src/engine/finance.ts` (computeMetrics, dailySeries, firstIndexOfDay), `src/engine/game.ts` (getStore), `src/ui/components/common.tsx`.

Создай ТОЛЬКО файл `src/ui/screens/AnalyticsScreen.tsx` с `export function AnalyticsScreen()`. Другие файлы не меняй.
Страница «📈 Аналитика и адаптивный спрос», вкладки (класс tabs): «Адаптивный спрос», «Сравнение точек», «Продажи».

## Адаптивный спрос
- Карточка «Как это работает» + блок formula: окно = последние ADAPT_WINDOW дней; темп = продано шт. / дни, когда товар был в наличии; отношение = темп / средний темп товаров той же категории; цель = √отношение (в пределах ADAPT_MIN…ADAPT_MAX); каждый вечер в 22:00 множитель сдвигается к цели на ADAPT_RATE·100% (не больше ±ADAPT_MAX_STEP за день); множитель умножает вероятность, что будущий покупатель выберет товар. Явно: уже проведённые операции НЕ меняются, адаптация влияет только на будущих покупателей и симуляцию; параметры хранятся в сохранении.
- Таблица по товарам открытых категорий (CATEGORIES[p.category].stage <= s.stage): товар, категория, продано за окно, дней в наличии, темп шт./день, среднее по категории, отношение ×, текущий множитель (s.demand[id] ?? 1; >1 pos, <1 neg), цель (если eligible), влияние «≈ +X% к выбору товара» = (mult−1)·100, примечание (note). Данные: `demandStats(s, Math.max(1, s.day - 1))`, useMemo по [s.day, s.demandLog.length]. Сортировка SortTh, фильтр по категории, поиск.
- Журнал адаптации (s.demandLog, новые сверху): день, окно «дни A–B», тип (адаптация/сброс), число изменений; по клику раскрывается список: товар, before → after, reason. usePaged по 15.
- Кнопка «Сбросить адаптацию» (btn danger) с подтверждением: `game.act(st => resetDemand(st))`, toast ok «Множители спроса возвращены к 1,0. История операций не изменена».

## Сравнение точек
- Seg периода: «Сегодня», «7 дней», «30 дней», «Всё время» → [from, to], to = s.day. Для каждого магазина computeMetrics(s.operations, st.id, from, to) и счётчики из st.counters[day] (customers, buyers, lostStockout, lostQueue). Таблица: магазин (name, district), формат (FORMATS[st.format].name), выручка, валовая, опер. расходы, чистая, маржа %, покупателей (buyers), средний чек (revenue/salesCount), упущено (lostStockout+lostQueue), удовлетворённость (st.satisfaction 0–100). Строка «Итого по сети». Выделить лучшую точку по чистой прибыли. BarChart: выручка и чистая прибыль по точкам. Если магазин один — подсказка, что сравнение пригодится на этапе «Торговая сеть», таблицу всё равно показать.

## Продажи
- BarChart за последние до 30 дней по сети (dailySeries(s.operations, null, from, to)): выручка, валовая, чистая (format=shortMoneyAxis, labels `Д${day}`).
- Топ-10 товаров по выручке за 7 дней: операции sale начиная с firstIndexOfDay(ops, from), суммировать lines (qty, amount, cogs): товар, шт., выручка, валовая прибыль, маржа.
- Упущенный спрос за 7 дней по магазинам из counters (lostStockout, lostUnits, lostQueue) с пояснением.
Тяжёлые вычисления — useMemo по [s.operations.length, период].

В конце: `cd /vercel/sandbox/ot-larka-do-seti && npx tsc -p tsconfig.json`, исправь ошибки в своём файле (ошибки про отсутствующие чужие экраны игнорируй). Отчитайся кратко.
