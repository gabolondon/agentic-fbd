import { expect, test } from 'vitest';
import { MAP_BELOW, nextStage, READ_ABOVE } from '../src/state/zoomStage.ts';

test('switches at the thresholds and holds between them', () => {
  expect(nextStage('read', 0.36)).toBe('read');
  expect(nextStage('read', 0.34)).toBe('map');
  expect(nextStage('map', 0.4)).toBe('map');
  expect(nextStage('map', 0.43)).toBe('read');
});

test('the thresholds leave a band where the stage holds', () => {
  expect(MAP_BELOW).toBeLessThan(READ_ABOVE);
  expect(nextStage('read', MAP_BELOW)).toBe('read');
  expect(nextStage('map', READ_ABOVE)).toBe('map');
  expect(nextStage('map', 0.02)).toBe('map');
  expect(nextStage('read', 2.5)).toBe('read');
});
