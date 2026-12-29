'use server'

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { TRANSFER_COOKIE, claimGuestTransfer } from '@/lib/guest-transfer';

// Runs while still signed in as the guest, right before going to Google.
// Returns whether it worked, since thrown messages are hidden in production.
export async function startGuestTransfer(): Promise<boolean> {
    const supabase = await createClient();
    const { data: token, error } = await supabase.rpc('start_guest_transfer');
    if (error) {
        console.error('Error starting the guest transfer:', error.message);
        return false;
    }

    (await cookies()).set(TRANSFER_COOKIE, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        // Not strict, coming back from Google counts as another site.
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60,
    });
    return true;
}

export async function dropGuestTransfer() {
    (await cookies()).delete(TRANSFER_COOKIE);
}

export async function retryGuestTransfer(): Promise<boolean> {
    const token = (await cookies()).get(TRANSFER_COOKIE)?.value;
    const moved = token ? await claimGuestTransfer(await createClient(), token) : null;
    if (moved === null) {
        return false;
    }
    redirect(`/?moved=${moved}`);
}
