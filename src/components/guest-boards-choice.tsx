'use client'

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { dropGuestTransfer, signInWithGoogle, startGuestTransfer } from '@/lib/google-auth';
import { retryGuestTransfer } from '@/lib/actions/guest-transfer';

// Shown to a guest who picked a Google account that already has Noctus.
export function ExistingAccountChoice({ boardCount }: { boardCount: number }) {
    const [pending, setPending] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const boards = boardCount === 1 ? 'your guest board' : `your ${boardCount} guest boards`;

    async function signIn(bringBoards: boolean) {
        setPending(true);
        setErrorMessage(null);
        try {
            if (bringBoards) {
                await startGuestTransfer();
            } else {
                await dropGuestTransfer();
            }
            const error = await signInWithGoogle();
            if (error) throw error;
        } catch (error) {
            console.error('Error signing in to the existing account:', error);
            setErrorMessage("That didn't work, and nothing was changed. Please try again.");
        }
        // Also reset when it worked, for anyone who presses Back on Google's page.
        setPending(false);
    }

    return (
        <div className="max-w-lg p-6">
            <h1 className="text-xl font-semibold">You already have a Noctus account</h1>
            <p className="mt-2 text-sm text-muted-foreground">
                That Google account is already used for one.{' '}
                {boardCount > 0
                    ? `Do you want to bring ${boards} along when you sign in? They'll be added next to the boards you already have.`
                    : 'You can sign in to it instead.'}
            </p>
            <p className="mt-2 text-sm font-medium">
                Google opens once more to sign you in. Choose the same Google account again.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
                {boardCount > 0 && (
                    <Button onClick={() => signIn(true)} disabled={pending}>Sign in and bring {boardCount === 1 ? 'it' : 'them'} along</Button>
                )}
                <Button
                    variant={boardCount > 0 ? 'destructive' : 'default'}
                    onClick={() => {
                        if (boardCount === 0 || confirm(`Sign in without ${boards}? You won't be able to get back to ${boardCount === 1 ? 'it' : 'them'}.`)) {
                            signIn(false);
                        }
                    }}
                    disabled={pending}
                >
                    {boardCount > 0 ? `Sign in without ${boardCount === 1 ? 'it' : 'them'}` : 'Sign in'}
                </Button>
                <Button variant="outline" asChild>
                    <Link href="/">Stay a guest</Link>
                </Button>
            </div>
            <p role="alert" className="mt-3 text-sm text-destructive empty:hidden">{errorMessage}</p>
        </div>
    );
}

// Shown when signing in worked but moving the boards didn't.
export function RetryTransfer() {
    const [pending, setPending] = useState(false);
    const [failedAgain, setFailedAgain] = useState(false);

    async function handleRetry() {
        setPending(true);
        setFailedAgain(false);
        // Only comes back when it failed, success goes to the home page.
        if ((await retryGuestTransfer()) === false) {
            setFailedAgain(true);
            setPending(false);
        }
    }

    return (
        <div className="max-w-lg p-6">
            <h1 className="text-xl font-semibold">Your guest boards haven&apos;t moved yet</h1>
            <p className="mt-2 text-sm text-muted-foreground">
                You&apos;re signed in, but something went wrong while bringing your guest boards along. You can try
                again for up to an hour after you chose to bring them.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={handleRetry} disabled={pending}>{pending ? 'Moving...' : 'Try again'}</Button>
                <Button variant="outline" asChild>
                    <Link href="/">Not now</Link>
                </Button>
            </div>
            <p role="alert" className="mt-3 text-sm text-destructive empty:hidden">
                {failedAgain ? "That didn't work either. Wait a moment before trying again." : null}
            </p>
        </div>
    );
}
