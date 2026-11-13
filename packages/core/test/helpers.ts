import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { LogicDoc } from '../src/index.ts';

export const repoRoot = resolve(import.meta.dirname, '../../..');
export const examplesDir = join(repoRoot, 'skills/agentic-fbd/examples');
export const invalidDir = join(repoRoot, 'tests/fixtures/invalid');

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function listJson(dir: string, prefix = ''): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f.startsWith(prefix))
    .sort()
    .map((f) => join(dir, f));
}

export function baseName(path: string): string {
  return path.split('/').pop() ?? path;
}

/** A small story-level diagram: block-to-block wires, decision branches typed any. */
export function storyDoc(): LogicDoc {
  return {
    version: '0.2',
    subject: { id: 's', title: 'Sign-up', intent: 'How a visitor signs up', mode: 'understand', detail: 'story' },
    nodes: [
      { id: 'start', kind: 'trigger', source: 'user', label: 'Submit the form', desc: 'The visitor sends the form.' },
      { id: 'check', kind: 'decision', label: 'Valid email?', desc: 'Checks the address.', outputs: { yes: 'any', no: 'any' } },
      { id: 'save', kind: 'function', label: 'Save subscriber', desc: 'Stores the address.', code: { file: 'src/subscribe.ts' } },
      { id: 'mail', kind: 'group', label: 'Welcome email', desc: 'Sends the first email.', explored: false, ref: 'src/mail/' },
      { id: 'done', kind: 'result', label: 'Thank-you message', desc: 'The page confirms.' },
      { id: 'error', kind: 'result', label: 'Error under the field', desc: 'The page asks for a valid address.' },
    ],
    wires: [
      { id: 'w1', from: 'start', to: 'check' },
      { id: 'w2', from: 'check.yes', to: 'save' },
      { id: 'w3', from: 'check.no', to: 'error' },
      { id: 'w4', from: 'save', to: 'mail' },
      { id: 'w5', from: 'mail', to: 'done' },
    ],
  };
}
