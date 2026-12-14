import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './ui/App';
import { game } from './state/gameStore';

const root = createRoot(document.getElementById('root')!);
root.render(
  <div style={{ display: 'grid', placeItems: 'center', height: '100vh', color: '#a3a9d6' }}>Загрузка сохранения…</div>,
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
