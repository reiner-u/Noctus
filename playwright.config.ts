import { defineConfig, devices } from '@playwright/test';
import { APP_URL, SUPABASE_URL } from './tests/support/config';

const isCI = !!process.env.CI;

export default defineConfig({
    testDir: './tests',
    fullyParallel: true,
    forbidOnly: isCI,
    // A test that only passes the second time is reported as flaky.
    retries: isCI ? 1 : 0,
    // GitHub's computers are several times slower.
    timeout: isCI ? 90_000 : 45_000,
    expect: { timeout: 10_000 },
    reporter: isCI ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
    globalSetup: './tests/support/check-build.ts',
    use: {
        viewport: { width: 1300, height: 800 },
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    projects: [
        { name: 'database', testMatch: 'database.spec.ts' },
        { name: 'chrome', testIgnore: 'database.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 1300, height: 800 } } },
        // Safari's engine. It has crashed where Chrome didn't.
        { name: 'safari', testIgnore: 'database.spec.ts', use: { ...devices['Desktop Safari'], viewport: { width: 1300, height: 800 } } },
    ],
    // Both are always started fresh, so no test ever talks to a server that
    // was already running with other settings.
    webServer: [
        {
            command: 'node tests/support/fake-supabase.ts',
            url: SUPABASE_URL,
            reuseExistingServer: false,
            env: { NODE_NO_WARNINGS: '1' },
        },
        {
            // A production build, because Next.js hides error messages there.
            command: `npm run build && npm start -- -p ${new URL(APP_URL).port}`,
            url: `${APP_URL}/login`,
            reuseExistingServer: false,
            timeout: 240_000,
            // These win over .env.local, which points at the live database.
            env: {
                NODE_ENV: 'production',
                NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
                NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test',
                NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'test',
                NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: 'test',
                NEXT_PUBLIC_POSTHOG_HOST: SUPABASE_URL,
                NEXT_TELEMETRY_DISABLED: '1',
            },
        },
    ],
});
