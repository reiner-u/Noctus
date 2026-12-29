-- Stops the daily guest cleanup. Leaves pg_cron on, other jobs may use it.

select cron.unschedule('delete-old-guests');
