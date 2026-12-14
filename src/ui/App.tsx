// Корень приложения: вся игра — полноэкранная игровая оболочка (мир + HUD + игровые панели).
// Прежний каркас Sidebar + TopBar + Content + MobileNav заменён на GameShell (src/ui/shell).
import { GameShell } from './shell/GameShell';

export function App() {
  return <GameShell />;
}
