// Набор линейных SVG-иконок интерфейса (24×24, обводка currentColor).
// Иконки нарисованы для проекта: одинаково выглядят во всех системах и темах, эмодзи в интерфейсе не используются.

const PATHS = {
  // Разделы
  store: 'M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9 M3 6.5 5 4h14l2 2.5v1.5a2.5 2.5 0 0 1-4.5 1.5 2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 3 8z M9.5 20v-5h5v5',
  truck: 'M3 6h11v10H3z M14 9h4l3 3.5V16h-7 M7 18.5a1.5 1.5 0 1 0 0-.01 M17.5 18.5a1.5 1.5 0 1 0 0-.01',
  tag: 'M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.7 6.7a1.4 1.4 0 0 1-2 0z M8.5 8.5h.01',
  wallet: 'M4 7.5V18a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-3 M4 7.5A2 2 0 0 1 6 5.5h11v2 M4 7.5a2 2 0 0 0 2 2h13a1 1 0 0 1 1 1V13 M20 13h-4a1.5 1.5 0 0 0 0 3h4z',
  journal: 'M6 3.5h10.5L20 7v13.5H6z M16 3.5V7.5h4 M9.5 11h7 M9.5 14.5h7 M9.5 18h4 M6 3.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2',
  bot: 'M5 9.5h14a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1z M12 9.5V6 M12 4.5h.01 M9 14h.01 M15 14h.01 M2 13v2 M22 13v2',
  chart: 'M4 4v16h16 M8 15l3.5-4 3 2.5L20 7',
  rocket: 'M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1z M12 15l-3-3a18 18 0 0 1 9.5-8.5c.6 2.8-1 6.8-6.5 11.5z M9 12H4.5s.6-3 2-4c1.6-1 5 0 5 0 M12 15v4.5s3-.6 4-2c1-1.6 0-5 0-5',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.3a3.5 3.5 0 0 1 0 6.4 M18 14.2a6.5 6.5 0 0 1 3.5 5.8',
  shelves: 'M4 3.5v17 M20 3.5v17 M4 8h16 M4 13.5h16 M4 19h16 M7 8V5.5h3V8 M12.5 13.5v-3H15v3 M7.5 19v-3h2.5v3',
  box: 'M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z M3.5 7.5 12 11.5l8.5-4 M12 11.5v9',
  pin: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  map: 'M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5L3.5 20z M9 4v13.5 M15 6.5V20',
  // Время
  pause: 'M8 5v14 M16 5v14',
  play: 'M7 4.5v15l12-7.5z',
  forward: 'M4 5.5v13L12 12z M12 5.5v13L20 12z',
  skip: 'M5 5.5v13l9-6.5z M18 5v14',
  sim: 'M5 4.5v15 M9 6v12l10-6z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3.5 2',
  calendar: 'M4 6h16v14H4z M4 10h16 M8.5 3.5v4 M15.5 3.5v4',
  // Оболочка
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2.5v2 M12 19.5v2 M4.6 4.6 6 6 M18 18l1.4 1.4 M2.5 12h2 M19.5 12h2 M4.6 19.4 6 18 M18 6l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  monitor: 'M3.5 4.5h17v11h-17z M8.5 20h7 M12 15.5V20',
  more: 'M5 5h5v5H5z M14 5h5v5h-5z M5 14h5v5H5z M14 14h5v5h-5z',
  panel: 'M4 4.5h16v15H4z M9.5 4.5v15',
  reset: 'M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5 M3.5 3.5v5h5',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7L20 8.5 M20 3.5v5h-5',
  close: 'M6 6l12 12 M18 6 6 18',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2 2 0 0 0 4 0',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6 M12 17h.01',
  settings: 'M4 6.5h9 M17 6.5h3 M4 12h3 M11 12h9 M4 17.5h11 M19 17.5h1 M15 4.5v4 M9 10v4 M17 15.5v4',
  expand: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
  shrink: 'M9 4v5H4 M20 9h-5V4 M15 20v-5h5 M4 15h5v5',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20.5a7.5 7.5 0 0 1 15 0',
  cash: 'M2.5 6.5h19v11h-19z M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M6 9.5v.01 M18 14.5v.01',
  network: 'M12 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M5 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M19 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M12 8.5v3.5 M12 12l-5.3 3.9 M12 12l5.3 3.9',
  // Действия и состояния
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4 2.5 20h19z M12 10v4.5 M12 17.5h.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v5.5 M12 7.5h.01',
  chevronDown: 'M6 9l6 6 6-6',
  chevronUp: 'M6 15l6-6 6 6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  arrowRight: 'M4 12h15 M13 6l6 6-6 6',
  transfer: 'M4 8.5h15l-3.5-3.5 M20 15.5H5l3.5 3.5',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16 M9.5 7V4.5h5V7 M6.5 7l1 13h9l1-13 M10 11v5.5 M14 11v5.5',
  edit: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  copy: 'M8.5 8.5h11v11h-11z M15.5 8.5v-4h-11v11h4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M15.5 15.5 20 20',
  ruble: 'M9 20V5h4.5a3.5 3.5 0 0 1 0 7H7 M7 15.5h7',
  receipt: 'M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z M9 8h6 M9 11.5h6 M9 15h4',
  building: 'M4 20.5V5.5l8-3v18 M12 8.5l8 3v9 M2.5 20.5h19 M7 8h2 M7 11.5h2 M7 15h2 M15 14h2 M15 17h2',
  lock: 'M6 10.5h12v10H6z M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z M12 12h.01',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0z M8 6H4.5c0 3 1.5 4.5 3.7 4.8 M16 6h3.5c0 3-1.5 4.5-3.7 4.8 M12 13v4 M8.5 20.5h7 M10 17h4v3.5h-4z',
  flag: 'M5 21V4 M5 4.5h11l-2 4 2 4H5',
  megaphone: 'M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1z M16 9a4 4 0 0 1 0 6 M18.5 6.5a7.5 7.5 0 0 1 0 11',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  cart: 'M3 4h2.5l2.2 10.5h10l2-7.5H6.5 M9 19.5h.01 M17 19.5h.01',
  door: 'M6 20.5V3.5h10v17 M3.5 20.5h17 M13 12h.01',
  list: 'M8 6.5h12 M8 12h12 M8 17.5h12 M4 6.5h.01 M4 12h.01 M4 17.5h.01',
  trendUp: 'M3.5 16.5l6-6 4 4 7-7 M15 7.5h5.5V13',
  trendDown: 'M3.5 7.5l6 6 4-4 7 7 M15 16.5h5.5V11',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z',
} as const;

export type IconName = keyof typeof PATHS;

const FILLED: Partial<Record<IconName, true>> = { play: true, forward: true, sim: true, skip: true };

export function Icon({ name, size = 20, className = '', strokeWidth = 1.8, title }: { name: IconName; size?: number; className?: string; strokeWidth?: number; title?: string }) {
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
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title && <title>{title}</title>}
      <path d={PATHS[name]} />
    </svg>
  );
}
