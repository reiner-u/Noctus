'use client'

import { useRef, useState } from 'react';
import type { Property, PropertyOption, CellValue } from '@/lib/types';
import { saveEntry } from '@/lib/actions/boards';
import { EMPTY_CELL, hasCellData, toCellFields, type CellFields, type CellInput } from '@/lib/cell-fields';
import { TextCell } from '@/components/cell-inputs/text-cell';
import { NumberCell } from '@/components/cell-inputs/number-cell';
import { DateCell } from '@/components/cell-inputs/date-cell';
import { BooleanCell } from '@/components/cell-inputs/boolean-cell';
import { SelectCell } from '@/components/cell-inputs/select-cell';
import { GradeCell } from '@/components/cell-inputs/grade-cell';
import { NewColumnForm } from '@/components/new-column-form';
import { useLimits } from '@/components/limits-context';
import { isLimited } from '@/lib/limits';
import { isEntryDone } from '@/lib/entry-status';
import { Button } from '@/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';

interface EntryPanelProps {
    // Always a blank row. Rows with something in them are edited in the table.
    entryId: string | null;
    boardId: string;
    properties: Property[];
    propertyOptions: PropertyOption[];
    onClose: () => void;
}

export function EntryPanel({ entryId, boardId, properties, propertyOptions, onClose }: EntryPanelProps) {
    const { showLimit } = useLimits();
    const contentRef = useRef<HTMLDivElement>(null);
    // What's been filled in so far, by property id. Nothing is saved until
    // the panel closes, so cancelling only has to forget this. The ref is for
    // saveAndClose, which needs a value that came in a moment earlier, before
    // React has rendered again with the new state.
    const [drafts, setDrafts] = useState<Record<string, CellFields>>({});
    const latestDrafts = useRef(drafts);
    const [isSaving, setIsSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    function updateDrafts(newDrafts: Record<string, CellFields>) {
        latestDrafts.current = newDrafts;
        setDrafts(newDrafts);
    }

    function setDraft(property: Property, value: CellInput) {
        updateDrafts({ ...latestDrafts.current, [property.id]: toCellFields(property.type, value) });
    }

    function close() {
        updateDrafts({});
        setErrorMessage(null);
        onClose();
    }

    // Used by the Save button, and by clicking away, the X and Escape.
    async function saveAndClose() {
        if (isSaving || !entryId) return;
        // Inputs hand over their value when they lose focus, which closing
        // with Escape wouldn't trigger by itself.
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && contentRef.current?.contains(focused)) {
            focused.blur();
        }

        const cells = Object.entries(latestDrafts.current)
            .filter(([, fields]) => hasCellData(fields))
            .map(([propertyId, fields]) => ({ propertyId, fields }));
        if (cells.length === 0) {
            close();
            return;
        }

        setIsSaving(true);
        setErrorMessage(null);
        let saved = false;
        try {
            const result = await saveEntry(boardId, entryId, cells);
            if (isLimited(result)) {
                showLimit(result.limit);
            } else {
                saved = true;
            }
        } catch (error) {
            console.error("Couldn't save the entry:", error);
        }
        setIsSaving(false);
        if (saved) {
            close();
        } else {
            setErrorMessage("This entry didn't save. Change it or try again, or press Cancel to leave the row empty.");
        }
    }

    const isDone = !!entryId && isEntryDone(
        entryId,
        properties,
        propertyOptions,
        Object.entries(drafts).map(([propertyId, fields]) => ({ ...fields, entry_id: entryId, property_id: propertyId }) as CellValue)
    );

    function renderInput(property: Property) {
        const cell = drafts[property.id] ?? EMPTY_CELL;
        const onChange = (value: CellInput) => setDraft(property, value);
        switch (property.type) {
            case 'text':
                return <TextCell value={cell.value_text} onChange={onChange} />;
            case 'number':
                return <NumberCell value={cell.value_number} onChange={onChange} />;
            case 'date':
                return <DateCell value={cell.value_date ? new Date(cell.value_date) : null} isDone={isDone} onChange={onChange} />;
            case 'boolean':
                return <BooleanCell value={cell.value_boolean} onChange={onChange} />;
            case 'select':
                return (
                    <SelectCell
                        value={cell.value_option_id}
                        options={propertyOptions.filter((opt) => opt.property_id === property.id)}
                        onChange={onChange}
                    />
                );
            case 'grade':
                return <GradeCell value={{ grade: cell.value_grade, weight: cell.value_weight }} onChange={onChange} />;
            default:
                return null;
        }
    }

    return (
        <Sheet open={!!entryId} onOpenChange={(open) => { if (!open) saveAndClose(); }}>
            <SheetContent side="right" ref={contentRef} aria-describedby={undefined}>
                <SheetHeader>
                    <SheetTitle>Edit Entry</SheetTitle>
                </SheetHeader>

                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-1">
                    {properties.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                            This board doesn&apos;t have any columns yet. Add one to have something to fill in.
                        </p>
                    )}
                    {properties.map((property) => (
                        <div key={property.id} className="flex flex-col space-y-2">
                            <label>{property.name}</label>
                            {renderInput(property)}
                        </div>
                    ))}
                    <NewColumnForm boardId={boardId} startOpen={properties.length === 0} />
                </div>

                <SheetFooter>
                    <p role="alert" className="text-sm text-destructive empty:hidden">{errorMessage}</p>
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={close} disabled={isSaving}>
                            Cancel
                        </Button>
                        <Button onClick={saveAndClose} disabled={isSaving}>
                            {isSaving ? 'Saving...' : 'Save'}
                        </Button>
                    </div>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
