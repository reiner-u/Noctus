'use client'

import { Check, Minus } from 'lucide-react';

interface SelectBoxProps {
    label: string;
    checked: boolean | 'mixed';
    // Otherwise it only shows on hover. Touch screens can't, so it always
    // shows there.
    isShown: boolean;
    onClick: (event: React.MouseEvent) => void;
}

// For selecting rows. Looks different from the checkboxes in a boolean
// column, because those are data.
export function SelectBox({ label, checked, isShown, onClick }: SelectBoxProps) {
    return (
        <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={label}
            title={label}
            // Holding shift would select the text in between as well.
            onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); }}
            onClick={onClick}
            className={`flex size-8 cursor-pointer items-center justify-center transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 ${isShown ? '' : 'opacity-0'}`}
        >
            <span className={`flex size-4 items-center justify-center rounded-sm border ${checked ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground'}`}>
                {checked === 'mixed' ? <Minus className="size-3" /> : checked && <Check className="size-3" />}
            </span>
        </button>
    );
}
