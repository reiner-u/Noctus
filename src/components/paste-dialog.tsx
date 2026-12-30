'use client'

import { useState } from 'react';
import type { Property } from '@/lib/types';
import type { PendingPaste } from '@/components/use-row-clipboard';
import { planPaste, type CutRows, type PasteColumn } from '@/lib/clipboard-table';
import { Button } from '@/components/ui/button';
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface PasteDialogProps {
    // Only rendered while there's something to ask.
    paste: PendingPaste;
    properties: Property[];
    onPaste: (rowCount: number, columns: PasteColumn[], cut: CutRows | null) => void;
    onCancel: () => void;
}

const listNames = (columns: PasteColumn[]) => columns.map((column) => column.name).join(', ');

export function PasteDialog({ paste, properties, onPaste, onCancel }: PasteDialogProps) {
    const [hasHeader, setHasHeader] = useState(paste.startsWithHeader);
    const [addsColumns, setAddsColumns] = useState(true);

    const isFromOutside = paste.columns === null;
    const names = paste.columns
        ?? (hasHeader ? paste.rows[0].map((name) => ({ name, type: null, options: [] })) : null);
    const rows = isFromOutside && hasHeader ? paste.rows.slice(1) : paste.rows;
    const plan = planPaste(names, rows, properties);

    const matching = plan.columns.filter((column) => column.propertyId);
    const missing = plan.columns.filter((column) => !column.propertyId);
    const pasted = addsColumns ? plan.columns : matching;
    const losesData = plan.unfitCount > 0 || (missing.length > 0 && !addsColumns);
    const plural = missing.length === 1 ? 'column' : 'columns';

    return (
        <AlertDialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
            <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                <AlertDialogTitle>Paste {rows.length} {rows.length === 1 ? 'row' : 'rows'}?</AlertDialogTitle>
                <AlertDialogDescription>
                    {matching.length > 0
                        ? `Goes in ${listNames(matching)}.`
                        : 'None of the columns are on this board yet.'}
                    {' '}The rows are added at the end, nothing that&apos;s here changes.
                </AlertDialogDescription>

                {isFromOutside && (
                    <label className="flex items-start gap-2">
                        <input
                            type="checkbox"
                            checked={hasHeader}
                            onChange={(e) => setHasHeader(e.target.checked)}
                            className="mt-0.5"
                        />
                        <span className="min-w-0 break-words">
                            The first row has the column names
                            <span className="block text-xs text-muted-foreground">{paste.rows[0].filter(Boolean).join(', ').slice(0, 120)}</span>
                        </span>
                    </label>
                )}

                {missing.length > 0 && (
                    <fieldset className="flex flex-col gap-2">
                        <legend className="mb-2 break-words">
                            {missing.length} {plural} without a match here: {listNames(missing)}
                        </legend>
                        <label className="flex items-center gap-2">
                            <input type="radio" name="missing" checked={addsColumns} onChange={() => setAddsColumns(true)} />
                            Add {missing.length === 1 ? 'it' : 'them'} to this board
                        </label>
                        <label className="flex items-center gap-2">
                            <input type="radio" name="missing" checked={!addsColumns} onChange={() => setAddsColumns(false)} />
                            Leave {missing.length === 1 ? 'it' : 'them'} out
                        </label>
                    </fieldset>
                )}

                {plan.unfitCount > 0 && (
                    <p>
                        {plan.unfitCount} {plan.unfitCount === 1 ? "value doesn't" : "values don't"} fit the type of{' '}
                        {plan.unfitCount === 1 ? 'its' : 'their'} column, like a word in a number column, and will be left empty.
                    </p>
                )}
                {paste.cut && losesData && (
                    <p className="text-destructive">
                        These rows were cut, so what&apos;s left out is deleted from &quot;{paste.cut.boardTitle}&quot; too. Copy them instead to keep it.
                    </p>
                )}

                <AlertDialogFooter>
                    <AlertDialogCancel asChild>
                        <Button variant="outline">Cancel</Button>
                    </AlertDialogCancel>
                    <Button
                        disabled={rows.length === 0 || pasted.length === 0}
                        onClick={() => onPaste(rows.length, pasted, paste.cut)}
                    >
                        Paste
                    </Button>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
