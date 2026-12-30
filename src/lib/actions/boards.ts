'use server'

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import type { PropertyType } from '@/lib/types';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { nextOptionColor } from '@/lib/option-colors';
import { getBoard } from '@/lib/queries/boards';
import { limitedOrThrow } from '@/lib/limits';
import { hasCellData, toCellFields, type CellFields, type CellInput } from '@/lib/cell-fields';
import { parseCell } from '@/lib/cell-text';
import { isSameName, type CutRows, type PasteColumn } from '@/lib/clipboard-table';

type Supabase = Awaited<ReturnType<typeof createClient>>;

// How many cells go in one request, and how many ids in the address of one.
const CELLS_PER_REQUEST = 500;
const IDS_PER_REQUEST = 100;

function inGroups<T>(items: T[], size: number): T[][] {
    return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

// Adds rows to a table, and does nothing when there aren't any.
async function insertAll(supabase: Supabase, table: string, rows: object[]) {
    for (const group of inGroups(rows, CELLS_PER_REQUEST)) {
        const { error } = await supabase.from(table).insert(group);
        if (error) return error;
    }
    return null;
}

async function deleteAll(supabase: Supabase, table: string, ids: string[]) {
    for (const group of inGroups(ids, IDS_PER_REQUEST)) {
        const { error } = await supabase.from(table).delete().in('id', group);
        if (error) return error;
    }
    return null;
}

// What a new board starts with, all of the same type a new column gets.
const DEFAULT_COLUMNS = ['Name', 'Category', 'Notes'];

// Every action here returns a Limited when the database refused it because of
// a limit, see lib/limits.ts. Components call them through useLimits().attempt.

export async function createBoard(folderId: string | null = null) {
    const supabase = await createClient();

    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims.sub;

    const { data: board, error } = await supabase
        .from('boards')
        .insert({
            title: 'Untitled board',
            owner_id: userId,
            folder_id: folderId,
        })
        .select('id')
        .single();

    if (error) {
        return limitedOrThrow('Failed to create board', error);
    }

    // Without columns there's nothing to fill in. The board still works if
    // this fails, the entry panel can add them too.
    const { error: propertyError } = await supabase
        .from('properties')
        .insert(DEFAULT_COLUMNS.map((name, index) => ({ board_id: board.id, name, type: 'text', sort_order: index })));
    if (propertyError) {
        console.error('Error adding the default columns:', propertyError.message);
    }

    revalidatePath('/', 'layout');
}

export async function createMasterScheduleTemplate(folderId: string | null = null) {
    const supabase = await createClient();

    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims.sub;

    const { data: board, error: boardError } = await supabase
        .from('boards')
        .insert({
            title: 'Master Schedule',
            description: 'Assignments, exams, and due dates for the term.',
            owner_id: userId,
            folder_id: folderId,
        })
        .select('id')
        .single();
    if (boardError) {
        return limitedOrThrow('Failed to create template board', boardError);
    }

    const propertyDefs: { name: string; type: PropertyType }[] = [
        { name: 'Name', type: 'text' },
        { name: 'Progress', type: 'select' },
        { name: 'Course', type: 'select' },
        { name: 'Assignment Type', type: 'select' },
        { name: 'Due Date', type: 'date' },
    ];

    const { data: properties, error: propertiesError } = await supabase
        .from('properties')
        .insert(
            propertyDefs.map((prop, index) => ({
                board_id: board.id,
                name: prop.name,
                type: prop.type,
                sort_order: index,
            }))
        )
        .select('id, name');
    if (propertiesError) {
        // The board itself was made, so let it show up.
        revalidatePath('/', 'layout');
        return limitedOrThrow('Failed to create template properties', propertiesError);
    }

    const progressProperty = properties.find((p) => p.name === 'Progress');
    const assignmentTypeProperty = properties.find((p) => p.name === 'Assignment Type');

    const optionInserts: { property_id: string; label: string; sort_order: number; color: string }[] = [];
    ['Not Started', 'In Progress', 'Completed'].forEach((label, index) => {
        if (progressProperty) {
            optionInserts.push({ property_id: progressProperty.id, label, sort_order: index, color: nextOptionColor(index) });
        }
    });
    ['Quiz', 'Exam', 'Assignment', 'Project'].forEach((label, index) => {
        if (assignmentTypeProperty) {
            optionInserts.push({ property_id: assignmentTypeProperty.id, label, sort_order: index, color: nextOptionColor(index) });
        }
    });

    const { error: optionsError } = await supabase.from('property_options').insert(optionInserts);
    if (optionsError) {
        // The board itself was made, so let it show up.
        revalidatePath('/', 'layout');
        return limitedOrThrow('Failed to create template options', optionsError);
    }

    revalidatePath('/', 'layout');
}

// `boardId` puts that board in the new folder right away.
export async function createFolder(name: string, boardId: string | null = null) {
    const supabase = await createClient();

    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims.sub;

    const { data: existingFolders, error: fetchError } = await supabase
        .from('folders')
        .select('sort_order');
    if (fetchError) {
        return limitedOrThrow('Failed to fetch existing folders', fetchError);
    }

    const sort_order = existingFolders && existingFolders.length > 0
        ? Math.max(...existingFolders.map((f) => f.sort_order)) + 1
        : 0;

    const { data: folder, error: insertError } = await supabase
        .from('folders')
        .insert({
            name,
            owner_id: userId,
            sort_order,
        })
        .select('id')
        .single();
    if (insertError) {
        return limitedOrThrow('Failed to create folder', insertError);
    }

    if (boardId) {
        const { error: moveError } = await supabase.from('boards').update({ folder_id: folder.id }).eq('id', boardId);
        if (moveError) {
            // Otherwise trying again would leave an empty folder behind.
            await supabase.from('folders').delete().eq('id', folder.id);
            return limitedOrThrow('Failed to move board', moveError);
        }
    }

    revalidatePath('/', 'layout');
}

export async function renameFolder(folderId: string, name: string) {
    const supabase = await createClient();

    const { error } = await supabase.from('folders').update({ name }).eq('id', folderId);
    if (error) {
        return limitedOrThrow('Failed to rename folder', error);
    }

    revalidatePath('/', 'layout');
}

export async function deleteFolder(folderId: string) {
    const supabase = await createClient();

    // No need to touch boards.folder_id here, the foreign key is
    // `on delete set null`, Postgres handles un-grouping them.
    const { error } = await supabase.from('folders').delete().eq('id', folderId);
    if (error) {
        return limitedOrThrow('Failed to delete folder', error);
    }

    revalidatePath('/', 'layout');
}

export async function moveBoardToFolder(boardId: string, folderId: string | null) {
    const supabase = await createClient();

    const { error } = await supabase.from('boards').update({ folder_id: folderId }).eq('id', boardId);
    if (error) {
        return limitedOrThrow('Failed to move board', error);
    }

    revalidatePath('/', 'layout');
}

export async function addPropertyOption(propertyId: string, boardId: string, label: string) {
    const supabase = await createClient();

    const { data: existingOptions, error: fetchError } = await supabase
        .from('property_options')
        .select('sort_order')
        .eq('property_id', propertyId);
    if (fetchError) {
        return limitedOrThrow('Failed to fetch existing options', fetchError);
    }

    const sort_order = existingOptions && existingOptions.length > 0
        ? Math.max(...existingOptions.map((o) => o.sort_order)) + 1
        : 0;

    const { error: insertError } = await supabase.from('property_options').insert({
        property_id: propertyId,
        label,
        sort_order,
        color: nextOptionColor(existingOptions?.length ?? 0),
    });
    if (insertError) {
        return limitedOrThrow('Failed to add option', insertError);
    }

    revalidatePath(`/board/${boardId}`);
}

export async function deletePropertyOption(optionId: string, boardId: string) {
    const supabase = await createClient();

    const { error } = await supabase.from('property_options').delete().eq('id', optionId);
    if (error) {
        return limitedOrThrow('Failed to delete option', error);
    }

    revalidatePath(`/board/${boardId}`);
}

// `optionLabels` is for select columns, to add one with its options in one go.
export async function addProperty(boardId: string, name: string, type: PropertyType, optionLabels: string[] = []) {
    const supabase = await createClient();

    const { data: existingProperties, error: fetchError } = await supabase
        .from('properties')
        .select('sort_order')
        .eq('board_id', boardId);
    if (fetchError) {
        return limitedOrThrow('Failed to fetch existing properties', fetchError);
    }

    const sort_order = existingProperties && existingProperties.length > 0
        ? Math.max(...existingProperties.map((p) => p.sort_order)) + 1
        : 0;

    const { data: property, error: insertError } = await supabase
        .from('properties')
        .insert({
            board_id: boardId,
            name,
            type,
            sort_order,
        })
        .select('id')
        .single();
    if (insertError) {
        return limitedOrThrow('Failed to add property', insertError);
    }

    if (optionLabels.length > 0) {
        const { error: optionsError } = await supabase.from('property_options').insert(
            optionLabels.map((label, index) => ({
                property_id: property.id,
                label,
                sort_order: index,
                color: nextOptionColor(index),
            }))
        );
        if (optionsError) {
            // Take the column away again, or trying a second time would
            // leave two of them.
            await supabase.from('properties').delete().eq('id', property.id);
            revalidatePath(`/board/${boardId}`);
            return limitedOrThrow('Failed to add options', optionsError);
        }
    }

    revalidatePath(`/board/${boardId}`);
}

export async function addEntry(boardId: string) {
    const supabase = await createClient();

    const { data: existingEntries, error: fetchError } = await supabase
        .from('entries')
        .select('id, sort_order')
        .eq('board_id', boardId);
    if (fetchError) {
        return limitedOrThrow('Failed to fetch existing entries', fetchError);
    }

    const sort_order = existingEntries && existingEntries.length > 0
        ? Math.max(...existingEntries.map((e) => e.sort_order)) + 1
        : 0;

    const { data: newEntry, error: insertError } = await supabase
        .from('entries')
        .insert({
            board_id: boardId,
            sort_order,
        })
        .select('id')
        .single();
    if (insertError) {
        return limitedOrThrow('Failed to add entry', insertError);
    }

    revalidatePath(`/board/${boardId}`);

    return newEntry.id as string;
}

export async function updateCellValue(
    boardId: string,
    entryId: string,
    propertyId: string,
    type: PropertyType,
    value: CellInput
) {
    const supabase = await createClient();

    const cellValueData = {
        entry_id: entryId,
        property_id: propertyId,
        ...toCellFields(type, value),
    };

    const { error: upsertError } = await supabase
        .from('cell_values')
        .upsert(cellValueData, { onConflict: 'entry_id,property_id' });
    if (upsertError) {
        return limitedOrThrow('Failed to update cell value', upsertError);
    }

    revalidatePath(`/board/${boardId}`);
}

// Fills in several cells of one row at once. Either all of them are saved or
// none are, and it counts as a single change for a guest.
export async function saveEntry(boardId: string, entryId: string, cells: { propertyId: string; fields: CellFields }[]) {
    const supabase = await createClient();

    const { error } = await supabase
        .from('cell_values')
        .upsert(
            cells.map(({ propertyId, fields }) => ({ entry_id: entryId, property_id: propertyId, ...fields })),
            { onConflict: 'entry_id,property_id' }
        );
    if (error) {
        return limitedOrThrow('Failed to save entry', error);
    }

    revalidatePath(`/board/${boardId}`);
}

export async function updateBoard(boardId: string, title: string, description: string | null) {
    const supabase = await createClient();

    const { error } = await supabase
        .from('boards')
        .update({ title, description })
        .eq('id', boardId);
    if (error) {
        return limitedOrThrow('Failed to update board', error);
    }

    revalidatePath(`/board/${boardId}`);
}

export async function deleteBoard(boardId: string) {
    const supabase = await createClient();

    const { error } = await supabase.from('boards').delete().eq('id', boardId);
    if (error) {
        return limitedOrThrow('Failed to delete board', error);
    }

    revalidatePath('/', 'layout');

    // Only bounce to home if the board being deleted is the one whose
    // page actually submitted this action. Deleting a different board
    // from the sidebar shouldn't kick you off the one you're looking at.
    // The referer header holds the URL of the page the form was on,
    // something like https://noctusweb.app/board/abc123, so pulling the
    // id out of that and comparing to boardId tells us which case this is.
    const referer = (await headers()).get('referer');
    const viewedBoardId = referer?.match(/\/board\/([^/?#]+)/)?.[1];
    if (viewedBoardId === boardId) {
        redirect('/');
    }
}

export async function updateProperty(propertyId: string, boardId: string, name: string, type: PropertyType) {
    const supabase = await createClient();

    // A pure rename (same type, new name) should never touch cell_values,
    // only an actual type change clears data, checked against what's
    // actually stored server-side rather than trusting the client.
    const { data: currentProperty, error: fetchError } = await supabase
        .from('properties')
        .select('type')
        .eq('id', propertyId)
        .single();
    if (fetchError) {
        return limitedOrThrow('Failed to fetch property', fetchError);
    }

    // Clearing all seven typed columns (not just the old type's) matters:
    // going text -> number -> text later shouldn't resurface leftover
    // value_text data as if it were never gone.
    if (currentProperty.type !== type) {
        const { error: clearError } = await supabase
            .from('cell_values')
            .update({
                value_text: null,
                value_number: null,
                value_date: null,
                value_boolean: null,
                value_option_id: null,
                value_grade: null,
                value_weight: null,
            })
            .eq('property_id', propertyId);
        if (clearError) {
            return limitedOrThrow('Failed to clear cell values', clearError);
        }
    }

    const { error: updateError } = await supabase
        .from('properties')
        .update({
            name,
            type,
        })
        .eq('id', propertyId); 
    if (updateError) {
        return limitedOrThrow('Failed to update property', updateError);
    }
    
    revalidatePath(`/board/${boardId}`);
}

export async function deleteProperty(propertyId: string, boardId: string) {
    const supabase = await createClient();

    const { error } = await supabase.from('properties').delete().eq('id', propertyId);
    if (error) {
        return limitedOrThrow('Failed to delete property', error);
    }


    revalidatePath(`/board/${boardId}`);
}

export async function deleteEntries(entryIds: string[], boardId: string) {
    const supabase = await createClient();

    const error = await deleteAll(supabase, 'entries', entryIds);
    // Also when it failed, a long list goes in parts and some may be gone.
    revalidatePath(`/board/${boardId}`);
    if (error) {
        return limitedOrThrow('Failed to delete rows', error);
    }
}

// Makes a new board with the same columns and options, and with `withRows`
// everything in them too. Returns the new board's id and title.
export async function duplicateBoard(boardId: string, withRows: boolean) {
    const source = await getBoard(boardId);
    if (!source) {
        throw new Error('Failed to duplicate board: it no longer exists');
    }
    const supabase = await createClient();

    // Making the ids here means nothing has to be read back in between. This
    // has the new id for each column, option and row, by its old one.
    const entries = withRows ? source.entries : [];
    const newIds = new Map(
        [...source.properties, ...source.propertyOptions, ...entries].map(({ id }) => [id, crypto.randomUUID() as string])
    );
    const newBoard = { id: crypto.randomUUID() as string, title: `${source.board.title} (copy)` };

    const { error: boardError } = await supabase.from('boards').insert({
        ...newBoard,
        description: source.board.description,
        owner_id: source.board.owner_id,
        folder_id: source.board.folder_id,
    });
    if (boardError) {
        return limitedOrThrow('Failed to duplicate board', boardError);
    }

    const cells = withRows ? source.cellValues.filter(hasCellData) : [];
    const error = await insertAll(supabase, 'properties', source.properties.map(({ id, name, type, sort_order }) => (
        { id: newIds.get(id), board_id: newBoard.id, name, type, sort_order }
    ))) ?? await insertAll(supabase, 'property_options', source.propertyOptions.map(({ id, property_id, label, color, sort_order }) => (
        { id: newIds.get(id), property_id: newIds.get(property_id), label, color, sort_order }
    ))) ?? await insertAll(supabase, 'entries', entries.map(({ id, sort_order }) => (
        { id: newIds.get(id), board_id: newBoard.id, sort_order }
    ))) ?? await insertAll(supabase, 'cell_values', cells.map((cell) => ({
        entry_id: newIds.get(cell.entry_id),
        property_id: newIds.get(cell.property_id),
        value_text: cell.value_text,
        value_number: cell.value_number,
        value_date: cell.value_date,
        value_boolean: cell.value_boolean,
        value_option_id: cell.value_option_id && newIds.get(cell.value_option_id),
        value_grade: cell.value_grade,
        value_weight: cell.value_weight,
    })));

    if (error) {
        // Nothing at all is better than half a copy.
        await deleteAll(supabase, 'boards', [newBoard.id]);
    }
    revalidatePath('/', 'layout');
    return error ? limitedOrThrow('Failed to duplicate board', error) : newBoard;
}

// Adds rows to the end of a board, with any columns and options that aren't
// there yet. It's all or nothing. `cut` has the rows to remove from the board
// they came from, which only happens after everything else worked.
export async function pasteRows(boardId: string, rowCount: number, columns: PasteColumn[], cut: CutRows | null) {
    const supabase = await createClient();

    const [propertiesResult, lastEntryResult] = await Promise.all([
        supabase.from('properties').select('id, type, sort_order').eq('board_id', boardId),
        supabase.from('entries').select('sort_order').eq('board_id', boardId).order('sort_order', { ascending: false }).limit(1),
    ]);
    const fetchError = propertiesResult.error ?? lastEntryResult.error;
    if (fetchError) {
        return limitedOrThrow('Failed to fetch the board', fetchError);
    }
    const properties = propertiesResult.data!;
    const { data: options, error: optionsError } = await supabase
        .from('property_options')
        .select('id, property_id, label, sort_order')
        .in('property_id', properties.map((prop) => prop.id));
    if (optionsError) {
        return limitedOrThrow('Failed to fetch options', optionsError);
    }

    const firstRow = (lastEntryResult.data![0]?.sort_order ?? -1) + 1;
    const newEntries = Array.from({ length: rowCount }, (_, index) => (
        { id: crypto.randomUUID() as string, board_id: boardId, sort_order: firstRow + index }
    ));
    let nextColumn = Math.max(-1, ...properties.map((prop) => prop.sort_order)) + 1;
    const newProperties: { id: string; board_id: string; name: string; type: PropertyType; sort_order: number }[] = [];
    const newOptions: { id: string; property_id: string; label: string; color: string | null; sort_order: number }[] = [];
    const cells: object[] = [];

    for (const column of columns) {
        const existing = properties.find((prop) => prop.id === column.propertyId);
        if (column.propertyId && !existing) {
            throw new Error('Failed to paste: a column was deleted in the meantime');
        }
        const type: PropertyType = existing?.type ?? column.type;
        const propertyId: string = existing?.id ?? crypto.randomUUID();
        if (!existing) {
            newProperties.push({ id: propertyId, board_id: boardId, name: column.name, type, sort_order: nextColumn++ });
        }

        const columnOptions = options.filter((option) => option.property_id === propertyId);
        let nextOption = Math.max(-1, ...columnOptions.map((option) => option.sort_order)) + 1;
        const getOptionId = (label: string) => {
            const found = columnOptions.find((option) => isSameName(option.label, label));
            if (found) return found.id;
            const color = column.options.find((option) => isSameName(option.label, label))?.color ?? nextOptionColor(nextOption);
            const option = { id: crypto.randomUUID() as string, property_id: propertyId, label, color, sort_order: nextOption++ };
            columnOptions.push(option);
            newOptions.push(option);
            return option.id;
        };
        // A new column gets every option it had, also the ones not in use.
        if (!existing && type === 'select') {
            column.options.forEach((option) => getOptionId(option.label));
        }

        newEntries.forEach((entry, index) => {
            const text = column.cells[index];
            if (!text) return;
            const value: CellInput = type === 'select' ? getOptionId(text) : parseCell(type, text);
            if (value === null) return;
            const fields = toCellFields(type, value);
            if (hasCellData(fields)) cells.push({ entry_id: entry.id, property_id: propertyId, ...fields });
        });
    }

    // The rows go first, they're the most likely to be refused.
    const error = await insertAll(supabase, 'entries', newEntries)
        ?? await insertAll(supabase, 'properties', newProperties)
        ?? await insertAll(supabase, 'property_options', newOptions)
        ?? await insertAll(supabase, 'cell_values', cells);
    if (error) {
        // Deleting a row or column takes its cells and options along.
        await deleteAll(supabase, 'entries', newEntries.map(({ id }) => id));
        await deleteAll(supabase, 'properties', newProperties.map(({ id }) => id));
        await deleteAll(supabase, 'property_options', newOptions.map(({ id }) => id));
        revalidatePath('/', 'layout');
        const refused = limitedOrThrow('Failed to paste rows', error);
        // The usual message says the board is full, which it isn't yet.
        if (['guest_row_limit', 'guest_column_limit', 'guest_option_limit'].includes(refused.limit)) {
            return { limit: 'guest_paste_limit' as const };
        }
        return refused.limit === 'account_row_limit' ? { limit: 'account_paste_limit' as const } : refused;
    }

    const cutError = cut && await deleteAll(supabase, 'entries', cut.entryIds);
    if (cutError) {
        console.error('Error removing the cut rows:', cutError.message);
    }
    revalidatePath('/', 'layout');
    return { originalsLeft: !!cutError };
}

// Cutting and pasting on the same board. Nothing has to be made again, the
// rows only move to the end, in the order they were cut.
export async function moveRowsToEnd(boardId: string, entryIds: string[]) {
    const view = await getBoard(boardId);
    const isThere = new Set(view?.entries.map((entry) => entry.id));
    const last = Math.max(-1, ...(view?.entries ?? []).map((entry) => entry.sort_order));
    // Saving a row that was deleted in the meantime would bring it back empty.
    const moved = entryIds
        .filter((id) => isThere.has(id))
        .map((id, index) => ({ id, board_id: boardId, sort_order: last + 1 + index }));

    if (moved.length > 0) {
        const supabase = await createClient();
        const { error } = await supabase.from('entries').upsert(moved, { onConflict: 'id' });
        if (error) {
            return limitedOrThrow('Failed to move rows', error);
        }
    }
    revalidatePath(`/board/${boardId}`);
}
