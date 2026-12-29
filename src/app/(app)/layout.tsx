import { createClient } from '@/lib/supabase/server';
import { getBoards, getFolders } from '@/lib/queries/boards';
import { Sidebar } from '@/components/sidebar';
import { TabsProvider } from '@/components/tabs-context';
import { LimitsProvider } from '@/components/limits-context';
import { TabBar } from '@/components/tab-bar';

export default async function AppLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;

    const boards = await getBoards();
    const folders = await getFolders();

    return (
        <TabsProvider key={claims?.sub} userId={claims?.sub} boards={boards}>
        <LimitsProvider isGuest={!!claims?.is_anonymous}>
        <div className="flex h-screen">
        <Sidebar user={claims} boards={boards} folders={folders} />
        <main className="flex-1 overflow-y-auto">
            <TabBar />
            {children}
        </main>
        </div>
        </LimitsProvider>
        </TabsProvider>
    );
    }