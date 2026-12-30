import { test, expect } from './support/fixtures';

test('a new board starts with three columns', async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
    await expect(guest.main.locator('thead th')).toHaveText(['Name', 'Category', 'Notes']);
});

test('renaming a board and adding a description', async ({ guest, page }) => {
    await guest.createBoard();
    await guest.openBoard();
    await guest.main.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Fall classes');
    await page.keyboard.press('Enter');
    await expect(guest.main.getByRole('heading', { level: 1 })).toHaveText('Fall classes');
    await guest.main.getByText('Add description...').click();
    await page.keyboard.type('My schedule');
    await page.keyboard.press('Enter');
    await expect(guest.main.getByText('My schedule')).toBeVisible();

    await guest.refresh();
    await expect(guest.boardLinks('Fall classes')).toHaveCount(1);
    await expect(guest.main.getByText('My schedule')).toBeVisible();
});

test('editing a cell in the table saves it', async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
    await guest.addRow('Before');
    await guest.cell(0).fill('After');
    await guest.cell(0).blur();
    await expect.poll(() => guest.savedNames()).toEqual(['After']);
    await guest.refresh();
    await expect(guest.cell(0)).toHaveValue('After');
});

test('adding a column, and changing its type erases what was in it', async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
    await guest.addRow('Lab report');
    await guest.main.getByRole('button', { name: 'Add property' }).click();
    const headers = guest.main.locator('thead th');
    await expect(headers).toHaveText(['Name', 'Category', 'Notes', 'New property']);

    await headers.first().getByText('Name').click();
    await headers.first().locator('select').selectOption('number');
    await headers.first().locator('input').press('Enter');
    await expect(headers.first().locator('select')).toBeHidden();
    expect(guest.dialogs).toEqual(['Change type to number? Every value in this column will be erased.']);
    await guest.refresh();
    await expect(guest.cell(0)).toHaveAttribute('type', 'number');
    await expect(guest.cell(0)).toHaveValue('');
});

test('filtering and sorting rows', async ({ guest, page }) => {
    await guest.createBoard();
    await guest.openBoard();
    for (const name of ['Banana', 'Cherry', 'Apple']) await guest.addRow(name);
    const names = async () => Promise.all((await guest.rows.all()).map((_, i) => guest.cell(i).inputValue()));

    await guest.main.getByRole('combobox').first().selectOption({ label: 'Name (ascending)' });
    await expect.poll(names).toEqual(['Apple', 'Banana', 'Cherry']);
    await guest.main.getByRole('button', { name: 'Toggle filters' }).click();
    await page.getByPlaceholder('Filter...').first().fill('an');
    await expect.poll(names).toEqual(['Banana']);

    // A new row shows up at the bottom, whatever the filter and sorting.
    await guest.addBlankRow();
    await expect.poll(names).toEqual(['Banana', '']);
});

test('the Master Schedule template: options, due dates and Done', async ({ guest, page }) => {
    await guest.chooseNew('Master Schedule template');
    await guest.openBoard('Master Schedule');
    await expect(guest.main.locator('thead th')).toHaveText(['Name', 'Progress', 'Course', 'Assignment Type', 'Due Date']);
    await guest.addRow('Midterm');

    const today = await page.evaluate(() => {
        const now = new Date();
        return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    });
    const date = guest.rows.first().locator('input[type="date"]');
    for (const [days, text] of [[2, 'in 2 days'], [0, 'Due today'], [-1, 'Overdue by 1 day']] as const) {
        await date.fill(new Date(today + days * 86_400_000).toISOString().slice(0, 10));
        await date.blur();
        await expect(guest.rows.first()).toContainText(text);
    }

    await guest.rows.first().getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Completed' }).click();
    await expect(guest.rows.first()).toContainText('Done');
});

