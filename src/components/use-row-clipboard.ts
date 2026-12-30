'use client'

import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import type { CellValue, Property, PropertyOption } from '@/lib/types';
import { moveRowsToEnd, pasteRows, updateCellValue } from '@/lib/actions/boards';
import { useLimits } from '@/components/limits-context';
import { fitColumn, formatCell } from '@/lib/cell-text';
import {
    cancelCut,
    getClipboardColumns,
    isSameName,
    looksLikeHeader,
    planPaste,
    readOutsideTable,
    recallCopy,
    rememberCopy,
    toHtml,
    toPlainText,
    type ClipboardColumn,
    type CutRows,
    type PasteColumn,
} from '@/lib/clipboard-table';

// Something to paste that needs an answer first, see PasteDialog.
export interface PendingPaste {
    // Null for a table from another app, whose first row may be the names.
    columns: ClipboardColumn[] | null;
    rows: string[][];
    startsWithHeader: boolean;
    cut: CutRows | null;
}

interface RowClipboardOptions {
    boardId: string;
    boardTitle: string;
    properties: Property[];
    propertyOptions: PropertyOption[];
    cellValues: CellValue[];
    // In the order they're on screen.
    selectedIds: string[];
    onClearSelection: () => void;
    // Shows placeholders for this many rows, 0 when they're done.
    onExpectRows: (count: number) => void;
}

const NOTICE_MS = 5000;
const OVERLAYS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

const countRows = (count: number) => `${count} row${count === 1 ? '' : 's'}`;

function isTextField(element: Element | null): element is HTMLInputElement | HTMLTextAreaElement {
    return element instanceof HTMLTextAreaElement
        || (element instanceof HTMLInputElement && element.type !== 'checkbox');
}

function hasSelectedText(field: HTMLInputElement | HTMLTextAreaElement): boolean {
    // Number and date fields don't say what's selected in them.
    return field.selectionStart === null
        ? !!window.getSelection()?.toString()
        : field.selectionStart !== field.selectionEnd;
}

// For the buttons. Copying this way also works on phones, and lets the same
// text and table go in as with the keyboard.
function copyWithoutKeyboard(write: (data: DataTransfer) => void): boolean {
    let isWritten = false;
    const onCopy = (event: ClipboardEvent) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.clipboardData) return;
        write(event.clipboardData);
        isWritten = true;
    };
    // Safari only copies when something is selected.
    const field = document.createElement('textarea');
    field.value = ' ';
    field.readOnly = true;
    field.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(field);
    field.select();
    document.addEventListener('copy', onCopy, { capture: true });
    try {
        document.execCommand('copy');
    } finally {
        document.removeEventListener('copy', onCopy, { capture: true });
        field.remove();
    }
    return isWritten;
}

