import { test, expect } from './support/fixtures';
import type { NoctusApp } from './support/app';

const COURSES: Parameters<NoctusApp['addBoard']> = [
    'Fall',
    [['Name', 'text'], ['Points', 'number'], ['Due', 'date'], ['Done', 'boolean'], ['Course', 'select'], ['Grade', 'grade']],
    [
        ['Essay "one"', '0', '2027-03-04', 'true', 'Biology', '90'],
        ['Quiz <2>', '1.5', null, null, 'History', null],
        ['Lab', null, null, null, null, null],
    ],
];
const FALL_COLUMNS = ['Name: text', 'Points: number', 'Due: date', 'Done: boolean', 'Course: select', 'Grade: grade'];
const FALL_ROWS = [
    ['Essay "one"', '0', '2027-03-04', 'true', 'Biology purple', '90'],
    ['Quiz <2>', '1.5', '', '', 'History purple', ''],
    ['Lab', '', '', '', '', ''],
];

async function openFall(guest: NoctusApp) {
    await guest.addBoard(...COURSES);
    await guest.refresh();
    await guest.openBoard('Fall');
}

test('copied rows are text and a table for other apps', async ({ guest }) => {
    await openFall(guest);
    // Out of order, they still go in the order on screen.
    await guest.selectRows(1, 0);
    await expect(guest.selectionBar).toContainText('2 selected');
    const copied = await guest.copy();
    expect(copied.text).toBe([
        'Name\tPoints\tDue\tDone\tCourse\tGrade',
        '"Essay ""one"""\t0\t2027-03-04\tYes\tBiology\t90%',
        'Quiz <2>\t1.5\t\t\tHistory\t',
    ].join('\n'));
    expect(copied.html).toMatch(/<th style="color:#000000;border:1px[^>]*>Course<\/th>/);
    expect(copied.html).toMatch(/<td style="color:#000000;border:1px[^>]*>Quiz &lt;2&gt;<\/td>/);
    await expect(guest.notice).toContainText('Copied 2 rows');
    await expect(guest.selectionBar).toBeHidden();
});

test('pasting on a board with the same columns keeps every type', async ({ guest }) => {
    // The other way around, and with one of the two options.
    await guest.addBoard('Winter', [['grade', 'grade'], ['Course', 'select'], ['Done', 'boolean'], ['Due', 'date'], ['Points', 'number'], ['Name', 'text']],
        [[null, 'biology', null, null, null, 'Already here']]);
    await openFall(guest);
    await guest.main.getByRole('checkbox', { name: 'Select all rows' }).click();
    const copied = await guest.copy();
    await guest.openBoard('Winter');
    await guest.paste(copied);
    await expect(guest.notice).toContainText('Pasted 3 rows');
    await expect(guest.rows).toHaveCount(4);
    await expect(guest.popup).toBeHidden();
    expect((await guest.savedBoard('Winter')).rows).toEqual([
        ['', 'biology purple', '', '', '', 'Already here'],
        ['90', 'biology purple', 'true', '2027-03-04', '0', 'Essay "one"'],
        ['', 'History purple', '', '', '1.5', 'Quiz <2>'],
        ['', '', '', '', '', 'Lab'],
    ]);
    expect((await guest.savedBoard('Fall')).rows).toEqual(FALL_ROWS);
});

test('columns that are missing can be added or left out', async ({ guest }) => {
    await guest.addBoard('Winter', [['Name', 'text']]);
    await openFall(guest);
    await guest.selectRows(0);
    const copied = await guest.copy();
    await guest.openBoard('Winter');

    await guest.paste(copied);
    await expect(guest.popup).toContainText('5 columns without a match here: Points, Due, Done, Course, Grade');
    await guest.popup.getByRole('button', { name: 'Cancel' }).click();
    await expect(guest.popup).toBeHidden();
    await guest.paste(copied);
    await guest.popup.getByLabel('Leave them out').check();
    await guest.popup.getByRole('button', { name: 'Paste' }).click();
    await expect(guest.notice).toContainText('Pasted 1 row.');
    expect(await guest.savedBoard('Winter')).toEqual({ columns: ['Name: text'], rows: [['Essay "one"']] });

    await guest.paste(copied);
    await guest.popup.getByRole('button', { name: 'Paste' }).click();
    await expect(guest.rows).toHaveCount(2);
    expect(await guest.savedBoard('Winter')).toEqual({
        columns: FALL_COLUMNS,
        rows: [['Essay "one"', '', '', '', '', ''], FALL_ROWS[0]],
    });
});

test('cut rows stay until they are pasted, and move only once', async ({ guest }) => {
    await guest.addBoard('Winter', COURSES[1]);
    await openFall(guest);
    await guest.selectRows(0, 2);
    const cut = await guest.copy('cut');
    await expect(guest.rows.first()).toHaveCSS('opacity', '0.5');
    expect((await guest.savedBoard('Fall')).rows).toHaveLength(3);

    await guest.openBoard('Winter');
    // When it fails, nothing is lost and nothing is left behind.
    await guest.setBehavior({ failing: 'cell_values' });
    await guest.paste(cut);
    await expect.poll(() => guest.dialogs).toEqual(["Couldn't paste the rows. Please try again."]);
    await guest.setBehavior({});
    expect((await guest.savedBoard('Fall')).rows).toHaveLength(3);
    expect((await guest.savedBoard('Winter')).rows).toHaveLength(0);

    await guest.paste(cut);
    await expect(guest.rows).toHaveCount(2);
    await expect(guest.notice).toContainText('Pasted 2 rows');
    expect((await guest.savedBoard('Fall')).rows).toEqual([FALL_ROWS[1]]);
    expect((await guest.savedBoard('Winter')).rows).toEqual([FALL_ROWS[0], FALL_ROWS[2]]);

    await guest.paste(cut);
    await expect(guest.rows).toHaveCount(4);
    expect((await guest.savedBoard('Fall')).rows).toHaveLength(1);
});

test('cutting and pasting on the same board moves rows to the end', async ({ guest }) => {
    await openFall(guest);
    await guest.selectRows(0);
    await guest.paste(await guest.copy('cut'));
    await expect(guest.notice).toContainText('Moved 1 row to the end');
    await expect(guest.cell(2)).toHaveValue('Essay "one"');
    expect((await guest.savedBoard('Fall')).rows).toEqual([FALL_ROWS[1], FALL_ROWS[2], FALL_ROWS[0]]);
});

test('a cut row that is changed afterwards is not removed', async ({ guest }) => {
    await guest.addBoard('Winter', COURSES[1]);
    await openFall(guest);
    await guest.selectRows(2);
    const cut = await guest.copy('cut');
    await guest.cell(2).fill('Lab, changed');
    await guest.cell(2).blur();
    await expect(guest.rows.nth(2)).toHaveCSS('opacity', '1');
    await expect.poll(async () => (await guest.savedBoard('Fall')).rows[2]).toContain('Lab, changed');
    await guest.openBoard('Winter');
    await guest.paste(cut);
    await expect(guest.rows).toHaveCount(1);
    expect((await guest.savedBoard('Fall')).rows).toHaveLength(3);
});

test('selecting with shift, and never a row a filter hides', async ({ guest, page }) => {
    await openFall(guest);
    await guest.selectRows(0);
    await guest.rows.nth(2).getByRole('checkbox', { name: 'Select row' }).click({ modifiers: ['Shift'] });
    await expect(guest.selectionBar).toContainText('3 selected');
    await guest.main.getByRole('button', { name: 'Toggle filters' }).click();
    await page.getByPlaceholder('Filter...').first().fill('Quiz');
    await expect(guest.selectionBar).toContainText('1 selected');
    await guest.selectionBar.getByRole('button', { name: 'Clear selection' }).click();
    await expect(guest.selectionBar).toBeHidden();
});

test('selecting a blank row does not open it', async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
    await guest.addBlankRow();
    await guest.selectRows(0);
    await expect(guest.selectionBar).toBeVisible();
    await expect(guest.entryPanel).toBeHidden();
});

test('a table from Sheets or Excel, matched by its first row', async ({ guest }) => {
    await guest.addBoard('Fall', COURSES[1]);
    await guest.refresh();
    await guest.openBoard('Fall');
    await guest.paste({
        text: 'DUE\tName\tPoints\tCourse\tDone\r\n1/31/2027\tEssay\t1,200\tArt\tTRUE\r\n2/3/2027\t\t\tart\tFALSE\r\n',
    });
    await expect(guest.notice).toContainText('Pasted 2 rows');
    expect((await guest.savedBoard('Fall')).rows).toEqual([
        ['Essay', '1200', '2027-01-31', 'true', 'Art blue', ''],
        ['', '', '2027-02-03', '', 'Art blue', ''],
    ]);
});

test('a table without known names asks what its first row is', async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
    // From Word, Docs or Notion. The empty first cell and the merged one keep
    // their place.
    const html = `<p>Intro</p><table><tr><td><b>Task</b></td><td>When</td><td>Score</td></tr>
        <tr><td></td><td>March 4, 2027</td><td>12</td></tr><tr><td colspan="2">Lab
        report</td><td>8.5</td></tr></table>`;
    await guest.paste({ text: 'Task When Score', html });
    await expect(guest.popup).toContainText('Paste 3 rows?');
    await expect(guest.popup).toContainText('Goes in Name, Category, Notes');
    await guest.popup.getByLabel('The first row has the column names').check();
    await expect(guest.popup).toContainText('Paste 2 rows?');
    await expect(guest.popup).toContainText('3 columns without a match here: Task, When, Score');
    await guest.popup.getByRole('button', { name: 'Paste' }).click();
    await expect(guest.rows).toHaveCount(2);
    const saved = await guest.savedBoard('Untitled board');
    expect(saved.columns.slice(3)).toEqual(['Task: text', 'When: date', 'Score: number']);
    expect(saved.rows).toEqual([['', '', '', '', '2027-03-04', '12'], ['', '', '', 'Lab report', '', '8.5']]);
});

