'use client'

import { daysUntil, getUrgency, type Urgency } from '@/lib/due-date';

const URGENCY_CLASSES: Record<Urgency, string> = {
    overdue: 'text-accent-red',
    soon: 'text-accent-gold',
    later: 'text-accent-green',
};

export function DateCell({
    value,
    isDone,
    onChange,
}: {
    value: Date | null;
    // Finished work has nothing left to be urgent about, so the countdown
    // is swapped for a plain "Done".
    isDone: boolean;
    onChange: (newValue: Date | null) => void;
}) {
    const onBlur = (event: React.FocusEvent<HTMLInputElement>) => {
        const parsedValue = new Date(event.target.value);
        if (!isNaN(parsedValue.getTime())) {
            onChange(parsedValue);
        } else {
            onChange(null); // or handle invalid input as needed
        }
    }

    const days = value ? daysUntil(value) : null;

    return (
        <div className="flex items-center gap-2">
            <input type="date" defaultValue={value?.toISOString().split('T')[0] ?? ''} onBlur={onBlur} />
            {days !== null && (isDone ? (
                <span className="text-xs text-muted-foreground">Done</span>
            ) : (
                <span className={`text-xs ${URGENCY_CLASSES[getUrgency(days)]}`}>{formatRelativeDays(days)}</span>
            ))}
        </div>
    );
}

function formatRelativeDays(diffDays: number): string {
    if (diffDays === 0) return 'Due today';
    if (diffDays > 0) return `in ${diffDays} day${diffDays === 1 ? '' : 's'}`;
    return `Overdue by ${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'}`;
}
