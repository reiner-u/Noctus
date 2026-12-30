import { createClient } from '@/lib/supabase/server';
import type { Board, BoardEntry, CellValue, Folder, BoardView } from '@/lib/types';

// Supabase answers with at most 1,000 rows at a time, without saying that
// there were more.
const PAGE_SIZE = 1000;
// Every id ends up in the address of the request, which can only get so long.
const IDS_PER_REQUEST = 100;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

async function fetchAll<T>(what: string, getPage: (from: number, to: number) => Page<T>): Promise<T[]> {
    const all: T[] = [];
    while (true) {
        const { data, error } = await getPage(all.length, all.length + PAGE_SIZE - 1);
        if (error || !data) {
            console.error(`Error fetching ${what}:`, error?.message);
            throw new Error(`Failed to fetch ${what}`);
        }
        all.push(...data);
        if (data.length < PAGE_SIZE) return all;
    }
}

export async function getBoards(): Promise<Board[]> {
    const supabase = await createClient();
    // RLS already scopes this to the current user, no need to filter
    // by owner_id here.
    const { data, error } = await supabase
        .from('boards')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Error fetching boards:', error.message);
        throw new Error('Failed to fetch boards');
    }

    return data as Board[];
}

export async function getFolders(): Promise<Folder[]> {
    const supabase = await createClient();
    const { data, error } = await supabase
        .from('folders')
        .select('*')
        .order('sort_order', { ascending: true });

    if (error) {
        console.error('Error fetching folders:', error.message);
        throw new Error('Failed to fetch folders');
    }

    return data as Folder[];
}

export async function getBoard(boardId: string) {
    const supabase = await createClient();
    // Four separate queries rather than one nested select, simpler to
    // read and to add a fifth to later if needed. Worth revisiting with
    // Supabase's nested select syntax if this ever needs to be one
    // round trip instead of four, not necessary yet.
    const { data: board, error: boardError } = await supabase
        .from('boards')
        .select('*')
        .eq('id', boardId)
        .maybeSingle();

    if (boardError) {
        console.error('Error fetching board:', boardError.message);
        throw new Error('Failed to fetch board');
    }
    // Either it was deleted or it's someone else's. RLS hides other people's
    // boards, so both look the same from here.
    if (!board) {
        return null;
    }
    const { data: properties, error: propertiesError } = await supabase
        .from('properties')
        .select('*')
        .eq('board_id', boardId)
        .order('sort_order', { ascending: true });
        
    if (propertiesError) {
        console.error('Error fetching properties:', propertiesError.message);
        throw new Error('Failed to fetch properties');
    }
    const { data: propertyOptions, error: propertyOptionsError } = await supabase
        .from('property_options')
        .select('*')
        .in('property_id', properties.map((p) => p.id))
        .order('sort_order', { ascending: true });

    if (propertyOptionsError) {
        console.error('Error fetching property options:', propertyOptionsError.message);
        throw new Error('Failed to fetch property options');
    }
    // The second order is for rows that share a sort_order. Without it they
    // could switch places between two pages.
    const entries = await fetchAll<BoardEntry>('entries', (from, to) => supabase
        .from('entries')
        .select('*')
        .eq('board_id', boardId)
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to));

    const entryIds = entries.map((e) => e.id);
    const idGroups = Array.from({ length: Math.ceil(entryIds.length / IDS_PER_REQUEST) }, (_, index) =>
        entryIds.slice(index * IDS_PER_REQUEST, (index + 1) * IDS_PER_REQUEST));
    const cellValues = (await Promise.all(idGroups.map((ids) =>
        fetchAll<CellValue>('cell values', (from, to) => supabase
            .from('cell_values')
            .select('*')
            .in('entry_id', ids)
            .order('id', { ascending: true })
            .range(from, to))
    ))).flat();

    return { board, properties, propertyOptions, entries, cellValues } as BoardView;
}