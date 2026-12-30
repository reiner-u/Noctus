import type { CellValue, PropertyType } from '@/lib/types';

// What can be put in a cell. Grades are two numbers saved together.
export type CellInput = string | number | Date | boolean | null | { grade: number | null; weight: number | null };

// The typed columns of cell_values. A cell only ever uses the ones that match
// its property's type, the rest stay null.
export type CellFields = Pick<
    CellValue,
    'value_text' | 'value_number' | 'value_date' | 'value_boolean' | 'value_option_id' | 'value_grade' | 'value_weight'
>;

export const EMPTY_CELL: CellFields = {
    value_text: null,
    value_number: null,
    value_date: null,
    value_boolean: null,
    value_option_id: null,
    value_grade: null,
    value_weight: null,
};

export function toCellFields(type: PropertyType, value: CellInput): CellFields {
    switch (type) {
        case 'text':
            return { ...EMPTY_CELL, value_text: value as string | null };
        case 'number':
            return { ...EMPTY_CELL, value_number: value as number | null };
        case 'date':
            return { ...EMPTY_CELL, value_date: (value as Date | null)?.toISOString() ?? null };
        case 'boolean':
            return { ...EMPTY_CELL, value_boolean: value as boolean | null };
        case 'select':
            return { ...EMPTY_CELL, value_option_id: value as string | null };
        case 'grade': {
            const { grade, weight } = value as { grade: number | null; weight: number | null };
            return { ...EMPTY_CELL, value_grade: grade, value_weight: weight };
        }
    }
}

// Whether there's anything to see in a cell. Clearing a text cell saves an
// empty text and unticking a checkbox saves false, and both look the same as
// a cell that was never touched, so neither counts. A 0 does.
export function hasCellData(cell: CellFields): boolean {
    return !!cell.value_text
        || cell.value_number !== null
        || cell.value_date !== null
        || cell.value_boolean === true
        || cell.value_option_id !== null
        || cell.value_grade !== null
        || cell.value_weight !== null;
}
