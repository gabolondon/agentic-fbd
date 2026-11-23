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
    await expect(page.locator('.lb-page')).toHaveCount(2);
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
    await expect(page.locator('.react-flow__node-box').filter({ hasText: 'Authentication' })).toBeVisible();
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

// ---- Moving around is moving the camera (design spec §5.3) ----------------------------------

/** The zoom of the canvas, from the viewport's transform. */
async function scale(page: Page): Promise<number> {
  const transform = await page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
  return Number(/scale\(([^)]+)\)/.exec(transform)?.[1] ?? NaN);
}

const transformOf = (page: Page) => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const PHASE = join(root, 'logic/phase-2d-2e.logic.json');

test('double-click goes into a view and Esc comes back out', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  try {
    await page.goto(`${opened.url}#/`);
    await expect(node(page, 'g-edit')).toBeVisible();
    await settle(page);
    await node(page, 'g-edit').dblclick();
    await expect(page).toHaveURL(/#\/g-edit$/);
    await settle(page);
    const frame = (await node(page, '/g-edit').boundingBox())!;
    const canvas = (await page.locator('.lb-canvas').boundingBox())!;
    expect(Math.max(frame.width / canvas.width, frame.height / canvas.height)).toBeGreaterThan(0.6);

    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/#\/\.$/);
    await settle(page);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/#\/$/);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('a click never changes the zoom', async ({ page }) => {
  // No repo diagram marks a wire `draw: "label"`: one wire of the copy gets it, so there is a flag.
  const doc = JSON.parse(readFileSync(PHASE, 'utf8'));
  doc.wires.find((w: { id: string }) => w.id === 'w-rblock').draw = 'label';
  const opened = await open(null, JSON.stringify(doc));
  const errors = trackErrors(page);
  const keeps = async (click: () => Promise<void>): Promise<void> => {
    await settle(page);
    const before = await scale(page);
    await click();
    await settle(page);
    expect(await scale(page)).toBe(before);
  };
  try {
    await page.goto(`${opened.url}#/`);
    await expect(node(page, 'g-edit')).toBeVisible();
    await settle(page);
    await expect(page.locator('.react-flow__node-connector').first()).toBeVisible();
    await keeps(() => pick(page, 's-screen'));
    await expect(page.locator('.lb-panel h3')).toHaveText(/^Doc on screen/);
    await keeps(() => node(page, '/g-server').locator('.lb-view-name').click());
    await keeps(() => page.locator('.react-flow__node-connector').first().click());
    await keeps(() => node(page, 'g-edit/pin:in:t-edit.edit').click());
    await expect(page.locator('.lb-panel .lb-kind')).toHaveText('Boundary');
    await keeps(() => page.locator('.lb-tree-item').filter({ hasText: 'Diagram file' }).first().click());
    await keeps(() => page.locator('.lb-tree-item').filter({ hasText: 'Draft server' }).first().click());

    // Inside a view, zoomed in: the same.
    await node(page, 'g-edit').dblclick();
    await expect(page).toHaveURL(/#\/g-edit$/);
    await keeps(() => node(page, 'g-edit/pin:in:t-edit.edit').click());
    await keeps(() => page.locator('.lb-tree-item').filter({ hasText: 'Diagram file' }).first().click());
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('Shift+1 fits the page and Shift+2 the current view', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  try {
    await page.goto(`${opened.url}#/g-edit`);
    await expect(node(page, '/g-edit')).toBeVisible();
    await settle(page);
    const fitted = await transformOf(page);
    const zoom = await scale(page);

    // The reader zooms in at the middle of the canvas: still in g-edit, no longer fitted.
    const canvas = (await page.locator('.lb-canvas').boundingBox())!;
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.mouse.wheel(0, -300);
    await settle(page);
    expect(await transformOf(page)).not.toBe(fitted);
    await page.keyboard.press('Shift+Digit2');
    await settle(page);
    expect(await transformOf(page)).toBe(fitted);
    await expect(page).toHaveURL(/#\/g-edit$/);

    await page.keyboard.press('Shift+Digit1');
    await expect(page).toHaveURL(/#\/$/);
    await settle(page);
    expect(await scale(page)).toBeLessThan(zoom);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('the fit button of the zoom controls fits the page like Fit page', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  try {
    await page.goto(`${opened.url}#/g-edit`);
    await expect(node(page, '/g-edit')).toBeVisible();
    await settle(page);
    const viewFit = await transformOf(page);

    // The fit button makes the whole page the target, as Fit page (Shift+1) does.
    await page.locator('.react-flow__controls-fitview').click();
    await expect(page).toHaveURL(/#\/$/);
    await settle(page);
    const pageFit = await transformOf(page);
    expect(pageFit).not.toBe(viewFit);

    // And it lands where Shift+1 lands.
    await page.keyboard.press('Shift+Digit2');
    await settle(page);
    await page.keyboard.press('Shift+Digit1');
    await expect(page).toHaveURL(/#\/$/);
    await settle(page);
    expect(await transformOf(page)).toBe(pageFit);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('double-click on a boundary pin shows the other end in its frame', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  const pin = node(page, 'g-edit/pin:in:t-edit.edit');
  try {
    await page.goto(`${opened.url}#/g-edit`);
    await expect(pin).toBeVisible();
    await settle(page);
    const zoom = await scale(page);
    await pin.dblclick();
    await expect(node(page, 't-edit').locator('> .lb-highlighted')).toBeVisible();
    // Both ends are on screen: the camera moved out to show them (once the side panel is in).
    await expect.poll(() => scale(page)).toBeLessThan(zoom);
    await settle(page);
    await expect(pin).toBeInViewport();
    await expect(node(page, 't-edit')).toBeInViewport();
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('the boundary panel shows the other end', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  const pin = node(page, 'g-edit/pin:out:v-put.doc');
  try {
    await page.goto(`${opened.url}#/g-edit`);
    await expect(pin).toBeVisible();
    await settle(page);
    await pin.click();
    await expect(page.locator('.lb-panel .lb-kind')).toHaveText('Boundary');
    await page.getByRole('button', { name: 'Show the other end' }).click();
    await expect(node(page, 'g-server/v-put').locator('> .lb-highlighted')).toBeVisible();
    await settle(page);
    await expect(node(page, 'g-server/v-put')).toBeInViewport();
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('Esc from a reusable block goes back to where it was entered', async ({ page }) => {
  // A second instance at the top level: the type's default way back is the view of its first
  // instance (Vaccinations); entered from the top level, Esc goes back to the top level.
  const doc = JSON.parse(readFileSync(join(examples, 'other-free-text.logic.json'), 'utf8'));
  doc.nodes.push({ id: 'other-top', kind: 'instance', of: 'OtherOption', label: 'Other: free answer' });
  const opened = await open(null, JSON.stringify(doc));
  const errors = trackErrors(page);
  const typeFrame = node(page, '/type:OtherOption');
  try {
    await page.goto(`${opened.url}#/?detail=story`);
    await expect(node(page, 'other-top')).toBeVisible();
    await settle(page);
    await node(page, 'other-top').dblclick();
    await expect(typeFrame.locator('> .lb-view-current')).toBeVisible();
    await settle(page);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/#\/\.\?detail=story$/);

    // Entered from Vaccinations, it goes back there.
    await settle(page);
    await page.keyboard.press('Shift+Digit1');
    await settle(page);
    await node(page, 'vaccines/other-vaccines').dblclick();
    await expect(typeFrame.locator('> .lb-view-current')).toBeVisible();
    await settle(page);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/#\/(wizard\/)?vaccines\?detail=story$/);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('changing the dial keeps the view when it still exists', async ({ page }) => {
  const opened = await open(join(root, 'logic/landing-page.logic.json'));
  const errors = trackErrors(page);
  try {
    await page.goto(`${opened.url}#/controls`);
    await expect(node(page, '/controls')).toBeVisible();
    await settle(page);
    await level(page, 'Story').click();
    await expect(page).toHaveURL(/detail=story/);
    await settle(page);
    await expect(page).toHaveURL(/controls\?detail=story$/);

    // Hero video is a view only at Story.
    await page.keyboard.press('Shift+Digit1');
    await settle(page);
    await node(page, 'hero').dblclick();
    await expect(page).toHaveURL(/#\/hero\?detail=story$/);
    await settle(page);
    await pick(page, 'hero/pick-layout');
    await expect(page.locator('.lb-panel-open')).toHaveCount(1);
    await level(page, 'Full').click();
    await expect(page).toHaveURL(/#\/(\?detail=full)?$/);
    await expect(page.locator('.lb-panel-open')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('live reload keeps the camera where it was', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  try {
    await page.goto(`${opened.url}#/g-edit`);
    await expect(node(page, '/g-edit')).toBeVisible();
    await settle(page);
    const before = await transformOf(page);

    const doc = JSON.parse(readFileSync(opened.file, 'utf8'));
    doc.nodes.find((n: { id: string }) => n.id === 'e-bar').label = 'Edit bar, renamed';
    writeFileSync(opened.file, JSON.stringify(doc, null, 2));
    await expect(node(page, 'g-edit/e-bar')).toContainText('Edit bar, renamed');
    await settle(page);
    expect(await transformOf(page)).toBe(before);

    // The view on screen goes away (its blocks move up to the top level): the camera stays.
    delete doc.subject.focus;
    for (const n of doc.nodes as { parent?: string }[]) if (n.parent === 'g-edit') delete n.parent;
    doc.nodes = doc.nodes.filter((n: { id: string }) => n.id !== 'g-edit');
    writeFileSync(opened.file, JSON.stringify(doc, null, 2));
    await expect(node(page, '/g-edit')).toHaveCount(0);
    await settle(page);
    expect(await transformOf(page)).toBe(before);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

// ---- Two zoom stages (design spec §5.4) ------------------------------------------------------

test('zoomed far out the page is a map with readable frame names', async ({ page }) => {
  const opened = await open(join(root, 'logic/landing-page.logic.json'));
  const errors = trackErrors(page);
  const canvas = page.locator('.lb-canvas');
  const name = page.locator('.react-flow__node-view .lb-view-name').first();
  const zoomOut = page.locator('.react-flow__controls-zoomout');
  const nameHeight = async () => (await name.boundingBox())!.height;
  try {
    await page.goto(`${opened.url}#/?detail=story`);
    await expect(page.locator('.react-flow__node-view')).not.toHaveCount(0);
    await settle(page);
    await page.keyboard.press('Shift+Digit1');
    await settle(page);
    // Fitting this page may still be readable on a large screen: zoom out until it is a map.
    for (let i = 0; i < 10 && (await scale(page)) >= 0.35; i++) {
      await zoomOut.click();
      await settle(page);
    }
    expect(await scale(page)).toBeLessThan(0.35);
    await expect(canvas).toHaveClass(/\blb-map\b/);
    await expect(page.locator('.lb-handle').first()).toBeHidden();
    await expect(page.locator('.lb-port-label').first()).toBeHidden();
    await expect(page.locator('.react-flow__node-block .lb-label').first()).toBeHidden();
    await expect(name).toBeVisible();
    // The top-level frame's name is shown whole, not cut with an ellipsis.
    const topLabel = page.locator('.react-flow__node-view .lb-view-top .lb-view-label');
    await expect(topLabel).toBeVisible();
    expect(await topLabel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

    // The frame name keeps its size on screen while the map zooms.
    const first = { zoom: await scale(page), height: await nameHeight() };
    await zoomOut.click();
    await settle(page);
    const second = { zoom: await scale(page), height: await nameHeight() };
    expect(second.zoom).toBeLessThan(first.zoom);
    await expect(canvas).toHaveClass(/\blb-map\b/);
    expect(Math.abs(second.height - first.height)).toBeLessThanOrEqual(1);

    // Zoomed back in, it reads as before.
    const zoomIn = page.locator('.react-flow__controls-zoomin');
    for (let i = 0; i < 20 && (await scale(page)) < 0.5; i++) {
      await zoomIn.click();
      await settle(page);
    }
    expect(await scale(page)).toBeGreaterThanOrEqual(0.5);
    await expect(canvas).not.toHaveClass(/\blb-map\b/);
    await expect(page.locator('.react-flow__node-block .lb-label').first()).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

// ---- The left bar, the top bar and the ? button (design spec §5.5, §5.6) ----------------------

test('Pages lists the diagram also when it is alone', async ({ page }) => {
  const opened = await open(join(examples, 'auth-gate.logic.json'));
  const errors = trackErrors(page);
  const pages = page.locator('.lb-page');
  try {
    await page.goto(opened.url);
    await expect(pages).toHaveCount(1);
    await expect(pages.first()).toHaveAttribute('aria-current', 'page');
    await expect(pages.first()).toContainText('Access gate: how a request is authorized');
    // The header holds the page title and the mode chip.
    await expect(page.locator('.lb-left-head h2')).toHaveText('Access gate: how a request is authorized');
    await expect(page.locator('.lb-left-head .lb-mode-chip')).toHaveText('Understand');

    // The left bar hides and comes back.
    await page.getByRole('button', { name: 'Hide layers' }).click();
    await expect(pages).toHaveCount(0);
    await page.getByRole('button', { name: 'Show layers' }).click();
    await expect(pages).toHaveCount(1);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('Layers matches the frames on the canvas', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  const viewRows = page.locator('.lb-layer-view .lb-tree-label');
  const frames = page.locator('.react-flow__node-view');
  try {
    await page.goto(`${opened.url}#/`);
    await expect(viewRows).toHaveText(['Phase 2d + 2e: Data box and edits in the viewer', 'Editing (phase 2e)', 'Draft server']);
    await expect(frames).toHaveCount(3);

    await page.getByRole('button', { name: 'Before' }).click();
    await expect(viewRows).toHaveText(['Phase 2d + 2e: Data box and edits in the viewer']);
    await expect(frames).toHaveCount(1);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('a click in Layers selects and pans, a double-click zooms', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  const row = (label: string) => page.locator('.lb-layer').filter({ has: page.locator('.lb-tree-label', { hasText: label }) }).first();
  try {
    await page.goto(`${opened.url}#/`);
    await expect(node(page, '/g-server')).toBeVisible();
    await settle(page);
    const zoom = await scale(page);

    // A block row: its panel opens and its row is marked; the zoom stays.
    await row('Diagram file').locator('.lb-tree-item').click();
    await expect(page.locator('.lb-panel h3')).toHaveText(/^Diagram file/);
    await expect(row('Diagram file')).toHaveClass(/\blb-layer-selected\b/);
    await settle(page);
    expect(await scale(page)).toBe(zoom);

    // A view row: its frame is selected, the zoom stays.
    await row('Draft server').locator('.lb-tree-item').click();
    await expect(node(page, '/g-server')).toHaveClass(/\bselected\b/);
    await settle(page);
    expect(await scale(page)).toBe(zoom);

    // A double-click on a view row fits that view: Shift+2 (fit the current view) changes nothing.
    await row('Draft server').locator('.lb-tree-item').dblclick();
    await expect(page).toHaveURL(/#\/g-server$/);
    await settle(page);
    const fitted = await transformOf(page);
    expect(await scale(page)).not.toBe(zoom);
    await expect(row('Draft server')).toHaveClass(/\blb-layer-current\b/);
    await page.keyboard.press('Shift+Digit2');
    await settle(page);
    expect(await transformOf(page)).toBe(fitted);

    // The Fit page button fits the whole page.
    await page.getByRole('button', { name: 'Fit page' }).click();
    await expect(page).toHaveURL(/#\/$/);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

test('the ? button shows the legend and the shortcuts', async ({ page }) => {
  const opened = await open(PHASE);
  const errors = trackErrors(page);
  const help = page.getByRole('dialog', { name: 'Legend and shortcuts' });
  const button = page.getByRole('button', { name: 'Legend and shortcuts' });
  try {
    await page.goto(`${opened.url}#/g-edit`);
    await expect(node(page, '/g-edit')).toBeVisible();
    await settle(page);
    await button.click();
    await expect(help).toBeVisible();
    for (const text of ['Function', 'Decision', 'new', 'type mismatch', 'Esc', 'Shift+1', 'Shift+2', 'Shift-drag']) await expect(help).toContainText(text);

    // Esc closes the popover and does nothing else (the view stays).
    await page.keyboard.press('Escape');
    await expect(help).toBeHidden();
    await expect(page).toHaveURL(/#\/g-edit$/);

    // A click outside closes it too.
    await button.click();
    await expect(help).toBeVisible();
    await page.locator('.lb-left-head').click();
    await expect(help).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});

// ---- Speed (design spec §7, criterion 8) -------------------------------------------------------

test('the landing page at Story shows its 7 frames within two seconds', async ({ page }) => {
  const opened = await open(join(root, 'logic/landing-page.logic.json'));
  const errors = trackErrors(page);
  const frames = page.locator('.react-flow__node-view');
  try {
    const start = Date.now();
    await page.goto(`${opened.url}#/?detail=story`);
    await expect(frames).toHaveCount(7, { timeout: 5000 });
    for (const frame of await frames.all()) await expect(frame).toBeVisible({ timeout: 5000 });
    const elapsed = Date.now() - start;
    console.log(`landing page at Story: 7 frames visible in ${elapsed} ms`);
    expect(elapsed).toBeLessThan(2000);

    // Pan with the mouse for a second, from an empty spot of the canvas: no console errors.
    await settle(page);
    const spot = await page.evaluate(() => {
      const box = document.querySelector('.lb-canvas')!.getBoundingClientRect();
      for (let y = box.top + 20; y < box.bottom - 20; y += 16)
        for (let x = box.left + 20; x < box.right - 20; x += 16)
          if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y };
      return null;
    });
    expect(spot).not.toBeNull();
    const before = await page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
    await page.mouse.move(spot!.x, spot!.y);
    await page.mouse.down();
    const panStart = Date.now();
    for (let i = 1; Date.now() - panStart < 1000; i++) {
      await page.mouse.move(spot!.x + Math.sin(i / 6) * 160, spot!.y + Math.cos(i / 6) * 90);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    const after = await page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
    expect(after).not.toEqual(before);
    expect(errors).toEqual([]);
  } finally {
    opened.child.kill();
  }
});
