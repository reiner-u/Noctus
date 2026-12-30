import type { User } from '@supabase/supabase-js';
import type { createClient } from '@/lib/supabase/server';
import type { PropertyType } from '@/lib/types';
import { toCellFields, type CellInput } from '@/lib/cell-fields';
import { nextOptionColor } from '@/lib/option-colors';

const TITLE = 'Sample Board';
const DESCRIPTION =
    'Here is an example board. Play around with it: edit the columns and rows that are here, and add your own. To start fresh, add a new blank board from the sidebar.';

const COLUMNS: { name: string; type: PropertyType; options?: string[] }[] = [
    { name: 'Name', type: 'text' },
    { name: 'Course', type: 'select', options: ['Biology', 'Statistics', 'History'] },
    { name: 'Progress', type: 'select', options: ['Not Started', 'In Progress', 'Completed'] },
    { name: 'Due Date', type: 'date' },
];

// `dueIn` is in days from the day the board is made, so every new guest or
// account gets due dates that are current.
const ROWS = [
    { name: 'Lab report 3', course: 'Biology', progress: 'In Progress', dueIn: 2 },
    { name: 'Reading quiz', course: 'Biology', progress: 'Not Started', dueIn: 5 },
    { name: 'Midterm', course: 'Statistics', progress: 'Not Started', dueIn: 9 },
    { name: 'Essay outline', course: 'History', progress: 'Completed', dueIn: -1 },
];

const NEW_USER_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// The day it is for the person signing up, as midnight UTC, which is how the
// app stores dates. The server's own day can already be tomorrow for them.
// Vercel adds the time zone to each request. Without it, like when running
// locally, this uses the computer's.
function getToday(requestHeaders: Headers): number {
    const now = new Date();
    const timeZone = requestHeaders.get('x-vercel-ip-timezone') ?? undefined;
    try {
        // This locale writes dates as 2026-12-31.
        return Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone }).format(now));
    } catch {
        return Math.floor(now.getTime() / DAY_MS) * DAY_MS;
    }
}

function throwIfFailed(...results: { error: { message: string } | null }[]) {
    const failed = results.find((result) => result.error);
    if (failed?.error) throw new Error(failed.error.message);
}

// Gives someone who just signed up a board to try things out on, and returns
// its id. Returns null for everyone else, and also when it didn't work,
// because signing in should never fail over an example.
export async function createSampleBoard(
    supabase: Awaited<ReturnType<typeof createClient>>,
    user: User,
    requestHeaders: Headers
): Promise<string | null> {
    // Only right after signing up. Whoever deletes it doesn't get another one
    // the next time they log in.
    if (Date.now() - new Date(user.created_at).getTime() > NEW_USER_MS) {
        return null;
    }
    const { data: existing, error: existingError } = await supabase.from('boards').select('id');
    if (existingError || existing.length > 0) {
        return null;
    }

    // Making the ids here means nothing has to be read back in between.
    const boardId = crypto.randomUUID();
    const columns = COLUMNS.map((column, index) => ({
        id: crypto.randomUUID(),
        name: column.name,
        type: column.type,
        sort_order: index,
        options: (column.options ?? []).map((label, optionIndex) => ({
            id: crypto.randomUUID(),
            label,
            sort_order: optionIndex,
            color: nextOptionColor(optionIndex),
        })),
    }));
    const rows = ROWS.map((row, index) => ({ ...row, id: crypto.randomUUID(), sort_order: index }));

    const today = getToday(requestHeaders);
    const cells = rows.flatMap((row) => {
        const values: CellInput[] = [row.name, row.course, row.progress, new Date(today + row.dueIn * DAY_MS)];
        return columns.map((column, index) => {
            const value = values[index];
            const input = column.type === 'select'
                ? column.options.find((option) => option.label === value)?.id ?? null
                : value;
            return { entry_id: row.id, property_id: column.id, ...toCellFields(column.type, input) };
        });
    });

    try {
        throwIfFailed(await supabase.from('boards').insert({
            id: boardId,
            title: TITLE,
            description: DESCRIPTION,
            owner_id: user.id,
        }));
        throwIfFailed(...await Promise.all([
            supabase.from('properties').insert(
                columns.map(({ id, name, type, sort_order }) => ({ id, board_id: boardId, name, type, sort_order }))
            ),
            supabase.from('entries').insert(rows.map(({ id, sort_order }) => ({ id, board_id: boardId, sort_order }))),
        ]));
        throwIfFailed(await supabase.from('property_options').insert(
            columns.flatMap((column) => column.options.map((option) => ({ ...option, property_id: column.id })))
        ));
        throwIfFailed(await supabase.from('cell_values').insert(cells));
        return boardId;
    } catch (error) {
        console.error('Error creating the sample board:', error);
        // Nothing at all is a better start than half a board.
        await supabase.from('boards').delete().eq('id', boardId);
        return null;
    }
}
