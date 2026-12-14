// Общие константы лаунчера START_GAME.bat и dev-сервера Vite.
// Dev-сервер отвечает на IDENTITY_PATH коротким JSON: id игры и отпечаток папки проекта.
// По нему лаунчер отличает «игра из этой папки уже запущена» от «порт занят чужой программой».
// В ответе нет пути к папке, только первые 16 символов SHA-256 от него.
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import path from 'node:path';

export const APP_ID = 'ot-larka-do-seti';
export const DEV_PORT = 5173;
export const IDENTITY_PATH = '/__ot-larka-launcher';

export function projectFingerprint(dir) {
  let p = path.resolve(dir);
  try {
    p = realpathSync.native(p);
  } catch {
    // папка недоступна: берём путь как есть
  }
  // В Windows регистр букв в пути не важен (C:\Games и c:\games — одна папка)
  if (process.platform === 'win32') p = p.toLowerCase();
  return createHash('sha256').update(p).digest('hex').slice(0, 16);
}
