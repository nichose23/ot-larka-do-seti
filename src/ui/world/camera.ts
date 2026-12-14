// Камера сцены: подбирает viewBox так, чтобы «важный» прямоугольник мира целиком попал в свободную
// от HUD часть контейнера, а остальная площадь экрана была заполнена фоном (без пустых полос).
import type { Insets } from './World';
import type { Rect } from './layouts';

export interface Camera {
  /** viewBox в координатах мира */
  x: number;
  y: number;
  w: number;
  h: number;
  /** пикселей экрана на единицу мира */
  k: number;
  /** размер контейнера, px */
  W: number;
  H: number;
  /** свободный прямоугольник в px */
  free: Rect;
}

export const MAX_ZOOM = 1.7;

export function fitCamera(W: number, H: number, insets: Insets, focus: Rect, maxK = MAX_ZOOM): Camera {
  W = Math.max(1, W);
  H = Math.max(1, H);
  let l = Math.max(0, insets.left);
  let r = Math.max(0, insets.right);
  let t = Math.max(0, insets.top);
  let b = Math.max(0, insets.bottom);
  // Если панели съели почти всё, игнорируем боковые/вертикальные отступы, чтобы сцена не схлопнулась
  if (W - l - r < Math.min(160, W * 0.4)) {
    l = 0;
    r = 0;
  }
  if (H - t - b < Math.min(160, H * 0.4)) {
    t = Math.min(t, H * 0.15);
    b = Math.min(b, H * 0.15);
  }
  const fw = W - l - r;
  const fh = H - t - b;
  const k = Math.max(0.05, Math.min(fw / focus.w, fh / focus.h, maxK));
  const cx = focus.x + focus.w / 2;
  const cy = focus.y + focus.h / 2;
  const x = cx - (l + fw / 2) / k;
  const y = cy - (t + fh / 2) / k;
  return { x, y, w: W / k, h: H / k, k, W, H, free: { x: l, y: t, w: fw, h: fh } };
}

/** Точка мира → пиксели контейнера. */
export function toScreen(cam: Camera, x: number, y: number): { left: number; top: number } {
  return { left: (x - cam.x) * cam.k, top: (y - cam.y) * cam.k };
}

export function viewBoxOf(cam: Camera): string {
  return `${cam.x.toFixed(2)} ${cam.y.toFixed(2)} ${cam.w.toFixed(2)} ${cam.h.toFixed(2)}`;
}
