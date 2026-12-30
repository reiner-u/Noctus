'use client'

import { useState } from 'react';
import Link from 'next/link';
import type { Board, Folder } from '@/lib/types';
import { SidebarFooter } from '@/components/sidebar-footer';
import { createBoard, createFolder, createMasterScheduleTemplate, deleteBoard, moveBoardToFolder } from '@/lib/actions/boards';
import { Button } from '@/components/ui/button';
import { PanelLeftClose, PanelLeftOpen, Plus, MoreHorizontal } from 'lucide-react';
import { useTabs } from '@/components/tabs-context';
import { useLimits } from '@/components/limits-context';
import { FolderRow } from '@/components/folder-row';
import { DuplicateBoardItems } from '@/components/duplicate-board-items';
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubTrigger,
    DropdownMenuSubContent,
} from '@/components/ui/dropdown-menu';

export function Sidebar({
    user,
    boards,
    folders,
}: {
    user: /* TODO: type this once I have a real User type */ any;
    boards: Board[];
    folders: Folder[];
}) {
    const [isCollapsed, setIsCollapsed] = useState(false);
    const { openTab } = useTabs();
    const { attempt } = useLimits();

    // One flat level only, a folder never contains another folder,
    // that's the scoping call from the phases-part-2 doc.
    const ungroupedBoards = boards.filter((b) => !b.folder_id);
    const folderedBoards = folders.map((folder) => ({
        ...folder,
        boards: boards.filter((b) => b.folder_id === folder.id),
    }));

    function renderBoardRow(board: Board) {
        return (
            <div
                key={board.id}
                className="group flex items-center justify-between gap-2 rounded-md p-2 transition-colors hover:bg-sidebar-accent"
            >
                <Link
                    href={`/board/${board.id}`}
                    onClick={() => openTab(board.id, board.title)}
                    className="flex-1 truncate"
                >
                    {board.title}
                </Link>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Board options"
                            className="opacity-0 transition-opacity group-hover:opacity-100 data-[state=open]:opacity-100"
                        >
                            <MoreHorizontal />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-auto">
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                Add to folder
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent>
                                {folders.map((folder) => (
                                    <DropdownMenuItem
                                        key={folder.id}
                                        onClick={() => attempt(() => moveBoardToFolder(board.id, folder.id), "Couldn't move the board")}
                                    >
                                        {folder.name}
                                    </DropdownMenuItem>
                                ))}
                                {folders.length > 0 && <DropdownMenuSeparator />}
                                <DropdownMenuItem onClick={() => attempt(() => createFolder('New folder', board.id), "Couldn't create the folder")}>
                                    <Plus />
                                    Create new folder
                                </DropdownMenuItem>
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                        {board.folder_id && (
                            <DropdownMenuItem onClick={() => attempt(() => moveBoardToFolder(board.id, null), "Couldn't move the board")}>
                                Remove from folder
                            </DropdownMenuItem>
                        )}
                        <DuplicateBoardItems boardId={board.id} />
                        <DropdownMenuItem
                            variant="destructive"
                            onClick={() => {
                                if (confirm(`Delete "${board.title}"? This deletes every property, row, and value on it too.`)) {
                                    attempt(() => deleteBoard(board.id), "Couldn't delete the board");
                                }
                            }}
                        >
                            Delete
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        );
    }

    return (
        <aside className={`flex flex-col border-r bg-sidebar text-sidebar-foreground transition-all ${isCollapsed ? 'w-12' : 'w-64'}`}>
            <div className="p-2">
                <Button variant="ghost" size="icon" aria-label={isCollapsed ? 'Open sidebar' : 'Close sidebar'} onClick={() => setIsCollapsed(!isCollapsed)}>
                    {isCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
                </Button>
            </div>

            {!isCollapsed && (
                <>
                    <div className="flex-1 overflow-y-auto">
                        {ungroupedBoards.map(renderBoardRow)}

                        {folderedBoards.map((folder) => (
                            <div key={folder.id} className="pt-2">
                                <FolderRow folder={folder} />
                                <div className="pl-4">
                                    {folder.boards.map(renderBoardRow)}
                                </div>
                            </div>
                        ))}
                        
                        <div className="p-2">
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label="New" title="New board or folder">
                                        <Plus />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start">
                                    <DropdownMenuItem onClick={() => attempt(() => createBoard(), "Couldn't create the board")}>
                                        New board
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => attempt(() => createFolder('New folder'), "Couldn't create the folder")}>
                                        New folder
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => attempt(() => createMasterScheduleTemplate(), "Couldn't finish creating the board")}>
                                        Master Schedule template
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </div>
                    <SidebarFooter user={user} boardCount={boards.length} />
                </>
            )}
        </aside>
    );
}
