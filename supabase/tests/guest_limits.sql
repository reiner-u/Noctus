-- Checks the guest limits with made-up users. Safe to run on the live
-- database once the migration is in: it always ends in an error on purpose,
-- so Postgres undoes everything it did. "ALL CHECKS PASSED" in that error
-- means it worked, anything else is a real failure.

do $test$
declare
    guest_a constant uuid := gen_random_uuid();
    guest_b constant uuid := gen_random_uuid();
    account constant uuid := gen_random_uuid();
    board_a uuid;
    board_a2 uuid;
    board_b uuid;
    board_acc uuid;
    entry_a uuid;
    prop_a uuid;
    prop_a2 uuid;
    folder_id uuid;
    boards_before bigint;
    entries_before bigint;
    n bigint;
    got text;
    step record;
    passed integer := 0;
begin
    select count(*) into boards_before from public.boards;
    select count(*) into entries_before from public.entries;

    -- Nobody real is already over the hidden account caps.
    if exists (select 1 from public.boards group by owner_id having count(*) > 200)
        or exists (select 1 from public.entries group by board_id having count(*) > 2000) then
        raise exception 'FAILED: an existing account is already over a cap';
    end if;

    insert into auth.users (id, aud, role, is_anonymous) values
        (guest_a, 'authenticated', 'authenticated', true),
        (guest_b, 'authenticated', 'authenticated', true),
        (account, 'authenticated', 'authenticated', false);

    -- Guest B's board, which guest A should never reach.
    perform set_config('request.jwt.claims', json_build_object('sub', guest_b, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.boards (title, owner_id) values ('b', guest_b) returning id into board_b;

    -- Everything from here is guest A, through the same role the API uses.
    perform set_config('noctus.change_counted', '', true);
    perform set_config('request.jwt.claims', json_build_object('sub', guest_a, 'role', 'authenticated', 'is_anonymous', true)::text, true);

    for i in 1..5 loop
        insert into public.boards (title, owner_id) values ('a' || i, guest_a) returning id into board_a;
        if i = 1 then board_a2 := board_a; end if;
    end loop;
    for i in 1..10 loop
        insert into public.entries (board_id, sort_order) values (board_a, i) returning id into entry_a;
    end loop;
    insert into public.entries (board_id, sort_order) values (board_a2, 1);
    for i in 1..15 loop
        insert into public.properties (board_id, name, type, sort_order)
        values (board_a, 'p' || i, 'text', i) returning id into prop_a;
    end loop;
    insert into public.properties (board_id, name, type, sort_order)
    values (board_a2, 'other', 'text', 1) returning id into prop_a2;
    for i in 1..20 loop
        insert into public.property_options (property_id, label, sort_order, color) values (prop_a, 'o' || i, i, 'gray');
    end loop;
    for i in 1..5 loop
        insert into public.folders (name, owner_id, sort_order) values ('f' || i, guest_a, i) returning id into folder_id;
    end loop;
    insert into public.cell_values (entry_id, property_id, value_text) values (entry_a, prop_a, repeat('x', 1000));

    -- wanted = the refusal expected, or 'ok' when the change should work.
    for step in
        select * from (values
            ('6th board', format('insert into public.boards (title, owner_id) values (%L, %L)', 'x', guest_a), 'guest_board_limit'),
            ('11th row', format('insert into public.entries (board_id, sort_order) values (%L, 11)', board_a), 'guest_row_limit'),
            ('11 rows in one request', format('insert into public.entries (board_id, sort_order) select %L, i from generate_series(1, 10) i', board_a2), 'guest_row_limit'),
            ('row moved to a full board', format('update public.entries set board_id = %L where board_id = %L', board_a, board_a2), 'guest_row_limit'),
            ('16th column', format('insert into public.properties (board_id, name, type, sort_order) values (%L, %L, %L, 16)', board_a, 'x', 'text'), 'guest_column_limit'),
            ('column moved to a full board', format('update public.properties set board_id = %L where id = %L', board_a, prop_a2), 'guest_column_limit'),
            ('21st option', format('insert into public.property_options (property_id, label, sort_order) values (%L, %L, 21)', prop_a, 'x'), 'guest_option_limit'),
            ('6th folder', format('insert into public.folders (name, owner_id, sort_order) values (%L, %L, 6)', 'x', guest_a), 'guest_folder_limit'),
            ('long cell', format('update public.cell_values set value_text = repeat(%L, 1001) where entry_id = %L', 'x', entry_a), 'guest_text_limit'),
            ('long title', format('update public.boards set title = repeat(%L, 1001) where id = %L', 'x', board_a), 'guest_text_limit'),
            ('long description', format('update public.boards set description = repeat(%L, 1001) where id = %L', 'x', board_a), 'guest_text_limit'),
            ('long folder name', format('update public.folders set name = repeat(%L, 1001) where id = %L', 'x', folder_id), 'guest_text_limit'),
            ('long column name', format('update public.properties set name = repeat(%L, 1001) where id = %L', 'x', prop_a), 'guest_text_limit'),
            ('long option label', format('update public.property_options set label = repeat(%L, 1001) where property_id = %L', 'x', prop_a), 'guest_text_limit'),
            ('cell across two boards', format('insert into public.cell_values (entry_id, property_id) values (%L, %L)', entry_a, prop_a2), 'guest_cell_mismatch'),
            ('row on another guest''s board', format('insert into public.entries (board_id, sort_order) values (%L, 1)', board_b), 'refused'),
            ('board owned by someone else', format('insert into public.boards (title, owner_id) values (%L, %L)', 'x', account), 'refused'),
            ('board given to someone else', format('update public.boards set owner_id = %L where id = %L', guest_b, board_a), 'refused'),
            ('reading the activity table', 'select 1 from private.guest_activity', 'refused'),
            ('normal edit', format('update public.boards set title = %L where id = %L', 'renamed', board_a), 'ok'),
            ('app style cell save', format('insert into public.cell_values (entry_id, property_id, value_text) values (%L, %L, %L) on conflict (entry_id, property_id) do update set value_text = excluded.value_text', entry_a, prop_a, 'hi'), 'ok'),
            ('delete a row, then add one', format('with d as (delete from public.entries where id = %L returning 1) select count(*) from d', entry_a), 'ok'),
            ('row after making space', format('insert into public.entries (board_id, sort_order) values (%L, 11)', board_a), 'ok')
        ) as t (label, query, wanted)
    loop
        got := 'ok';
        begin
            execute step.query;
        exception when others then
            got := sqlerrm;
        end;
        if (step.wanted = 'refused' and got = 'ok') or (step.wanted <> 'refused' and got <> step.wanted) then
            raise exception 'FAILED: % (wanted %, got %)', step.label, step.wanted, got;
        end if;
        passed := passed + 1;
    end loop;

    select count(*) into n from public.boards;
    if n <> 5 then
        raise exception 'FAILED: guest A can see % boards instead of their own 5', n;
    end if;
    passed := passed + 1;

    -- 60 changes in a minute work and the 61st doesn't. Each one is made to
    -- look like its own request.
    reset role;
    update private.guest_activity set changes = 59, window_start = now() where user_id = guest_a;
    set local role authenticated;
    perform set_config('noctus.change_counted', '', true);
    update public.boards set title = 'sixty' where id = board_a;
    got := 'ok';
    begin
        perform set_config('noctus.change_counted', '', true);
        update public.boards set title = 'sixty one' where id = board_a;
    exception when others then
        got := sqlerrm;
    end;
    if got <> 'guest_rate_limit' then
        raise exception 'FAILED: 61st change (got %)', got;
    end if;
    -- A minute later it works again.
    reset role;
    update private.guest_activity set window_start = now() - interval '61 seconds' where user_id = guest_a;
    set local role authenticated;
    perform set_config('noctus.change_counted', '', true);
    update public.boards set title = 'next minute' where id = board_a;
    passed := passed + 3;

    -- Linking Google lifts the limits at once, even with an old token.
    reset role;
    update auth.users set is_anonymous = false where id = guest_a;
    set local role authenticated;
    insert into public.boards (title, owner_id) values ('sixth', guest_a);
    insert into public.entries (board_id, sort_order) values (board_a, 12);
    passed := passed + 1;

    -- Accounts: past every guest limit, and stopped at the hidden caps.
    perform set_config('request.jwt.claims', json_build_object('sub', account, 'role', 'authenticated')::text, true);
    insert into public.boards (title, owner_id) select 'acc', account from generate_series(1, 200);
    select b.id into board_acc from public.boards b limit 1;
    insert into public.entries (board_id, sort_order) select board_acc, i from generate_series(1, 2000) i;
    insert into public.properties (board_id, name, type, sort_order) select board_acc, 'p', 'text', i from generate_series(1, 30) i;
    update public.boards set description = repeat('x', 5000) where id = board_acc;
    for step in
        select * from (values
            (format('insert into public.boards (title, owner_id) values (%L, %L)', 'x', account), 'account_board_limit'),
            (format('insert into public.entries (board_id, sort_order) values (%L, 1)', board_acc), 'account_row_limit')
        ) as t (query, wanted)
    loop
        got := 'ok';
        begin
            execute step.query;
        exception when others then
            got := sqlerrm;
        end;
        if got <> step.wanted then
            raise exception 'FAILED: wanted %, got %', step.wanted, got;
        end if;
        passed := passed + 1;
    end loop;

    -- 300 guests in total, and Google sign-ups still work when it's full.
    reset role;
    select 300 - count(*) into n from auth.users where is_anonymous;
    insert into auth.users (id, aud, role, is_anonymous)
    select gen_random_uuid(), 'authenticated', 'authenticated', true from generate_series(1, n);
    got := 'ok';
    begin
        insert into auth.users (id, aud, role, is_anonymous) values (gen_random_uuid(), 'authenticated', 'authenticated', true);
    exception when others then
        got := sqlerrm;
    end;
    if got <> 'guest_total_limit' then
        raise exception 'FAILED: 301st guest (got %)', got;
    end if;
    insert into auth.users (id, aud, role, is_anonymous) values (gen_random_uuid(), 'authenticated', 'authenticated', false);
    passed := passed + 2;

    -- Removing the made-up users takes their data with them, and the data
    -- that was there before is all still there.
    perform set_config('request.jwt.claims', '', true);
    delete from auth.users where id in (guest_a, guest_b, account);
    if (select count(*) from public.boards) <> boards_before
        or (select count(*) from public.entries) <> entries_before then
        raise exception 'FAILED: board or row counts changed';
    end if;
    passed := passed + 1;

    raise exception 'ALL CHECKS PASSED (%). Everything was undone, this error is on purpose.', passed;
end;
$test$;