export function useRowClipboard({
    boardId,
    boardTitle,
    properties,
    propertyOptions,
    cellValues,
    selectedIds,
    onClearSelection,
    onExpectRows,
}: RowClipboardOptions) {
    const { attempt } = useLimits();
    const [notice, setNotice] = useState<string | null>(null);
    const [pending, setPending] = useState<PendingPaste | null>(null);
    // Rows of this board that will go away once they're pasted.
    const [cutIds, setCutIds] = useState<ReadonlySet<string>>(new Set());
    const isPasting = useRef(false);

    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(null), NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice]);

    // For every change to a cell. A cut row that's changed stays where it is,
    // or pasting would bring back the old version and delete the new one.
    const keepCutRow = useCallback((entryId: string) => {
        if (cancelCut(entryId)) setCutIds(new Set());
    }, []);

    // --- Copying ---

    function writeRows(data: DataTransfer, isCut: boolean) {
        const columns = getClipboardColumns(properties, propertyOptions);
        const cells = new Map(cellValues.map((cell) => [`${cell.entry_id} ${cell.property_id}`, cell]));
        const rows = selectedIds.map((entryId) =>
            properties.map((prop) => formatCell(prop.type, cells.get(`${entryId} ${prop.id}`), propertyOptions)));
        const text = toPlainText(columns, rows);
        data.setData('text/plain', text);
        data.setData('text/html', toHtml(columns, rows));
        rememberCopy(text, { columns, rows, cut: isCut ? { boardId, boardTitle, entryIds: selectedIds } : null });
        setCutIds(new Set(isCut ? selectedIds : []));
        setNotice(isCut
            ? `Cut ${countRows(rows.length)}. Nothing is removed until you paste on a board.`
            : `Copied ${countRows(rows.length)}. Paste on any board, or in another app.`);
        onClearSelection();
    }

    function copyRows(isCut: boolean) {
        if (!copyWithoutKeyboard((data) => writeRows(data, isCut))) {
            setNotice(`This browser didn't allow that. Try ${isCut ? 'Cmd+X or Ctrl+X' : 'Cmd+C or Ctrl+C'} instead.`);
        }
    }

    // What a copy would take right now, null to leave it to the browser.
    function getCopySource(isCut: boolean): 'rows' | { cell: string } | null {
        const active = document.activeElement;
        if (active?.closest(OVERLAYS)) return null;
        const isInCell = !!active?.closest('[data-entry-id]');
        if (isTextField(active)) {
            return !isCut && isInCell && active.value && !hasSelectedText(active) ? { cell: active.value } : null;
        }
        // Text on the page itself. What's still selected in a field that no
        // longer has the focus counts as collapsed.
        if (window.getSelection()?.isCollapsed === false) return null;
        if (selectedIds.length > 0) return 'rows';
        if (isCut || !isInCell) return null;
        if (active instanceof HTMLInputElement) return { cell: active.checked ? 'Yes' : 'No' };
        return active?.getAttribute('role') === 'combobox' ? { cell: active.textContent ?? '' } : null;
    }

    function handleCopy(event: ClipboardEvent, isCut: boolean) {
        const source = getCopySource(isCut);
        if (!source || !event.clipboardData) return;
        event.preventDefault();
        if (source === 'rows') {
            writeRows(event.clipboardData, isCut);
        } else {
            event.clipboardData.setData('text/plain', source.cell);
        }
    }

    // --- Pasting ---

    async function savePaste(rowCount: number, columns: PasteColumn[], cut: CutRows | null) {
        if (isPasting.current) return;
        isPasting.current = true;
        setPending(null);
        onExpectRows(rowCount);
        const pasted = await attempt(() => pasteRows(boardId, rowCount, columns, cut), "Couldn't paste the rows");
        isPasting.current = false;
        startTransition(() => onExpectRows(0));
        if (!pasted.ok) return;
        // From here on it's a copy, those rows can only be moved once.
        if (cut) cancelCut();
        setNotice(pasted.value.originalsLeft
            ? `Pasted ${countRows(rowCount)}, but the originals on "${cut?.boardTitle}" couldn't be removed.`
            : `Pasted ${countRows(rowCount)}.`);
    }

    async function moveWithinBoard(cut: CutRows) {
        if (isPasting.current) return;
        isPasting.current = true;
        const moved = await attempt(() => moveRowsToEnd(boardId, cut.entryIds), "Couldn't move the rows");
        isPasting.current = false;
        if (!moved.ok) return;
        cancelCut();
        setCutIds(new Set());
        setNotice(`Moved ${countRows(cut.entryIds.length)} to the end.`);
    }

    // Pastes right away when everything has a place to go, and asks otherwise.
    function startPaste(paste: PendingPaste) {
        const hasNames = paste.columns !== null || paste.startsWithHeader;
        const names = paste.columns ?? paste.rows[0].map((name) => ({ name, type: null, options: [] }));
        const rows = paste.columns ? paste.rows : paste.rows.slice(1);
        if (hasNames && rows.length > 0) {
            const plan = planPaste(names, rows, properties);
            const fits = plan.unfitCount === 0 && plan.columns.every((column) => column.propertyId);
            if (fits && (paste.columns || plan.columns.length > 0)) {
                savePaste(plan.rowCount, plan.columns, paste.cut);
                return;
            }
        }
        setPending(paste);
    }

    // Returns whether it was something to paste as rows.
    function pasteAsRows(html: string, text: string, needsTable: boolean): boolean {
        const copied = recallCopy(text);
        if (copied) {
            if (copied.cut?.boardId === boardId) {
                moveWithinBoard(copied.cut);
            } else {
                startPaste({ columns: copied.columns, rows: copied.rows, startsWithHeader: false, cut: copied.cut });
            }
            return true;
        }
        const table = readOutsideTable(html, text);
        if (!table || (needsTable && table.rows[0].length < 2)) return false;
        startPaste({ columns: null, rows: table.rows, startsWithHeader: looksLikeHeader(table, properties), cut: null });
        return true;
    }

    // A single value into the date, checkbox or select that has the focus.
    // Returns whether it's one of those.
    function pasteInCell(active: Element, text: string): boolean {
        const value = text.trim();
        if (active instanceof HTMLInputElement && active.type === 'date') {
            const date = fitColumn('date', [value])[0];
            // It's saved when the focus leaves, like a date that was typed.
            if (date) active.value = date;
            else setNotice("That's not a date Noctus can read.");
            return true;
        }
        if (active instanceof HTMLInputElement && active.type === 'checkbox') {
            if (/^(yes|no)$/i.test(value) && active.checked !== /^yes$/i.test(value)) active.click();
            return true;
        }
        const propertyId = active.closest('[data-property-id]')?.getAttribute('data-property-id');
        const entryId = active.closest('[data-entry-id]')?.getAttribute('data-entry-id');
        if (active.getAttribute('role') !== 'combobox' || !propertyId || !entryId) return false;
        const option = propertyOptions.find((opt) => opt.property_id === propertyId && isSameName(opt.label, value));
        if (option) {
            keepCutRow(entryId);
            attempt(() => updateCellValue(boardId, entryId, propertyId, 'select', option.id), "Couldn't save that change");
        } else {
            setNotice(`"${value.slice(0, 40)}" isn't one of this column's options.`);
        }
        return true;
    }

    function handlePaste(event: ClipboardEvent) {
        const active = document.activeElement;
        if (pending || active?.closest(OVERLAYS) || !event.clipboardData) return;
        const isInCell = !!active?.closest('[data-entry-id]');
        const isTyping = isTextField(active);
        // A title, a filter or a column name.
        if (isTyping && !isInCell) return;

        const html = event.clipboardData.getData('text/html');
        const text = event.clipboardData.getData('text/plain');
        if (pasteAsRows(html, text, isInCell) || (isInCell && active && pasteInCell(active, text))) {
            event.preventDefault();
        }
    }

    async function pasteWithoutKeyboard() {
        let html = '';
        let text = '';
        try {
            for (const item of await navigator.clipboard.read()) {
                if (item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
                if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
            }
        } catch {
            setNotice("This browser didn't allow that. Try Cmd+V or Ctrl+V instead.");
            return;
        }
        if (!pasteAsRows(html, text, false)) {
            setNotice("There's nothing to paste. Copy some rows or a table first.");
        }
    }

    function handleKeyDown(event: KeyboardEvent) {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        const active = document.activeElement;
        if (isTextField(active) || active?.closest(OVERLAYS)) return;
        onClearSelection();
        if (cutIds.size > 0) {
            cancelCut();
            setCutIds(new Set());
            setNotice(null);
        }
    }

    // Runs after every render, so these always see the latest rows.
    useEffect(() => {
        const listeners: { [K in 'copy' | 'cut' | 'paste' | 'keydown']: (event: DocumentEventMap[K]) => void } = {
            copy: (event) => handleCopy(event, false),
            cut: (event) => handleCopy(event, true),
            paste: handlePaste,
            keydown: handleKeyDown,
        };
        // Safari asks first whether there's anything to copy when nothing on
        // the page is selected, and saying yes works by cancelling this.
        const beforeCopy = (event: Event) => { if (getCopySource(false)) event.preventDefault(); };
        const beforeCut = (event: Event) => { if (getCopySource(true)) event.preventDefault(); };
        const all = Object.entries({ ...listeners, beforecopy: beforeCopy, beforecut: beforeCut }) as [string, EventListener][];
        all.forEach(([name, listener]) => document.addEventListener(name, listener));
        return () => all.forEach(([name, listener]) => document.removeEventListener(name, listener));
    });

    return { notice, pending, cutIds, copyRows, pasteWithoutKeyboard, savePaste, keepCutRow, cancelPaste: () => setPending(null) };
}
