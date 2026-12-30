import { test as base, expect, type Page } from '@playwright/test';
import { APP_URL, CAPTCHA_TOKEN, SUPABASE_URL } from './config';
import { NoctusApp } from './app';

const FAKE_TURNSTILE = `window.turnstile = {
    render: (container, options) => { setTimeout(() => options.callback('${CAPTCHA_TOKEN}')); return 'widget'; },
    remove: () => {},
};`;

// Keeps a page on this computer, and swaps in the pieces that normally come
// from elsewhere. Returns every other address the page tried to reach.
async function isolate(page: Page) {
    const blocked: string[] = [];
    await page.route((url) => ![APP_URL, SUPABASE_URL].includes(url.origin), (route) => {
        blocked.push(route.request().url());
        return route.abort();
    });
    await page.route('https://challenges.cloudflare.com/**', (route) =>
        route.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
    // Vercel adds this script when the site is deployed there.
    await page.route('**/_vercel/**', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
    // The transfer cookie is only for https outside of development. Chrome
    // makes an exception for localhost and Safari doesn't, so it's put in
    // here without that part.
    await page.route('**/auth/guest-transfer', async (route) => {
        const response = await route.fetch();
        const { 'set-cookie': setCookie = '', ...headers } = response.headers();
        const token = setCookie.match(/guest_transfer=([^;]+)/)?.[1];
        // Nothing to change when it's being cleared.
        if (!token) return route.fulfill({ response });
        await page.context().addCookies([
            { name: 'guest_transfer', value: token, url: APP_URL, httpOnly: true, sameSite: 'Lax' },
        ]);
        await route.fulfill({ response, headers });
    });
    return blocked;
}

// Every test gets its own browser session. It also fails when the page
// crashed or tried to reach a real service, even if all its steps passed.
export const test = base.extend<{ app: NoctusApp; guest: NoctusApp }>({
    app: async ({ page }, provide) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => {
            // Safari's note about a link it was still preloading when the
            // page was left. Nothing breaks, a real crash says "Load failed".
            if (/_rsc=.* due to access control checks/.test(error.message)) return;
            errors.push(error.message);
        });
        const blocked = await isolate(page);
        await provide(new NoctusApp(page));
        expect(errors, 'errors on the page').toEqual([]);
        expect(blocked, 'requests to real services').toEqual([]);
    },
    // The same, already signed in as a new guest without any boards.
    guest: async ({ app }, provide) => {
        await app.signInAsGuest();
        await app.removeAllBoards();
        await provide(app);
    },
});

export { expect };
