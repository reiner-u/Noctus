import { test, expect } from './support/fixtures';

test('every button without text says what it does on hover', async ({ guest }) => {
    await guest.addBoard('Fall', [['Name', 'text'], ['Course', 'select']], [['Essay', 'Biology'], [null, null]]);
    await guest.sql(`insert into folders (owner_id, name) values ($1, 'School')`, [await guest.userId()]);
    await guest.refresh();
    await guest.openBoard('Fall');
    const unlabeled = () => guest.page.locator('button').evaluateAll((buttons) =>
        (buttons as HTMLElement[]).filter((button) => !button.innerText.trim() && !button.title).map((button) => button.outerHTML));

    await expect(guest.main.getByTitle('Tick rows to delete them')).toBeVisible();
    expect(await unlabeled()).toEqual([]);
    await guest.selectRows(0);
    // The buttons for renaming a column and its options.
    await guest.main.locator('thead th').nth(1).getByText('Course').click();
    await expect(guest.main.getByTitle('Delete option')).toBeVisible();
    expect(await unlabeled()).toEqual([]);
    await guest.main.getByTitle('Cancel').click();
    await guest.openBlankRow(guest.rows.nth(1));
    expect(await unlabeled()).toEqual([]);
});
