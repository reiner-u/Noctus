import { test, expect } from './support/fixtures';

// These reach the real limits, enforced by the triggers in
// supabase/migrations. Every other limit is covered by the SQL checks.

test('the 6th board is refused, and deleting one makes room', async ({ guest, page }) => {
    for (let i = 0; i < 5; i++) await guest.createBoard();
    await expect(guest.sidebar).toContainText('5 of 5 guest boards used');

    await guest.chooseNew('New board');
    await expect(guest.popup).toContainText("You've used all 5 guest boards");
    await expect(guest.popup.getByRole('button', { name: 'Create an account' })).toBeVisible();
    await guest.popup.getByRole('button', { name: "I'll remove some" }).click();
    await expect(guest.popup).toBeHidden();
    await expect(guest.boardLinks()).toHaveCount(5);

    // The template counts as a board too.
    await guest.chooseNew('Master Schedule template');
    await expect(guest.popup).toContainText("You've used all 5 guest boards");
    await guest.popup.getByRole('button', { name: "I'll remove some" }).click();
    await expect(guest.popup).toBeHidden();

    await guest.boardLinks().first().hover();
    await guest.sidebar.getByRole('button', { name: 'Board options' }).first().click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(guest.boardLinks()).toHaveCount(4);
    await guest.createBoard();
});

test('the 11th row is refused, and deleting one makes room', async ({ guest }) => {
    await guest.createBoard();
    // Nine rows straight into the database, clicking through all of them takes
    // too long on GitHub.
    await guest.sql(
        `insert into entries (board_id, sort_order) select b.id, n from boards b, generate_series(1, 9) n where b.owner_id = $1`,
        [await guest.userId()]);
    await guest.openBoard();
    await expect(guest.rows).toHaveCount(9);
    await guest.addRow('Row 10');
    await expect(guest.main).toContainText('10 of 10 guest rows used');

    await guest.addRowButton.click();
    await expect(guest.popup).toContainText('This board has all 10 guest rows');
    await expect(guest.entryPanel).toBeHidden();
    await guest.popup.getByRole('button', { name: "I'll remove some" }).click();
    await expect(guest.popup).toBeHidden();
    await expect(guest.rows).toHaveCount(10);

    await guest.rows.first().hover();
    await guest.rows.first().getByRole('button', { name: 'Delete row' }).click();
    await expect(guest.rows).toHaveCount(9);
    await guest.addRow('Row 11');
    await expect(guest.rows).toHaveCount(10);
});

test('text over 1,000 characters is refused and stays in the panel', async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
    await guest.openNewEntry();
    await guest.panelField('Name').fill('x'.repeat(1001));
    await guest.panelButton('Save').click();
    await expect(guest.popup).toContainText("That's too long for a guest account");
    await guest.popup.getByRole('button', { name: "I'll shorten it" }).click();
    await expect(guest.entryPanel).toContainText("This entry didn't save");
    await expect(guest.panelField('Name')).toHaveValue('x'.repeat(1001));

    await guest.panelField('Name').fill('Short');
    await guest.panelButton('Save').click();
    await expect(guest.entryPanel).toBeHidden();
    expect(await guest.savedNames()).toEqual(['Short']);
});

test('the 61st change in a minute is refused', async ({ guest }) => {
    await guest.createBoard();
    await guest.sql('update private.guest_activity set changes = 60, window_start = now() where user_id = $1', [await guest.userId()]);
    await guest.chooseNew('New board');
    await expect(guest.popup).toContainText("That's a lot of changes at once");
});

test('accounts have no guest limits', async ({ app }, testInfo) => {
    await app.signInWithGoogle(`no-limits-${testInfo.testId}-${testInfo.retry}@example.com`);
    for (let i = 0; i < 6; i++) await app.createBoard();
    await expect(app.sidebar).not.toContainText('guest boards used');
    await app.openBoard();
    await expect(app.main).not.toContainText('guest rows used');
});
