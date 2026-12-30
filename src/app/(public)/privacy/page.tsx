import type { Metadata } from 'next';
import { GUEST_LIMITS } from '@/lib/guest-limits';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
    alternates: { canonical: '/privacy' },
    title: 'Privacy policy | Noctus',
    description: 'What Noctus stores, where it goes, and how to have it deleted.',
};

// Keep this in step with what the app really does. The parts most likely to
// change are the analytics settings (instrumentation-client.ts), the guest
// cleanup (supabase/migrations) and the services in the list below.
export default function PrivacyPage() {
    const mail = <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>;

    return (
        <article className="prose dark:prose-invert">
            <h1>Privacy policy</h1>
            <p>Last updated {SITE.policiesUpdated}</p>
            <p>
                Noctus is a personal project run by {SITE.owner}. This page says what it stores about you, why, and how to
                have it deleted. Questions can go to {mail}.
            </p>

            <h2>What Noctus stores</h2>
            <ul>
                <li>
                    <strong>From Google, if you create an account:</strong> your name, email address, profile picture link
                    and Google account ID. Noctus doesn&apos;t get your password, and doesn&apos;t ask for access to your
                    Gmail, Drive, Calendar or contacts.
                </li>
                <li>
                    <strong>What you put in:</strong> your boards, folders, columns, rows, grades and anything else you
                    type.
                </li>
                <li>
                    <strong>Sign-in records:</strong> when you signed in, with the IP address and browser type used.
                </li>
                <li>
                    <strong>For guests:</strong> a random ID in place of a name and email, your boards, and when you were
                    last active.
                </li>
            </ul>

            <h2>How it&apos;s used</h2>
            <p>
                Your Google details are used only to sign you in and show which account you&apos;re using. Your boards are
                used only to show them to you. The rest keeps the app working, protects it from abuse, and shows which
                parts of it get used. Your data isn&apos;t sold, used for ads, or used to train AI.
            </p>

            <h2>Analytics</h2>
            <p>
                Noctus uses PostHog and Vercel Web Analytics to see which pages are visited and what gets clicked. PostHog
                also records visits, meaning how the page looked and where someone clicked. Text on the page and anything
                you type are hidden in your browser before that recording is sent, so it doesn&apos;t show your boards,
                grades or email address. Your name and email aren&apos;t attached to analytics. If you came here from{' '}
                {SITE.owner}&apos;s portfolio site, both sites may count you as the same anonymous visitor.
            </p>

            <h2>Services that handle data</h2>
            <ul>
                <li><strong>Supabase</strong> stores accounts and boards, and handles signing in.</li>
                <li><strong>Vercel</strong> hosts the site and counts page visits.</li>
                <li><strong>Google</strong> confirms who you are when you sign in with it.</li>
                <li><strong>PostHog</strong> handles the analytics described above, on servers in the United States.</li>
                <li>
                    <strong>Cloudflare Turnstile</strong> checks that a new guest isn&apos;t a bot, using technical details
                    about your browser and connection.
                </li>
            </ul>
            <p>
                These companies process data to provide their service. Your data isn&apos;t shared with anyone else, unless
                the law requires it.
            </p>

            <h2>Cookies and browser storage</h2>
            <p>
                Noctus uses cookies to keep you signed in, and your browser&apos;s storage to remember your open tabs and
                your light or dark theme. PostHog uses both to recognize a returning browser, with a cookie that lasts up
                to a year. Blocking PostHog doesn&apos;t affect the app.
            </p>

            <h2>Who can see your boards</h2>
            <p>
                Other users can&apos;t see your boards. {SITE.owner} runs the database and could technically see what&apos;s
                in it, but only looks when it&apos;s needed to fix a problem or answer a request from you.
            </p>

            <h2>How long it&apos;s kept</h2>
            <ul>
                <li>
                    <strong>Accounts:</strong> until you ask for yours to be deleted. Anything you delete in the app is
                    removed from the live database right away.
                </li>
                <li>
                    <strong>Guests:</strong> a guest account and its boards are deleted after about{' '}
                    {GUEST_LIMITS.inactiveDays} days without activity.
                </li>
                <li>
                    <strong>Backups:</strong> a private backup copy may be kept for a while, so deleted data can stay in one
                    until that copy is removed.
                </li>
            </ul>

            <h2>Deleting your data</h2>
            <p>
                Email {mail} from the address on your account to get a copy of your data, or to have your account and
                everything in it deleted, including from backups. You can also remove Noctus from the connections in your
                Google account settings. That stops the sign-in, but doesn&apos;t delete your boards.
            </p>
            <p>
                Guests can delete their boards in the app. There&apos;s no email address on a guest account, so there&apos;s
                no way to look one up on request.
            </p>

            <h2>Changes</h2>
            <p>If this policy changes, the new version goes on this page with a new date.</p>
        </article>
    );
}
