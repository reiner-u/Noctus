import { APP_URL } from './support/config';
import { test, expect } from './support/fixtures';

const PAGES = [
    { path: '/', heading: /Your classes/ },
    { path: '/about', heading: /Your classes/ },
    { path: '/privacy', heading: 'Privacy policy' },
    { path: '/terms', heading: 'Terms of service' },
    { path: '/login', heading: 'Login' },
];

for (const { path, heading } of PAGES) {
    test(`${path} opens without signing in, also on a phone`, async ({ app, page }) => {
        const response = await page.goto(APP_URL + path);
        expect(response?.status()).toBe(200);
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);

        await page.setViewportSize({ width: 375, height: 800 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, 'sideways scrolling on a phone').toBeLessThanOrEqual(0);
        expect(app.dialogs).toEqual([]);
    });
}

const MAIN_ADDRESSES = [
    { path: '/', address: 'https://noctusweb.app' },
    { path: '/about', address: 'https://noctusweb.app' },
    { path: '/privacy', address: 'https://noctusweb.app/privacy' },
    { path: '/terms', address: 'https://noctusweb.app/terms' },
];

for (const { path, address } of MAIN_ADDRESSES) {
    test(`${path} tells search engines its main address`, async ({ app, page }) => {
        await app.goto(path);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', address);
    });
}

test('boards need a login', async ({ app }) => {
    await app.page.goto(APP_URL + '/board/00000000-0000-4000-8000-000000000000');
    await expect(app.page).toHaveURL(/\/login$/);
});

test("Google's verification file is served as it is", async ({ request }) => {
    const response = await request.get(APP_URL + '/googlead2b98cbeee7f15c.html');
    expect(await response.text()).toContain('google-site-verification: googlead2b98cbeee7f15c.html');
});
