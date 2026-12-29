import Link from 'next/link';
import { PolicyLinks } from '@/components/policy-links';
import { ThemeToggle } from '@/components/theme-toggle';
import { SITE } from '@/lib/site';

// Pages anyone can open without signing in. The proxy has to let them
// through too, see PUBLIC_PATHS in lib/supabase/proxy.ts.
export default function PublicLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex min-h-screen flex-col">
            <header className="mx-auto flex w-full max-w-4xl items-center justify-between px-6 py-5">
                <Link href="/about" className="text-lg font-semibold">Noctus</Link>
                <ThemeToggle />
            </header>
            <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">{children}</main>
            <footer className="border-t">
                <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-6 py-5">
                    <p className="text-sm text-muted-foreground">Made by {SITE.owner}</p>
                    <PolicyLinks />
                </div>
            </footer>
        </div>
    );
}
