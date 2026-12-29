-- Runs the guest cleanup every day at 09:17 UTC. Check the list first:
--     select * from private.list_old_guests();
--
-- Past runs:  select * from cron.job_run_details order by start_time desc limit 10;
-- Undo script: supabase/undo/20261229000001_guest_cleanup_schedule.sql

begin;

create extension if not exists pg_cron with schema pg_catalog;

-- Scheduling the same name again replaces the job, so there's only ever one.
select cron.schedule('delete-old-guests', '17 9 * * *', 'select private.delete_old_guests()');

commit;
