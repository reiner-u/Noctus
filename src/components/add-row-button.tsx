'use client'

import { useState } from 'react';
import { Plus } from 'lucide-react';

// The strip just below the table. Invisible until the mouse is on it or it's
// reached with the keyboard. Touch screens can't hover, so it always shows
// there.
export function AddRowButton({ onClick }: { onClick: () => void }) {
    const [isShown, setIsShown] = useState(false);

    return (
        <button
            type="button"
            onClick={onClick}
            onPointerEnter={() => setIsShown(true)}
            onPointerLeave={() => setIsShown(false)}
            onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setIsShown(true); }}
            onBlur={() => setIsShown(false)}
            className="block w-full cursor-pointer pt-1 outline-none"
        >
            <span
                className="flex h-8 items-center justify-center gap-1.5 rounded-md border border-dashed border-primary bg-muted text-sm font-medium text-foreground opacity-0 transition-opacity pointer-coarse:opacity-100"
                style={isShown ? { opacity: 1 } : undefined}
            >
                <Plus className="size-4" />
                Add row
            </span>
        </button>
    );
}
