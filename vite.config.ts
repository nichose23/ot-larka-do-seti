import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { APP_ID, DEV_PORT, IDENTITY_PATH, projectFingerprint } from './scripts/launcher-identity.mjs';

// Ответ для лаунчера START_GAME.bat: «это dev-сервер игры из такой-то папки».
// Работает только в режиме разработки (npm run dev), в сборку не попадает.
function launcherIdentity(): Plugin {
  return {
    name: 'ot-larka-launcher-identity',
    apply: 'serve',
    configureServer(server) {
      const body = JSON.stringify({ app: APP_ID, project: projectFingerprint(server.config.root) });
      server.middlewares.use(IDENTITY_PATH, (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(body);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), launcherIdentity()],
  base: './',
  server: { host: true, port: DEV_PORT },
  preview: { host: true, port: 4173 },
});
