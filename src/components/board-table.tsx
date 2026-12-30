'use client'

import { useMemo, useState, useCallback, useRef, startTransition, Fragment } from 'react';
import {
    useReactTable,
    getCoreRowModel,
    getSortedRowModel,
    getFilteredRowModel,
    filterFns,
    flexRender,
    type ColumnDef,
    type FilterFn,
    type SortingState,
    type ColumnFiltersState,
    type Row,
}from '@tanstack/react-table';
import type { Property, PropertyOption, BoardEntry, CellValue } from '@/lib/types';
import { TextCell } from '@/components/cell-inputs/text-cell';
import { NumberCell } from '@/components/cell-inputs/number-cell';
import { DateCell } from '@/components/cell-inputs/date-cell';
import { BooleanCell } from '@/components/cell-inputs/boolean-cell';
import { SelectCell } from '@/components/cell-inputs/select-cell';
import { GradeCell } from '@/components/cell-inputs/grade-cell';
import { hasCellData } from '@/lib/cell-fields';
import { isEntryDone } from '@/lib/entry-status';
import { addEntry, addProperty, updateCellValue, deleteEntries } from '@/lib/actions/boards';
import { Button } from '@/components/ui/button';
import { Pencil } from 'lucide-react';
import { AddRowButton } from '@/components/add-row-button';
import { PropertyHeader } from '@/components/property-header';
import { EntryPanel } from '@/components/entry-panel';
import { BoardToolbar } from '@/components/board-toolbar';
import { useLimits } from '@/components/limits-context';
import { GUEST_LIMITS } from '@/lib/guest-limits';
import { CourseGrades } from '@/components/course-grades';
import { SelectBox } from '@/components/select-box';
import { PasteDialog } from '@/components/paste-dialog';
import { useRowClipboard } from '@/components/use-row-clipboard';

interface BoardTableProps {
    boardId: string;
    boardTitle: string;
    properties: Property[];
    propertyOptions: PropertyOption[];
    entries: BoardEntry[];
    cellValues: CellValue[];
}

// TanStack's built-in inNumberRange treats an empty cell as a 0, so
// filtering for grades under 60 would also list everything that hasn't
// been graded yet. Here an empty cell never matches a range.
function inRange(row: Row<BoardEntry>, columnId: string, filterValue: [number | undefined, number | undefined]) {
    const [min, max] = filterValue;
    if (min === undefined && max === undefined) return true;
    const value = row.getValue<number | null>(columnId);
    if (value === null) return false;
    return (min === undefined || value >= min) && (max === undefined || value <= max);
}