test("a table in Notion's plain text, and values that don't fit", async ({ guest }) => {
    await guest.addBoard('Fall', [['Name', 'text'], ['Points', 'number']]);
    await guest.refresh();
    await guest.openBoard('Fall');
    await guest.paste({ text: '| Name | Points |\n| --- | --- |\n| A \\| B | ten |\n| C | 5 |' });
    await expect(guest.popup).toContainText("1 value doesn't fit the type of its column");
    await guest.popup.getByRole('button', { name: 'Paste' }).click();
    await expect(guest.rows).toHaveCount(2);
    expect((await guest.savedBoard('Fall')).rows).toEqual([['A | B', ''], ['C', '5']]);
});

test('single cells: copying the whole value, and pasting dates and options', async ({ guest }) => {
    await openFall(guest);
    await guest.cell(1).focus();
    expect((await guest.copy()).text).toBe('Quiz <2>');
    // Part of the text is up to the browser.
    await guest.cell(1).selectText();
    expect((await guest.copy()).text).toBe('');

    const course = guest.rows.nth(2).getByRole('combobox');
    await course.focus();
    await guest.paste({ text: 'history' });
    await expect(course).toHaveText('History');
    expect((await guest.copy()).text).toBe('History');
    await guest.paste({ text: 'Latin' });
    await expect(guest.notice).toContainText(`"Latin" isn't one of this column's options`);

    const due = guest.rows.nth(2).locator('input[type="date"]');
    await due.focus();
    await guest.paste({ text: '30 Dec 2026' });
    await expect(due).toHaveValue('2026-12-30');
    await due.blur();
    await expect.poll(async () => (await guest.savedBoard('Fall')).rows[2]).toEqual(['Lab', '', '2026-12-30', '', 'History purple', '']);
});

