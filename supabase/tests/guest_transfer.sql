-- Checks moving guest boards into an account, with made-up users. Works like
-- guest_limits.sql: it always ends in an error on purpose so Postgres undoes
-- everything, and "ALL CHECKS PASSED" is the good one.

do $test$
declare
    guest constant uuid := gen_random_uuid();
    linked constant uuid := gen_random_uuid();
    account constant uuid := gen_random_uuid();
    full_account constant uuid := gen_random_uuid();
    others_before bigint;
    others_after bigint;
    first_token text;
    token text;
    linked_token text;
    guest_folder uuid;
    guest_board uuid;
    n integer;
    got text;
    step record;
    passed integer := 0;
begin
    select count(*) into others_before from public.boards;

    insert into auth.users (id, aud, role, is_anonymous) values
        (guest, 'authenticated', 'authenticated', true),
        (linked, 'authenticated', 'authenticated', true),
        (account, 'authenticated', 'authenticated', false),
        (full_account, 'authenticated', 'authenticated', false);
    insert into public.folders (name, owner_id, sort_order) values ('mine', account, 4);
    insert into public.boards (title, owner_id) values ('mine', account);
    insert into public.boards (title, owner_id) select 'x', full_account from generate_series(1, 199);

    -- The guest: two boards, one in a folder with a row in it.
    perform set_config('request.jwt.claims', json_build_object('sub', guest, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.folders (name, owner_id, sort_order) values ('guest folder', guest, 0) returning id into guest_folder;
    insert into public.boards (title, owner_id, folder_id) values ('g1', guest, guest_folder) returning id into guest_board;
    insert into public.boards (title, owner_id) values ('g2', guest);
    insert into public.entries (board_id, sort_order) values (guest_board, 1);
    first_token := public.start_guest_transfer();
    token := public.start_guest_transfer();

    -- A guest who links Google after asking for a token.
    perform set_config('request.jwt.claims', json_build_object('sub', linked, 'role', 'authenticated')::text, true);
    insert into public.boards (title, owner_id) values ('l', linked);
    linked_token := public.start_guest_transfer();
    reset role;
    update auth.users set is_anonymous = false where id = linked;

    for step in
        select * from (values
            ('a guest can''t claim', guest, 'select public.claim_guest_transfer(' || quote_literal(token) || ')', 'guest_transfer_needs_account'),
            ('an account can''t start one', account, 'select public.start_guest_transfer()', 'guest_transfer_not_a_guest'),
            ('made-up token', account, 'select public.claim_guest_transfer(''nope'')', 'guest_transfer_expired'),
            ('empty token', account, 'select public.claim_guest_transfer(null)', 'guest_transfer_expired'),
            ('replaced token', account, 'select public.claim_guest_transfer(' || quote_literal(first_token) || ')', 'guest_transfer_expired'),
            ('guest that became an account', account, 'select public.claim_guest_transfer(' || quote_literal(linked_token) || ')', 'guest_transfer_expired'),
            ('account without room', full_account, 'select public.claim_guest_transfer(' || quote_literal(token) || ')', 'account_board_limit'),
            ('reading the tokens', account, 'select 1 from private.guest_transfers', 'permission denied for schema private')
        ) as t (label, who, query, wanted)
    loop
        perform set_config('request.jwt.claims', json_build_object('sub', step.who, 'role', 'authenticated')::text, true);
        set local role authenticated;
        got := 'ok';
        begin
            execute step.query;
        exception when others then
            got := sqlerrm;
        end;
        reset role;
        if got <> step.wanted then
            raise exception 'FAILED: % (wanted %, got %)', step.label, step.wanted, got;
        end if;
        passed := passed + 1;
    end loop;

    -- Signed out visitors can't call either one.
    set local role anon;
    foreach got in array array['select public.start_guest_transfer()', 'select public.claim_guest_transfer(''x'')'] loop
        begin
            execute got;
            got := 'ok';
        exception when insufficient_privilege then
            got := 'refused';
        end;
        if got <> 'refused' then
            raise exception 'FAILED: signed out visitor got through';
        end if;
        passed := passed + 1;
    end loop;
    reset role;

    -- An expired token.
    update private.guest_transfers set expires_at = now() - interval '1 second' where guest_id = guest;
    perform set_config('request.jwt.claims', json_build_object('sub', account, 'role', 'authenticated')::text, true);
    set local role authenticated;
    got := 'ok';
    begin
        perform public.claim_guest_transfer(token);
    exception when others then
        got := sqlerrm;
    end;
    reset role;
    if got <> 'guest_transfer_expired' then
        raise exception 'FAILED: expired token (got %)', got;
    end if;
    passed := passed + 1;
    update private.guest_transfers set expires_at = now() + interval '1 hour' where guest_id = guest;

    -- None of the refusals above changed anything.
    select count(*) into n from public.boards where owner_id = guest;
    if n <> 2 then
        raise exception 'FAILED: a refused claim touched the guest boards';
    end if;
    passed := passed + 1;

    -- The real thing.
    set local role authenticated;
    n := public.claim_guest_transfer(token);
    if n <> 2 then
        raise exception 'FAILED: moved % boards instead of 2', n;
    end if;
    if (select count(*) from public.boards) <> 3
        or not exists (select 1 from public.boards b where b.id = guest_board and b.folder_id = guest_folder)
        or not exists (select 1 from public.entries e where e.board_id = guest_board)
        or (select f.sort_order from public.folders f where f.id = guest_folder) <> 5 then
        raise exception 'FAILED: boards, folder or rows did not arrive as they were';
    end if;
    got := 'ok';
    begin
        perform public.claim_guest_transfer(token);
    exception when others then
        got := sqlerrm;
    end;
    reset role;
    if got <> 'guest_transfer_expired' then
        raise exception 'FAILED: the token worked twice';
    end if;
    if exists (select 1 from auth.users where id = guest)
        or not exists (select 1 from public.boards where owner_id = linked) then
        raise exception 'FAILED: wrong user cleaned up';
    end if;
    passed := passed + 4;

    perform set_config('request.jwt.claims', '', true);
    delete from auth.users where id in (guest, linked, account, full_account);
    select count(*) into others_after from public.boards;
    if others_after <> others_before then
        raise exception 'FAILED: other boards changed';
    end if;
    passed := passed + 1;

    raise exception 'ALL CHECKS PASSED (%). Everything was undone, this error is on purpose.', passed;
end;
$test$;
