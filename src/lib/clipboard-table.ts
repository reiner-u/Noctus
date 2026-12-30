import type { Property, PropertyOption, PropertyType } from '@/lib/types';
import { fitColumn, guessType } from '@/lib/cell-text';

export interface ClipboardColumn {
    name: string;
    // Unknown when it was copied outside of Noctus.
    type: PropertyType | null;
    options: { label: string; color: string | null }[];
}

// Rows that were cut. They stay where they are until they've been pasted.
export interface CutRows {
    boardId: string;
    boardTitle: string;
    entryIds: string[];
}

export interface CopiedRows {
    columns: ClipboardColumn[];
    rows: string[][];
    cut: CutRows | null;
}

export interface OutsideTable {
    rows: string[][];
    // Only a table with real header cells says so itself.
    hasHeader: boolean;
}

// --- Writing ---

export function toPlainText(columns: ClipboardColumn[], rows: string[][]): string {
    // Same rules as Excel and Sheets: quotes around a cell with a tab, line
    // break or quote in it, and quotes inside those doubled.
    const quote = (text: string) => (/[\t\r\n"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
    return [columns.map((column) => column.name), ...rows].map((row) => row.map(quote).join('\t')).join('\n');
}

export function toHtml(columns: ClipboardColumn[], rows: string[][]): string {
    const escape = (text: string) =>
        text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll(/\r?\n/g, '<br>');
    // Google Docs and Word only draw the lines a table asks for, and Docs only
    // looks at the cells for that. The color is for dark mode: without one, the
    // browser can fill in its own, and white text can't be seen on a white page.
    const style = 'color:#000000;border:1px solid #000000;padding:4px 8px;text-align:left';
    const line = (cells: string[], tag: string) => `<tr>${cells.map((cell) => `<${tag} style="${style}">${escape(cell)}</${tag}>`).join('')}</tr>`;
    return `<table border="1" style="border-collapse:collapse"><thead>${line(columns.map((column) => column.name), 'th')}</thead><tbody>${rows.map((row) => line(row, 'td')).join('')}</tbody></table>`;
}

// --- Remembering what was copied ---

// The clipboard only carries text to other apps. What gets lost in that, the
// column types, option colors and which rows were cut, waits here, and is used
// when what's being pasted is still that same text.
const STORAGE_KEY = 'copiedRows';
const normalize = (text: string) => text.replaceAll('\r\n', '\n').trimEnd();

export function rememberCopy(text: string, copied: CopiedRows) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ text: normalize(text), copied }));
    } catch {
        // Full or turned off. Pasting still works, like from any other app.
        forgetCopy();
    }
}

export function forgetCopy() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Nothing was stored either then.
    }
}

function readCopy(): { text: string; copied: CopiedRows } | null {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    } catch {
        return null;
    }
}

export function recallCopy(text: string): CopiedRows | null {
    const saved = readCopy();
    return saved && saved.text === normalize(text) ? saved.copied : null;
}

// Turns a cut into a copy. Without an entry it's for all of them, otherwise
// only if that row was cut: it's being changed, and pasting the older version
// and then deleting this one would lose the change.
export function cancelCut(entryId?: string): boolean {
    const saved = readCopy();
    if (!saved?.copied.cut || (entryId && !saved.copied.cut.entryIds.includes(entryId))) return false;
    rememberCopy(saved.text, { ...saved.copied, cut: null });
    return true;
}

// --- Reading what comes from other apps ---

function readHtmlTable(html: string): OutsideTable | null {
    // Parsing this way doesn't run scripts or load images.
    const table = new DOMParser().parseFromString(html, 'text/html').querySelector('table');
    if (!table) return null;
    const rows: string[][] = [];
    // How many more rows a merged cell still covers, by column.
    const covered: number[] = [];
    for (const row of table.rows) {
        const cells: string[] = [];
        const skipCovered = () => {
            while (covered[cells.length] > 0) {
                covered[cells.length] -= 1;
                cells.push('');
            }
        };
        for (const cell of row.cells) {
            skipCovered();
            cell.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
            const text = (cell.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
            for (let i = 0; i < Math.min(cell.colSpan, 100); i++) {
                covered[cells.length] = cell.rowSpan - 1;
                cells.push(i === 0 ? text : '');
            }
        }
        skipCovered();
        rows.push(cells);
    }
    const firstRow = table.rows[0];
    return { rows, hasHeader: !!firstRow && [...firstRow.cells].some((cell) => cell.tagName === 'TH') };
}

function readTabs(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let position = 0;
    while (true) {
        // A cell in quotes can have tabs and line breaks in it.
        const quoted = text.slice(position).match(/^"((?:[^"]|"")*)"(?=[\t\n]|$)/);
        const cell = quoted?.[0] ?? text.slice(position).match(/^[^\t\n]*/)![0];
        row.push(quoted ? quoted[1].replaceAll('""', '"') : cell);
        position += cell.length;
        if (text[position] !== '\t') {
            rows.push(row);
            row = [];
        }
        if (position >= text.length) return rows;
        position += 1;
    }
}

