import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const root = resolve(import.meta.dirname, '../..');
const cli = join(root, 'dist/cli.mjs');
const examples = join(root, 'skills/agentic-fbd/examples');

interface Opened {
  url: string;
  file: string;
  child: ChildProcess;
}

/** Copies a file to a temp dir and runs `agentic-fbd open` on it. */
async function open(source: string | null, contents?: string): Promise<Opened> {
  const dir = mkdtempSync(join(tmpdir(), 'lb-e2e-'));
  const file = join(dir, 'subject.logic.json');
  if (source) copyFileSync(source, file);
  else writeFileSync(file, contents ?? '');
  const child = spawn(process.execPath, [cli, 'open', file, '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const url = await new Promise<string>((done, fail) => {
    let out = '';
    child.stdout!.on('data', (chunk) => {
      out += String(chunk);
      const match = /agentic-fbd: (http:\/\/127\.0\.0\.1:\d+\/)/.exec(out);
      if (match) done(match[1]!);
    });
    child.stderr!.on('data', (chunk) => fail(new Error(String(chunk))));
    child.on('exit', (code) => fail(new Error(`open exited with ${code}`)));
  });
  return { url, file, child };
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

const rendered = (page: Page) => page.locator('.react-flow__node');

/** Waits for the viewport to finish fitting the level, before grabbing blocks. */
async function settle(page: Page): Promise<void> {
  const viewport = page.locator('.react-flow__viewport');
  for (let prev = '', i = 0; i < 40; i++) {
    await page.waitForTimeout(100);
    const now = await viewport.evaluate((el) => (el as HTMLElement).style.transform);
    if (now === prev) return;
    prev = now;
  }
}

test('renders the design example with no console errors', async ({ page }) => {
  const opened = await open(join(examples, 'other-free-text.logic.json'));
  const errors = trackErrors(page);
  try {
    await page.goto(opened.url);
    await expect(rendered(page).filter({ hasText: 'Other: add vaccine' })).toBeVisible();
    // The subject's focus fits the vaccinations step, drawn inline in the top-level view at Full.
    await expect(page).toHaveURL(/#\/\.$/);
    await page.getByRole('button', { name: 'Before' }).click();
    await expect(rendered(page).filter({ hasText: "Type in 'Other'" })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('opening a diagram shows every view as a frame', async ({ page }) => {
  const opened = await open(join(examples, 'other-free-text.logic.json'));
  const errors = trackErrors(page);
  const frames = page.locator('.react-flow__node-view');
  try {
    await page.goto(opened.url);
    await expect(frames).toHaveCount(2);
    await expect(frames.locator('.lb-view-label')).toHaveText(["'Other' option with free text", 'Other option']);
    await expect(page.locator('.lb-view-top .lb-view-intent')).toHaveText('Accept answers outside the list on selection questions');
    await expect(page.locator('.lb-view-top .lb-view-scope')).toHaveText('Scope · Intake questionnaire (wizard)');
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('a frame dropped on another moves clear of it', async ({ page }) => {
  const opened = await open(join(root, 'logic/phase-2d-2e.logic.json'));
  const layoutFile = opened.file.replace(/\.logic\.json$/, '.layout.json');
  copyFileSync(join(root, 'logic/phase-2d-2e.layout.json'), layoutFile);
  const errors = trackErrors(page);
  const top = page.locator('.react-flow__node[data-id="/"]');
  const server = page.locator('.react-flow__node[data-id="/g-server"]');
  try {
    await page.goto(`${opened.url}#/`);
    await expect(server).toBeVisible();
    await settle(page);
    const name = (await server.locator('.lb-view-name').boundingBox())!;
    const target = (await top.boundingBox())!;
    await page.mouse.move(name.x + 10, name.y + name.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 3, { steps: 10 });
    await page.mouse.up();

    await expect.poll(() => readFileSync(layoutFile, 'utf8')).toContain('"g-server": {');
    const saved = JSON.parse(readFileSync(layoutFile, 'utf8'));
    expect(Object.keys(saved.frames)).toContain('g-server');
    // The hand arrangement inside g-edit is still there.
    expect(Object.keys(saved.levels['g-edit']).length).toBe(19);
    const [a, b] = [(await top.boundingBox())!, (await server.boundingBox())!];
    const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlap).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('renders the understand example and its unexplored panel', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const errors = trackErrors(page);
  try {
    await page.goto(opened.url);
    await rendered(page).filter({ hasText: 'Authorization' }).first().dblclick();
    await expect(page.getByRole('button', { name: 'Copy for agent' })).toBeVisible();
    await expect(page.locator('.lb-request')).toContainText('Explain "Authorization" (authz)');
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('updates the view in place when the file changes', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  try {
    await page.goto(opened.url);
    await expect(rendered(page).filter({ hasText: 'Forward or deny' })).toBeVisible();
    await page.evaluate(() => ((window as unknown as { marker: number }).marker = 42));

    const doc = JSON.parse(readFileSync(opened.file, 'utf8'));
    doc.nodes.find((n: { id: string }) => n.id === 'proxy').label = 'Forward, deny or log';
    writeFileSync(opened.file, JSON.stringify(doc, null, 2));

    await expect(rendered(page).filter({ hasText: 'Forward, deny or log' })).toBeVisible();
    // Same page: no full reload happened.
    expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(42);
  } finally {
    opened.child.kill();
  }
});

test('shows validation errors and keeps the last good render', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  try {
    await page.goto(opened.url);
    await expect(rendered(page).filter({ hasText: 'Forward or deny' })).toBeVisible();

    const doc = JSON.parse(readFileSync(opened.file, 'utf8'));
    doc.wires[0].to = 'verify.missing';
    writeFileSync(opened.file, JSON.stringify(doc, null, 2));

    await expect(page.getByRole('alert')).toContainText('has no input "missing"');
    await expect(page.getByRole('alert')).toContainText('showing the last valid version');
    await expect(rendered(page).filter({ hasText: 'Forward or deny' })).toBeVisible();
  } finally {
    opened.child.kill();
  }
});

const starterFlags: Record<string, string[]> = {
  understand: [],
  overview: ['--overview'],
  'understand at story detail': ['--detail', 'story'],
  'understand at flow detail': ['--detail', 'flow'],
};

for (const [shape, flags] of Object.entries(starterFlags)) {
  test(`new + open shows the ${shape} starter with no error banner`, async ({ page }) => {
    const starter = join(mkdtempSync(join(tmpdir(), 'lb-e2e-new-')), 'fresh', 'starter.logic.json');
    execFileSync(process.execPath, [cli, 'new', starter, ...flags]);
    const opened = await open(starter);
    const errors = trackErrors(page);
    try {
      await page.goto(opened.url);
      await expect(rendered(page).filter({ hasText: 'TODO: what starts this flow' })).toBeVisible();
      await expect(rendered(page).filter({ hasText: 'TODO: what the flow produces' })).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally {
      opened.child.kill();
    }
  });
}

test('opens an invalid file and explains why', async ({ page }) => {
  const opened = await open(null, '{ "version": "0.1" ');
  try {
    await page.goto(opened.url);
    await expect(page.getByRole('alert')).toContainText('invalid JSON');
  } finally {
    opened.child.kill();
  }
});

test('lists the diagrams in the folder and follows a link to another one', async ({ page }) => {
  const doc = JSON.parse(readFileSync(join(examples, 'auth-gate.logic.json'), 'utf8'));
  const provider = doc.nodes.find((n: { id: string }) => n.id === 'provider');
  provider.see = 'identity.logic.json#issue';
  const opened = await open(null, JSON.stringify(doc));
  writeFileSync(
    join(opened.file, '../identity.logic.json'),
    JSON.stringify({
      version: '0.1',
      subject: { id: 'identity', title: 'Identity provider: issuing sessions', intent: 'Linked diagram', mode: 'understand' },
      nodes: [
        { id: 't-login', kind: 'trigger', source: 'user', label: 'User signs in', desc: 'The user submits the sign-in form.', outputs: { creds: 'string' } },
        { id: 'issue', kind: 'function', label: 'Issue session', desc: 'Creates a session for valid credentials.', logic: ['Check the credentials.', 'Sign a session token.'], inputs: { creds: 'string' } },
      ],
      wires: [{ id: 'w1', from: 't-login.creds', to: 'issue.creds' }],
    }),
  );
  const errors = trackErrors(page);
  try {
    await page.goto(opened.url);
    await expect(page.locator('.lb-file')).toHaveCount(2);
    await rendered(page).filter({ hasText: 'Identity provider' }).first().click();
    await page.getByRole('button', { name: /Open identity\.logic\.json › issue/ }).click();
    await expect(rendered(page).filter({ hasText: 'User signs in' })).toBeVisible();
    await expect(page).toHaveURL(/file=identity\.logic\.json/);
    await expect(page.locator('.lb-panel h3')).toHaveText('Issue session');
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('drags a block, saves where it was put, and lays the level out again on request', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const layoutFile = opened.file.replace(/\.logic\.json$/, '.layout.json');
  const errors = trackErrors(page);
  const block = page.locator('.react-flow__node[data-id="proxy"]');
  const position = () => block.evaluate((el) => (el as HTMLElement).style.transform);
  try {
    await page.goto(opened.url);
    await expect(block).toBeVisible();
    const start = await position();
    await settle(page);
    const box = (await block.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + 160, { steps: 8 });
    await page.mouse.up();
    const moved = await position();
    expect(moved).not.toBe(start);

    await expect.poll(() => existsSync(layoutFile)).toBe(true);
    expect(readFileSync(layoutFile, 'utf8')).toContain('"proxy": {');
    // A drag is not a click: no side panel opened.
    await expect(page.locator('.lb-panel h3')).toHaveCount(0);

    await page.reload();
    await expect(block).toBeVisible();
    await expect.poll(position).toBe(moved);

    await page.getByRole('button', { name: 'Auto layout' }).click();
    await expect.poll(position).toBe(start);
    await expect.poll(() => existsSync(layoutFile)).toBe(false);
    await expect(page.getByRole('button', { name: 'Auto layout' })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('selects several blocks and moves them together', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const errors = trackErrors(page);
  // Blocks on the left, so the side panel that opens on the first click never hides them.
  const first = page.locator('.react-flow__node[data-id="t-request"]');
  const second = page.locator('.react-flow__node[data-id="registry"]');
  const at = (block: typeof first) => block.evaluate((el) => (el as HTMLElement).style.transform);
  try {
    await page.goto(opened.url);
    await expect(first).toBeVisible();
    await settle(page);
    const [firstStart, secondStart] = [await at(first), await at(second)];

    await first.click({ position: { x: 20, y: 10 } });
    await second.click({ position: { x: 20, y: 10 }, modifiers: ['Shift'] });
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(2);
    await settle(page);

    const box = (await first.boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + 210, { steps: 8 });
    await page.mouse.up();
    expect(await at(first)).not.toBe(firstStart);
    expect(await at(second)).not.toBe(secondStart);

    // Esc clears the selection before anything else.
    await page.keyboard.press('Escape');
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(0);
    // Cmd/Ctrl+A selects the whole level.
    await page.keyboard.press('ControlOrMeta+a');
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(await page.locator('.react-flow__node').count());
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('shows a collapsed Data box with reads and where they live', async ({ page }) => {
  const doc = JSON.parse(readFileSync(join(examples, 'other-free-text.logic.json'), 'utf8'));
  doc.nodes.find((n: { id: string }) => n.id === 'answers').store = 'Zustand store · lost on reload';
  const opened = await open(null, JSON.stringify(doc));
  const errors = trackErrors(page);
  const data = page.locator('.lb-data');
  try {
    await page.goto(`${opened.url}#/`);
    await page.locator('.react-flow__node[data-id="review"]').click();
    await expect(data).toContainText(/Reads \d+/);
    await expect(page.locator('.lb-data-row')).toHaveCount(0);

    await data.locator('.lb-data-head').click();
    await data.locator('.lb-data-section-head', { hasText: 'Reads' }).click();
    const row = data.locator('.lb-data-row').filter({ hasText: 'Zustand store · lost on reload' });
    await expect(row).toBeVisible();
    await row.locator('.lb-data-row-head').click();
    await expect(row.locator('.lb-data-fields')).toBeVisible();

    await page.locator('.react-flow__node[data-id="answers"]').click();
    await expect(page.locator('.lb-data-row')).toHaveCount(0);
    await data.locator('.lb-data-head').click();
    await data.locator('.lb-data-section-head', { hasText: 'Read by' }).click();
    await data.getByRole('button', { name: 'Review' }).click();
    await expect(page.locator('.lb-panel h3')).toHaveText(/^Review/);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

/** Clicks a block on the canvas away from its ports. */
async function pick(page: Page, id: string): Promise<void> {
  await page.locator(`.react-flow__node[data-id="${id}"]`).click({ position: { x: 24, y: 10 } });
}

/** Opens the Data box and one of its sections, and returns the row of a port. */
async function dataRow(page: Page, section: string, port: string) {
  const data = page.locator('.lb-data');
  await data.locator('.lb-data-head').click();
  await data.locator('.lb-data-section-head', { hasText: section }).click();
  return data.locator('.lb-data-row').filter({ has: page.locator('.lb-data-name', { hasText: port }) });
}

test('renames a block and a port from the panel and saves', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const draftFile = opened.file.replace(/\.logic\.json$/, '.draft.json');
  const before = readFileSync(opened.file, 'utf8');
  const errors = trackErrors(page);
  const bar = page.locator('.lb-editbar');
  try {
    await page.goto(`${opened.url}#/`);
    await pick(page, 'proxy');
    await page.locator('.lb-panel h3').getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('textbox', { name: 'Block name' }).fill('Forward request');
    await page.keyboard.press('Enter');
    await expect(bar).toContainText('1 unsaved change');
    await expect(rendered(page).filter({ hasText: 'Forward request' })).toBeVisible();
    await expect.poll(() => existsSync(draftFile)).toBe(true);
    expect(readFileSync(opened.file, 'utf8')).toBe(before);

    // A reload keeps the draft on screen.
    await page.reload();
    await expect(bar).toContainText('1 unsaved change');
    await expect(rendered(page).filter({ hasText: 'Forward request' })).toBeVisible();

    await pick(page, 'proxy');
    const row = await dataRow(page, 'Reads', 'decision');
    await row.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByRole('textbox', { name: 'Rename decision' }).fill('verdict');
    await page.keyboard.press('Enter');
    await expect(bar).toContainText('2 unsaved changes');

    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar.getByRole('button', { name: 'Copy for agent' })).toBeVisible();
    const saved = JSON.parse(readFileSync(opened.file, 'utf8'));
    const proxy = saved.nodes.find((n: { id: string }) => n.id === 'proxy');
    expect(proxy).toMatchObject({ label: 'Forward request', change: 'modified', before: { label: 'Forward or deny' } });
    expect(Object.keys(proxy.inputs)).toContain('verdict');
    expect(proxy.before.inputs).toHaveProperty('decision');
    expect(saved.subject.mode).toBe('design');
    expect(existsSync(draftFile)).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('adds a field to a named type', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const bar = page.locator('.lb-editbar');
  try {
    await page.goto(`${opened.url}#/`);
    await pick(page, 'proxy');
    const row = await dataRow(page, 'Reads', 'target');
    await row.locator('.lb-data-row-head').click();
    await row.getByRole('button', { name: '+ field' }).click();
    await page.getByRole('textbox', { name: 'New field name' }).fill('port');
    await page.getByRole('textbox', { name: 'New field type' }).fill('number');
    await row.getByRole('button', { name: 'Add' }).click();
    await expect(bar).toContainText('1 unsaved change');
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar.getByRole('button', { name: 'Copy for agent' })).toBeVisible();
    const saved = JSON.parse(readFileSync(opened.file, 'utf8'));
    expect(saved.types.AppTarget).toEqual({ appId: 'AppId', url: 'string', port: 'number' });
    expect(saved.typeInfo.AppTarget).toEqual({ change: 'modified', before: { appId: 'AppId', url: 'string' } });
  } finally {
    opened.child.kill();
  }
});

test('blocks a duplicate port name with a message', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  try {
    await page.goto(`${opened.url}#/`);
    await pick(page, 'proxy');
    const row = await dataRow(page, 'Reads', 'decision');
    await row.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByRole('textbox', { name: 'Rename decision' }).fill('target');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert').filter({ hasText: 'already has an input named "target"' })).toBeVisible();
    await expect(page.locator('.lb-editbar')).toHaveCount(0);
  } finally {
    opened.child.kill();
  }
});

test('leaves a note and shows the badge', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  try {
    await page.goto(`${opened.url}#/`);
    await pick(page, 'proxy');
    await page.locator('.lb-note-section').getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('textbox', { name: 'Note for agent' }).fill('Log every denial too.');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(page.locator('.react-flow__node[data-id="proxy"] .lb-note-badge')).toBeVisible();
    await expect(page.locator('.lb-editbar')).toContainText('1 unsaved change');
  } finally {
    opened.child.kill();
  }
});

test('removes and restores a block', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const bar = page.locator('.lb-editbar');
  try {
    await page.goto(`${opened.url}#/`);
    await pick(page, 'proxy');
    await page.locator('.lb-panel-footer').getByRole('button', { name: 'Remove' }).click();
    await expect(page.locator('.react-flow__node[data-id="proxy"] .lb-ghost, .react-flow__node[data-id="proxy"].lb-ghost, .react-flow__node[data-id="proxy"] > .lb-ghost')).toHaveCount(1);
    await expect(bar).toContainText('1 unsaved change');
    await page.locator('.lb-panel-footer').getByRole('button', { name: 'Restore' }).click();
    await expect(bar).toContainText('No changes left');
  } finally {
    opened.child.kill();
  }
});

test('no pencils in the Before view', async ({ page }) => {
  const opened = await open(join(examples, 'other-free-text.logic.json'));
  try {
    await page.goto(`${opened.url}#/`);
    await pick(page, 'review');
    await expect(page.locator('.lb-panel .lb-pencil').first()).toBeAttached();
    await page.getByRole('button', { name: 'Before' }).click();
    await pick(page, 'review');
    await expect(page.locator('.lb-panel h3')).toHaveText(/^Review/);
    await expect(page.locator('.lb-panel .lb-pencil')).toHaveCount(0);
  } finally {
    opened.child.kill();
  }
});

test('clicking a wire opens its panel and copies its reference', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const errors = trackErrors(page);
  try {
    await page.goto(`${opened.url}#/`);
    await page.getByTestId('rf__edge-e:w10').locator('.react-flow__edge-interaction').dispatchEvent('click');
    await expect(page.locator('.lb-panel .lb-kind')).toHaveText('Wire');
    await expect(page.locator('.lb-panel h3')).toContainText('proxy.response → served.response');
    await page.getByRole('button', { name: 'Copy reference for agent' }).click();
    await expect(page.getByRole('button', { name: 'Copy reference for agent' })).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${opened.file}\n- wire w10: proxy.response → served.response (Response)`);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('copies a reference for several selected blocks', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  try {
    await page.goto(`${opened.url}#/`);
    await settle(page);
    await page.locator('.react-flow__node[data-id="t-request"]').click({ position: { x: 20, y: 10 } });
    await page.locator('.react-flow__node[data-id="registry"]').click({ position: { x: 20, y: 10 }, modifiers: ['Shift'] });
    await expect(page.locator('.lb-panel h3')).toHaveText('2 blocks selected');
    await page.locator('.lb-panel').getByRole('button', { name: 'Copy reference for agent' }).click();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text.split('\n')).toEqual([opened.file, '- "Request to an app" (id: t-request, trigger)', '- "App registry" (id: registry, group)']);
  } finally {
    opened.child.kill();
  }
});

test('removes a wire and leaves a note on it', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const bar = page.locator('.lb-editbar');
  try {
    await page.goto(`${opened.url}#/`);
    await page.getByTestId('rf__edge-e:w10').locator('.react-flow__edge-interaction').dispatchEvent('click');
    await page.locator('.lb-note-section').getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('textbox', { name: 'Note for agent' }).fill('Stream the response.');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(bar).toContainText('1 unsaved change');
    await page.locator('.lb-panel-footer').getByRole('button', { name: 'Remove' }).click();
    await expect(bar).toContainText('2 unsaved changes');
    await expect(page.locator('.lb-panel-footer').getByRole('button', { name: 'Restore' })).toBeVisible();
  } finally {
    opened.child.kill();
  }
});

test('the viewer never says Claude', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  try {
    await page.goto(opened.url);
    await rendered(page).filter({ hasText: 'Authorization' }).first().dblclick();
    await expect(page.locator('.lb-request')).toBeVisible();
    await expect(page.getByText(/Claude/)).toHaveCount(0);
  } finally {
    opened.child.kill();
  }
});

test('the viewer wears the agentic-fbd theme', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const errors = trackErrors(page);
  try {
    await page.goto(opened.url);
    await rendered(page).filter({ hasText: 'Authorization' }).first().dblclick();
    await expect(page.getByRole('button', { name: 'Copy for agent' })).toBeVisible();
    const style = (selector: string, prop: string) =>
      page.locator(selector).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
    expect(await style('html', 'background-color')).toBe('rgb(247, 244, 232)');
    expect(await style('.lb-node', 'border-radius')).toBe('4px');
    expect(await style('.lb-button', 'border-radius')).toBe('20px');
    expect(await style('.lb-icon-button', 'border-radius')).toBe('4px');
    // Inter ships with the viewer; the CLI serves it offline.
    expect(await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some((f) => f.family.includes('Inter Variable') && f.status === 'loaded');
    })).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

// ---- The Detail dial (spec §4.7) ------------------------------------------------------------

/** The same document as storyDoc() in packages/core/test/helpers.ts. */
const STORY_DOC = {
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
const STORY = JSON.stringify(STORY_DOC);

const dial = (page: Page) => page.getByRole('group', { name: 'Detail' });
const level = (page: Page, name: 'Story' | 'Flow' | 'Full') => dial(page).getByRole('button', { name });

test('the Detail dial lowers what is on screen', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const errors = trackErrors(page);
  const doc = JSON.parse(readFileSync(opened.file, 'utf8'));
  const branches = Object.keys(doc.nodes.find((n: { kind: string }) => n.kind === 'decision').outputs);
  try {
    await page.goto(opened.url);
    await expect(rendered(page).filter({ hasText: 'Forward or deny' })).toBeVisible();
    await expect(level(page, 'Full')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.locator('.lb-frame').count()).toBeGreaterThan(0);

    await level(page, 'Story').click();
    await expect(page).toHaveURL(/detail=story/);
    await expect(page.locator('.lb-frame')).toHaveCount(0);
    await expect(rendered(page).filter({ hasText: 'Forward or deny' })).toBeVisible();
    for (const label of await page.locator('.lb-port-label').allTextContents()) expect(branches).toContain(label);

    await page.reload();
    await expect(level(page, 'Story')).toHaveAttribute('aria-pressed', 'true');
    await expect(rendered(page).filter({ hasText: 'Forward or deny' })).toBeVisible();
    await expect(page.locator('.lb-frame')).toHaveCount(0);

    await level(page, 'Full').click();
    await expect.poll(() => page.locator('.lb-frame').count()).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test("a level above the file's asks the agent", async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const opened = await open(null, STORY);
  const errors = trackErrors(page);
  const popover = page.getByRole('dialog', { name: 'Ask for more detail' });
  const request = `Raise ${opened.file} to flow detail`;
  try {
    await page.goto(opened.url);
    await expect(rendered(page).filter({ hasText: 'Save subscriber' })).toBeVisible();
    await expect(level(page, 'Story')).toHaveAttribute('aria-pressed', 'true');
    const blocks = await rendered(page).count();

    await level(page, 'Flow').click();
    await expect(popover).toContainText('written at Story detail');
    await expect(popover.locator('.lb-request')).toHaveText(request);
    await popover.getByRole('button', { name: 'Copy for agent' }).click();
    await expect(popover.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(request);

    await expect(level(page, 'Story')).toHaveAttribute('aria-pressed', 'true');
    await expect(level(page, 'Flow')).toHaveAttribute('aria-pressed', 'false');
    expect(await rendered(page).count()).toBe(blocks);
    await expect(page).not.toHaveURL(/detail=/);

    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    // A second click on the same level closes it too.
    await level(page, 'Full').click();
    await expect(popover.locator('.lb-request')).toHaveText(`Raise ${opened.file} to full detail`);
    await level(page, 'Full').click();
    await expect(popover).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('a stale address cannot show more than the file has', async ({ page }) => {
  const opened = await open(null, STORY);
  const errors = trackErrors(page);
  try {
    await page.goto(`${opened.url}#/?detail=full`);
    await expect(rendered(page).filter({ hasText: 'Save subscriber' })).toBeVisible();
    await expect(level(page, 'Story')).toHaveAttribute('aria-pressed', 'true');
    await expect(level(page, 'Full')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('lowering the dial closes the panel of a block that leaves the screen', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const errors = trackErrors(page);
  const cookie = page.locator('.react-flow__node[data-id="verify"]');
  try {
    await page.goto(`${opened.url}#/`);
    await expect(cookie).toBeVisible();
    await settle(page);
    // "Read session cookie" sits inside the inline Authentication group, which closes at Story.
    await pick(page, 'verify');
    await expect(page.locator('.lb-panel h3')).toHaveText('Read session cookie');
    await expect(page.locator('.lb-panel-open')).toHaveCount(1);

    await level(page, 'Story').click();
    await expect(cookie).toHaveCount(0);
    await expect(page.locator('.lb-panel-open')).toHaveCount(0);
    await expect(rendered(page).filter({ hasText: 'Authentication' })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('the dial follows the file when it is raised', async ({ page }) => {
  const opened = await open(null, STORY);
  const errors = trackErrors(page);
  try {
    await page.goto(opened.url);
    await expect(rendered(page).filter({ hasText: 'Save subscriber' })).toBeVisible();
    await expect(level(page, 'Story')).toHaveAttribute('aria-pressed', 'true');
    await expect(page).not.toHaveURL(/detail=/);
    await page.evaluate(() => ((window as unknown as { marker: number }).marker = 7));

    const raised = JSON.parse(STORY);
    raised.subject.detail = 'flow';
    raised.nodes.find((n: { id: string }) => n.id === 'check').logic = ['Read the address.', 'Match it against the email pattern.'];
    raised.nodes.find((n: { id: string }) => n.id === 'save').logic = ['Insert the address.', 'Return the new subscriber.'];
    writeFileSync(opened.file, JSON.stringify(raised, null, 2));

    await expect(level(page, 'Flow')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('alert')).toHaveCount(0);
    // Same page: no reload happened.
    expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(7);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test("an arrangement is saved only at the file's level", async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const layoutFile = opened.file.replace(/\.logic\.json$/, '.layout.json');
  const errors = trackErrors(page);
  const block = page.locator('.react-flow__node[data-id="proxy"]');
  const position = () => block.evaluate((el) => (el as HTMLElement).style.transform);
  const drag = async (): Promise<void> => {
    await settle(page);
    const box = (await block.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + 160, { steps: 8 });
    await page.mouse.up();
  };
  try {
    await page.goto(`${opened.url}#/?detail=story`);
    await expect(level(page, 'Story')).toHaveAttribute('aria-pressed', 'true');
    await expect(block).toBeVisible();
    await settle(page);
    const start = await position();
    await drag();
    expect(await position()).not.toBe(start);
    await page.waitForTimeout(600);
    expect(existsSync(layoutFile)).toBe(false);
    await expect(page.getByRole('button', { name: 'Auto layout' })).toHaveCount(0);

    await level(page, 'Full').click();
    await expect(page.locator('.lb-frame').first()).toBeVisible();
    await drag();
    await expect.poll(() => existsSync(layoutFile)).toBe(true);
    await expect(page.getByRole('button', { name: 'Auto layout' })).toBeVisible();
    // Back at Story the saved arrangement is not offered for reset.
    await level(page, 'Story').click();
    await expect(page.locator('.lb-frame')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Auto layout' })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('Story and Flow hide the types', async ({ page }) => {
  const opened = await open(join(examples, 'other-free-text.logic.json'));
  const errors = trackErrors(page);
  const panel = page.locator('.lb-panel');
  const wire = page.getByTestId('rf__edge-e:w5').locator('.react-flow__edge-interaction');
  try {
    await page.goto(`${opened.url}#/`);
    await expect(page.locator('.react-flow__node[data-id="review"]')).toBeVisible();
    await settle(page);
    // At Full the wire names its type, so the check at Flow is not vacuous.
    await wire.dispatchEvent('mouseover');
    await expect(page.locator('.lb-tooltip .lb-tooltip-title')).toBeVisible();
    await page.mouse.move(0, 0);

    await level(page, 'Flow').click();
    await settle(page);
    await pick(page, 'review');
    await expect(panel.locator('h3')).toHaveText(/^Review/);
    await expect(panel.getByRole('heading', { name: 'How it works' })).toBeVisible();
    await expect(panel.locator('.lb-data')).toHaveCount(0);
    await expect(panel.locator('.lb-port-row').first()).toBeVisible();
    await expect(panel.locator('.lb-type')).toHaveCount(0);

    await wire.dispatchEvent('mouseover');
    await expect(page.locator('.lb-tooltip')).toBeVisible();
    await expect(page.locator('.lb-tooltip .lb-tooltip-title')).toHaveCount(0);
    await expect(page.locator('.lb-tooltip code')).toHaveCount(0);
    await page.mouse.move(0, 0);

    await level(page, 'Story').click();
    await expect(page.locator('.lb-panel-open')).toHaveCount(0);
    await settle(page);
    await pick(page, 'review');
    await expect(panel.locator('h3')).toHaveText(/^Review/);
    await expect(panel.getByRole('heading', { name: 'How it works' })).toHaveCount(0);
    await expect(panel.locator('.lb-data')).toHaveCount(0);
    await expect(panel.locator('.lb-port-row')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});
