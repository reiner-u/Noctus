import { test, expect } from './support/fixtures';

test.beforeEach(async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
});

test('Save keeps the row, also after a refresh', async ({ guest, page }) => {
    await guest.addRow('Essay');
    await expect(guest.cell(0)).toHaveValue('Essay');
    expect(await guest.savedNames()).toEqual(['Essay']);
    await page.reload();
    await expect(guest.cell(0)).toHaveValue('Essay');
});

test('Cancel removes the row again, even on a slow connection', async ({ guest }) => {
    await guest.openNewEntry();
    await guest.setBehavior({ delay: 300 });
    await guest.panelField('Name').fill('Oops');
    await guest.panelButton('Cancel').click();
    await expect(guest.entryPanel).toBeHidden({ timeout: 20_000 });
    await expect(guest.rows).toHaveCount(0);
    expect(await guest.sql('select e.id from entries e join boards b on b.id = e.board_id where b.owner_id = $1', [await guest.userId()])).toEqual([]);
});

test('Escape, the X and clicking away all save', async ({ guest, page }) => {
    await guest.openNewEntry();
    await guest.panelField('Name').fill('Escape');
    await page.keyboard.press('Escape');
    await expect(guest.entryPanel).toBeHidden();

    await guest.openNewEntry();
    await guest.panelField('Name').fill('The X');
    await guest.panelButton('Close').click();
    await expect(guest.entryPanel).toBeHidden();

    await guest.openNewEntry();
    await guest.panelField('Name').fill('Clicked away');
    await page.mouse.click(300, 700);
    await expect(guest.entryPanel).toBeHidden();

    expect(await guest.savedNames()).toEqual(['Escape', 'The X', 'Clicked away']);
});

test('a failed save keeps the panel open, and trying again works', async ({ guest }) => {
    await guest.openNewEntry();
    await guest.setBehavior({ failing: 'cell_values' });
    await guest.panelField('Name').fill('First try');
    await guest.panelButton('Save').click();
    await expect(guest.entryPanel).toContainText("Some of this entry didn't save");

    await guest.setBehavior({});
    await guest.panelField('Name').fill('Second try');
    await guest.panelButton('Save').click();
    await expect(guest.entryPanel).toBeHidden();
    expect(await guest.savedNames()).toEqual(['Second try']);
});

test('a board without columns offers to add one in the panel', async ({ guest, page }) => {
    await guest.sql('delete from properties p using boards b where b.id = p.board_id and b.owner_id = $1', [await guest.userId()]);
    await page.reload();
    await guest.ready();
    await guest.openNewEntry();
    await expect(guest.entryPanel).toContainText("doesn't have any columns yet");
    await guest.entryPanel.getByRole('button', { name: 'Add a Name column' }).click();
    await guest.panelField('Name').fill('Now it works');
    await guest.panelButton('Save').click();
    await expect(guest.entryPanel).toBeHidden();
    expect(await guest.savedNames()).toEqual(['Now it works']);
});

test('the buttons stay on screen in a short window', async ({ guest, page }) => {
    await page.setViewportSize({ width: 1300, height: 340 });
    await guest.openNewEntry();
    await expect(guest.panelButton('Save')).toBeInViewport({ ratio: 1 });
});
