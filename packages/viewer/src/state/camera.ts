import type { Box, Point } from '../layout/elk.ts';

// The camera on the page canvas (design spec §5.3): fitting a view stays readable, fitting the
// page has no limit, and showing something already on screen moves nothing.

/** Fitting a view never zooms out further than this: labels stay readable. */
export const READ_MIN_ZOOM = 0.55;
export const VIEW_FIT = { padding: 0.12, duration: 180, maxZoom: 1.1, minZoom: READ_MIN_ZOOM };
export const PAGE_FIT = { padding: 0.06, duration: 180, maxZoom: 1.1, minZoom: 0.02 };

/** React Flow's viewport: a flow point p is drawn at p × zoom + (x, y) on screen. */
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

/**
 * The frame under a point (flow coordinates): the smallest of those that hold it, or the nearest
 * one when none does. Null when there are no frames.
 */
export function frameUnder(frames: ReadonlyMap<string, Box>, point: Point): string | null {
  let best: string | null = null;
  let bestArea = Infinity;
  for (const [key, b] of frames) {
    const inside = point.x >= b.x && point.x <= b.x + b.width && point.y >= b.y && point.y <= b.y + b.height;
    if (inside && b.width * b.height < bestArea) {
      best = key;
      bestArea = b.width * b.height;
    }
  }
  if (best !== null) return best;
  let bestDistance = Infinity;
  for (const [key, b] of frames) {
    const dx = Math.max(b.x - point.x, 0, point.x - (b.x + b.width));
    const dy = Math.max(b.y - point.y, 0, point.y - (b.y + b.height));
    const distance = Math.hypot(dx, dy);
    if (distance < bestDistance) {
      best = key;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The viewport that shows `bounds` (flow coordinates) by panning only as far as needed, with
 * `margin` (flow units) around it; the zoom never changes. Null when `bounds` is already fully on
 * screen. A box larger than the screen shows its top-left corner.
 */
export function panToShow(viewport: Viewport, screen: { width: number; height: number }, bounds: Box, margin = 48): Viewport | null {
  const { zoom } = viewport;
  const m = margin * zoom;
  const shift = (start: number, size: number, offset: number, room: number): number => {
    const lo = start * zoom + offset;
    const hi = (start + size) * zoom + offset;
    if (lo >= 0 && hi <= room) return 0;
    if (lo < 0) return m - lo;
    const d = room - m - hi;
    return lo + d < m ? m - lo : d;
  };
  const dx = shift(bounds.x, bounds.width, viewport.x, screen.width);
  const dy = shift(bounds.y, bounds.height, viewport.y, screen.height);
  if (dx === 0 && dy === 0) return null;
  return { x: viewport.x + dx, y: viewport.y + dy, zoom };
}
