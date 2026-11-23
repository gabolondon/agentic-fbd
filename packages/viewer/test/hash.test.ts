import { expect, test, vi } from 'vitest';
import { readHash, writeHash } from '../src/state/hash.ts';

test('reads the detail from the address, and ignores a wrong one', () => {
  expect(readHash('#/g?detail=story').detail).toBe('story');
  expect(readHash('#/g?mode=before&detail=flow')).toMatchObject({ mode: 'before', detail: 'flow', path: ['g'] });
  expect(readHash('#/g?detail=deep').detail).toBeUndefined();
  expect(readHash('#/g').detail).toBeUndefined();
});

test('an empty address or #/ is the whole page, #/. the top-level view', () => {
  expect(readHash('')).toMatchObject({ path: null, explicit: false });
  expect(readHash('#/')).toMatchObject({ path: null, explicit: true });
  expect(readHash('#/?detail=story')).toMatchObject({ path: null, explicit: true, detail: 'story' });
  expect(readHash('#/.')).toMatchObject({ path: [], explicit: true });
  expect(readHash('#/.?mode=before')).toMatchObject({ path: [], mode: 'before' });
  expect(readHash('#/g-edit?mode=before')).toMatchObject({ path: ['g-edit'], mode: 'before' });
  expect(readHash('#/a/b')).toMatchObject({ path: ['a', 'b'] });
});

test('writeHash writes the page, the top level and a view', () => {
  let hash = '';
  vi.stubGlobal('window', {
    location: {
      get hash() {
        return hash;
      },
    },
    history: { replaceState: (_s: unknown, _t: string, url: string) => void (hash = url) },
  });
  try {
    writeHash(null, 'after');
    expect(hash).toBe('#/');
    writeHash([], 'after');
    expect(hash).toBe('#/.');
    writeHash(['a', 'b'], 'before', undefined, 'story');
    expect(hash).toBe('#/a/b?mode=before&detail=story');
    expect(readHash(hash)).toMatchObject({ path: ['a', 'b'], mode: 'before', detail: 'story' });
    writeHash([], 'after', 'other.logic.json');
    expect(readHash(hash)).toMatchObject({ path: [], file: 'other.logic.json' });
  } finally {
    vi.unstubAllGlobals();
  }
});
