import { test, expect } from './support/fixtures';

test.beforeEach(async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
});

test('Save keeps the row, also after a refresh', async ({ guest }) => {
    await guest.addRow('Essay');
    await expect(guest.cell(0)).toHaveValue('Essay');
    expect(await guest.savedNames()).toEqual(['Essay']);
    await guest.refresh();
    await expect(guest.cell(0)).toHaveValue('Essay');
});

test('Cancel leaves the row blank', async ({ guest }) => {
    await guest.openNewEntry();
    await expect(guest.entryPanel.getByRole('heading')).toHaveText('Edit Entry');
    await guest.panelField('Name').fill('Oops');
    await guest.panelButton('Cancel').click();
    await expect(guest.entryPanel).toBeHidden();
    await expect(guest.rows).toHaveCount(1);
    expect(await guest.savedNames()).toEqual([]);

    // What was typed is really gone, also when opening it again.
    await guest.openBlankRow(guest.rows.first());
    await expect(guest.panelField('Name')).toHaveValue('');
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
    await expect(guest.entryPanel).toContainText("This entry didn't save");

    await guest.setBehavior({});
    await guest.panelField('Name').fill('Second try');
    await guest.panelButton('Save').click();
    await expect(guest.entryPanel).toBeHidden();
    expect(await guest.savedNames()).toEqual(['Second try']);
});

test('a board without columns offers to add one in the panel', async ({ guest }) => {
    await guest.sql('delete from properties p using boards b where b.id = p.board_id and b.owner_id = $1', [await guest.userId()]);
    await guest.refresh();
    await guest.openNewEntry();
    await expect(guest.entryPanel).toContainText("doesn't have any columns yet");
    await guest.entryPanel.getByRole('button', { name: 'Add column' }).click();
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

test('adding columns in the panel keeps what was already typed', async ({ guest, page }) => {
    await guest.openNewEntry();
    await guest.panelField('Name').fill('Essay');
    await guest.entryPanel.getByRole('button', { name: 'Add a column' }).click();
    await guest.entryPanel.getByLabel('Column name').fill('Status');
    await guest.entryPanel.getByLabel('Column type').selectOption('select');
    await guest.entryPanel.getByLabel('Options, separated by commas').fill('To do, Done, , Done');
    await guest.entryPanel.getByRole('button', { name: 'Add column' }).click();
    // The form's own dropdown has to be gone before looking for the new one.
    await expect(guest.entryPanel.getByLabel('Column type')).toBeHidden();

    await guest.entryPanel.getByRole('combobox').click();
    await expect(page.getByRole('option')).toHaveText(['(none)', 'To do', 'Done']);
    await page.getByRole('option', { name: 'To do' }).click();
    await expect(guest.panelField('Name')).toHaveValue('Essay');
    await guest.panelButton('Save').click();
    await expect(guest.entryPanel).toBeHidden();
    await expect(guest.main.locator('thead th')).toHaveText(['Name', 'Category', 'Notes', 'Status']);
    await expect(guest.cell(0)).toHaveValue('Essay');
    await expect(guest.rows.first().getByRole('combobox')).toHaveText('To do');
});

test('a column whose options are refused is not left behind', async ({ guest }) => {
    await guest.openNewEntry();
    await guest.entryPanel.getByRole('button', { name: 'Add a column' }).click();
    await guest.entryPanel.getByLabel('Column name').fill('Status');
    await guest.entryPanel.getByLabel('Column type').selectOption('select');
    const labels = Array.from({ length: 21 }, (_, i) => `Option ${i}`).join(',');
    await guest.entryPanel.getByLabel('Options, separated by commas').fill(labels);
    await guest.entryPanel.getByRole('button', { name: 'Add column' }).click();
    await expect(guest.popup).toContainText('This column has all 20 guest options');
    await guest.popup.getByRole('button', { name: "I'll remove some" }).click();
    await expect(guest.entryPanel.getByLabel('Column name')).toHaveValue('Status');
    await guest.panelButton('Cancel').click();
    await expect(guest.main.locator('thead th')).toHaveText(['Name', 'Category', 'Notes']);
});

test('filling in every type of column', async ({ guest }) => {
    const id = await guest.userId();
    await guest.sql(
        `insert into properties (board_id, name, type, sort_order)
         select b.id, t.name, t.name::property_type, t.n from boards b,
         (values ('number', 3), ('date', 4), ('boolean', 5), ('grade', 6)) t(name, n) where b.owner_id = $1`, [id]);
    await guest.refresh();
    await guest.openNewEntry();
    await guest.panelField('number').fill('0');
    await guest.panelField('date').fill('2027-03-04');
    await guest.panelField('boolean').check();
    await guest.entryPanel.getByPlaceholder('Grade %').fill('90');
    await guest.entryPanel.getByPlaceholder('Weight % (optional)').fill('20');
    await guest.panelButton('Save').click();
    await expect(guest.entryPanel).toBeHidden();

    const row = guest.rows.first();
    const check = async () => {
        await expect(row.locator('input[type="number"]').first()).toHaveValue('0');
        await expect(row.locator('input[type="date"]')).toHaveValue('2027-03-04');
        await expect(row.locator('input[type="checkbox"]')).toBeChecked();
        await expect(row).toContainText('= 18.0 pts');
    };
    await check();
    await guest.refresh();
    await check();
});
