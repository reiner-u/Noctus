'use client'

import { useRouter } from 'next/navigation';
import { duplicateBoard } from '@/lib/actions/boards';
import { useLimits } from '@/components/limits-context';
import { useTabs } from '@/components/tabs-context';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';

// For the menus in the sidebar and the toolbar. Opens the copy when it's done.
export function DuplicateBoardItems({ boardId }: { boardId: string }) {
    const router = useRouter();
    const { attempt } = useLimits();
    const { openTab } = useTabs();

    async function handleDuplicate(withRows: boolean) {
        const copy = await attempt(() => duplicateBoard(boardId, withRows), "Couldn't duplicate the board");
        if (copy.ok) {
            openTab(copy.value.id, copy.value.title);
            router.push(`/board/${copy.value.id}`);
        }
    }

    return (
        <>
            <DropdownMenuItem onClick={() => handleDuplicate(true)}>Duplicate with rows</DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleDuplicate(false)}>Duplicate columns only</DropdownMenuItem>
        </>
    );
}
