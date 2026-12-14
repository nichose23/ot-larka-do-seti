# Передача работы (handoff)

## Где остановились

- Ветка: `redesign/global-ui` (от `main` @ `d73b58d`), отправлена в `nichose23/ot-larka-do-seti`.
- Редизайн завершён, открыт Pull Request #1 в `main`: https://github.com/nichose23/ot-larka-do-seti/pull/1 Подробности — в `PROJECT_STATUS.md`.
- Следующий шаг: ревью PR и просмотр скриншотов, затем слияние.

## Как проверить

```bash
npm ci
npm run build                 # типы + сборка
npm run check                 # 5 проверок движка (ожидается 5/5)
npm run preview &             # http://localhost:4173
npm run audit:ui              # 8 экранов × 2 темы × 3 ширины (ожидается 48/48)
node scripts/screenshots.mjs  # пересъёмка screenshots/ (нужен Chromium, путь в CHROME)
```

## Карта изменений

| Файл | Что в нём |
|---|---|
| `src/styles.css` | Токены и темы в начале файла (`:root`, `[data-theme='dark']`), дальше каркас, компоненты, таблицы, игровые блоки, адаптивность |
| `src/ui/prefs.ts` | Тема и свёрнутая панель в `localStorage` |
| `src/ui/components/Icon.tsx` | SVG-иконки интерфейса |
| `src/ui/components/common.tsx` | Новый `PageHeader`; `BarChart` рисует цвета из темы |
| `src/ui/App.tsx` | Группы навигации, верхняя панель, мобильная панель и «Ещё», окно «Новая игра» |
| `index.html`, `src/main.tsx` | Ранняя установка темы, экран загрузки |
| `src/ui/screens/*.tsx` | Заголовки через `PageHeader`, цвета графиков, вкладки без эмодзи |
| `scripts/ui-audit.mjs` | Проверка вёрстки и контраста |
| `scripts/screenshots.mjs` | Обновлён под новые тексты, добавлены снимки 19–21 |

## Важное для следующего исполнителя

- Новые цвета добавлять только токенами в обе темы; в компонентах использовать `var(--…)`, а не hex.
- Скрипты скриншотов и аудита находят элементы по классам (`.sidebar .nav-btn`, `.mobile-nav button`, `.speed button[title]`, `.tabs button`, `.modal`) и текстам кнопок. При переименовании их нужно обновлять.
- Движок и сохранения не трогать: редизайн касается только `src/ui`, `src/styles.css`, `index.html`, `src/main.tsx`.
