import type { Metadata } from 'next';
import Link from 'next/link';
import { GUEST_LIMITS } from '@/lib/guest-limits';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
    alternates: { canonical: '/terms' },
    title: 'Terms of service | Noctus',
    description: 'The rules for using Noctus.',
};

export default function TermsPage() {
    return (
        <article className="prose dark:prose-invert">
            <h1>Terms of service</h1>
            <p>Last updated {SITE.policiesUpdated}</p>
            <p>
                Noctus is a free personal project run by {SITE.owner}. By using it, you agree to these terms. If you
                don&apos;t agree with them, please don&apos;t use it.
            </p>

            <h2>Your boards are yours</h2>
            <p>
                You own what you put in Noctus. You allow Noctus to store it and show it back to you, and nothing more. The{' '}
                <Link href="/privacy">privacy policy</Link> explains what is stored and where.
            </p>

            <h2>Using it fairly</h2>
            <p>Please don&apos;t:</p>
            <ul>
                <li>use Noctus for anything illegal</li>
                <li>try to get into someone else&apos;s account or boards</li>
                <li>overload it, get around its limits, or create guests or accounts automatically</li>
            </ul>
            <p>Accounts that do this can be limited or removed.</p>

            <h2>Guests and limits</h2>
            <p>
                Guests can have up to {GUEST_LIMITS.boards} boards with {GUEST_LIMITS.rowsPerBoard} rows each. A guest
                account only works in the browser it was started in. Signing out loses it, and it&apos;s deleted after about{' '}
                {GUEST_LIMITS.inactiveDays} days without activity. Accounts have much higher limits, and any of these limits
                can change.
            </p>

            <h2>No guarantees</h2>
            <p>
                Noctus is provided as it is. It may have bugs, be unavailable, or lose data, so keep your own copy of
                anything important. Check due dates and grades with your school, because Noctus only shows what you enter.
                As far as the law allows, {SITE.owner} isn&apos;t responsible for losses that come from using it.
            </p>

            <h2>Changes and closing</h2>
            <p>
                You can stop using Noctus whenever you like, and ask for your account to be deleted. Features can change,
                and the site may close one day. If it does, account holders will get an email first when possible, so they
                can save their boards. If these terms change, the new version goes on this page with a new date.
            </p>

            <h2>Contact</h2>
            <p>
                Questions can go to <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>.
            </p>
        </article>
    );
}
