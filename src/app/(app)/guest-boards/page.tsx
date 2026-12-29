import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getBoards } from '@/lib/queries/boards';
import { TRANSFER_COOKIE } from '@/lib/guest-transfer';
import { ExistingAccountChoice, RetryTransfer } from '@/components/guest-boards-choice';

// Where /auth/callback sends people when a guest's boards need a decision.
export default async function GuestBoardsPage() {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();

    if (data?.claims.is_anonymous) {
        const boards = await getBoards();
        return <ExistingAccountChoice boardCount={boards.length} />;
    }
    if ((await cookies()).has(TRANSFER_COOKIE)) {
        return <RetryTransfer />;
    }
    redirect('/');
}
