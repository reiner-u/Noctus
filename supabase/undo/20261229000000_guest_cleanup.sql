-- Removes the cleanup functions. If the schedule is on, run its undo script
-- first, or the daily job will fail every day. Deleted guests don't come back.

begin;

set local lock_timeout = '5s';

drop function private.delete_old_guests();
drop function private.list_old_guests();

commit;
