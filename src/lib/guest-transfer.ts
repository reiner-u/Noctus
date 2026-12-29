import { cookies } from 'next/headers';
import type { createClient } from '@/lib/supabase/server';

// Holds the token that proves someone was the guest, while they go off to
// Google to sign in to the account their boards should move to.
export const TRANSFER_COOKIE = 'guest_transfer';

// Moves the boards into whoever is signed in now. Returns null when it didn't
// work, and keeps the cookie in that case so it can be tried again.
export async function claimGuestTransfer(
    supabase: Awaited<ReturnType<typeof createClient>>,
    token: string
): Promise<number | null> {
    const { data, error } = await supabase.rpc('claim_guest_transfer', { transfer_token: token });
    if (error) {
        console.error('Error moving guest boards:', error.message);
        return null;
    }
    (await cookies()).delete(TRANSFER_COOKIE);
    return data as number;
}