// A table the way Notion and other markdown apps write it as plain text.
function readMarkdownTable(text: string): OutsideTable | null {
    const lines = text.trim().split('\n').map((line) => line.trim());
    if (lines.length < 2 || !lines.every((line) => /^\|.*\|$/.test(line))) return null;
    const rows = lines.map((line) =>
        // A | that's part of the text is written as \|.
        line.slice(1, -1).replaceAll('\\|', '\0').split('|').map((cell) => cell.trim().replaceAll('\0', '|')));
    const hasDivider = rows[1].every((cell) => /^:?-+:?$/.test(cell));
    return { rows: hasDivider ? rows.filter((_, index) => index !== 1) : rows, hasHeader: hasDivider };
}

// What was copied in another app, as a table. Plain lines become one column.
export function readOutsideTable(html: string, plainText: string): OutsideTable | null {
    const text = normalize(plainText);
    const found = (html && readHtmlTable(html)) || readMarkdownTable(text) || { rows: readTabs(text), hasHeader: false };
    const rows = found.rows.filter((row) => row.some((cell) => cell.trim()));
    if (rows.length === 0) return null;
    const width = Math.max(...rows.map((row) => row.length));
    return { ...found, rows: rows.map((row) => [...row, ...Array<string>(width - row.length).fill('')]) };
}

export const isSameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function looksLikeHeader(table: OutsideTable, properties: Property[]): boolean {
    return table.hasHeader || table.rows[0].some((cell) => cell.trim() && properties.some((prop) => isSameName(prop.name, cell)));
}

// --- Deciding what goes where ---

export interface PasteColumn {
    // The column on the board it goes in, null for one that isn't there yet.
    propertyId: string | null;
    name: string;
    type: PropertyType;
    options: ClipboardColumn['options'];
    // One for each row, already in the form lib/cell-text.ts reads back.
    cells: string[];
}

export interface PastePlan {
    rowCount: number;
    columns: PasteColumn[];
    // How many values can't go in their column, like a word in a number column.
    unfitCount: number;
}

// `columns` is null for a table without column names, which goes by position.
export function planPaste(
    columns: ClipboardColumn[] | null,
    rows: string[][],
    properties: Property[]
): PastePlan {
    const source: ClipboardColumn[] = columns
        ?? (rows[0] ?? []).map((_, index) => ({ name: properties[index]?.name ?? `Column ${index + 1}`, type: null, options: [] }));

    const targets: (Property | undefined)[] = source.map((_, index) => (columns ? undefined : properties[index]));
    if (columns) {
        const taken = new Set<string>();
        // Same name and type goes first, for boards with two alike columns.
        for (const needsSameType of [true, false]) {
            source.forEach((column, index) => {
                if (targets[index] || !column.name.trim()) return;
                const match = properties.find((prop) =>
                    !taken.has(prop.id) && isSameName(prop.name, column.name) && (!needsSameType || prop.type === column.type));
                if (match) {
                    taken.add(match.id);
                    targets[index] = match;
                }
            });
        }
    }

    let unfitCount = 0;
    const planned = source.flatMap((column, index): PasteColumn[] => {
        const texts = rows.map((row) => row[index] ?? '');
        // A column with nothing in it isn't worth asking about.
        if (!texts.some((text) => text.trim())) return [];
        const type = targets[index]?.type ?? column.type ?? guessType(texts);
        const cells = fitColumn(type, texts).map((cell) => {
            if (cell === null) unfitCount += 1;
            return cell ?? '';
        });
        return [{
            propertyId: targets[index]?.id ?? null,
            name: targets[index]?.name ?? (column.name.trim() || `Column ${index + 1}`),
            type,
            options: column.options,
            cells,
        }];
    });
    return { rowCount: rows.length, columns: planned, unfitCount };
}

export function getClipboardColumns(properties: Property[], propertyOptions: PropertyOption[]): ClipboardColumn[] {
    return properties.map((prop) => ({
        name: prop.name,
        type: prop.type,
        options: propertyOptions
            .filter((option) => option.property_id === prop.id)
            .map(({ label, color }) => ({ label, color })),
    }));
}
