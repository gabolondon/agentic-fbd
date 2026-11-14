import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { validate } from '../packages/core/src/index.ts';

const base = join(__dirname, '..', 'skills', 'agentic-fbd');
const refs = join(base, 'references');
const size = (rel: string): number => statSync(join(base, rel)).size;
const text = (rel: string): string => readFileSync(join(base, rel), 'utf8');
const workflows = existsSync(refs)
  ? readdirSync(refs).filter((f) => /^workflow-.*\.md$/.test(f)).map((f) => `references/${f}`)
  : [];
const WORKFLOWS = ['overview', 'story', 'understand', 'design', 'edits'];
const STORY_PATHS = ['references/workflow-story.md', 'references/workflow-overview.md'];
const pathsIn = (s: string): string[] =>
  [...new Set(s.match(/(?:references|examples)\/[A-Za-z0-9._-]+\.[a-z]+/g) ?? [])];

describe('skill files', () => {
  it('SKILL.md is under 4096 bytes', () => {
    expect(size('SKILL.md')).toBeLessThan(4096);
  });

  it('SKILL.md names all five workflow files and the three levels', () => {
    const s = text('SKILL.md');
    for (const w of WORKFLOWS) expect(s).toContain(`references/workflow-${w}.md`);
    for (const level of ['`story`', '`flow`', '`full`']) expect(s).toContain(level);
    expect(s).toContain('--detail');
    expect(s).not.toContain('Never use it for simple tasks');
  });

  it('SKILL.md names the git clone fallback', () => {
    const s = text('SKILL.md');
    expect(s).toContain('git clone --depth 1 https://github.com/gabolondon/agentic-fbd.git');
    // /tmp is a symlink on macOS: find only descends into it with a trailing slash.
    expect(s).toContain(' /tmp/ ');
    // an older CLI copy (no `new`) must not be used with these instructions
    expect(s).toContain('--help` lists `new`');
  });

  it('there are exactly five workflow files plus the checklist and the story reference', () => {
    expect(workflows.sort()).toEqual(WORKFLOWS.map((w) => `references/workflow-${w}.md`).sort());
    expect(existsSync(join(refs, 'checklist.md'))).toBe(true);
    expect(existsSync(join(refs, 'story.md'))).toBe(true);
  });

  it('the story paths never load the full format reference', () => {
    for (const w of STORY_PATHS) expect(text(w).split('\n')[0]).not.toContain('format.md');
  });

  it('the story example has no issue at all', () => {
    const doc = JSON.parse(text('examples/newsletter-signup.logic.json'));
    expect(doc.subject.detail).toBe('story');
    expect(doc.nodes.length).toBeLessThanOrEqual(8);
    expect(validate(doc).issues).toEqual([]);
  });

  it('every references/ or examples/ path named in the skill files exists', () => {
    for (const f of ['SKILL.md', ...workflows, 'references/checklist.md', 'references/format.md', 'references/story.md']) {
      for (const p of pathsIn(text(f))) {
        expect(existsSync(join(base, p)), `${p} (named in ${f})`).toBe(true);
      }
    }
  });

  it('format.md points at the checklist and at $CLI', () => {
    const s = text('references/format.md');
    expect(s).toContain('checklist.md');
    expect(s).toContain('$CLI');
  });

  for (const w of workflows) {
    describe(w, () => {
      const first = text(w).split('\n')[0] ?? '';

      it('starts with a Read first line', () => {
        expect(first).toMatch(/^Read first: \S/);
      });

      const budget = STORY_PATHS.includes(w) ? 12000 : 30000;
      it(`context budget: SKILL.md + workflow + Read first files <= ${budget} bytes`, () => {
        const files = first
          .replace(/^Read first:\s*/, '')
          .split(',')
          .map((f) => f.trim().replace(/\.$/, ''))
          .filter(Boolean);
        for (const f of files) expect(existsSync(join(base, f)), f).toBe(true);
        const total = size('SKILL.md') + size(w) + files.reduce((n, f) => n + size(f), 0);
        expect(total).toBeLessThanOrEqual(budget);
      });
    });
  }
});
