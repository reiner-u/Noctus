'use client'

import { Button } from '@/components/ui/button';
import { DuplicateBoardItems } from '@/components/duplicate-board-items';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ClipboardPaste, Columns3, Copy, CopyPlus, Rows3, Filter, Scissors, Trash2, X } from 'lucide-react';
import type { Property } from '@/lib/types';
import type { SortingState } from '@tanstack/react-table';

interface BoardToolbarProps {
    boardId: string;
    properties: Property[];
    sorting: SortingState;
    onSortChange: (sorting: SortingState) => void;
    onAddProperty: () => void;
    onAddEntry: () => void;
    onPaste: () => void;
    selectedCount: number;
    onCopyRows: () => void;
    onCutRows: () => void;
    onDeleteRows: () => void;
    onClearSelection: () => void;
    showFilters: boolean;
    onToggleFilters: () => void;
}

export function BoardToolbar({
    boardId,
    properties,
    sorting,
    onSortChange,
    onAddProperty,
    onAddEntry,
    onPaste,
    selectedCount,
    onCopyRows,
    onCutRows,
    onDeleteRows,
    onClearSelection,
    showFilters,
    onToggleFilters,
}: BoardToolbarProps) {
    // Single-column sort for now, sorting[0] is the only entry TanStack
    // ever gets told to set from here. Encoded as "propertyId:asc" or
    // "propertyId:desc" so one <select> can represent both the column
    // and the direction at once.
    const currentSort = sorting[0];
    const currentValue = currentSort ? `${currentSort.id}:${currentSort.desc ? 'desc' : 'asc'}` : '';

    return (
        // Stays in view on a long board, for the rows ticked further down.
        <div className="sticky top-0 z-20 mb-2 flex flex-wrap items-center gap-1 border-b bg-background py-2">
            <Button
                variant="ghost"
                size="icon"
                onClick={onToggleFilters}
                aria-label="Toggle filters"
                title={showFilters ? 'Hide filters' : 'Show filters'}
                className={showFilters ? 'text-foreground' : 'text-muted-foreground'}
            >
                <Filter />
            </Button>
            <select
                value={currentValue}
                onChange={(e) => {
                    if (!e.target.value) {
                        onSortChange([]);
                        return;
                    }
                    const [id, direction] = e.target.value.split(':');
                    onSortChange([{ id, desc: direction === 'desc' }]);
                }}
                className="rounded border border-input bg-background px-2 py-1 text-xs"
            >
                <option value="">No sorting</option>
                {properties.flatMap((prop) => [
                    <option key={`${prop.id}:asc`} value={`${prop.id}:asc`}>
                        {prop.name} (ascending)
                    </option>,
                    <option key={`${prop.id}:desc`} value={`${prop.id}:desc`}>
                        {prop.name} (descending)
                    </option>,
                ])}
            </select>
            <Button variant="ghost" size="icon" onClick={onAddProperty} aria-label="Add property" title="Add a column">
                <Columns3 />
            </Button>
            <Button variant="ghost" size="icon" onClick={onAddEntry} aria-label="Add entry" title="Add a row">
                <Rows3 />
            </Button>
            <Button variant="ghost" size="icon" onClick={onPaste} aria-label="Paste rows" title="Paste rows (Cmd or Ctrl+V)">
                <ClipboardPaste />
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Duplicate board">
                        <CopyPlus />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-auto">
                    <DuplicateBoardItems boardId={boardId} />
                </DropdownMenuContent>
            </DropdownMenu>
            <Button
                variant="ghost"
                size="icon"
                disabled={selectedCount === 0}
                onClick={onDeleteRows}
                aria-label="Delete selected rows"
                // A disabled button normally ignores the mouse, also for this.
                className="disabled:pointer-events-auto"
                title={selectedCount === 0 ? 'Tick rows to delete them' : 'Delete selected rows'}
            >
                <Trash2 className={selectedCount > 0 ? 'text-destructive' : undefined} />
            </Button>
            {selectedCount > 0 && (
                <div role="toolbar" aria-label="Selected rows" className="flex items-center gap-1.5 pl-2 text-sm">
                    <span className="whitespace-nowrap">{selectedCount} selected</span>
                    <Button variant="secondary" size="sm" className="cursor-pointer" title="Copy selected rows (Cmd or Ctrl+C)" onClick={onCopyRows}>
                        <Copy />
                        Copy
                    </Button>
                    <Button variant="secondary" size="sm" className="cursor-pointer" title="Cut selected rows (Cmd or Ctrl+X)" onClick={onCutRows}>
                        <Scissors />
                        Cut
                    </Button>
                    <Button variant="ghost" size="icon" className="cursor-pointer" aria-label="Clear selection" onClick={onClearSelection}>
                        <X />
                    </Button>
                </div>
            )}
        </div>
    );
}
