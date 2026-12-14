import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './ui/App';
import { uiPrefs } from './ui/prefs';
import { game } from './state/gameStore';

// Тема применяется до первого рендера, чтобы не было вспышки другой темы
uiPrefs.init();

const root = createRoot(document.getElementById('root')!);
root.render(
  <div className="boot" role="status">
    <div className="boot-inner">
      <div className="boot-mark">К</div>
      <div>Загрузка сохранения…</div>
    </div>
  </div>,
);

void game.init().then(() => {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});

// Для отладки и скриншотов: доступ к состоянию из консоли браузера
(window as unknown as { __game: typeof game }).__game = game;
