import type { Property, PropertyOption, CellValue } from '@/lib/types';

// Has to match the whole label, so "Not Completed" and "Incomplete"
// don't count as finished.
const DONE_LABEL = /^(done|completed?|finished|submitted|handed in|turned in)$/i;

// Whether a row counts as finished. Boards are dynamic so there's no
// guaranteed Progress column, this looks for either a select column set
// to an option like "Completed", or a ticked checkbox column with a name
// like "Done".
export function isEntryDone(
    entryId: string,
    properties: Property[],
    propertyOptions: PropertyOption[],
    cellValues: CellValue[]
): boolean {
    return cellValues.some((cv) => {
        if (cv.entry_id !== entryId) return false;
        if (cv.value_option_id !== null) {
            const option = propertyOptions.find((opt) => opt.id === cv.value_option_id);
            return !!option && DONE_LABEL.test(option.label.trim());
        }
        if (cv.value_boolean) {
            const property = properties.find((p) => p.id === cv.property_id);
            return !!property && DONE_LABEL.test(property.name.trim());
        }
        return false;
    });
}
