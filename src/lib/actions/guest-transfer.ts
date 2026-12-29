'use server'

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { TRANSFER_COOKIE, claimGuestTransfer } from '@/lib/guest-transfer';

// Returns whether it worked, since thrown messages are hidden in production.
export async function retryGuestTransfer(): Promise<boolean> {
    const token = (await cookies()).get(TRANSFER_COOKIE)?.value;
    const moved = token ? await claimGuestTransfer(await createClient(), token) : null;
    if (moved === null) {
        return false;
    }
    redirect(`/?moved=${moved}`);
}