test('pasting text in a field is left to the browser', async ({ guest, page }) => {
    await guest.createBoard();
    await guest.openBoard();
    await guest.addRow('Essay');
    await guest.cell(0).focus();
    await guest.paste({ text: 'one\ntwo' });
    await guest.main.getByRole('button', { name: 'Toggle filters' }).click();
    await page.getByPlaceholder('Filter...').first().focus();
    await guest.paste({ text: 'Name\tNotes\na\tb' });
    await guest.openNewEntry();
    await guest.panelField('Name').focus();
    await guest.paste({ text: 'Name\tNotes\na\tb' });
    await expect(guest.popup).toBeHidden();
    await expect(guest.rows).toHaveCount(2);
});

test('a paste that goes over a guest limit adds nothing', async ({ guest }) => {
    await openFall(guest);
    const lines = (count: number) => ['Name', ...Array.from({ length: count }, (_, i) => `Row ${i}`)].join('\n');
    await guest.paste({ text: lines(8) });
    await expect(guest.popup).toContainText("That doesn't fit on this board");
    await guest.popup.getByRole('button', { name: 'OK' }).click();
    await expect(guest.popup).toBeHidden();
    await expect(guest.main.locator('tbody tr[aria-hidden]')).toHaveCount(0);
    await expect(guest.rows).toHaveCount(3);
    await guest.paste({ text: lines(7) });
    await expect(guest.rows).toHaveCount(10);
});

