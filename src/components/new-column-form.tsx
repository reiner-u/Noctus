'use client'

import { useState } from 'react';
import { PROPERTY_TYPES, type PropertyType } from '@/lib/types';
import { addProperty } from '@/lib/actions/boards';
import { useLimits } from '@/components/limits-context';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';

interface NewColumnFormProps {
    boardId: string;
    // For a board without any columns, where adding one is all there is to do.
    startOpen: boolean;
}

// Adds a column to the board from inside the entry panel.
export function NewColumnForm({ boardId, startOpen }: NewColumnFormProps) {
    const { attempt } = useLimits();
    const [isOpen, setIsOpen] = useState(startOpen);
    const [name, setName] = useState(startOpen ? 'Name' : '');
    const [type, setType] = useState<PropertyType>('text');
    const [optionText, setOptionText] = useState('');
    const [isAdding, setIsAdding] = useState(false);

    function reset() {
        setIsOpen(false);
        setName('');
        setType('text');
        setOptionText('');
    }

    async function handleSubmit(event: React.FormEvent) {
        event.preventDefault();
        if (isAdding || !name.trim()) return;
        const labels = type === 'select'
            ? [...new Set(optionText.split(',').map((label) => label.trim()).filter(Boolean))]
            : [];
        setIsAdding(true);
        const added = await attempt(() => addProperty(boardId, name.trim(), type, labels), "Couldn't add the column");
        setIsAdding(false);
        // What was typed stays when it didn't work, to try again.
        if (added.ok) {
            reset();
        }
    }

    if (!isOpen) {
        return (
            <Button variant="ghost" className="self-start text-muted-foreground" onClick={() => setIsOpen(true)}>
                <Plus />
                Add a column
            </Button>
        );
    }

    return (
        <form onSubmit={handleSubmit} aria-label="New column" className="flex flex-col gap-2 rounded-lg border border-dashed p-3">
            <div className="flex gap-2">
                <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Column name"
                    aria-label="Column name"
                    autoFocus
                    className="w-full min-w-0 rounded border border-input bg-background px-2 py-1 text-sm"
                />
                <select
                    value={type}
                    onChange={(e) => setType(e.target.value as PropertyType)}
                    aria-label="Column type"
                    className="rounded border border-input bg-background px-2 py-1 text-sm"
                >
                    {PROPERTY_TYPES.map((option) => (
                        <option key={option} value={option}>
                            {option}
                        </option>
                    ))}
                </select>
            </div>
            {type === 'select' && (
                <input
                    type="text"
                    value={optionText}
                    onChange={(e) => setOptionText(e.target.value)}
                    placeholder="Options, separated by commas"
                    aria-label="Options, separated by commas"
                    className="w-full rounded border border-input bg-background px-2 py-1 text-sm"
                />
            )}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={isAdding}>
                    Never mind
                </Button>
                <Button type="submit" variant="outline" size="sm" disabled={isAdding || !name.trim()}>
                    {isAdding ? 'Adding...' : 'Add column'}
                </Button>
            </div>
        </form>
    );
}
