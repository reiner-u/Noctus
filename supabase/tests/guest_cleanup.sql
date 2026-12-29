-- Checks which guests the cleanup deletes, with made-up users. Works like the
-- other tests: it always ends in an error on purpose so Postgres undoes
-- everything, and "ALL CHECKS PASSED" is the good one.

do $test$
declare
    -- old: 31 days. edited, visited: old, but active lately. recent: 29 days.
    -- account: old and not a guest. linked: was a guest, has an account now.
    names constant text[] := array['old', 'edited', 'visited', 'recent', 'account', 'linked'];
    ids uuid[] := array(select gen_random_uuid() from generate_series(1, 6));
    accounts_before bigint;
    account_boards_before bigint;
    got text;
    passed integer := 0;
begin
    select count(*) into accounts_before from auth.users where not is_anonymous;
    select count(*) into account_boards_before
    from public.boards b join auth.users u on u.id = b.owner_id where not u.is_anonymous;

    insert into auth.users (id, aud, role, is_anonymous, created_at, last_sign_in_at)
    select ids[i], 'authenticated', 'authenticated', names[i] not in ('account', 'linked'),
        now() - d, now() - d
    from (select i, case when names[i] = 'recent' then interval '29 days' else interval '31 days' end as d
          from generate_series(1, 6) i) t;
    insert into public.boards (title, owner_id) select 'cleanup test', id from unnest(ids) id;
    insert into public.entries (board_id, sort_order)
    select b.id, 0 from public.boards b where b.owner_id = any (ids);
    insert into private.guest_activity (user_id, last_active_at) values
        (ids[1], now() - interval '31 days'),
        (ids[2], now() - interval '1 day'),
        (ids[6], now() - interval '31 days');
    insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at) values
        (gen_random_uuid(), ids[1], now() - interval '31 days', now() - interval '31 days', null),
        (gen_random_uuid(), ids[3], now() - interval '31 days', now() - interval '31 days',
         (now() - interval '1 day') at time zone 'utc');

    -- The list shows the old one and nobody else.
    select string_agg(names[array_position(ids, l.guest_id)] || ' ' || l.boards, ', ') into got
    from private.list_old_guests() l where l.guest_id = any (ids);
    if got is distinct from 'old 1' then
        raise exception 'FAILED: the list (got %)', got;
    end if;
    passed := passed + 1;

    -- Nobody using the app can run either one.
    foreach got in array array['select private.delete_old_guests()', 'select private.list_old_guests()'] loop
        set local role authenticated;
        begin
            execute got;
            got := 'ok';
        exception when insufficient_privilege then
            got := 'refused';
        end;
        reset role;
        if got <> 'refused' then
            raise exception 'FAILED: someone using the app could run the cleanup';
        end if;
        passed := passed + 1;
    end loop;

    -- Deletes that one with its board, and keeps everyone else's.
    if private.delete_old_guests() < 1 then
        raise exception 'FAILED: nothing was deleted';
    end if;
    select string_agg(n, ', ' order by i) into got
    from unnest(names) with ordinality t (n, i)
    where exists (select 1 from auth.users u where u.id = ids[i])
        and exists (select 1 from public.entries e join public.boards b on b.id = e.board_id
                    where b.owner_id = ids[i]);
    if got is distinct from 'edited, visited, recent, account, linked' then
        raise exception 'FAILED: wrong guests kept (%)', got;
    end if;
    if exists (select 1 from public.boards b where b.owner_id = ids[1]) then
        raise exception 'FAILED: the old guest''s board is still there';
    end if;
    passed := passed + 2;

    -- A second run has nothing left to do.
    if private.delete_old_guests() <> 0 then
        raise exception 'FAILED: the second run deleted more';
    end if;
    passed := passed + 1;

    delete from auth.users where id = any (ids);
    if (select count(*) from auth.users where not is_anonymous) <> accounts_before
        or (select count(*) from public.boards b join auth.users u on u.id = b.owner_id
            where not u.is_anonymous) <> account_boards_before then
        raise exception 'FAILED: an account or its boards changed';
    end if;
    passed := passed + 1;

    raise exception 'ALL CHECKS PASSED (%). Everything was undone, this error is on purpose.', passed;
end;
$test$;
