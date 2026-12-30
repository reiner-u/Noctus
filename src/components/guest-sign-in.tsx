'use client';

import { useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { createClient } from '@/lib/supabase/client';
import { GUEST_LIMITS } from '@/lib/guest-limits';
import { getTurnstileToken } from '@/lib/turnstile';

// The site key is public. Without one the button stays hidden, so a deploy
// doesn't offer guest mode until this is set there too.
const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

function guestErrorMessage(code: string | undefined) {
    switch (code) {
        case 'over_request_rate_limit':
            return 'Too many guest accounts were started from your network. Try again in an hour, or log in with Google.';
        case 'anonymous_provider_disabled':
            return 'Guest mode is turned off right now. You can still log in with Google.';
        case 'captcha_failed':
            return "The bot check didn't go through. Please try again.";
        default:
            // Also covers guest mode being full, since Supabase reports the
            // database's refusal as a general error.
            return "Couldn't start a guest account, guest mode may be full right now. Try again later, or log in with Google.";
    }
}

// A new guest starts on their sample board. Without one, home works too.
async function getFirstPage(): Promise<string> {
    try {
        const response = await fetch('/auth/sample-board', { method: 'POST' });
        const { boardId } = await response.json();
        return boardId ? `/board/${boardId}` : '/';
    } catch (error) {
        console.error('Error getting the sample board:', error);
        return '/';
    }
}

export function GuestSignIn() {
    const { resolvedTheme } = useTheme();
    const checkRef = useRef<HTMLDivElement>(null);
    const [pending, setPending] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    if (!siteKey) {
        return null;
    }

    async function handleGuestLogin() {
        if (!siteKey || !checkRef.current) {
            return;
        }
        setPending(true);
        setErrorMessage(null);
        const supabase = createClient();

        // Someone already signed in keeps that session. Starting a new guest
        // here would lock a returning guest out of their old boards for good.
        const { data: existing } = await supabase.auth.getUser();
        if (existing.user) {
            window.location.replace('/');
            return;
        }

        let captchaToken: string;
        try {
            captchaToken = await getTurnstileToken(
                checkRef.current,
                siteKey,
                resolvedTheme === 'dark' ? 'dark' : 'light'
            );
        } catch (error) {
            console.error('Error during the bot check:', error);
            setErrorMessage("The bot check didn't load or finish. Turn off any ad blocker for this page and try again.");
            setPending(false);
            return;
        }

        const { error } = await supabase.auth.signInAnonymously({ options: { captchaToken } });
        if (error) {
            console.error('Error during guest login:', error.message);
            setErrorMessage(guestErrorMessage(error.code));
            setPending(false);
            return;
        }

        window.location.replace(await getFirstPage());
    }

    return (
        <section aria-label="Guest mode" className="mt-8 w-full max-w-sm border-t pt-6 text-center">
            <button
                onClick={handleGuestLogin}
                disabled={pending}
                aria-describedby="guest-limits"
                className="px-4 py-2 border rounded hover:bg-muted disabled:opacity-60 disabled:cursor-not-allowed"
            >
                {pending ? 'Starting guest mode...' : 'Try as guest'}
            </button>
            <div ref={checkRef} className="mt-3 flex justify-center empty:hidden" />
            <p role="alert" className="mt-3 text-sm text-destructive empty:hidden">{errorMessage}</p>
            <div id="guest-limits" className="mt-4 text-sm text-muted-foreground">
                <p>No account needed, but guest mode has limits:</p>
                <ul className="mt-2 list-disc pl-5 text-left space-y-1">
                    <li>Up to {GUEST_LIMITS.boards} boards, with {GUEST_LIMITS.rowsPerBoard} rows each</li>
                    <li>Your boards only open in this browser, and signing out loses them</li>
                    <li>Boards are deleted after {GUEST_LIMITS.inactiveDays} days without activity</li>
                </ul>
                <p className="mt-2">Create an account with Google to lift the limits and keep your boards.</p>
            </div>
        </section>
    );
}
