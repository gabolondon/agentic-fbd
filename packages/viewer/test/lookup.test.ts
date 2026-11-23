import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LogicDoc } from '@agentic-fbd/core';
import { riskTarget } from '../src/state/lookup.ts';

const examples = resolve(import.meta.dirname, '../../../skills/agentic-fbd/examples');
const design = JSON.parse(readFileSync(join(examples, 'other-free-text.logic.json'), 'utf8')) as LogicDoc;

describe('riskTarget', () => {
  it('names what to highlight as ref keys', () => {
    const risk = { id: 'r', severity: 'low', status: 'open', title: 'r', refs: ['w3', 'OtherOption', 'OtherOption/dec'] } as const;
    const t = riskTarget(design, { ...risk, refs: [...risk.refs] });
    // A wire and both its ends, every instance of a block type, and a body node with its type.
    expect([...t.highlight].sort()).toEqual(['OtherOption', 'OtherOption/dec', 'other-vaccines', 'save', 'w3'].sort());
  });
});
