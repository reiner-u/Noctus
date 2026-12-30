import { expect, type Locator, type Page, type Request } from '@playwright/test';
import { APP_URL, SUPABASE_URL } from './config';

async function postToFake(path: string, data: unknown) {
    const response = await fetch(SUPABASE_URL + path, { method: 'POST', body: JSON.stringify(data) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message);
    return result;
}

// How to find and use each part of the app. When the interface changes, this
// is usually the only file to update, the tests can stay as they are.
export class NoctusApp {
    readonly page: Page;
    readonly sidebar: Locator;
    readonly main: Locator;
    readonly entryPanel: Locator;
    // The popup for limits, and for a guest signing out.
    readonly popup: Locator;
    // Without the placeholders for rows that are still being added.
    readonly rows: Locator;
    // What confirm() and alert() said. They're always accepted.
    readonly dialogs: string[] = [];
    private readonly saving = new Set<Request>();

    constructor(page: Page) {
        this.page = page;
        this.sidebar = page.locator('aside');
        this.main = page.locator('main');
        this.entryPanel = page.getByRole('dialog');
        this.popup = page.getByRole('alertdialog');
        this.rows = this.main.locator('table').first().locator('tbody tr:not([aria-hidden])');
        page.on('dialog', (dialog) => {
            this.dialogs.push(dialog.message());
            return dialog.accept();
        });
        page.on('request', (request) => {
            if (request.method() === 'POST' && request.url().startsWith(APP_URL)) this.saving.add(request);
        });
        page.on('requestfinished', (request) => this.saving.delete(request));
        page.on('requestfailed', (request) => this.saving.delete(request));
    }

    // --- Getting around ---

    async goto(path: string) {
        await this.doneSaving();
        await this.page.goto(APP_URL + path);
        await this.ready();
    }

    // A button already shows before React has made it work, and a click in
    // between does nothing.
    async ready() {
        await this.page.waitForFunction(() => {
            const button = document.querySelector('button');
            return !!button && Object.keys(button).some((key) => key.startsWith('__reactProps'));
        });
    }

    // The answer to a change includes a fresh copy of the page, and Safari
    // counts it as an error when leaving cuts that off.
    async doneSaving() {
        await expect.poll(() => this.saving.size, 'changes still being saved').toBe(0);
    }

    async refresh() {
        await this.doneSaving();
        await this.page.reload();
        await this.ready();
    }

    async waitForPath(path: string | RegExp) {
        await this.page.waitForURL((url) =>
            typeof path === 'string' ? url.href === APP_URL + path : path.test(url.pathname + url.search));
        await this.ready();
    }

    // --- Signing in and out ---

    get guestButton() {
        return this.page.getByRole('button', { name: 'Try as guest' });
    }

    async signInAsGuest() {
        await this.goto('/login');
        await this.guestButton.click();
        // The sample board.
        await this.waitForPath(/^\/board\//);
    }

    async signInWithGoogle(email: string) {
        await this.goto('/login');
        await this.page.getByRole('button', { name: 'Login with Google' }).click();
        await this.pickGoogleAccount(email);
        // A new account starts on its sample board.
        await this.waitForPath(/^\/(board\/.+)?$/);
    }

    // For tests that count boards or rows, to start from nothing.
    async removeAllBoards() {
        await this.sql('delete from boards where owner_id = $1', [await this.userId()]);
        await this.goto('/');
    }

    async pickGoogleAccount(email: string) {
        await this.page.getByLabel('Email').fill(email);
        await this.page.getByRole('button', { name: 'Continue' }).click();
    }

    get createAccountButton() {
        return this.sidebar.getByRole('button', { name: 'Create an account' });
    }

    get signOutButton() {
        return this.sidebar.getByRole('button', { name: 'Sign Out' });
    }

    // --- Boards ---

    boardLinks(title = 'Untitled board') {
        return this.sidebar.getByRole('link', { name: title });
    }

    async chooseNew(item: 'New board' | 'New folder' | 'Master Schedule template') {
        await this.sidebar.getByRole('button', { name: 'New', exact: true }).click();
        await this.page.getByRole('menuitem', { name: item }).click();
    }

    async createBoard() {
        const before = await this.boardLinks().count();
        await this.chooseNew('New board');
        await expect(this.boardLinks()).toHaveCount(before + 1);
    }

    async openBoard(title = 'Untitled board') {
        await this.boardLinks(title).first().click();
        await this.waitForPath(/^\/board\//);
        await expect(this.main.getByRole('heading', { level: 1 })).toHaveText(title);
    }

    // --- Rows and the entry panel ---

    get addRowButton() {
        return this.main.getByRole('button', { name: 'Add entry' });
    }

    // The one that shows up just below the table.
    get addRowBelowButton() {
        return this.main.getByRole('button', { name: 'Add row' });
    }

    async addBlankRow() {
        const before = await this.rows.count();
        await this.addRowButton.click();
        await expect(this.rows).toHaveCount(before + 1);
    }

    // Clicks a blank row, away from the inputs in it.
    async openBlankRow(row: Locator) {
        await row.locator('td').first().click();
        await expect(this.entryPanel).toBeVisible();
    }

    async openNewEntry() {
        await this.addBlankRow();
        await this.openBlankRow(this.rows.last());
    }

    // The input under a column's name in the entry panel.
    panelField(column: string) {
        return this.entryPanel.getByText(column, { exact: true }).locator('..').locator('input');
    }

    panelButton(name: 'Save' | 'Cancel' | 'Close') {
        return this.entryPanel.getByRole('button', { name, exact: true });
    }

    async addRow(name: string) {
        await this.openNewEntry();
        await this.panelField('Name').fill(name);
        await this.panelButton('Save').click();
        await expect(this.entryPanel).toBeHidden();
    }

    // The first input in each row, which is Name on a new board.
    cell(row: number) {
        return this.rows.nth(row).locator('input').first();
    }

    // --- The database behind it ---

    // The signed in user's id, from the session cookie.
    async userId(): Promise<string> {
        const cookies = await this.page.context().cookies(APP_URL);
        const value = cookies
            .filter((cookie) => /auth-token(\.\d+)?$/.test(cookie.name))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((cookie) => cookie.value)
            .join('');
        return JSON.parse(Buffer.from(value.replace('base64-', ''), 'base64url').toString()).user.id;
    }

    // Runs SQL as the database owner, for setting things up and checking
    // what was really saved.
    sql(sql: string, values: unknown[] = []): Promise<Record<string, unknown>[]> {
        return postToFake('/test/sql', { sql, values });
    }

    async savedNames() {
        const rows = await this.sql(
            `select c.value_text as name from cell_values c join entries e on e.id = c.entry_id
             join properties p on p.id = c.property_id join boards b on b.id = e.board_id
             where b.owner_id = $1 and p.name = 'Name' order by e.sort_order`,
            [await this.userId()]);
        return rows.map((row) => row.name);
    }

    // Makes Supabase slow for this user, or refuse to change one table (or
    // run one function). An empty object puts it back to normal.
    async setBehavior(behavior: { delay?: number; failing?: string }, userId?: string) {
        await postToFake('/test/behavior', { userId: userId ?? (await this.userId()), behavior });
    }
}
