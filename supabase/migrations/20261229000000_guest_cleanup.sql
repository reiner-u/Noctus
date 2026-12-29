-- Finds and deletes guests nobody has used for 30 days, with their boards.
-- This only adds the two functions, nothing runs by itself yet. That's the
-- guest_cleanup_schedule migration, so the list can be checked first with:
--     select * from private.list_old_guests();
--
-- Undo script: supabase/undo/20261229000000_guest_cleanup.sql

begin;

set local lock_timeout = '5s';

-- Opening the app counts as activity too, not just changing something.
-- Supabase refreshes the session while someone uses the app, and that time
-- is saved in UTC without a time zone.
create function private.list_old_guests()
returns table (guest_id uuid, created_at timestamptz, last_active_at timestamptz, boards bigint)
language sql
stable
security definer
set search_path = ''
as $$
    select g.id, g.created_at, g.last_active_at,
        (select count(*) from public.boards b where b.owner_id = g.id)
    from (
        select u.id, u.created_at, greatest(
            u.created_at,
            u.last_sign_in_at,
            (select a.last_active_at from private.guest_activity a where a.user_id = u.id),
            (select max(greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc'))
             from auth.sessions s where s.user_id = u.id)
        ) as last_active_at
        from auth.users u
        where u.is_anonymous
    ) g
    where g.last_active_at < now() - interval '30 days'
    order by g.last_active_at;
$$;

-- Checks is_anonymous again on the row it deletes, so a guest who becomes an
-- account at that very moment is left alone. Boards, folders and rows go
-- with the user.
create function private.delete_old_guests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    deleted integer;
begin
    delete from auth.users u
    where u.is_anonymous and u.id in (select o.guest_id from private.list_old_guests() o);
    get diagnostics deleted = row_count;
    return deleted;
end;
$$;

revoke all on function private.list_old_guests() from public, anon, authenticated;
revoke all on function private.delete_old_guests() from public, anon, authenticated;

commit;
