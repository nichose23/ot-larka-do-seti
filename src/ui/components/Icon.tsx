// Набор линейных SVG-иконок интерфейса (24×24, обводка currentColor).
// Эмодзи остаются в игровом контенте (товары, сцена), а навигация и элементы управления
// рисуются этими иконками, чтобы выглядеть одинаково во всех системах и темах.

export type IconName =
  | 'store'
  | 'truck'
  | 'tag'
  | 'wallet'
  | 'journal'
  | 'bot'
  | 'chart'
  | 'rocket'
  | 'pause'
  | 'play'
  | 'forward'
  | 'sim'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'more'
  | 'panel'
  | 'reset'
  | 'close'
  | 'user'
  | 'cash'
  | 'network';

const PATHS: Record<IconName, string> = {
  // витрина с козырьком
  store: 'M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9 M3 6.5 5 4h14l2 2.5v1.5a2.5 2.5 0 0 1-4.5 1.5 2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 3 8z M9.5 20v-5h5v5',
  truck: 'M3 6h11v10H3z M14 9h4l3 3.5V16h-7 M7 18.5a1.5 1.5 0 1 0 0-.01 M17.5 18.5a1.5 1.5 0 1 0 0-.01',
  tag: 'M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.7 6.7a1.4 1.4 0 0 1-2 0z M8.5 8.5h.01',
  wallet: 'M4 7.5V18a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-3 M4 7.5A2 2 0 0 1 6 5.5h11v2 M4 7.5a2 2 0 0 0 2 2h13a1 1 0 0 1 1 1V13 M20 13h-4a1.5 1.5 0 0 0 0 3h4z',
  journal: 'M6 3.5h10.5L20 7v13.5H6z M16 3.5V7.5h4 M9.5 11h7 M9.5 14.5h7 M9.5 18h4 M6 3.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2',
  bot: 'M5 9.5h14a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1z M12 9.5V6 M12 4.5h.01 M9 14h.01 M15 14h.01 M2 13v2 M22 13v2',
  chart: 'M4 4v16h16 M8 15l3.5-4 3 2.5L20 7',
  rocket: 'M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1z M12 15l-3-3a18 18 0 0 1 9.5-8.5c.6 2.8-1 6.8-6.5 11.5z M9 12H4.5s.6-3 2-4c1.6-1 5 0 5 0 M12 15v4.5s3-.6 4-2c1-1.6 0-5 0-5',
  pause: 'M8 5v14 M16 5v14',
  play: 'M7 4.5v15l12-7.5z',
  forward: 'M4 5.5v13L12 12z M12 5.5v13L20 12z',
  sim: 'M5 4.5v15 M9 6v12l10-6z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2.5v2 M12 19.5v2 M4.6 4.6 6 6 M18 18l1.4 1.4 M2.5 12h2 M19.5 12h2 M4.6 19.4 6 18 M18 6l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  monitor: 'M3.5 4.5h17v11h-17z M8.5 20h7 M12 15.5V20',
  more: 'M5 5h5v5H5z M14 5h5v5h-5z M5 14h5v5H5z M14 14h5v5h-5z',
  panel: 'M4 4.5h16v15H4z M9.5 4.5v15',
  reset: 'M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5 M3.5 3.5v5h5',
  close: 'M6 6l12 12 M18 6 6 18',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20.5a7.5 7.5 0 0 1 15 0',
  cash: 'M2.5 6.5h19v11h-19z M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M6 9.5v.01 M18 14.5v.01',
  network: 'M12 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M5 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M19 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M12 8.5v3.5 M12 12l-5.3 3.9 M12 12l5.3 3.9',
};

const FILLED: Partial<Record<IconName, true>> = { play: true, forward: true, sim: true };

export function Icon({ name, size = 20, className = '', strokeWidth = 1.8 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  const filled = FILLED[name];
  return (
    <svg
      className={`ico ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={filled ? 1.2 : strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
