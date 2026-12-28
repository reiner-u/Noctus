// What guests are told about their limits. The limits themselves are
// enforced in the database (supabase/migrations/20261225000000_guest_limits.sql),
// so changing a number here only changes the wording.
export const GUEST_LIMITS = {
    boards: 5,
    rowsPerBoard: 10,
    inactiveDays: 30,
} as const;
