import { GUEST_LIMITS } from '@/lib/guest-limits';

// The names the database gives its refusals, with what to tell people.
const LIMIT_MESSAGES = {
    guest_board_limit: {
        title: `You've used all ${GUEST_LIMITS.boards} guest boards`,
        description: `Guest accounts can have up to ${GUEST_LIMITS.boards} boards. Delete one to make room, or create an account to add more and keep the ones you have.`,
        dismiss: "I'll remove some",
    },
    guest_row_limit: {
        title: `This board has all ${GUEST_LIMITS.rowsPerBoard} guest rows`,
        description: `Guest accounts can have up to ${GUEST_LIMITS.rowsPerBoard} rows on each board. Delete one to make room, or create an account to add more and keep the ones you have.`,
        dismiss: "I'll remove some",
    },
    guest_column_limit: {
        title: `This board has all ${GUEST_LIMITS.columnsPerBoard} guest columns`,
        description: `Guest accounts can have up to ${GUEST_LIMITS.columnsPerBoard} columns on each board. Delete one to make room, or create an account to add more and keep your boards.`,
        dismiss: "I'll remove some",
    },
    guest_option_limit: {
        title: `This column has all ${GUEST_LIMITS.optionsPerDropdown} guest options`,
        description: `Guest accounts can have up to ${GUEST_LIMITS.optionsPerDropdown} options in each select column. Delete one to make room, or create an account to add more and keep your boards.`,
        dismiss: "I'll remove some",
    },
    guest_folder_limit: {
        title: `You've used all ${GUEST_LIMITS.folders} guest folders`,
        description: `Guest accounts can have up to ${GUEST_LIMITS.folders} folders. Delete one to make room, or create an account to add more and keep your boards.`,
        dismiss: "I'll remove some",
    },
    guest_text_limit: {
        title: "That's too long for a guest account",
        description: `Guest accounts can have up to ${GUEST_LIMITS.textLength.toLocaleString('en-US')} characters in one field, so your last change wasn't saved. Shorten it, or create an account to write more and keep your boards.`,
        dismiss: "I'll shorten it",
    },
    // The next two aren't from the database. See pasteRows, which returns them
    // when it's refused for adding too much at once.
    guest_paste_limit: {
        title: "That doesn't fit on this board",
        description: `Guest boards can have up to ${GUEST_LIMITS.rowsPerBoard} rows, ${GUEST_LIMITS.columnsPerBoard} columns, and ${GUEST_LIMITS.optionsPerDropdown} options in each select column, so nothing was pasted. Make some room or paste less, or create an account to add more and keep your boards.`,
        dismiss: 'OK',
    },
    account_paste_limit: {
        title: "That doesn't fit on this board",
        description: 'A board can have up to 2,000 rows, so nothing was pasted. Make some room or paste fewer rows.',
        dismiss: 'OK',
    },
    guest_rate_limit: {
        title: "That's a lot of changes at once",
        description: `Guest accounts can make up to ${GUEST_LIMITS.changesPerMinute} changes a minute, so your last change wasn't saved. Wait a minute and do it again, or create an account to work without this limit.`,
        dismiss: "I'll wait",
    },
    account_board_limit: {
        title: "You've reached the board limit",
        description: 'An account can have up to 200 boards. Delete one to make room for another.',
        dismiss: 'OK',
    },
    account_row_limit: {
        title: 'This board is full',
        description: 'A board can have up to 2,000 rows. Delete some to make room for more.',
        dismiss: 'OK',
    },
} as const;

export type LimitCode = keyof typeof LIMIT_MESSAGES;

// What an action returns when the database refused it because of a limit.
// It has to be returned and not thrown, because Next.js hides the message of
// a thrown error in production.
export interface Limited {
    limit: LimitCode;
}

export function getLimitMessage(code: LimitCode) {
    return { ...LIMIT_MESSAGES[code], offerAccount: code.startsWith('guest_') };
}

export function isLimited(result: unknown): result is Limited {
    return typeof result === 'object' && result !== null && 'limit' in result;
}

// For actions: hands a limit back to the page, throws anything else.
export function limitedOrThrow(what: string, error: { message: string }): Limited {
    if (Object.hasOwn(LIMIT_MESSAGES, error.message)) {
        return { limit: error.message as LimitCode };
    }
    throw new Error(`${what}: ${error.message}`);
}
