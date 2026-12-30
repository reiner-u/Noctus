import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

// Everything here runs from the project's main folder.
const migrations = 'supabase/migrations';

// A new, empty Postgres that only lives in memory, with the real migrations
// applied. So the limits in the tests are the ones the live database has.
export async function createDatabase() {
    const db = await PGlite.create();
    await db.exec(readFileSync('tests/support/schema.sql', 'utf8'));

    for (const file of readdirSync(migrations).sort()) {
        const sql = readFileSync(join(migrations, file), 'utf8');
        // PGlite has no pg_cron, so nothing can be scheduled here.
        if (!file.endsWith('.sql') || sql.includes('pg_cron')) continue;
        await db.exec(sql);
    }
    return db;
}
