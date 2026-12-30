import { test as base, expect } from './support/fixtures';

// An address no other test uses.
const test = base.extend<{ email: string }>({
    email: async ({}, provide, testInfo) => {
        await provide(`${testInfo.testId}-${testInfo.retry}@example.com`);
    },
});

test('a normal Google login', async ({ app, email }) => {
    await app.signInWithGoogle(email);
    await expect(app.sidebar).toContainText(email);
    await expect(app.createAccountButton).toBeHidden();
});

test('cancelling at Google goes back to the login page', async ({ app, page }) => {
    await app.goto('/login');
    await page.getByRole('button', { name: 'Login with Google' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await app.waitForPath('/login');
});

test('people only see their own boards', async ({ guest }) => {
    await guest.createBoard();
    await guest.openBoard();
    const url = guest.page.url();
    const id = await guest.userId();

    // Someone else, in the same browser after the first one left.
    await guest.page.context().clearCookies();
    await guest.signInAsGuest();
    expect(await guest.userId()).not.toBe(id);
    await expect(guest.boardLinks()).toHaveCount(0);
    await guest.page.goto(url);
    await expect(guest.main).toContainText('Board not found');
});

test.describe('a guest creating a new account', () => {
    test('keeps their boards and loses the limits', async ({ guest, email }) => {
        await guest.createBoard();
        const id = await guest.userId();
        await guest.createAccountButton.click();
        await guest.pickGoogleAccount(email);
        await guest.waitForPath('/?account=created');
        await expect(guest.main).toContainText('Your account is ready');
        await expect(guest.sidebar).toContainText(email);
        await expect(guest.sidebar).not.toContainText('guest boards used');
        await expect(guest.boardLinks()).toHaveCount(1);
        expect(await guest.userId()).toBe(id);
    });

    test('can do it from the login page too', async ({ guest, email, page }) => {
        await guest.createBoard();
        await guest.goto('/login');
        await page.getByRole('button', { name: 'Login with Google' }).click();
        await guest.pickGoogleAccount(email);
        await guest.waitForPath('/?account=created');
        await expect(guest.boardLinks()).toHaveCount(1);
    });

    test('stays a guest after cancelling at Google', async ({ guest, page }) => {
        await guest.createBoard();
        await guest.createAccountButton.click();
        await page.getByRole('button', { name: 'Cancel' }).click();
        await guest.waitForPath('/?account=failed');
        await expect(guest.main).toContainText("Your account wasn't created");
        await expect(guest.sidebar).toContainText('1 of 5 guest boards used');
    });
});

test.describe('a guest who already has an account', () => {
    // The account has one board, the guest has two.
    test.beforeEach(async ({ guest, email, page }) => {
        const [account] = await guest.sql('insert into auth.users (email) values ($1) returning id', [email]);
        await guest.sql("insert into boards (owner_id, title) values ($1, 'From before')", [account.id]);
        await guest.createBoard();
        await guest.createBoard();
        await guest.createAccountButton.click();
        await guest.pickGoogleAccount(email);
        await guest.waitForPath('/guest-boards');
        await expect(page.getByText('bring your 2 guest boards along')).toBeVisible();
        await expect(page.getByText('Choose the same Google account again')).toBeVisible();
    });

    test('can bring the boards along', async ({ guest, email, page }) => {
        await page.getByRole('button', { name: 'Sign in and bring them along' }).click();
        await guest.pickGoogleAccount(email);
        await guest.waitForPath('/?moved=2');
        await expect(guest.main).toContainText('Your 2 guest boards are in this account now');
        await expect(guest.sidebar).toContainText(email);
        await expect(guest.boardLinks()).toHaveCount(2);
        await expect(guest.boardLinks('From before')).toHaveCount(1);
        const cookies = await page.context().cookies();
        expect(cookies.map((cookie) => cookie.name)).not.toContain('guest_transfer');
    });

    test('can leave the boards behind, after confirming', async ({ guest, email, page }) => {
        await page.getByRole('button', { name: 'Sign in without them' }).click();
        await guest.pickGoogleAccount(email);
        await guest.waitForPath('/');
        expect(guest.dialogs).toEqual([expect.stringContaining("You won't be able to get back to them")]);
        await expect(guest.boardLinks('From before')).toHaveCount(1);
        await expect(guest.boardLinks()).toHaveCount(0);
    });

    test('can stay a guest', async ({ guest, page }) => {
        await page.getByRole('link', { name: 'Stay a guest' }).click();
        await guest.waitForPath('/');
        await expect(guest.sidebar).toContainText('2 of 5 guest boards used');
    });

    test('can try again when moving the boards fails', async ({ guest, email, page }) => {
        const [account] = await guest.sql('select id from auth.users where email = $1', [email]);
        await guest.setBehavior({ failing: 'claim_guest_transfer' }, String(account.id));
        await page.getByRole('button', { name: 'Sign in and bring them along' }).click();
        await guest.pickGoogleAccount(email);
        await guest.waitForPath('/guest-boards');
        await expect(page.getByRole('heading', { name: "Your guest boards haven't moved yet" })).toBeVisible();
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(page.getByText("That didn't work either")).toBeVisible();

        await guest.setBehavior({});
        await page.getByRole('button', { name: 'Try again' }).click();
        await guest.waitForPath('/?moved=2');
        await expect(guest.boardLinks()).toHaveCount(2);
    });

    // Leaving for Google while the page was still loading in the background
    // used to crash Safari. That takes a slow connection to show up.
    for (const choice of ['Sign in and bring them along', 'Sign in without them']) {
        test(`doesn't crash on a slow connection: ${choice}`, async ({ guest, page }) => {
            await guest.setBehavior({ delay: 1500 });
            await page.getByRole('button', { name: choice }).click();
            await expect(page.getByRole('heading', { name: 'Stand-in for Google' })).toBeVisible({ timeout: 20_000 });
        });
    }
});

test("a guest signing out on a slow connection doesn't crash", async ({ guest }) => {
    await guest.createBoard();
    await guest.setBehavior({ delay: 1500 });
    await guest.signOutButton.click();
    await guest.popup.getByRole('button', { name: 'Sign out anyway' }).click();
    await guest.waitForPath('/login');
});
