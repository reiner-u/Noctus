'use client'

export function NumberCell({
    value,
    onChange,
}: {
    value: number | null;
    onChange: (newValue: number | null) => void;
}) {
    const onBlur = (event: React.FocusEvent<HTMLInputElement>) => {
        const parsedValue = parseFloat(event.target.value);
        if (!isNaN(parsedValue)) {
            onChange(parsedValue);
        } else {
            // Empty stays empty. Saving a 0 here would put data in a cell
            // someone only clicked through.
            onChange(null);
        }
    }
    return <input type="number" defaultValue={value ?? ''} onBlur={onBlur} />;
}