test('more than 1,000 cells all show up, and all get duplicated', async ({ app }, testInfo) => {
    await app.signInWithGoogle(`big-${testInfo.testId}-${testInfo.retry}@example.com`);
    const id = await app.addBoard('Big', [['A', 'text'], ['B', 'text'], ['C', 'text'], ['D', 'text']]);
    await app.goto(`/board/${id}`);
    const rows = Array.from({ length: 300 }, (_, i) => `a${i}\tb${i}\tc${i}\td${i}`);
    await app.paste({ text: ['A\tB\tC\tD', ...rows].join('\n') });
    await expect(app.notice).toContainText('Pasted 300 rows', { timeout: 30_000 });
    await expect(app.rows).toHaveCount(300);
    await expect(app.rows.last().locator('input').last()).toHaveValue('d299');

    await app.main.getByRole('button', { name: 'Duplicate board' }).click();
    await app.page.getByRole('menuitem', { name: 'Duplicate with rows' }).click();
    await expect(app.main.getByRole('heading', { level: 1 })).toHaveText('Big (copy)', { timeout: 30_000 });
    const [{ count }] = await app.sql(
        `select count(*)::int from cell_values c join entries e on e.id = c.entry_id join boards b on b.id = e.board_id
         where b.title = 'Big (copy)' and b.owner_id = $1`, [await app.userId()]);
    expect(count).toBe(1200);
});

test.describe('duplicating a board', () => {
    test('with its rows, in the same folder', async ({ guest, page }) => {
        await openFall(guest);
        const user = await guest.userId();
        await guest.sql(`with f as (insert into folders (owner_id, name) values ($1, 'School') returning id)
            update boards set folder_id = f.id, description = 'My courses' from f where owner_id = $1`, [user]);
        await guest.refresh();
        await guest.boardLinks('Fall').hover();
        await guest.sidebar.getByRole('button', { name: 'Board options' }).click();
        await page.getByRole('menuitem', { name: 'Duplicate with rows' }).click();
        await expect(guest.main.getByRole('heading', { level: 1 })).toHaveText('Fall (copy)');
        await expect(guest.main).toContainText('My courses');
        await expect(guest.rows).toHaveCount(3);
        expect(await guest.savedBoard('Fall (copy)')).toEqual({ columns: FALL_COLUMNS, rows: FALL_ROWS });
        const boards = await guest.sql('select title from boards where owner_id = $1 and folder_id is not null', [user]);
        expect(boards).toHaveLength(2);

        // They're really separate.
        await guest.cell(0).fill('Changed');
        await guest.cell(0).blur();
        await expect.poll(async () => (await guest.savedBoard('Fall (copy)')).rows[0]).toContain('Changed');
        expect((await guest.savedBoard('Fall')).rows).toEqual(FALL_ROWS);
    });

    test('with only its columns and their options', async ({ guest, page }) => {
        await openFall(guest);
        await guest.main.getByRole('button', { name: 'Duplicate board' }).click();
        await page.getByRole('menuitem', { name: 'Duplicate columns only' }).click();
        await expect(guest.main.getByRole('heading', { level: 1 })).toHaveText('Fall (copy)');
        expect(await guest.savedBoard('Fall (copy)')).toEqual({ columns: FALL_COLUMNS, rows: [] });
        await guest.openNewEntry();
        await guest.entryPanel.getByRole('combobox').click();
        await expect(page.getByRole('option')).toHaveText(['(none)', 'Biology', 'History']);
    });

    test('leaves nothing behind when it fails or there is no room', async ({ guest, page }) => {
        await openFall(guest);
        const duplicate = async () => {
            await guest.main.getByRole('button', { name: 'Duplicate board' }).click();
            await page.getByRole('menuitem', { name: 'Duplicate with rows' }).click();
        };
        await guest.setBehavior({ failing: 'cell_values' });
        await duplicate();
        await expect.poll(() => guest.dialogs).toEqual(["Couldn't duplicate the board. Please try again."]);
        await guest.setBehavior({});
        await expect(guest.boardLinks('Fall')).toHaveCount(1);

        for (let i = 0; i < 4; i++) await guest.addBoard(`Board ${i}`, []);
        await duplicate();
        await expect(guest.popup).toContainText("You've used all 5 guest boards");
    });
});