export function BoardTable({ boardId, boardTitle, properties, propertyOptions, entries, cellValues }: BoardTableProps) {
    const { attempt, isGuest } = useLimits();
    const [sorting, setSorting] = useState<SortingState>([]);
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
    // Which entry (if any) the side panel is showing, null means closed.
    const [openEntryId, setOpenEntryId] = useState<string | null>(null);
    const [showFilters, setShowFilters] = useState(false);

    // The row being edited in the table. Emptying its last cell shouldn't
    // turn it into a blank row while someone is still typing in it.
    const [activeEntryId, setActiveEntryId] = useState<string | null>(null);

    // Adding rows never waits for the previous one: each click only adds to
    // the queue, and they're saved one at a time. `expectedRows` is how many
    // rows there will be when it's done, and the ones that aren't there yet
    // get a placeholder, which goes away as the real row comes in.
    const queuedRows = useRef(0);
    const isAddingRows = useRef(false);
    const [expectedRows, setExpectedRows] = useState(0);
    const placeholderCount = Math.max(0, expectedRows - entries.length);

    async function handleAddEntry() {
        queuedRows.current += 1;
        setExpectedRows((expected) => Math.max(expected, entries.length) + 1);
        if (isAddingRows.current) return;

        isAddingRows.current = true;
        while (queuedRows.current > 0) {
            const added = await attempt(() => addEntry(boardId), "Couldn't add the row");
            // The rest would be refused for the same reason, once is enough
            // to hear about it.
            queuedRows.current = added.ok ? queuedRows.current - 1 : 0;
        }
        isAddingRows.current = false;
        startTransition(() => setExpectedRows(0));
    }

    // Rows picked with the boxes on the left, to copy or cut them.
    const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
    // Where a selection with shift starts.
    const lastSelectedId = useRef<string | null>(null);

    // Every row with something in it. The others are blank: they open in the
    // entry panel, while these are edited right in the table.
    const filledEntryIds = useMemo(
        () => new Set(cellValues.filter(hasCellData).map((cv) => cv.entry_id)),
        [cellValues]
    );

    // PropertyHeader holds its own local edit-mode state (isEditing,
    // draftType, etc). If the function passed as `header` to TanStack
    // changes identity on every render, React treats it as a different
    // component type at that position and remounts it instead of just
    // updating its props, wiping whatever was mid-edit. Since `columns`
    // below recomputes on ANY board data change (not just changes to
    // this specific property, revalidatePath refetches everything), an
    // inline closure there would get a new identity constantly. This
    // ref + empty-deps useCallback keeps the same function reference
    // forever, while still reading fresh data on every call.
    const latestDataRef = useRef({ properties, cellValues, propertyOptions, boardId });
    latestDataRef.current = { properties, cellValues, propertyOptions, boardId };

    const renderPropertyHeader = useCallback((headerContext: any) => {
        const { properties, cellValues, propertyOptions, boardId } = latestDataRef.current;
        const prop = properties.find((p) => p.id === headerContext.column.id);
        if (!prop) return null;
        return <PropertyHeader property={prop} boardId={boardId} cellValues={cellValues} propertyOptions={propertyOptions} />;
    }, []);

    const keepCutRowRef = useRef<(entryId: string) => void>(() => {});

    const saveCell = useCallback((...args: Parameters<typeof updateCellValue>) => {
        keepCutRowRef.current(args[1]);
        attempt(() => updateCellValue(...args), "Couldn't save that change");
    }, [attempt]);

    // Same identity-stability reasoning as renderPropertyHeader above,
    // just for the actual data cells. TextCell/NumberCell/etc. are
    // uncontrolled (defaultValue, no local draft state), so remounting
    // them isn't as visibly broken as PropertyHeader was, but it's the
    // same underlying issue, worth closing off entirely rather than
    // leaving a milder version of it in place.
    const renderCell = useCallback((info: any) => {
        const { properties, cellValues, propertyOptions, boardId } = latestDataRef.current;
        const prop = properties.find((p) => p.id === info.column.id);
        if (!prop) return null;
        const cellValue = cellValues.find((cv) => cv.entry_id === info.row.original.id && cv.property_id === prop.id) ?? {
            value_text: null,
            value_number: null,
            value_date: null,
            value_boolean: null,
            value_option_id: null,
            value_grade: null,
            value_weight: null,
        };
        switch (prop.type) {
            case 'text':
                return (
                    <TextCell
                        value={cellValue.value_text}
                        onChange={(newValue) => {
                            saveCell(boardId, info.row.original.id, prop.id, 'text', newValue);
                        }}
                    />
                );
            case 'number':
                return (
                    <NumberCell
                        value={cellValue.value_number}
                        onChange={(newValue) => {
                            saveCell(boardId, info.row.original.id, prop.id, 'number', newValue);
                        }}
                    />
                );
            case 'date':
                return (
                    <DateCell
                        value={cellValue.value_date ? new Date(cellValue.value_date) : null}
                        isDone={isEntryDone(info.row.original.id, properties, propertyOptions, cellValues)}
                        onChange={(newValue) => {
                            saveCell(boardId, info.row.original.id, prop.id, 'date', newValue);
                        }}
                    />
                );
            case 'boolean':
                return (
                    <BooleanCell
                        value={cellValue.value_boolean}
                        onChange={(newValue) => {
                            saveCell(boardId, info.row.original.id, prop.id, 'boolean', newValue);
                        }}
                    />
                );
            case 'select':
                return (
                    <SelectCell
                        value={cellValue.value_option_id}
                        options={propertyOptions.filter((opt) => opt.property_id === prop.id)}
                        onChange={(newValue) => {
                            saveCell(boardId, info.row.original.id, prop.id, 'select', newValue);
                        }}
                    />
                );
            case 'grade':
                return (
                    <GradeCell
                        value={{ grade: cellValue.value_grade, weight: cellValue.value_weight }}
                        onChange={(newValue) => {
                            saveCell(boardId, info.row.original.id, prop.id, 'grade', newValue);
                        }}
                    />
                );
            default:
                return null;
        }
    }, [saveCell]);

    const columns = useMemo(() => {
        // propertyOptions already comes back ordered by sort_order, so a
        // position in this array is a position in the column's list.
        const ranks = new Map(propertyOptions.map((opt, index) => [opt.id, index]));
        const optionRank = (id: string | null) => ranks.get(id ?? '') ?? ranks.size;

        const keepBlankRows = (filter: FilterFn<BoardEntry>): FilterFn<BoardEntry> => (row, ...rest) =>
            !filledEntryIds.has(row.original.id) || filter(row, ...rest);

        return properties.map((prop) => ({
            id: prop.id,
            // Lets the filter row (further down) read a column's property
            // type via header.column.columnDef.meta?.type, without having
            // to search the properties array by id every time. `options`
            // does the same for select columns, the filter row needs the
            // actual option list to populate its dropdown.
            meta: { type: prop.type, options: propertyOptions.filter((opt) => opt.property_id === prop.id) },
            // Sorting and filtering both compare whatever the accessor
            // returns, not what `cell` renders (cell is just JSX, TanStack
            // can't read a value out of it). This pulls the raw typed
            // value straight out of cellValues, same lookup `cell` below
            // already does, just returning the value instead of a
            // component.
            accessorFn: (entry: any) => {
                const cv = cellValues.find((cv) => cv.entry_id === entry.id && cv.property_id === prop.id);
                if (!cv) return null;
                switch (prop.type) {
                    case 'text': return cv.value_text;
                    case 'number': return cv.value_number;
                    case 'date': return cv.value_date;
                    case 'boolean': return cv.value_boolean;
                    case 'select': return cv.value_option_id;
                    case 'grade': return cv.value_grade;
                    default: return null;
                }
            },
            // One filterFn per type, matching the filter control in the
            // filter row below. 'text' uses TanStack's built-in text
            // search. 'boolean' and 'select' both use exact-match
            // ('equals'), their filter controls are single-choice
            // dropdowns, not free text, so an exact comparison against
            // the selected value (true/false, or an option id) is what's
            // actually wanted, not a substring search.
            // 'number' and 'grade' expect a [min, max] tuple as their filter
            // value, see inRange. A grade filters on the grade itself, not
            // its weight, same as sorting does.
            // 'date' needs a custom function since TanStack has no
            // built-in date-range filter, values here are ISO strings
            // (that's what Supabase returns for a timestamptz column),
            // so they're converted to timestamps before comparing.
            // Blank rows always stay visible, there's nothing in them to
            // filter on and a row that was just added shouldn't vanish.
            filterFn: keepBlankRows((prop.type === 'number' || prop.type === 'grade'
                ? inRange
                : prop.type === 'boolean' || prop.type === 'select'
                    ? filterFns.equals
                    : prop.type === 'date'
                        ? (row: any, columnId: string, filterValue: [string, string]) => {
                            if (!filterValue || (!filterValue[0] && !filterValue[1])) return true;
                            const raw = row.getValue(columnId);
                            if (!raw) return false;
                            const time = new Date(raw).getTime();
                            const [start, end] = filterValue;
                            if (start && time < new Date(start).getTime()) return false;
                            if (end && time > new Date(end).getTime()) return false;
                            return true;
                        }
                        : filterFns.includesString) as any),
            // The accessor hands back an option id for select columns,
            // which is what the filter wants, but sorting by it means
            // sorting by random uuids. This compares each option's place
            // in the column's own list instead, so Progress goes Not
            // Started, In Progress, Completed. Empty cells go after all
            // of them. Everything else keeps TanStack's default.
            sortingFn: (prop.type === 'select'
                ? (rowA: any, rowB: any, columnId: string) => optionRank(rowA.getValue(columnId)) - optionRank(rowB.getValue(columnId))
                : 'auto') as any,
            // header now receives TanStack's real context (headerContext)
            // instead of ignoring it, used to look up which property
            // this column belongs to (headerContext.column.id).
            // renderPropertyHeader (defined above) has a stable identity
            // across renders, unlike an inline closure here would, see
            // its own comment for why that matters.
            header: renderPropertyHeader,
            cell: renderCell,
        }));
    }, [properties, propertyOptions, cellValues, filledEntryIds, renderPropertyHeader, renderCell]);

    const data = useMemo(() => {
        const entryMap = new Map<string, any>();
        entries.forEach((entry) => {
            entryMap.set(entry.id, { ...entry, id: entry.id });
        });
        return Array.from(entryMap.values());
    }, [entries]);

    const table = useReactTable({
        data,
        columns,
        // The default is a row's position. When a row above it goes away or moves,
        // its inputs would then keep showing what was typed in another row.
        getRowId: (entry) => entry.id,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        state: {
            sorting,
            columnFilters,
        },
        onSortingChange: setSorting,
        onColumnFiltersChange: setColumnFilters,
    });

    // Sorting leaves blank rows at the bottom, next to the button that adds them.
    const sortedRows = table.getRowModel().rows;
    const rows = sorting.length === 0 ? sortedRows : [
        ...sortedRows.filter((row) => filledEntryIds.has(row.original.id)),
        ...sortedRows.filter((row) => !filledEntryIds.has(row.original.id)),
    ];

    // Goes by what's on screen, so a row hidden by a filter is never copied or
    // cut without anyone noticing.
    const rowIds: string[] = rows.map((row) => row.original.id);
    const selectedRowIds = rowIds.filter((id) => selectedIds.has(id));

    function handleSelectRow(entryId: string, isRange: boolean) {
        const start = isRange && lastSelectedId.current ? rowIds.indexOf(lastSelectedId.current) : -1;
        const end = rowIds.indexOf(entryId);
        const newIds = new Set(selectedRowIds);
        if (start !== -1) {
            rowIds.slice(Math.min(start, end), Math.max(start, end) + 1).forEach((id) => newIds.add(id));
        } else if (!newIds.delete(entryId)) {
            newIds.add(entryId);
        }
        lastSelectedId.current = entryId;
        setSelectedIds(newIds);
    }

    const clipboard = useRowClipboard({
        boardId,
        boardTitle,
        properties,
        propertyOptions,
        cellValues,
        selectedIds: selectedRowIds,
        onClearSelection: () => setSelectedIds(new Set()),
        onExpectRows: (count) => setExpectedRows(count && entries.length + count),
    });
    keepCutRowRef.current = clipboard.keepCutRow;

    function handleDeleteRows() {
        const message = selectedRowIds.length === 1
            ? 'Delete this row? This deletes every value in it too.'
            : `Delete these ${selectedRowIds.length} rows? This deletes every value in them too.`;
        if (!confirm(message)) return;
        // If they were cut, there's nothing left to move, only to paste again.
        selectedRowIds.forEach(clipboard.keepCutRow);
        attempt(() => deleteEntries(selectedRowIds, boardId), "Couldn't delete the rows");
    }

    return ( 
        <>
        <BoardToolbar
            boardId={boardId}
            properties={properties}
            sorting={sorting}
            onSortChange={setSorting}
            onAddProperty={() => attempt(() => addProperty(boardId, 'New property', 'text'), "Couldn't add the column")}
            onAddEntry={handleAddEntry}
            onPaste={clipboard.pasteWithoutKeyboard}
            selectedCount={selectedRowIds.length}
            onCopyRows={() => clipboard.copyRows(false)}
            onCutRows={() => clipboard.copyRows(true)}
            onDeleteRows={handleDeleteRows}
            onClearSelection={() => setSelectedIds(new Set())}
            showFilters={showFilters}
            onToggleFilters={() => setShowFilters((prev) => !prev)}
        />
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
        <table className="w-full border-collapse">
            <thead>
            {table.getHeaderGroups().map((headerGroup) => (
                <Fragment key={headerGroup.id}>
                <tr className="group bg-muted/50">
                <td className="w-0 border-b pl-1">
                    {rows.length > 0 && (
                        <SelectBox
                            label="Select all rows"
                            checked={selectedRowIds.length === rows.length || (selectedRowIds.length > 0 && 'mixed')}
                            isShown={selectedRowIds.length > 0}
                            onClick={() => setSelectedIds(new Set(selectedRowIds.length === rows.length ? [] : rowIds))}
                        />
                    )}
                </td>
                {headerGroup.headers.map((header) => (
                    <th key={header.id} className="border-b border-r px-4 py-2 text-left font-semibold">{flexRender(header.column.columnDef.header, header.getContext())}</th>
                ))}
                </tr>
                {showFilters && (
                <tr className="bg-muted/50">
                <td className="border-b" />
                {headerGroup.headers.map((header) => {
                    const type = (header.column.columnDef.meta as any)?.type;
                    const filterValue = header.column.getFilterValue();
                    return (
                        <th key={`${header.id}-filter`} className="border-b border-r px-2 py-1">
                            {type === 'text' && (
                                <input
                                    type="text"
                                    placeholder="Filter..."
                                    value={(filterValue as string) ?? ''}
                                    onChange={(e) => header.column.setFilterValue(e.target.value || undefined)}
                                    className="w-full rounded border border-input bg-background px-1 py-0.5 text-xs"
                                />
                            )}
                            {(type === 'number' || type === 'grade') && (
                                <div className="flex gap-1">
                                    <input
                                        type="number"
                                        placeholder="Min"
                                        value={(filterValue as [number, number])?.[0] ?? ''}
                                        onChange={(e) => {
                                            const [, max] = (filterValue as [number, number]) ?? [undefined, undefined];
                                            header.column.setFilterValue([e.target.value === '' ? undefined : Number(e.target.value), max]);
                                        }}
                                        className="w-1/2 rounded border border-input bg-background px-1 py-0.5 text-xs"
                                    />
                                    <input
                                        type="number"
                                        placeholder="Max"
                                        value={(filterValue as [number, number])?.[1] ?? ''}
                                        onChange={(e) => {
                                            const [min] = (filterValue as [number, number]) ?? [undefined, undefined];
                                            header.column.setFilterValue([min, e.target.value === '' ? undefined : Number(e.target.value)]);
                                        }}
                                        className="w-1/2 rounded border border-input bg-background px-1 py-0.5 text-xs"
                                    />
                                </div>
                            )}
                            {type === 'date' && (
                                <div className="flex gap-1">
                                    <input
                                        type="date"
                                        value={(filterValue as [string, string])?.[0] ?? ''}
                                        onChange={(e) => {
                                            const [, end] = (filterValue as [string, string]) ?? [undefined, undefined];
                                            header.column.setFilterValue([e.target.value || undefined, end]);
                                        }}
                                        className="w-1/2 rounded border border-input bg-background px-1 py-0.5 text-xs"
                                    />
                                    <input
                                        type="date"
                                        value={(filterValue as [string, string])?.[1] ?? ''}
                                        onChange={(e) => {
                                            const [start] = (filterValue as [string, string]) ?? [undefined, undefined];
                                            header.column.setFilterValue([start, e.target.value || undefined]);
                                        }}
                                        className="w-1/2 rounded border border-input bg-background px-1 py-0.5 text-xs"
                                    />
                                </div>
                            )}
                            {type === 'boolean' && (
                                <select
                                    value={filterValue === undefined ? '' : String(filterValue)}
                                    onChange={(e) => header.column.setFilterValue(e.target.value === '' ? undefined : e.target.value === 'true')}
                                    className="w-full rounded border border-input bg-background px-1 py-0.5 text-xs"
                                >
                                    <option value="">All</option>
                                    <option value="true">Yes</option>
                                    <option value="false">No</option>
                                </select>
                            )}
                            {type === 'select' && (
                                <select
                                    value={(filterValue as string) ?? ''}
                                    onChange={(e) => header.column.setFilterValue(e.target.value || undefined)}
                                    className="w-full rounded border border-input bg-background px-1 py-0.5 text-xs"
                                >
                                    <option value="">All</option>
                                    {((header.column.columnDef.meta as any)?.options ?? []).map((opt: PropertyOption) => (
                                        <option key={opt.id} value={opt.id}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </th>
                    );
                })}
                </tr>
                )}
                </Fragment>
            ))}
            </thead>
            <tbody>
                {rows.map((row) => {
                    const entryId = row.original.id;
                    const isBlank = !filledEntryIds.has(entryId) && activeEntryId !== entryId;
                    return (
                    // The key changes when a row stops being blank, so its
                    // inputs start over with what was saved. An input someone
                    // typed in before ignores a new defaultValue.
                    <tr
                        key={isBlank ? `${row.id}-blank` : row.id}
                        data-entry-id={entryId}
                        className={`group transition-colors hover:bg-accent/40 ${isBlank ? 'cursor-pointer' : ''} ${selectedIds.has(entryId) ? 'bg-accent/60' : ''} ${clipboard.cutIds.has(entryId) ? 'opacity-50' : ''}`}
                        onClick={isBlank ? () => {
                            clipboard.keepCutRow(entryId);
                            setOpenEntryId(entryId);
                        } : undefined}
                        onFocus={isBlank ? undefined : () => setActiveEntryId(entryId)}
                        onBlur={(e) => {
                            // Still in this row, or in the list of one of its
                            // dropdowns, which is rendered outside of it.
                            if (e.currentTarget.contains(e.relatedTarget) || e.relatedTarget?.closest('[role="listbox"]')) {
                                return;
                            }
                            setActiveEntryId((active) => (active === entryId ? null : active));
                        }}
                    >
                    <td className="w-0 border-b pl-1">
                        <SelectBox
                            label="Select row"
                            checked={selectedIds.has(entryId)}
                            isShown={selectedRowIds.length > 0}
                            onClick={(e) => {
                                // Not a click on the row, which would open it.
                                e.stopPropagation();
                                handleSelectRow(entryId, e.shiftKey);
                            }}
                        />
                    </td>
                    {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} data-property-id={cell.column.id} className="border-b border-r px-4 py-2">
                            {/* A click on a blank row should open the panel
                                and not land in one of its inputs. */}
                            <div inert={isBlank}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
                        </td>
                    ))}
                    <td className="w-0 border-b">
                        <div className="flex justify-end">
                        {isBlank && (
                            // The whole row does the same for a mouse, this
                            // is how to get there with a keyboard.
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Edit entry"
                                className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                            >
                                <Pencil />
                            </Button>
                        )}
                        </div>
                    </td>
                    </tr>
                    );
                })}
                {Array.from({ length: placeholderCount }, (_, index) => (
                    <tr key={`placeholder-${index}`} aria-hidden>
                        <td colSpan={properties.length + 2} className="border-b px-4 py-2">
                            <div className="h-8 animate-pulse rounded bg-muted" />
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
        </div>
        <AddRowButton onClick={handleAddEntry} />
        {isGuest && (
            <p className="mt-2 text-xs text-muted-foreground">
                {entries.length} of {GUEST_LIMITS.rowsPerBoard} guest rows used
            </p>
        )}
        {/* Gets every entry, not the table's filtered rows, hiding rows
            with a filter shouldn't change someone's grade. */}
        <CourseGrades
            properties={properties}
            propertyOptions={propertyOptions}
            entries={entries}
            cellValues={cellValues}
        />
        <EntryPanel
            entryId={openEntryId}
            boardId={boardId}
            properties={properties}
            propertyOptions={propertyOptions}
            onClose={() => setOpenEntryId(null)}
        />
        {/* The box around it keeps the hidden version at the bottom of the
            window, and not below the table where it makes the page longer. */}
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
            {/* Always there, screen readers only announce changes to it. */}
            <p
                role="status"
                className={clipboard.notice ? 'rounded-lg border bg-popover px-4 py-2 text-sm text-popover-foreground shadow-lg' : 'sr-only'}
            >
                {clipboard.notice}
            </p>
        </div>
        {clipboard.pending && (
            <PasteDialog
                paste={clipboard.pending}
                properties={properties}
                onPaste={clipboard.savePaste}
                onCancel={clipboard.cancelPaste}
            />
        )}
        </>
    );}