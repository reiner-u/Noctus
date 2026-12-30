import { test, expect } from './support/fixtures';
import type { NoctusApp } from './support/app';

async function expectSampleBoard(app: NoctusApp) {
    await expect(app.main.getByRole('heading', { level: 1 })).toHaveText('Sample Board');
    await expect(app.main).toContainText('Here is an example board');
    await expect(app.boardLinks('Sample Board')).toHaveCount(1);
    await expect(app.main.locator('thead th')).toHaveText(['Name', 'Course', 'Progress', 'Due Date']);
    await expect(app.rows).toHaveCount(4);
    await expect(app.cell(0)).toHaveValue('Lab report 3');
    await expect(app.rows.nth(0)).toContainText('Biology');
    await expect(app.rows.nth(0)).toContainText('In Progress');
    for (const [index, days] of [[0, 2], [1, 5], [2, 9]]) {
        await expect(app.rows.nth(index)).toContainText(`in ${days} days`);
    }
    await expect(app.rows.nth(3)).toContainText('Done');
}

test('a new guest starts on it, and it can be edited', async ({ app }) => {
    await app.signInAsGuest();
    await expectSampleBoard(app);
    await expect(app.main).toContainText('4 of 10 guest rows used');
    await app.cell(0).fill('Lab report 4');
    await app.cell(0).blur();
    await app.addRow('My own');
    await app.refresh();
    await expect(app.cell(0)).toHaveValue('Lab report 4');
    await expect(app.cell(4)).toHaveValue('My own');
});

test('a new account starts on it, and deleting it is final', async ({ app }, testInfo) => {
    const email = `sample-${testInfo.testId}-${testInfo.retry}@example.com`;
    await app.signInWithGoogle(email);
    await expectSampleBoard(app);
    await app.main.getByRole('button', { name: 'Delete board' }).click();
    await app.waitForPath('/');

    // As if they come back another day.
    await app.sql("update auth.users set created_at = now() - interval '1 day' where email = $1", [email]);
    await app.signOutButton.click();
    await app.waitForPath('/login');
    await app.signInWithGoogle(email);
    await app.waitForPath('/');
    await expect(app.sidebar).toContainText(email);
    await expect(app.boardLinks('Sample Board')).toHaveCount(0);
});

test('a guest creating an account keeps it and does not get a second one', async ({ app }, testInfo) => {
    await app.signInAsGuest();
    await app.createAccountButton.click();
    await app.pickGoogleAccount(`linked-${testInfo.testId}-${testInfo.retry}@example.com`);
    await app.waitForPath('/?account=created');
    await expect(app.boardLinks('Sample Board')).toHaveCount(1);
});

test('signing in still works when it cannot be made', async ({ app, page }) => {
    await page.route('**/auth/sample-board', (route) => route.abort());
    await app.goto('/login');
    await app.guestButton.click();
    await app.waitForPath('/');
    await expect(app.sidebar).toContainText('0 of 5 guest boards used');
});

// It's a different day than in UTC in at least one of these, at any time.
for (const timezoneId of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
    test.describe(`in ${timezoneId}`, () => {
        // Vercel adds the header on the real site.
        test.use({ timezoneId, extraHTTPHeaders: { 'x-vercel-ip-timezone': timezoneId } });

        test('the due dates count from the day it is there', async ({ app }, testInfo) => {
            await app.signInAsGuest();
            await expectSampleBoard(app);
            await app.page.context().clearCookies();
            await app.signInWithGoogle(`day-${testInfo.testId}-${testInfo.retry}@example.com`);
            await expectSampleBoard(app);
        });
    });
}
