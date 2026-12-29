'use client'

import { useRef, useState } from 'react';
import type { Property, PropertyOption, CellValue, PropertyType } from '@/lib/types';
import { addProperty, deleteEntry, updateCellValue } from '@/lib/actions/boards';
import { TextCell } from '@/components/cell-inputs/text-cell';
import { NumberCell } from '@/components/cell-inputs/number-cell';
import { DateCell } from '@/components/cell-inputs/date-cell';
import { BooleanCell } from '@/components/cell-inputs/boolean-cell';
import { SelectCell } from '@/components/cell-inputs/select-cell';
import { GradeCell } from '@/components/cell-inputs/grade-cell';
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

// The type and value arguments updateCellValue takes.
type SaveArgs = Parameters<typeof updateCellValue>;

interface EntryPanelProps {
    entryId: string | null;
    boardId: string;
    properties: Property[];
    propertyOptions: PropertyOption[];
    cellValues: CellValue[];
    onClose: () => void;
}

export function EntryPanel({ entryId, boardId, properties, propertyOptions, cellValues, onClose }: EntryPanelProps) {
    const { attempt, showLimit } = useLimits();
    const contentRef = useRef<HTMLDivElement>(null);
    // The latest save for each property. Only the latest matters, so fixing
    // a value that failed to save also clears that failure.
    const saves = useRef(new Map<string, ReturnType<typeof updateCellValue>>());
    const [busy, setBusy] = useState<'saving' | 'cancelling' | 'adding' | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    function save(propertyId: string, type: SaveArgs[3], value: SaveArgs[4]) {
        if (!entryId) return;
        const request = updateCellValue(boardId, entryId, propertyId, type, value);
        // Failures are reported when the panel closes. This only stops the
        // browser from logging them as unhandled before that.
        request.catch(() => {});
        saves.current.set(propertyId, request);
    }

    function close() {
        saves.current.clear();
        setErrorMessage(null);
        onClose();
    }

    // Used by the Save button, and by clicking away, the X and Escape.
    async function saveAndClose() {
        if (busy) return;
        // Inputs save when they lose focus, which closing with Escape
        // wouldn't trigger by itself.
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && contentRef.current?.contains(focused)) {
            focused.blur();
        }

        setBusy('saving');
        const results = await Promise.allSettled(saves.current.values());
        setBusy(null);
        const limited = results.map((result) => result.status === 'fulfilled' ? result.value : null).find(isLimited);
        if (limited) {
            showLimit(limited.limit);
        }
        if (limited || results.some((result) => result.status === 'rejected')) {
            // Forgotten once shown, so it can't block closing a second time.
            saves.current.clear();
            setErrorMessage("Some of this entry didn't save. Change the value and try again, or close the panel to leave it as it is.");
            return;
        }
        close();
    }

    // The row is created as soon as the panel opens, so cancelling means
    // deleting it again.
    async function cancel() {
        if (busy || !entryId) return;
        setBusy('cancelling');
        // Clicking Cancel still triggers a save on the input that was
        // focused. Let it finish first, so it can't arrive after the delete.
        await Promise.allSettled(saves.current.values());
        const removed = await attempt(() => deleteEntry(entryId, boardId), "Couldn't remove this entry");
        setBusy(null);
        if (removed.ok) {
            close();
        }
    }

    // For boards without any columns, where the panel would be empty.
    async function addFirstColumn() {
        if (busy) return;
        setBusy('adding');
        setErrorMessage(null);
        await attempt(() => addProperty(boardId, 'Name', 'text'), "Couldn't add a column");
        setBusy(null);
    }

    return (
        <Sheet open={!!entryId} onOpenChange={(open) => { if (!open) saveAndClose(); }}>
            <SheetContent side="right" ref={contentRef}>
                <SheetHeader>
                    <SheetTitle>Add A New Entry</SheetTitle>
                </SheetHeader>

                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-1">
                    {properties.length === 0 && (
                        <div className="flex flex-col items-start gap-3 px-4">
                            <p className="text-sm text-muted-foreground">
                                This board doesn&apos;t have any columns yet, so there&apos;s nothing to fill in.
                            </p>
                            <Button variant="outline" onClick={addFirstColumn} disabled={busy !== null}>
                                {busy === 'adding' ? 'Adding...' : 'Add a Name column'}
                            </Button>
                        </div>
                    )}
                    {properties.map((prop) => {
                        const cellValue = cellValues.find((cv) => cv.entry_id === entryId && cv.property_id === prop.id);
                        return (
                            <div key={prop.id} className="flex flex-col space-y-2 px-4">
                                <label>{prop.name}</label>
                                {(() => {
                                    switch (prop.type) {
                                        case 'text':
                                            return (
                                                <TextCell
                                                    value={cellValue?.value_text ?? null}
                                                    onChange={(newValue) => save(prop.id, 'text', newValue)}
                                                />
                                            );
                                        case 'number':
                                            return (
                                                <NumberCell
                                                    value={cellValue?.value_number ?? null}
                                                    onChange={(newValue) => save(prop.id, 'number', newValue)}
                                                />
                                            );
                                        case 'date':
                                            return (
                                                <DateCell
                                                    value={cellValue?.value_date ? new Date(cellValue.value_date) : null}
                                                    isDone={!!entryId && isEntryDone(entryId, properties, propertyOptions, cellValues)}
                                                    onChange={(newValue) => save(prop.id, 'date', newValue)}
                                                />
                                            );
                                        case 'boolean':
                                            return (
                                                <BooleanCell
                                                    value={cellValue?.value_boolean ?? null}
                                                    onChange={(newValue) => save(prop.id, 'boolean', newValue)}
                                                />
                                            );
                                        case 'select':
                                            return (
                                                <SelectCell
                                                    value={cellValue?.value_option_id ?? null}
                                                    options={propertyOptions.filter((opt) => opt.property_id === prop.id)}
                                                    onChange={(newValue) => save(prop.id, 'select', newValue)}
                                                />
                                            );
                                        case 'grade':
                                            return (
                                                <GradeCell
                                                    value={{ grade: cellValue?.value_grade ?? null, weight: cellValue?.value_weight ?? null }}
                                                    onChange={(newValue) => save(prop.id, 'grade', newValue)}
                                                />
                                            );
                                        default:
                                            return null;
                                    }
                                })()}
                            </div>
                        );
                    })}
                </div>

                <SheetFooter>
                    <p role="alert" className="text-sm text-destructive empty:hidden">{errorMessage}</p>
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={cancel} disabled={busy !== null}>
                            {busy === 'cancelling' ? 'Cancelling...' : 'Cancel'}
                        </Button>
                        <Button onClick={saveAndClose} disabled={busy !== null}>
                            {busy === 'saving' ? 'Saving...' : 'Save'}
                        </Button>
                    </div>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
