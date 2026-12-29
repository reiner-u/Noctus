import { createClient } from '@/lib/supabase/client';

function callbackUrl() {
    return `${window.location.origin}/auth/callback`;
}

// Both of these leave the page for Google and come back through
// /auth/callback. They only return early when that couldn't start.

export async function signInWithGoogle() {
    const { error } = await createClient().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: callbackUrl() },
    });
    return error;
}

// Gets a guest's boards ready to move to the account they sign in to next.
export async function startGuestTransfer() {
    const response = await fetch('/auth/guest-transfer', { method: 'POST' });
    if (!response.ok) {
        throw new Error('The transfer did not start');
    }
}

export async function dropGuestTransfer() {
    const response = await fetch('/auth/guest-transfer', { method: 'DELETE' });
    if (!response.ok) {
        throw new Error('The transfer was not cleared');
    }
}

// Turns the current guest into an account by linking Google to it. The user
// stays the same one, so all of their boards stay where they are.
export async function linkGoogleToGuest() {
    const { error } = await createClient().auth.linkIdentity({
        provider: 'google',
        options: { redirectTo: callbackUrl() },
    });
    return error;
}