test('grades add up per course', async ({ guest, page }) => {
    await guest.createBoard();
    const [board] = await guest.sql('select id from boards where owner_id = $1', [await guest.userId()]);
    await guest.sql(
        `with course as (insert into properties (board_id, name, type, sort_order) values ($1, 'Course', 'select', 1) returning id),
              grade as (insert into properties (board_id, name, type, sort_order) values ($1, 'Grade', 'grade', 2) returning id)
         insert into property_options (property_id, label) select id, 'Biology' from course`, [board.id]);
    await guest.openBoard();
    await guest.addRow('Midterm');
    await guest.addRow('Final');

    for (const [index, grade, weight] of [[0, '90', '20'], [1, '80', '30']] as const) {
        const row = guest.rows.nth(index);
        await row.getByRole('combobox').click();
        await page.getByRole('option', { name: 'Biology' }).click();
        await row.getByPlaceholder('Grade %').fill(grade);
        await row.getByPlaceholder('Weight % (optional)').fill(weight);
        await row.getByPlaceholder('Weight % (optional)').blur();
        await expect(row).toContainText(`= ${(Number(grade) * Number(weight) / 100).toFixed(1)} pts`);
    }
    // (90 x 20 + 80 x 30) / 50
    await expect(guest.main.getByRole('row', { name: /Biology.*84\.0%.*42\.0 pts.*50% of 50% entered/ })).toBeVisible();
});

test('folders hold boards, and deleting one keeps them', async ({ guest, page }) => {
    await guest.createBoard();
    await guest.chooseNew('New folder');
    const folder = guest.sidebar.getByText('New folder');
    await expect(folder).toBeVisible();

    await guest.boardLinks().hover();
    await guest.sidebar.getByRole('button', { name: 'Board options' }).click();
    await page.getByRole('menuitem', { name: 'Add to folder' }).press('ArrowRight');
    await page.getByRole('menuitem', { name: 'New folder', exact: true }).click();
    const id = await guest.userId();
    const inFolder = () => guest.sql('select title from boards where owner_id = $1 and folder_id is not null', [id]);
    await expect.poll(inFolder).toHaveLength(1);

    await folder.hover();
    await guest.sidebar.getByRole('button', { name: 'Folder options' }).click();
    await page.getByRole('menuitem', { name: 'Delete folder' }).click();
    await expect(folder).toBeHidden();
    await expect(guest.boardLinks()).toHaveCount(1);
});

test('a board can go into a folder made from its own menu', async ({ guest, page }) => {
    await guest.createBoard();
    const createFolderFromMenu = async () => {
        await guest.boardLinks().hover();
        await guest.sidebar.getByRole('button', { name: 'Board options' }).click();
        await page.getByRole('menuitem', { name: 'Add to folder' }).press('ArrowRight');
        await page.getByRole('menuitem', { name: 'Create new folder' }).click();
    };
    const folders = async () => guest.sql(
        `select f.name, count(b.id)::int as boards from folders f left join boards b on b.folder_id = f.id
         where f.owner_id = $1 group by f.id`, [await guest.userId()]);

    // When the board can't be moved, no empty folder stays behind.
    await guest.setBehavior({ failing: 'boards' });
    await createFolderFromMenu();
    await expect.poll(() => guest.dialogs).toEqual(["Couldn't create the folder. Please try again."]);
    expect(await folders()).toEqual([]);

    await guest.setBehavior({});
    await createFolderFromMenu();
    await expect(guest.sidebar.getByText('New folder')).toBeVisible();
    await expect(guest.boardLinks()).toHaveCount(1);
    expect(await folders()).toEqual([{ name: 'New folder', boards: 1 }]);
});

test('tabs survive a refresh, and deleting the open board goes home', async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
    const tab = guest.main.locator('span').getByText('Untitled board');
    await expect(tab).toBeVisible();
    await guest.refresh();
    await expect(tab).toBeVisible();

    await guest.main.getByRole('button', { name: 'Delete board' }).click();
    await guest.waitForPath('/');
    await expect(guest.boardLinks()).toHaveCount(0);
    await expect(tab).toBeHidden();
});
