import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SUPABASE_URL } from './config';

// Runs before the first test. The Supabase address is baked into the app when
// it's built, so this makes sure it's the fake one and not a real project.
export default function checkBuild() {
    let foundFake = false;
    for (const folder of ['.next/static', '.next/server']) {
        for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
            if (!file.endsWith('.js')) continue;
            const code = readFileSync(join(folder, file), 'utf8');
            if (/https:\/\/[a-z0-9]{20}\.supabase\.co/.test(code)) {
                throw new Error(`Stopped: ${file} was built with the address of a real Supabase project.`);
            }
            foundFake ||= code.includes(SUPABASE_URL);
        }
    }
    if (!foundFake) throw new Error("Stopped: the build doesn't use the fake Supabase.");
}
