import { APP_URL } from './support/config';
import { test, expect } from './support/fixtures';

test('a guest gets in after the bot check and stays in after a refresh', async ({ app, page }) => {
    await app.goto('/login');
    await expect(page.getByText('Up to 5 boards, with 10 rows each')).toBeVisible();
    await app.guestButton.click();
    await app.waitForPath(/^\/board\//);
    await expect(app.sidebar).toContainText('Guest');
    await expect(app.sidebar).toContainText('1 of 5 guest boards used');

    await app.refresh();
    await expect(app.sidebar).toContainText('1 of 5 guest boards used');
});

test('double-clicking the guest button starts one guest', async ({ app, page }) => {
    let signUps = 0;
    page.on('request', (request) => {
        if (request.method() === 'POST' && request.url().includes('/auth/v1/signup')) signUps++;
    });
    await app.goto('/login');
    await app.guestButton.dblclick();
    await app.waitForPath(/^\/board\//);
    expect(signUps).toBe(1);
});

test('says so when the bot check is blocked', async ({ app, page }) => {
    await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
    await app.goto('/login');
    await app.guestButton.click();
    await expect(page.getByText("The bot check didn't load or finish")).toBeVisible();
    await expect(app.guestButton).toBeEnabled();
});

const REFUSALS = [
    { code: 'over_request_rate_limit', message: 'Too many guest accounts' },
    { code: 'anonymous_provider_disabled', message: 'Guest mode is turned off' },
    { code: 'captcha_failed', message: "The bot check didn't go through" },
    { code: 'unexpected_failure', message: 'guest mode may be full' },
];

for (const { code, message } of REFUSALS) {
    test(`explains a refused guest sign-in: ${code}`, async ({ app, page }) => {
        await page.route('**/auth/v1/signup*', (route) => route.fulfill({
            status: 422,
            headers: { 'access-control-allow-origin': '*' },
            json: { code: 422, error_code: code, msg: code },
        }));
        await app.goto('/login');
        await app.guestButton.click();
        await expect(page.getByText(message)).toBeVisible();
        await expect(app.guestButton).toBeEnabled();
    });
}

test.describe('signing out', () => {
    test('with no boards needs no warning', async ({ guest }) => {
        await guest.signOutButton.click();
        await guest.waitForPath('/login');
    });

    test('with boards warns first, and staying changes nothing', async ({ guest }) => {
        await guest.createBoard();
        await guest.signOutButton.click();
        await expect(guest.popup).toContainText("Your boards aren't saved to an account");
        await expect(guest.popup.getByRole('button', { name: 'Create an account' })).toBeVisible();
        await guest.popup.getByRole('button', { name: 'Stay signed in' }).click();
        await expect(guest.popup).toBeHidden();
        await expect(guest.boardLinks()).toHaveCount(1);
    });

    test('anyway really signs out', async ({ guest, page }) => {
        await guest.createBoard();
        await guest.signOutButton.click();
        await guest.popup.getByRole('button', { name: 'Sign out anyway' }).click();
        await guest.waitForPath('/login');
        await page.goto(APP_URL + '/');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Your classes/);
    });
});
