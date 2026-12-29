-- Removes what the guest_transfer migration added. Boards that were already
-- moved stay in the accounts they were moved to. Run this one before the
-- guest_limits undo script.

begin;

set local lock_timeout = '5s';

drop function public.claim_guest_transfer(text);
drop function public.start_guest_transfer();
drop table private.guest_transfers;

commit;
