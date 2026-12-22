// A date picked in a cell is stored as midnight UTC, so its calendar day
// has to be read back in UTC. Reading it in local time lands on the
// evening before anywhere west of Greenwich, which made everything look
// due a day early. Today is the opposite, it's whatever day it is where
// the person is. Both become a plain day before getting compared.
export function daysUntil(dueDate: Date, now: Date = new Date()): number {
    const due = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((due - today) / (1000 * 60 * 60 * 24));
}

export type Urgency = 'overdue' | 'soon' | 'later';

// Three days is enough notice to still do something about it, without
// half the board being gold all the time.
const SOON_DAYS = 3;

export function getUrgency(days: number): Urgency {
    if (days < 0) return 'overdue';
    return days <= SOON_DAYS ? 'soon' : 'later';
}
