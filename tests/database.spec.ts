import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { createDatabase } from './support/database';

// The checks in supabase/tests, each in its own throwaway database. They end
// in an error on purpose, and the message says how it went.
const folder = 'supabase/tests';

for (const file of readdirSync(folder)) {
    test(`SQL checks: ${file}`, async () => {
        const db = await createDatabase();
        const result = await db.exec(readFileSync(join(folder, file), 'utf8'))
            .then(() => 'finished without a result', (error: Error) => error.message);
        await db.close();
        expect(result).toContain('ALL CHECKS PASSED');
    });
}
