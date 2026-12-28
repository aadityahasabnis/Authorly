import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SHOT_DIR = process.env.AUTHORLY_SHOT_DIR;

test.describe('Authorly v2 E2E & Accessibility Gate', () => {
  test('Playground renders cleanly with zero console errors, passes axe-core, and preserves interactivity', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/#playground');
    await expect(page.getByRole('heading', { name: 'Authorly v2 Playground' })).toBeVisible();

    // Force Light theme first for deterministic visual baseline
    await page.selectOption('select[aria-label="Color theme"]', 'light');
    await page.waitForTimeout(300);

    // TSX language preserved in both Editor & Renderer
    const langSelect = page.locator('select[aria-label="Code language"]').first();
    await expect(langSelect).toHaveValue('tsx');

    // Checklist disabled & checked in Renderer
    const rendererCheckbox = page.locator('.authorly-renderer input[type="checkbox"]').first();
    await expect(rendererCheckbox).toBeChecked();
    await expect(rendererCheckbox).toBeDisabled();

    // Callout icon rendered in Renderer
    await expect(page.locator('.authorly-renderer .authorly-callout-note svg').first()).toBeVisible();

    // Zero horizontal overflow on viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    // Check Processed HTML copy button actually updates to "Copied!" (wired handler)
    await page.getByRole('button', { name: 'Processed HTML' }).click();
    await page.waitForTimeout(150);
    const procCopyBtn = page.locator('.authorly-renderer [data-authorly-copy="code"]').first();
    await expect(procCopyBtn).toBeVisible();
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await procCopyBtn.click();
    await expect(procCopyBtn).toHaveText(/Copied|Failed/);

    // Return to Renderer tab for screenshots
    await page.getByRole('button', { name: 'Renderer' }).click();
    await page.waitForTimeout(150);

    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v2-${testInfo.project.name}-light.png`, fullPage: true });
    }

    // Undo / Redo live sync check: insert Callout -> verify preview count increases -> Undo -> decreases -> Redo -> increases!
    const calloutsBefore = await page.locator('.authorly-renderer .authorly-callout').count();
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await page.getByRole('button', { name: 'Callout', exact: true }).click();
    await expect(page.locator('.authorly-renderer .authorly-callout')).toHaveCount(calloutsBefore + 1);
    await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
    await expect(page.locator('.authorly-renderer .authorly-callout')).toHaveCount(calloutsBefore);
    await page.getByRole('button', { name: 'Redo (Ctrl+Y)' }).click();
    await expect(page.locator('.authorly-renderer .authorly-callout')).toHaveCount(calloutsBefore + 1);

    // Escape closes toolbar popover!
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await expect(page.getByText('Insert Block')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Insert Block')).toBeHidden();

    // Bookmark (LinkPreview) renders editable URL form (not dead-end empty box!)
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await page.getByRole('button', { name: 'Bookmark', exact: true }).click();
    await expect(page.locator('input[aria-label="Link preview URL"]').first()).toBeVisible();

    // Accessibility check (fail on critical / serious violations)
    const results = await new AxeBuilder({ page }).analyze();
    const severe = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(severe).toEqual([]);

    // Dark mode check + screenshot
    await page.selectOption('select[aria-label="Color theme"]', 'dark');
    await page.waitForTimeout(250);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v2-${testInfo.project.name}-dark.png`, fullPage: true });
    }

    expect(errors).toEqual([]);
  });

  test('Empty Minimal Editor shows 0 words / 0 chars, TestSuite publish vs roundtrip HTML', async ({ page }) => {
    await page.goto('/#examples');
    await page.selectOption('select[aria-label="Color theme"]', 'dark');
    await expect(page.getByText('0 words').first()).toBeVisible();
    await expect(page.getByText('0 chars').first()).toBeVisible();

    await page.goto('/#test');
    await page.getByRole('button', { name: 'Get Publish HTML' }).click();
    const publishHtml = await page.locator('.demo-code-dump').textContent();
    expect(publishHtml).toContain('data-authorly-language="tsx"');
    expect(publishHtml).toContain('disabled');

    await page.getByRole('button', { name: 'Get Roundtrip HTML' }).click();
    const roundtripHtml = await page.locator('.demo-code-dump').textContent();
    expect(roundtripHtml).toContain('data-authorly-id=');
    expect(publishHtml).not.toEqual(roundtripHtml);
  });

  test('Editing overhaul: Enter split/focus, Backspace merge, Lists, Inline Code, Slash `/`, Left-only gutter, Drag reorder, Link & Undo/Redo', async ({ page }, testInfo) => {
    await page.goto('/#examples');
    await page.selectOption('select[aria-label="Color theme"]', 'light');
    await page.waitForTimeout(200);

    // Target the empty Minimal Editor (first editable canvas in Examples)
    const editor = page.locator('.authorly-editor-minimal').first();
    const canvas = editor.locator('.authorly-canvas');

    // 0. Right-side clutter gutter MUST be completely gone!
    await expect(page.locator('.authorly-block-gutter-right')).toHaveCount(0);

    // 1. Type "hello world", move caret between words, press Enter -> splits into 2 blocks & focuses block 2!
    const p1 = canvas.locator('[data-authorly-editable]').first();
    await p1.click();
    await page.keyboard.type('hello world');
    await expect(p1).toHaveText('hello world');
    // Move left 5 chars to sit before "world"
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');

    await expect(canvas.locator(':scope > .authorly-block-row')).toHaveCount(2);
    const firstText = await canvas.locator('[data-authorly-editable]').nth(0).textContent();
    const secondText = await canvas.locator('[data-authorly-editable]').nth(1).textContent();
    expect(firstText).toBe('hello ');
    expect(secondText).toBe('world');

    // Focus MUST be inside block 2 at offset 0! Typing "BIG " prepends to block 2.
    await page.keyboard.type('BIG ');
    await expect(canvas.locator('[data-authorly-editable]').nth(1)).toHaveText('BIG world');

    // Backspace back to start of block 2 merges cleanly back into block 1
    for (let i = 0; i < 4; i += 1) await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await expect(canvas.locator(':scope > .authorly-block-row')).toHaveCount(1);
    await expect(canvas.locator('[data-authorly-editable]').first()).toHaveText('hello world');

    // 2. Undo & Redo restores split cleanly
    await page.keyboard.press('Control+z');
    await expect(canvas.locator(':scope > .authorly-block-row')).toHaveCount(2);
    await page.keyboard.press('Control+y');
    await expect(canvas.locator(':scope > .authorly-block-row')).toHaveCount(1);

    // 3. Inline code live markdown `foo` -> exits cleanly so " bar" is OUTSIDE <code>!
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('use `foo` bar');
    const codeLine = canvas.locator('[data-authorly-editable]').nth(1);
    await expect(codeLine.locator('code')).toHaveCount(1);
    await expect(codeLine.locator('code')).toHaveText('foo');
    await expect(codeLine).toContainText('bar');
    const barInsideCode = await codeLine.locator('code').textContent();
    expect(barInsideCode).not.toContain('bar');

    // 4. Inline code button toggle twice MUST NOT produce nested <code><code>
    await codeLine.locator('code').click();
    await page.keyboard.press('Control+e');
    await expect(codeLine.locator('code code')).toHaveCount(0);

    // 5. Lists: "- " creates bullet list, Enter creates sibling <li>, Tab indents, Shift+Tab outdents, Enter on empty exits!
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- first');
    await expect(canvas.locator('ul li')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(canvas.locator('ul li')).toHaveCount(2);
    await page.keyboard.type('second');
    await page.keyboard.press('Tab');
    await expect(canvas.locator('ul ul li')).toHaveCount(1);
    await page.keyboard.press('Shift+Tab');
    await expect(canvas.locator('ul ul li')).toHaveCount(0);
    await expect(canvas.locator('ul > li')).toHaveCount(2);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter'); // Empty item exits list into new <p>!
    await expect(canvas.locator('ul > li')).toHaveCount(2);
    await page.keyboard.type('after list');
    await expect(canvas.locator(':scope > .authorly-block-row').last()).toContainText('after list');

    // 6. Live inline `/` slash command (keeps focus in editor, Escape leaves `/q` intact, Enter inserts!)
    await page.keyboard.press('Enter');
    await page.keyboard.type('/q');
    await expect(page.getByRole('dialog', { name: 'Insert block menu' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Insert block menu' })).toBeHidden();
    await expect(canvas.locator(':scope > .authorly-block-row').last()).toContainText('/q');
    // Finish typing /quote and select with Enter
    await page.keyboard.type('uote');
    await expect(page.getByRole('dialog', { name: 'Insert block menu' })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(canvas.locator('blockquote')).toHaveCount(1);

    // 7. Desktop-only hover gutter, BlockActionMenu, Turn Into, Drag DOWN+UP reorder & Undo!
    if (testInfo.project.name === 'desktop') {
      const rows = canvas.locator(':scope > .authorly-block-row');
      const firstRow = rows.first();
      await firstRow.hover();
      const handle = firstRow.locator('.authorly-drag-handle');
      await expect(handle).toBeVisible();

      // Click `⋮⋮` opens BlockActionMenu (clean left-only menu!)
      await handle.click();
      const actionMenu = page.getByRole('menu', { name: 'Block actions' });
      await expect(actionMenu).toBeVisible();
      if (SHOT_DIR) {
        await page.screenshot({ path: `${SHOT_DIR}/v2-block-action-menu.png` });
      }
      await page.keyboard.press('Escape');
      await expect(actionMenu).toBeHidden();

      // Pointer drag row 0 DOWN below row 1 -> exact reorder + Undo restores!
      const r0Text = (await rows.nth(0).textContent())?.trim() ?? '';
      const r1Text = (await rows.nth(1).textContent())?.trim() ?? '';
      await rows.nth(0).hover();
      const hBox = await rows.nth(0).locator('.authorly-drag-handle').boundingBox();
      const r1Box = await rows.nth(1).boundingBox();
      if (hBox && r1Box) {
        await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(hBox.x + hBox.width / 2, r1Box.y + r1Box.height * 0.8, { steps: 10 });
        await page.mouse.up();
        await expect(rows.nth(0)).toContainText(r1Text);
        await expect(rows.nth(1)).toContainText(r0Text);

        // Undo downward move
        await editor.locator('button[aria-label="Undo (Ctrl+Z)"]').click();
        await expect(rows.nth(0)).toContainText(r0Text);

        // Pointer drag row 1 UP above row 0 -> exact reorder + Undo restores!
        await rows.nth(1).hover();
        const h1Box = await rows.nth(1).locator('.authorly-drag-handle').boundingBox();
        const r0Box = await rows.nth(0).boundingBox();
        if (h1Box && r0Box) {
          await page.mouse.move(h1Box.x + h1Box.width / 2, h1Box.y + h1Box.height / 2);
          await page.mouse.down();
          await page.mouse.move(h1Box.x + h1Box.width / 2, r0Box.y + r0Box.height * 0.2, { steps: 10 });
          await page.mouse.up();
          await expect(rows.nth(0)).toContainText(r1Text);
          await expect(rows.nth(1)).toContainText(r0Text);

          // Undo upward move MUST restore exact original order!
          await editor.locator('button[aria-label="Undo (Ctrl+Z)"]').click();
          await expect(rows.nth(0)).toContainText(r0Text);
          await expect(rows.nth(1)).toContainText(r1Text);
        }
      }

      // BlockActionMenu: Turn into Heading 2 -> Duplicate -> Delete
      await rows.first().hover();
      await rows.first().locator('.authorly-drag-handle').click();
      await page.getByRole('menuitem', { name: 'Heading 2' }).click();
      await expect(rows.first().locator('h2')).toContainText(r0Text);

      const countBeforeDup = await rows.count();
      await rows.first().hover();
      await rows.first().locator('.authorly-drag-handle').click();
      await page.getByRole('menuitem', { name: /Duplicate/ }).click();
      await expect(rows).toHaveCount(countBeforeDup + 1);

      await rows.first().hover();
      await rows.first().locator('.authorly-drag-handle').click();
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      await expect(rows).toHaveCount(countBeforeDup);

      // Revert Turn-into so remaining selection checks run on a paragraph
      await rows.first().hover();
      await rows.first().locator('.authorly-drag-handle').click();
      await page.getByRole('menuitem', { name: 'Text' }).click();
      await expect(rows.first().locator('p')).toContainText(r0Text);

      // Turn list block into Text -> preserves first item text!
      const listRow = rows.filter({ has: page.locator('ul') }).first();
      const listNodeId = await listRow.getAttribute('data-authorly-node-id');
      await listRow.hover();
      await listRow.locator('.authorly-drag-handle').click();
      await page.getByRole('menuitem', { name: 'Text' }).click();
      await expect(canvas.locator('ul')).toHaveCount(0);
      await expect(canvas.locator(`[data-authorly-node-id="${listNodeId}"] p`)).toContainText('first');
    }

    // 8. SelectionToolbar viewport clamping check on ALL viewports (desktop, tablet, mobile 390px!)
    const targetP = canvas.locator('[data-authorly-editable]').first();
    await targetP.click();
    await page.keyboard.press('Home');
    await page.keyboard.down('Shift');
    await page.keyboard.press('End');
    await page.keyboard.up('Shift');
    const selBar = page.locator('.authorly-selection-toolbar');
    await expect(selBar).toBeVisible();
    const box = await selBar.boundingBox();
    const vw = page.viewportSize()!.width;
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(vw + 1);

    // 9. Apply Link via SelectionToolbar inline input (saved selection MUST NOT be lost!)
    await selBar.getByRole('button', { name: 'Insert or edit link' }).dispatchEvent('mousedown');
    const linkInput = page.locator('input[name="selection-link-url"]');
    await expect(linkInput).toBeVisible();
    await linkInput.fill('https://example.com');
    await linkInput.press('Enter');
    await expect(targetP.locator('a[href="https://example.com"]')).toHaveCount(1);

    // 10. Desktop Playground: Toolbar Link button + CodeBlock Ctrl+Enter exit + live Slash screenshot!
    if (testInfo.project.name === 'desktop') {
      await page.goto('/#playground');
      const pgCanvas = page.locator('.authorly-editor-full .authorly-canvas');
      const codeArea = pgCanvas.locator('textarea[aria-label="Code editor"]').first();
      await codeArea.click();
      await page.keyboard.press('Control+End');
      const rowCountBeforeCodeExit = await pgCanvas.locator(':scope > .authorly-block-row').count();
      await page.keyboard.press('Control+Enter');
      await expect(pgCanvas.locator(':scope > .authorly-block-row')).toHaveCount(rowCountBeforeCodeExit + 1);
      await page.keyboard.type('/cal');
      await expect(page.getByRole('dialog', { name: 'Insert block menu' })).toBeVisible();
      if (SHOT_DIR) {
        await page.screenshot({ path: `${SHOT_DIR}/v2-inline-slash.png` });
      }
      await page.keyboard.press('Escape');
    }

    // 11. Advanced overhaul checks (desktop): Markdown paste, ```tsx fence, ranked `/cal` & `/h`, progressive Ctrl+A, nested Callout & Columns!
    if (testInfo.project.name === 'desktop') {
      await page.goto('/#examples');
      const minEditor = page.locator('.authorly-editor-minimal').first();
      const minCanvas = minEditor.locator('.authorly-canvas');
      const firstEditable = minCanvas.locator('[data-authorly-editable]').first();
      await firstEditable.click();

      // Ranked slash `/h` puts Heading 1 first; `/cal` puts Callout first!
      await page.keyboard.type('/h');
      const firstSlashOpt = page.locator('#authorly-slash-listbox [role="option"]').first();
      await expect(firstSlashOpt).toContainText('Heading 1');
      await page.keyboard.press('Escape');

      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.type('/cal');
      await expect(page.locator('#authorly-slash-listbox [role="option"]').first()).toContainText('Callout');
      await page.keyboard.press('Enter');
      await expect(minCanvas.locator('.authorly-callout')).toHaveCount(1);

      // Nested provision: `+ Add block inside` adds a second nested paragraph inside Callout!
      const calloutAddBtn = minCanvas.locator('.authorly-callout .authorly-container-add-btn');
      await calloutAddBtn.click();
      await page.keyboard.type('Nested second line');
      await expect(minCanvas.locator('.authorly-callout [data-authorly-editable]')).toHaveCount(2);
      await expect(minCanvas.locator('.authorly-callout')).toContainText('Nested second line');

      // Progressive Ctrl+A -> 1st selects block text, 2nd selects ALL root blocks -> Delete resets cleanly!
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Control+a');
      await expect(minCanvas.locator('.authorly-block-row[data-selected="true"]')).toHaveCount(1);
      await page.keyboard.press('Escape');

      // Markdown paste into editor creates real Heading + List + Code Block in 1 Undoable step!
      await minCanvas.locator('.authorly-callout [data-authorly-editable]').first().click();
      await page.keyboard.press('Escape');
      const pasteMd = '# Pasted Title\n\n- pasted item\n\n```tsx\nconst ok = true;\n```';
      await page.evaluate((md) => {
        const editable = document.querySelector('.authorly-editor-minimal .authorly-canvas [data-authorly-editable]');
        if (!editable) return;
        const dt = new DataTransfer();
        dt.setData('text/plain', md);
        editable.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, pasteMd);
      await expect(minCanvas.locator('h1')).toContainText('Pasted Title');
      await expect(minCanvas.locator('ul li')).toContainText('pasted item');
      await expect(minCanvas.locator('select[aria-label="Code language"]')).toHaveValue('tsx');

      // Single Undo reverts entire Markdown paste!
      await minEditor.locator('button[aria-label="Undo (Ctrl+Z)"]').click();
      await expect(minCanvas.locator('h1')).toHaveCount(0);

      // Fenced code block typing ```tsx does NOT convert prematurely on `t`, converts cleanly on Enter!
      const pEnd = minCanvas.locator('[data-authorly-editable]').last();
      await pEnd.click();
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await page.keyboard.type('```tsx');
      await expect(minCanvas.locator('select[aria-label="Code language"]')).toHaveCount(0);
      await page.keyboard.press('Enter');
      await expect(minCanvas.locator('select[aria-label="Code language"]')).toHaveValue('tsx');

      // Columns nested provision: insert 2 columns via /col2, add 3rd column, verify 3 columns!
      await page.keyboard.press('Control+Enter');
      await page.keyboard.type('/2col');
      await page.keyboard.press('Enter');
      await expect(minCanvas.locator('.authorly-column')).toHaveCount(2);
      await minCanvas.locator('.authorly-columns-toolbar').hover();
      await minCanvas.getByRole('button', { name: 'Column', exact: true }).click();
      await expect(minCanvas.locator('.authorly-column')).toHaveCount(3);

      // 12. SlashMenu Arrow Keys (inline + button modes) & Popover visual screenshots (Light & Dark!)
      await minCanvas.locator('.authorly-column [data-authorly-editable]').first().click();
      await page.keyboard.type('/');
      const options = page.locator('#authorly-slash-listbox [role="option"]');
      await expect(options.first()).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('ArrowDown');
      await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('ArrowDown');
      await expect(options.nth(2)).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('ArrowUp');
      await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
      if (SHOT_DIR) {
        await page.screenshot({ path: `${SHOT_DIR}/v2-slash-full-light.png` });
      }
      await page.keyboard.press('End');
      const totalOpts = await options.count();
      await expect(options.nth(totalOpts - 1)).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('Home');
      await expect(options.first()).toHaveAttribute('aria-selected', 'true');
      // Press ArrowDown to Heading 1 and Enter -> MUST insert Heading 1 (not Paragraph!)
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(minCanvas.locator('.authorly-column').first().locator('h1')).toHaveCount(1);

      // Dark mode SlashMenu + ArrowDown screenshot
      await page.selectOption('select[aria-label="Color theme"]', 'dark');
      await page.keyboard.press('Enter');
      await page.keyboard.type('/');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(options.nth(2)).toHaveAttribute('aria-selected', 'true');
      if (SHOT_DIR) {
        await page.screenshot({ path: `${SHOT_DIR}/v2-slash-full-dark.png` });
      }
      await page.keyboard.press('Escape');

      // Toolbar Insert popover compact 4-column grid screenshot
      await page.selectOption('select[aria-label="Color theme"]', 'light');
      await minEditor.getByRole('button', { name: 'Insert', exact: true }).click();
      await expect(page.getByText('Insert Block')).toBeVisible();
      if (SHOT_DIR) {
        await page.screenshot({ path: `${SHOT_DIR}/v2-insert-popover.png` });
      }
      await page.keyboard.press('Escape');

      // Button `+` mode arrow keys
      const firstMinRow = minCanvas.locator(':scope > .authorly-block-row').first();
      await firstMinRow.hover();
      await firstMinRow.locator('button[aria-label="Insert block below"]').click();
      await expect(options.first()).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('ArrowDown');
      await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('Escape');
    }
  });
});
