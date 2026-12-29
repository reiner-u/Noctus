import Link from 'next/link';

export function PolicyLinks() {
    return (
        <nav aria-label="Policies" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <Link href="/privacy" className="underline-offset-4 hover:underline">Privacy policy</Link>
            <Link href="/terms" className="underline-offset-4 hover:underline">Terms of service</Link>
        </nav>
    );
}