test('the real clipboard, with the keyboard and with the buttons', async ({ guest, page, browserName, context }) => {
    test.skip(browserName !== 'chromium', "Only Chrome's is separate from the computer's own clipboard here.");
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openFall(guest);
    await guest.selectRows(2);
    await page.keyboard.press('ControlOrMeta+C');
    await expect(guest.notice).toContainText('Copied 1 row');
    await page.keyboard.press('ControlOrMeta+V');
    await expect(guest.rows).toHaveCount(4);

    await guest.selectRows(1);
    await guest.selectionBar.getByRole('button', { name: 'Copy' }).click();
    await expect(guest.notice).toContainText('Copied 1 row');
    await guest.main.getByRole('button', { name: 'Paste rows' }).click();
    await expect(guest.rows).toHaveCount(5);
    expect((await guest.savedBoard('Fall')).rows.slice(3)).toEqual([FALL_ROWS[2], FALL_ROWS[1]]);

    await guest.selectRows(0);
    await guest.selectionBar.getByRole('button', { name: 'Cut' }).click();
    await expect(guest.rows.first()).toHaveCSS('opacity', '0.5');
    await guest.main.getByRole('button', { name: 'Paste rows' }).click();
    await expect(guest.notice).toContainText('Moved 1 row to the end');
});

test('ticked rows are deleted together', async ({ guest }) => {
    await openFall(guest);
    const button = guest.main.getByRole('button', { name: 'Delete selected rows' });
    await expect(button).toBeDisabled();
    await guest.selectRows(0, 2);
    // Pasting them after deleting them brings them back.
    const cut = await guest.copy('cut');
    await guest.deleteRows(0, 2);
    await expect(guest.rows).toHaveCount(1);
    expect(guest.dialogs).toEqual(['Delete these 2 rows? This deletes every value in them too.']);
    expect((await guest.savedBoard('Fall')).rows).toEqual([FALL_ROWS[1]]);
    await expect(button).toBeDisabled();
    await guest.paste(cut);
    await expect(guest.rows).toHaveCount(3);

    await guest.deleteRows(0);
    await expect(guest.rows).toHaveCount(2);
    expect((await guest.savedBoard('Fall')).rows).toEqual([FALL_ROWS[0], FALL_ROWS[2]]);
});

test('the buttons for ticked rows stay in view on a long board', async ({ app }, testInfo) => {
    await app.signInWithGoogle(`long-${testInfo.testId}-${testInfo.retry}@example.com`);
    await app.addBoard('Long', [['Name', 'text']], Array.from({ length: 25 }, (_, i) => [`Row ${i}`]));
    await app.refresh();
    await app.openBoard('Long');
    await app.selectRows(24);
    await app.selectionBar.getByRole('button', { name: 'Clear selection' }).click();
    await expect(app.selectionBar).toBeHidden();
    await expect(app.rows.nth(24)).toBeInViewport();
    // Only the board scrolls, never the page around it.
    expect(await app.page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0);
});
