import { test, expect } from '@playwright/test';
import { edit } from './editing-helper.js';

async function openMarkdown(page, markdown) {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({
    name: 'sample.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown),
  });
  await expect(page.locator('#filename')).toHaveText('sample.md');
  await edit(page);
}

test('editing a heading preserves literal hashes and Backspace removes the heading format', async ({ page }) => {
  await openMarkdown(page, '# title');
  const heading = page.locator('.tiptap h1');
  await heading.click();
  await page.keyboard.press('Home');
  await page.keyboard.type('#');
  await expect(heading).toHaveText('#title');
  await page.keyboard.type(' ');
  await expect(heading).toHaveText('# title');
  await page.keyboard.press('Home');
  await expect.poll(() => heading.evaluate(node =>
    node.contains(getSelection().anchorNode) && getSelection().anchorOffset === 0)).toBe(true);
  await page.keyboard.press('Backspace');
  await expect(page.locator('.tiptap p').first()).toHaveText('# title');
  await page.keyboard.press('Control+Shift+M');
  await expect(page.locator('#source-editor')).toHaveValue(/^\\# title/);
  await page.keyboard.press('Control+Shift+M');
  await expect(heading).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(heading).toHaveText('# title');
});

test('multiple matches support simultaneous replacement and deletion in one undo step', async ({ page }) => {
  await openMarkdown(page, 'alpha beta alpha\n\nalpha then');
  const paragraphs = page.locator('.tiptap p');
  await paragraphs.first().click({ position: { x: 1, y: 12 } });
  await page.keyboard.press('Home');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+d');
  await expect(page.locator('.secondary-selection')).toHaveCount(2);
  await page.keyboard.insertText('猫');
  await expect(paragraphs).toHaveText(['猫 beta 猫', '猫 then']);
  await page.keyboard.press('Backspace');
  await expect(paragraphs).toHaveText(['beta', 'then']);
  await page.keyboard.press('Control+z');
  await expect(paragraphs).toHaveText(['猫 beta 猫', '猫 then']);
  await page.keyboard.press('Control+z');
  await expect(paragraphs).toHaveText(['alpha beta alpha', 'alpha then']);
});

test('adds cursors above or below and at an Alt-click position', async ({ page }) => {
  await openMarkdown(page, 'above\n\nbelow\n\nthird');
  const paragraphs = page.locator('.tiptap p');
  await paragraphs.first().click({ position: { x: 1, y: 12 } });
  await page.keyboard.press('Home');
  await page.keyboard.press('Control+Alt+ArrowDown');
  await expect(page.locator('.secondary-caret')).toHaveCount(1);
  await paragraphs.last().click({ modifiers: ['Alt'], position: { x: 1, y: 12 } });
  await expect(page.locator('.secondary-caret')).toHaveCount(2);
  await page.keyboard.insertText('!');
  await expect(paragraphs).toHaveText(['!above', '!below', '!third']);
  await page.keyboard.press('Escape');
  await expect(page.locator('.secondary-caret')).toHaveCount(0);
});

test('settings persist line numbers and count explicit breaks in both views', async ({ page }) => {
  await openMarkdown(page, '# Title\n\nFirst  \nsecond\n\n```text\nline a\nline b\n```');
  await expect(page.locator('.tiptap .line-number')).toHaveCount(0);
  await page.keyboard.press('Control+,');
  await page.getByLabel('显示行号').check();
  await page.locator('#close-settings').click();
  await expect(page.locator('.tiptap .line-number')).toHaveCount(6);
  await expect(page.locator('.tiptap pre .line-number').last()).toHaveAttribute('data-line', '5');
  await page.reload();
  await page.keyboard.press('Control+,');
  await expect(page.getByLabel('显示行号')).toBeChecked();
  await page.locator('#close-settings').click();
  await page.keyboard.press('Control+Shift+M');
  const source = page.locator('#source-editor');
  const numbers = page.locator('#source-line-numbers .line-number');
  await expect(numbers).toHaveCount((await source.inputValue()).split('\n').length);
  await expect(numbers.first()).toBeVisible();
});

test('a committed IME composition replaces every selection once', async ({ page }) => {
  await openMarkdown(page, 'one one\n\none');
  const paragraphs = page.locator('.tiptap p');
  await paragraphs.first().click({ position: { x: 1, y: 12 } });
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+d');
  await expect(page.locator('.secondary-selection')).toHaveCount(2);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 });
  await session.send('Input.imeSetComposition', { text: '你', selectionStart: 1, selectionEnd: 1 });
  await session.send('Input.insertText', { text: '你' });
  await expect(paragraphs).toHaveText(['你 你', '你']);
  await page.keyboard.press('Control+z');
  await expect(paragraphs).toHaveText(['one one', 'one']);
});
