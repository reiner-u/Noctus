'use client'

import { useRef } from 'react';

interface GradeCellProps {
    value: { grade: number | null; weight: number | null };
    onChange: (newValue: { grade: number | null; weight: number | null }) => void;
}

function readNumber(input: HTMLInputElement | null): number | null {
    if (!input || input.value === '') return null;
    const parsed = Number(input.value);
    return isNaN(parsed) ? null : parsed;
}

export function GradeCell({ value, onChange }: GradeCellProps) {
    // Weight is genuinely optional, not just "optional in the UI but
    // required to see anything useful". Grade alone is a complete,
    // meaningful value on its own (just the score), the weighted
    // contribution is an extra that only appears once both numbers
    // exist, never a blocker on entering the grade itself.
    const contribution = value.grade !== null && value.weight !== null
        ? (value.grade * value.weight) / 100
        : null;

    // Both numbers get saved together, so each save reads both inputs
    // rather than taking the other one from props. Props only catch up
    // once the previous save has gone through and the page has
    // refreshed, so tabbing quickly from grade to weight would save the
    // new weight next to the old grade and wipe out what was just typed.
    const gradeRef = useRef<HTMLInputElement>(null);
    const weightRef = useRef<HTMLInputElement>(null);

    function handleBlur() {
        onChange({ grade: readNumber(gradeRef.current), weight: readNumber(weightRef.current) });
    }

    return (
        <div className="flex items-center gap-1.5">
            <input
                ref={gradeRef}
                type="number"
                defaultValue={value.grade ?? ''}
                onBlur={handleBlur}
                placeholder="Grade %"
                className="w-20 rounded border border-input bg-background px-1.5 py-0.5 text-sm"
            />
            <span className="text-muted-foreground">/</span>
            <input
                ref={weightRef}
                type="number"
                defaultValue={value.weight ?? ''}
                onBlur={handleBlur}
                placeholder="Weight % (optional)"
                className="w-28 rounded border border-input bg-background px-1.5 py-0.5 text-sm"
            />
            {contribution !== null && (
                <span className="whitespace-nowrap text-xs text-muted-foreground">
                    = {contribution.toFixed(1)} pts
                </span>
            )}
        </div>
    );
}
