'use client';

import { useState } from 'react';
import {createClient} from '@/lib/supabase/client';
import { ThemeToggle } from '@/components/theme-toggle';
import { dropGuestTransfer } from '@/lib/actions/guest-transfer';
import { CreateAccountButton } from '@/components/create-account-button';
import { Button } from '@/components/ui/button';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';

export function SidebarFooter({ user, boardCount }: { user: any; boardCount: number }) {
    const supabase = createClient();
    const [showGuestWarning, setShowGuestWarning] = useState(false);

    // Nobody can sign back in to a guest account, so signing out loses its
    // boards. With no boards there's nothing to warn about.
    function handleSignOutClick() {
        if (user?.is_anonymous && boardCount > 0) {
            setShowGuestWarning(true);
        } else {
            handleSignOut();
        }
    }

    async function handleSignOut() {
        if (user?.is_anonymous) {
            // Otherwise the next account to sign in here could get the boards
            // of a guest who started moving them and then changed their mind.
            try {
                await dropGuestTransfer();
            } catch (error) {
                console.error('Error clearing the guest transfer:', error);
            }
        }
        const { error } = await supabase.auth.signOut();
        if (error) {
            console.error('Error during sign out:', error.message);
        } else {
            console.log('Signed out successfully');
            window.location.href = `${window.location.origin}/login`;
        }
    }

    return (
        <div className = "p-4 border-t">
            <div className="flex items-center justify-between mb-2">
                <header className="text-sm font-semibold">Signed in as</header>
                <ThemeToggle />
            </div>
            <div className="text-sm mb-4">{user?.email || (user?.is_anonymous ? 'Guest' : 'Unknown user')}</div>
            {user?.is_anonymous && <CreateAccountButton className="mb-2 w-full" />}
            <button
                onClick={handleSignOutClick}
                className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600"
            >
                Sign Out
            </button>

            <AlertDialog open={showGuestWarning} onOpenChange={setShowGuestWarning}>
                <AlertDialogContent>
                    <AlertDialogTitle>Your boards aren&apos;t saved to an account</AlertDialogTitle>
                    <AlertDialogDescription>
                        You&apos;re using Noctus as a guest. If you sign out, you&apos;ll lose{' '}
                        {boardCount === 1 ? 'your board' : `all ${boardCount} of your boards`} and everything in{' '}
                        {boardCount === 1 ? 'it' : 'them'}, and there&apos;s no way to get back in.
                        Create an account with Google to keep {boardCount === 1 ? 'it' : 'them'}.
                    </AlertDialogDescription>
                    <AlertDialogFooter>
                        <AlertDialogCancel asChild>
                            <Button variant="outline">Stay signed in</Button>
                        </AlertDialogCancel>
                        <AlertDialogAction asChild>
                            <Button variant="destructive" onClick={handleSignOut}>Sign out anyway</Button>
                        </AlertDialogAction>
                        <CreateAccountButton />
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}