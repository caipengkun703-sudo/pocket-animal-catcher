import type { Rect, Viewport } from './view-model';

export const PAGE_WIDTH = 360;
const MIN_HEIGHT = 550;
export function fitPage(v: Viewport) {
  const width = Math.max(1, v.width - v.left - v.right);
  const height = Math.max(1, v.height - v.top - v.bottom);
  const scale = Math.min(width / PAGE_WIDTH, height / MIN_HEIGHT, 1.55);
  const h = Math.min(815, height / scale);
  return { scale, h, x: v.left + (width - PAGE_WIDTH * scale) / 2, y: v.top + (height - h * scale) / 2 };
}

export function battleLayout(h: number, count: number) {
  const slotY = h - 262, queueY = h - 192;
  const field = { x: 12, y: 55, w: 336, h: slotY - 63 };
  const side = Math.min(312, field.h - 23);
  const board = { x: (PAGE_WIDTH - side) / 2, y: field.y + (field.h - side) / 2, w: side, h: side };
  const slots = Array.from({ length: count }, (_, i) => ({ x: 25 + (i + .5) * 310 / count, y: slotY + 43 }));
  const queue: Rect[][] = [];
  for (let c = 0; c < 4; c++) {
    queue[c] = [];
    for (let r = 0; r < 3; r++) {
      queue[c].push({ x: 17 + c * 82, y: queueY + 22 + [0, 41, 73][r], w: 80, h: [40, 31, 31][r] });
    }
  }
  const tools = Array.from({ length: 4 }, (_, i) => ({ x: 12 + i * 85, y: h - 54, w: 81, h: 46 }));
  return { board, field, slotY, slots, queueY, queue, tools };
}
