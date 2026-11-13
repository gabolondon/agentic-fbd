import { describe, expect, it } from 'vitest';
import { DETAILS, STORY_MAX_BLOCKS, clampDetail, compat, detailOf, isAny, raiseRequest, validate, type LogicDoc } from '../src/index.ts';

const doc = (detail?: 'story' | 'flow' | 'full', version = '0.2'): LogicDoc => ({
  version,
  subject: { id: 's', title: 'S', intent: 'I', mode: 'understand', ...(detail ? { detail } : {}) },
  nodes: [],
  wires: [],
});

describe('detail', () => {
  it('orders the levels and reads a file without one as full', () => {
    expect(DETAILS).toEqual(['story', 'flow', 'full']);
    expect(STORY_MAX_BLOCKS).toBe(12);
    expect(detailOf(doc())).toBe('full');
    expect(detailOf(doc('story'))).toBe('story');
  });

  it('clamps a wanted level to the file', () => {
    expect(clampDetail(undefined, 'flow')).toBe('flow');
    expect(clampDetail('story', 'flow')).toBe('story');
    expect(clampDetail('full', 'story')).toBe('story');
  });

  it('writes the request that raises a file', () => {
    expect(raiseRequest('logic/signup.logic.json', 'flow')).toBe('Raise logic/signup.logic.json to flow detail');
  });

  it('accepts versions 0.1 and 0.2, and rejects an unknown level', () => {
    expect(validate(doc(undefined, '0.1')).valid).toBe(true);
    expect(validate(doc('story')).valid).toBe(true);
    expect(validate(doc(undefined, '0.3')).valid).toBe(false);
    expect(validate({ ...doc(), subject: { ...doc().subject, detail: 'deep' } }).valid).toBe(false);
  });

  it('any fits every type both ways, also nested', () => {
    expect(compat('any', 'number')).toBe('ok');
    expect(compat('OptionId', 'any', { OptionId: 'number' })).toBe('ok');
    expect(compat('any[]', 'string[]')).toBe('ok');
    expect(isAny('any')).toBe(true);
    expect(isAny(' any ')).toBe(true);
    expect(isAny('any[]')).toBe(false);
  });
});
