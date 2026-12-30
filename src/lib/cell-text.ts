import type { CellFields, CellInput } from '@/lib/cell-fields';
import type { PropertyOption, PropertyType } from '@/lib/types';

// Cells as text and back. Everything that's copied or pasted goes through
// here, so a cell looks the same in Noctus, a spreadsheet and a document.

const DAY_MS = 24 * 60 * 60 * 1000;

export function formatCell(type: PropertyType, cell: CellFields | undefined, options: PropertyOption[]): string {
    if (!cell) return '';
    switch (type) {
        case 'text':
            return cell.value_text ?? '';
        case 'number':
            return cell.value_number === null ? '' : String(cell.value_number);
        case 'date':
            // Stored as midnight UTC, see lib/due-date.ts.
            return cell.value_date ? new Date(cell.value_date).toISOString().slice(0, 10) : '';
        case 'boolean':
            return cell.value_boolean ? 'Yes' : '';
        case 'select':
            return options.find((option) => option.id === cell.value_option_id)?.label ?? '';
        case 'grade': {
            // Not "90 / 20", which anywhere else means 90 out of 20.
            const grade = cell.value_grade === null ? '' : `${cell.value_grade}%`;
            const weight = cell.value_weight === null ? '' : `(weight ${cell.value_weight}%)`;
            return [grade, weight].filter(Boolean).join(' ');
        }
    }
}

function parseNumber(text: string): number | null {
    // Commas only where they separate thousands. "3,5" is 3.5 in some
    // countries, better to say it doesn't fit than to make it 35.
    const plain = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replaceAll(',', '') : text;
    return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(plain) ? Number(plain) : null;
}

function parsePercent(text: string): number | null {
    return parseNumber(text.replace(/\s*%$/, ''));
}

// Midnight UTC, or null for something like February 30.
function toDate(year: number, month: number, day: number): Date | null {
    const date = new Date(Date.UTC(year, month - 1, day));
    return year >= 1000 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

function parseDate(text: string, isDayFirst: boolean): Date | null {
    const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T ])/);
    if (iso) return toDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

    const numeric = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:$|,? )/);
    if (numeric) {
        const [first, second, year] = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3])];
        const fullYear = year < 100 ? 2000 + year : year;
        return isDayFirst ? toDate(fullYear, second, first) : toDate(fullYear, first, second);
    }

    // Written out, like "December 30, 2026" or "Wed, 30 Dec 2026 11:59 PM".
    // Browsers find a date in nearly any text with a number in it ("Quiz 3"),
    // so it has to start like a date before they get to read it.
    if (/^([a-z]{3,9},? )?([a-z]{3,9}\.? \d{1,2}(st|nd|rd|th)?,? \d{4}|\d{1,2}(st|nd|rd|th)? [a-z]{3,9}\.?,? \d{4})\b/i.test(text)) {
        const date = new Date(text.replace(/(\d)(st|nd|rd|th)\b/i, '$1').replace(/\s*\(.*\)$/, ''));
        if (!isNaN(date.getTime())) return toDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
    }
    return null;
}

// Whether 3/4/2027 is the 3rd of April in this column. One date that can only
// be read one way settles it for all of them, otherwise it's whatever is
// usual where the person is.
function isDayFirst(texts: string[]): boolean {
    const pairs = texts.flatMap((text) => {
        const match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d/);
        return match ? [[Number(match[1]), Number(match[2])]] : [];
    });
    if (pairs.some(([first]) => first > 12)) return true;
    if (pairs.some(([, second]) => second > 12)) return false;
    const order = new Intl.DateTimeFormat().formatToParts(new Date(DAY_MS)).map((part) => part.type);
    // Year first, like in Canada, says nothing about which of the two it is.
    return order.indexOf('year') !== 0 && order.indexOf('day') < order.indexOf('month');
}

// Reads one cell. Null when it doesn't fit a column of this type. Select
// columns aren't handled here, their labels have to become options first.
export function parseCell(type: Exclude<PropertyType, 'select'>, text: string, dayFirst = false): NonNullable<CellInput> | null {
    const trimmed = text.trim();
    switch (type) {
        case 'text':
            return text;
        case 'number':
            return parseNumber(trimmed);
        case 'date':
            return parseDate(trimmed, dayFirst);
        case 'boolean':
            if (/^(yes|true|x|1|✓|✔|✅|☑|\[x\])$/i.test(trimmed)) return true;
            if (/^(no|false|0|☐|\[ ?\])$/i.test(trimmed)) return false;
            return null;
        case 'grade': {
            const match = trimmed.match(/^([^()]*?)\s*(?:\(weight ([^()]+)\))?$/i);
            if (!match) return null;
            const grade = match[1] ? parsePercent(match[1]) : null;
            const weight = match[2] ? parsePercent(match[2]) : null;
            if ((match[1] && grade === null) || (match[2] && weight === null)) return null;
            return { grade, weight };
        }
    }
}

// Rewrites a column of text the way formatCell would, with null for what
// doesn't fit. This happens in the browser, because reading 3/4/2027 depends
// on where the person is and the server doesn't know that.
export function fitColumn(type: PropertyType, texts: string[]): (string | null)[] {
    const dayFirst = type === 'date' && isDayFirst(texts.map((text) => text.trim()));
    return texts.map((text) => {
        if (!text.trim()) return '';
        if (type === 'text') return text;
        if (type === 'select') return text.trim();
        const value = parseCell(type, text, dayFirst);
        if (value === null) return null;
        return value instanceof Date ? value.toISOString().slice(0, 10) : text.trim();
    });
}

// What a new column for this text should be. Only a number or a date when
// everything in it is one, and nothing gets lost: "007" stays a text.
export function guessType(texts: string[]): PropertyType {
    const filled = texts.map((text) => text.trim()).filter(Boolean);
    if (filled.length === 0) return 'text';
    if (filled.every((text) => String(Number(text)) === text)) return 'number';
    return fitColumn('date', filled).every((date) => date !== null) ? 'date' : 'text';
}
