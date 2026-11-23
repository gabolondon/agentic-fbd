import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// Remakes the three screenshots in docs/images. Skipped unless SHOTS=1:
//   npm run build && SHOTS=1 npx playwright test tests/e2e/screenshots.spec.ts

const root = resolve(import.meta.dirname, '../..');
const cli = join(root, 'dist/cli.mjs');
const examples = join(root, 'skills/agentic-fbd/examples');
const images = join(root, 'docs/images');

test.skip(process.env.SHOTS !== '1', 'set SHOTS=1 to remake the docs screenshots');
test.use({ viewport: { width: 1400, height: 820 } });

/** Copies diagrams to one temp folder, so Pages lists all of them, and opens one (by default the two examples). */
async function open(name: string, sources: string[] = ['auth-gate.logic.json', 'other-free-text.logic.json'].map((f) => join(examples, f))): Promise<{ url: string; child: ChildProcess }> {
  const dir = mkdtempSync(join(tmpdir(), 'lb-shots-'));
  for (const source of sources) copyFileSync(source, join(dir, basename(source)));
  const child = spawn(process.execPath, [cli, 'open', name, '--no-open'], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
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
  return { url, child };
}

/** Waits for the viewport to stop moving (fit and zoom-to-block animations). */
async function settle(page: Page): Promise<void> {
  const viewport = page.locator('.react-flow__viewport');
  for (let prev = '', i = 0; i < 40; i++) {
    await page.waitForTimeout(150);
    const now = await viewport.evaluate((el) => (el as HTMLElement).style.transform);
    if (now === prev) return;
    prev = now;
  }
}

/** A row of the Layers tree in the left bar. */
const layerRow = (page: Page, label: string) => page.locator('.lb-layer .lb-tree-item').filter({ hasText: label }).first();

test('viewer-understand.png: the access gate with the Authorization group selected', async ({ page }) => {
  const opened = await open('auth-gate.logic.json');
  try {
    await page.goto(`${opened.url}#/`);
    await expect(page.locator('.react-flow__node').filter({ hasText: 'Forward or deny' })).toBeVisible();
    await settle(page);
    await layerRow(page, 'Authorization').click();
    await expect(page.getByText('Request for the agent')).toBeVisible();
    await settle(page);
    // The side panel covers the right of the canvas: zoom out about the frame's left edge until
    // the whole frame sits beside the panel.
    const frame = page.locator('.react-flow__node-view').first();
    const panelLeft = (await page.locator('.lb-panel-open').boundingBox())!.x;
    for (let i = 0; i < 20; i++) {
      const box = (await frame.boundingBox())!;
      if (box.x + box.width <= panelLeft - 24) break;
      await page.mouse.move(Math.max(box.x, 300), box.y + box.height / 2);
      await page.mouse.wheel(0, 40);
      await settle(page);
    }
    await page.mouse.move(0, 819);
    await page.screenshot({ path: join(images, 'viewer-understand.png') });
  } finally {
    opened.child.kill();
  }
});

test('viewer-design.png: the Other option design with Save answer and its Data box open', async ({ page }) => {
  const opened = await open('other-free-text.logic.json');
  try {
    await page.goto(`${opened.url}#/`);
    await expect(page.locator('.react-flow__node').filter({ hasText: 'Save answer' })).toBeVisible();
    await settle(page);
    await layerRow(page, 'Save answer').click();
    const panel = page.locator('.lb-data');
    await panel.locator('.lb-data-head').click();
    await panel.locator('.lb-data-section-head').filter({ hasText: 'Writes' }).click();
    await panel.locator('.lb-data-row').filter({ hasText: 'answers' }).first().locator('.lb-caret-button').click();
    await settle(page);
    await page.mouse.move(0, 819);
    await page.screenshot({ path: join(images, 'viewer-design.png') });
  } finally {
    opened.child.kill();
  }
});

test('viewer-map.png: the landing page at Story, the whole page fitted and seen as a map', async ({ page }) => {
  const opened = await open('landing-page.logic.json', ['landing-page.logic.json', 'phase-2d-2e.logic.json'].map((f) => join(root, 'logic', f)));
  try {
    await page.goto(`${opened.url}#/?detail=story`);
    await expect(page.locator('.react-flow__node-view')).toHaveCount(7);
    await settle(page);
    await page.keyboard.press('Shift+Digit1');
    await settle(page);
    // Fitting may still be readable on this screen: zoom out until the page turns into a map.
    const scale = () => page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    for (let i = 0; i < 10 && (await scale()) >= 0.35; i++) {
      await page.locator('.react-flow__controls-zoomout').click();
      await settle(page);
    }
    await expect(page.locator('.lb-canvas')).toHaveClass(/\blb-map\b/);
    await page.mouse.move(0, 819);
    await page.screenshot({ path: join(images, 'viewer-map.png') });
  } finally {
    opened.child.kill();
  }
});
