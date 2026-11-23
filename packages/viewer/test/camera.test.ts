import { expect, test } from 'vitest';
import { frameUnder, panToShow, PAGE_FIT, READ_MIN_ZOOM, VIEW_FIT } from '../src/state/camera.ts';

const frames = new Map([
  ['', { x: 0, y: 0, width: 1000, height: 600 }],
  ['a', { x: 0, y: 720, width: 300, height: 200 }],
  ['b', { x: 400, y: 720, width: 300, height: 200 }],
  // A frame inside another (as an inline frame would be): the innermost wins.
  ['inner', { x: 100, y: 100, width: 200, height: 100 }],
]);

test('frameUnder picks the frame under the point, the innermost if they nest, else the nearest', () => {
  expect(frameUnder(frames, { x: 500, y: 300 })).toBe('');
  expect(frameUnder(frames, { x: 150, y: 150 })).toBe('inner');
  expect(frameUnder(frames, { x: 450, y: 800 })).toBe('b');
  // In the gap between a and b, nearer to b.
  expect(frameUnder(frames, { x: 380, y: 800 })).toBe('b');
  // Far below everything, nearest to a.
  expect(frameUnder(frames, { x: 100, y: 2000 })).toBe('a');
  expect(frameUnder(new Map(), { x: 0, y: 0 })).toBeNull();
});

test('panToShow keeps the zoom and moves only as far as needed', () => {
  const screen = { width: 800, height: 600 };
  const viewport = { x: 0, y: 0, zoom: 0.5 };
  // On screen: [0, 1600] × [0, 1200] in flow coordinates.
  expect(panToShow(viewport, screen, { x: 100, y: 100, width: 200, height: 100 })).toBeNull();
  // 100 screen px off the right edge (right side at flow x 1800 → screen 900).
  const moved = panToShow(viewport, screen, { x: 1600, y: 100, width: 200, height: 100 })!;
  expect(moved.zoom).toBe(0.5);
  expect(moved.y).toBe(0);
  expect(moved.x).toBe(-(100 + 48 * 0.5));
  // Off the top-left: moved right and down.
  const back = panToShow({ x: -500, y: -500, zoom: 1 }, screen, { x: 100, y: 100, width: 50, height: 50 }, 10)!;
  expect(back).toEqual({ x: -90, y: -90, zoom: 1 });
  // Larger than the screen: its top-left is shown.
  const big = panToShow({ x: 0, y: 0, zoom: 1 }, screen, { x: 100, y: 100, width: 2000, height: 50 }, 10)!;
  expect(big.x).toBe(-90);
});

test('fit options keep views readable and the page unlimited', () => {
  expect(READ_MIN_ZOOM).toBe(0.55);
  expect(VIEW_FIT.minZoom).toBe(READ_MIN_ZOOM);
  expect(PAGE_FIT.minZoom).toBeLessThan(READ_MIN_ZOOM);
});
