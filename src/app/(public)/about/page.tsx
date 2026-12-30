import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { GUEST_LIMITS } from '@/lib/guest-limits';

export const metadata: Metadata = {
    // Search engines should list this at the main address, and at "/" instead of
    // "/about", which shows the same page.
    alternates: { canonical: '/' },
    title: 'Noctus: class schedules, assessments and grades',
    description: 'Keep your classes, due dates and grades in boards you set up yourself.',
};

const FEATURES = [
    {
        title: 'Boards that fit your classes',
        text: 'Add the columns you need: text, numbers, dates, checkboxes, colored options and grades. Or start from the Master Schedule template.',
    },
    {
        title: 'Due dates at a glance',
        text: 'Each date shows how many days are left, and changes color as it gets closer.',
    },
    {
        title: 'Grades that add up',
        text: 'Enter a grade and its weight, and see your average so far for every course.',
    },
];

const EXAMPLE = [
    { name: 'Lab report 3', course: 'Biology', due: 'in 2 days', color: 'text-accent-gold' },
    { name: 'Midterm', course: 'Statistics', due: 'in 9 days', color: 'text-accent-green' },
    { name: 'Essay outline', course: 'History', due: 'Done', color: 'text-muted-foreground' },
];

// The home page. Signed out visitors get this at "/" as well.
export default function AboutPage() {
    // Same check as the guest button itself, so this never offers it early.
    const hasGuestMode = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

    return (
        <div className="flex flex-col gap-14">
            <section className="flex flex-col items-start gap-5">
                <h1 className="max-w-2xl text-4xl font-bold tracking-tight text-balance">
                    Your classes, due dates and grades in one place
                </h1>
                <p className="max-w-xl text-lg text-muted-foreground">
                    Noctus is a free web app for students. You make boards for your schedule, assignments and exams, and
                    set up the columns yourself.
                </p>
                <Button asChild size="lg">
                    <Link href="/login">{hasGuestMode ? 'Log in or try as guest' : 'Log in'}</Link>
                </Button>
                {hasGuestMode && (
                    <p className="text-sm text-muted-foreground">
                        Guests don&apos;t need an account, and get up to {GUEST_LIMITS.boards} boards
                        with {GUEST_LIMITS.rowsPerBoard} rows each.
                    </p>
                )}
            </section>

            <figure>
                <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-muted">
                            <tr>
                                <th className="px-4 py-2 font-semibold">Name</th>
                                <th className="px-4 py-2 font-semibold">Course</th>
                                <th className="px-4 py-2 font-semibold">Due date</th>
                            </tr>
                        </thead>
                        <tbody>
                            {EXAMPLE.map((row) => (
                                <tr key={row.name} className="border-t">
                                    <td className="px-4 py-2">{row.name}</td>
                                    <td className="px-4 py-2">{row.course}</td>
                                    <td className={`px-4 py-2 ${row.color}`}>{row.due}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <figcaption className="mt-2 text-sm text-muted-foreground">An example of a board</figcaption>
            </figure>

            <section aria-label="What it does" className="grid gap-8 sm:grid-cols-3">
                {FEATURES.map((feature) => (
                    <div key={feature.title}>
                        <h2 className="font-semibold">{feature.title}</h2>
                        <p className="mt-2 text-sm text-muted-foreground">{feature.text}</p>
                    </div>
                ))}
            </section>

            <section className="max-w-xl">
                <h2 className="font-semibold">Why it asks for Google</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                    Accounts use Google to sign in, so there&apos;s no extra password. Noctus gets your name, email
                    address and profile picture, and uses them only for your account. It can&apos;t see your Gmail, Drive
                    or Calendar. The{' '}
                    <Link href="/privacy" className="underline underline-offset-4">privacy policy</Link> has the details.
                </p>
            </section>
        </div>
    );
}
