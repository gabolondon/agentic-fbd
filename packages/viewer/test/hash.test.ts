import { expect, test } from 'vitest';
import { readHash } from '../src/state/hash.ts';

test('reads the detail from the address, and ignores a wrong one', () => {
  expect(readHash('#/g?detail=story').detail).toBe('story');
  expect(readHash('#/g?mode=before&detail=flow')).toMatchObject({ mode: 'before', detail: 'flow', path: ['g'] });
  expect(readHash('#/g?detail=deep').detail).toBeUndefined();
  expect(readHash('#/g').detail).toBeUndefined();
});
