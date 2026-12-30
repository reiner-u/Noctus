import { test, expect } from './support/fixtures';

test.beforeEach(async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
});

test('rows can be added quickly, without the panel opening', async ({ guest }) => {
    await guest.setBehavior({ delay: 100 });
    for (let i = 0; i < 3; i++) await guest.addRowButton.click();
    for (let i = 0; i < 3; i++) await guest.addRowBelowButton.click();
    await expect(guest.rows).toHaveCount(6, { timeout: 20_000 });
    await expect(guest.entryPanel).toBeHidden();
    await expect(guest.main.locator('tbody tr[aria-hidden]')).toHaveCount(0);
    await guest.setBehavior({});
    await guest.refresh();
    await expect(guest.rows).toHaveCount(6);
});

test('the button below the table shows on hover, and is as wide as the table', async ({ guest, page }) => {
    const strip = guest.addRowBelowButton.locator('span');
    await expect(strip).toHaveCSS('opacity', '0');
    await guest.addRowBelowButton.hover();
    await expect(strip).toHaveCSS('opacity', '1');
    const table = await guest.main.locator('table').first().boundingBox();
    const button = await guest.addRowBelowButton.boundingBox();
    expect(Math.abs(button!.width - table!.width)).toBeLessThanOrEqual(2);
    await page.mouse.move(600, 700);
    await expect(strip).toHaveCSS('opacity', '0');
});

test('adding more rows than fit says so once', async ({ guest }) => {
    // All at once. On a slow computer the popup would open in between, and
    // the button can't be reached behind it.
    await guest.addRowBelowButton.evaluate((button: HTMLElement) => {
        for (let i = 0; i < 14; i++) button.click();
    });
    await expect(guest.popup).toContainText('This board has all 10 guest rows');
    await guest.popup.getByRole('button', { name: "I'll remove some" }).click();
    await expect(guest.popup).toBeHidden();
    await expect(guest.rows).toHaveCount(10);
    await expect(guest.main.locator('tbody tr[aria-hidden]')).toHaveCount(0);
});

test('a blank row opens the panel from any cell, and from the keyboard', async ({ guest, page }) => {
    await guest.addBlankRow();
    const box = await guest.cell(0).boundingBox();
    await page.mouse.click(box!.x + 5, box!.y + 5);
    await expect(guest.entryPanel).toBeVisible();
    await guest.panelButton('Cancel').click();
    await expect(guest.entryPanel).toBeHidden();
    await guest.rows.first().getByRole('button', { name: 'Edit entry' }).press('Enter');
    await expect(guest.entryPanel).toBeVisible();
});

test('a row with something in it is edited in the table', async ({ guest }) => {
    await guest.addRow('Essay');
    await guest.rows.first().locator('td').nth(1).click();
    await guest.rows.first().locator('input').nth(1).fill('English');
    await guest.rows.first().locator('input').nth(1).blur();
    await expect(guest.entryPanel).toBeHidden();
    await guest.refresh();
    await expect(guest.rows.first().locator('input').nth(1)).toHaveValue('English');
});

test('emptying a row only makes it blank after leaving it', async ({ guest, page }) => {
    await guest.addRow('Essay');
    await guest.cell(0).fill('');
    await guest.cell(0).press('Tab');
    await expect.poll(() => guest.savedNames()).toEqual(['']);
    await guest.doneSaving();
    // Still typing in the same row, nothing gets in the way.
    await expect(guest.rows.first().locator('input').nth(1)).toBeFocused();
    await guest.rows.first().locator('input').nth(1).press('Tab');
    await page.mouse.click(600, 700);

    await guest.openBlankRow(guest.rows.first());
    await guest.panelField('Name').fill('Report');
    await guest.panelButton('Save').click();
    await expect(guest.entryPanel).toBeHidden();
    await expect(guest.cell(0)).toHaveValue('Report');
});

test('deleting a blank row does not open it', async ({ guest }) => {
    await guest.addBlankRow();
    await guest.deleteRows(0);
    await expect(guest.rows).toHaveCount(0);
    await expect(guest.entryPanel).toBeHidden();
});

test('clicking through an empty number leaves it empty', async ({ guest }) => {
    await guest.sql(
        `insert into properties (board_id, name, type, sort_order) select id, 'Points', 'number', 3 from boards where owner_id = $1`,
        [await guest.userId()]);
    await guest.refresh();
    await guest.addRow('Essay');
    const points = guest.rows.first().locator('input[type="number"]');
    await points.focus();
    await points.blur();
    await guest.refresh();
    await expect(points).toHaveValue('');
});

test('a table wider than the window can be scrolled sideways', async ({ guest }) => {
    await guest.sql(
        `insert into properties (board_id, name, type, sort_order)
         select b.id, 'Extra ' || n, 'text', n from boards b, generate_series(3, 9) n where b.owner_id = $1`,
        [await guest.userId()]);
    await guest.refresh();
    const card = guest.main.locator('table').first().locator('..');
    await card.hover();
    await guest.page.mouse.wheel(3000, 0);
    await expect(guest.main.locator('thead th').last()).toBeInViewport({ ratio: 0.9 });
});

test('deleting a row that was edited leaves the others as they were', async ({ guest }) => {
    await guest.addRow('First');
    await guest.addRow('Second');
    await guest.cell(0).fill('First, edited');
    await guest.cell(0).blur();
    await expect.poll(() => guest.savedNames()).toEqual(['First, edited', 'Second']);
    await guest.deleteRows(0);
    await expect(guest.rows).toHaveCount(1);
    await expect(guest.cell(0)).toHaveValue('Second');
});
