-- Limits for guest (anonymous) users, plus high safety caps for accounts.
-- These live in the database because the publishable key is public, so
-- anyone can call the API directly and skip the app's own checks.
--
-- Undo script: supabase/undo/20261225000000_guest_limits.sql

begin;

-- Give up instead of queueing behind other work and blocking the live app.
set local lock_timeout = '5s';

-- This schema isn't exposed through the API, so nothing in it can be
-- called or read with the publishable key.
create schema private;
revoke all on schema private from public, anon, authenticated;

-- One row per guest: the current one-minute window, and when the guest
-- last changed something. The 30 day cleanup will use the second part.
create table private.guest_activity (
    user_id uuid primary key references auth.users (id) on delete cascade,
    window_start timestamptz not null default now(),
    changes integer not null default 1,
    last_active_at timestamptz not null default now()
);
revoke all on private.guest_activity from public, anon, authenticated;
-- No policies on purpose: only the functions below should ever touch this.
alter table private.guest_activity enable row level security;

-- Reads the user record and not the sign-in token, because the token can
-- still say "guest" for a while after someone links Google.
create function private.is_guest(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce((select u.is_anonymous from auth.users u where u.id = uid), false);
$$;

-- Makes checks for the same parent wait for each other. Without this, two
-- requests at the same moment could both count 4 boards and both add a 5th.
create function private.lock_parent(kind text, parent_id uuid)
returns void
language sql
volatile
set search_path = ''
as $$
    select pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('noctus:' || kind || ':' || parent_id::text, 0)
    );
$$;

-- Boards per person: 5 for guests, 200 for accounts.
create function private.check_board_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    guest boolean := private.is_guest(new.owner_id);
    max_boards integer := case when guest then 5 else 200 end;
begin
    if new.owner_id is null then
        return new;
    end if;
    perform private.lock_parent('boards', new.owner_id);
    if (select count(*) from public.boards b
        where b.owner_id = new.owner_id and b.id <> new.id) >= max_boards then
        raise exception using
            message = case when guest then 'guest_board_limit' else 'account_board_limit' end,
            detail = format('The limit is %s boards.', max_boards);
    end if;
    return new;
end;
$$;

-- Rows per board: 10 for guests, 2,000 for accounts.
create function private.check_row_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    guest boolean := private.is_guest(
        (select b.owner_id from public.boards b where b.id = new.board_id)
    );
    max_rows integer := case when guest then 10 else 2000 end;
begin
    if new.board_id is null then
        return new;
    end if;
    perform private.lock_parent('rows', new.board_id);
    if (select count(*) from public.entries e
        where e.board_id = new.board_id and e.id <> new.id) >= max_rows then
        raise exception using
            message = case when guest then 'guest_row_limit' else 'account_row_limit' end,
            detail = format('The limit is %s rows per board.', max_rows);
    end if;
    return new;
end;
$$;

-- Columns per board: 15 for guests.
create function private.check_column_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not private.is_guest(
        (select b.owner_id from public.boards b where b.id = new.board_id)
    ) then
        return new;
    end if;
    perform private.lock_parent('columns', new.board_id);
    if (select count(*) from public.properties p
        where p.board_id = new.board_id and p.id <> new.id) >= 15 then
        raise exception using
            message = 'guest_column_limit',
            detail = 'The limit is 15 columns per board.';
    end if;
    return new;
end;
$$;

-- Options per dropdown: 20 for guests.
create function private.check_option_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not private.is_guest(
        (select b.owner_id
         from public.properties p
         join public.boards b on b.id = p.board_id
         where p.id = new.property_id)
    ) then
        return new;
    end if;
    perform private.lock_parent('options', new.property_id);
    if (select count(*) from public.property_options o
        where o.property_id = new.property_id and o.id <> new.id) >= 20 then
        raise exception using
            message = 'guest_option_limit',
            detail = 'The limit is 20 options per dropdown.';
    end if;
    return new;
end;
$$;

-- Folders per person: 5 for guests.
create function private.check_folder_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not private.is_guest(new.owner_id) then
        return new;
    end if;
    perform private.lock_parent('folders', new.owner_id);
    if (select count(*) from public.folders f
        where f.owner_id = new.owner_id and f.id <> new.id) >= 5 then
        raise exception using
            message = 'guest_folder_limit',
            detail = 'The limit is 5 folders.';
    end if;
    return new;
end;
$$;

-- Text length: 1,000 characters for guests, on every text field they can
-- fill in. The trigger passes in the names of the columns to check.
-- Numbers go through the same check, since a Postgres numeric can hold
-- thousands of digits.
create function private.check_text_length()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    fields jsonb := to_jsonb(new);
    field text;
begin
    foreach field in array tg_argv loop
        if length(fields ->> field) > 1000 then
            if private.is_guest((select auth.uid())) then
                raise exception using
                    message = 'guest_text_limit',
                    detail = 'The limit is 1,000 characters.';
            end if;
            return new;
        end if;
    end loop;
    return new;
end;
$$;

-- A cell has to join a row and a column from the same board. Otherwise a
-- guest could pair each row with the columns of all their other boards and
-- store several times more than the limits allow.
create function private.check_guest_cell()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if private.is_guest((select auth.uid())) and not exists (
        select 1
        from public.entries e
        join public.properties p on p.board_id = e.board_id
        where e.id = new.entry_id and p.id = new.property_id
    ) then
        raise exception using
            message = 'guest_cell_mismatch',
            detail = 'The row and column must be on the same board.';
    end if;
    return new;
end;
$$;

-- Changes per minute: 60 for guests. Each request counts once, however many
-- tables it touches, so deleting a full board is one change.
create function private.count_guest_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    uid uuid := auth.uid();
    used integer;
begin
    if uid is null
        or current_setting('noctus.change_counted', true) = 'yes'
        or not private.is_guest(uid) then
        return null;
    end if;
    perform set_config('noctus.change_counted', 'yes', true);

    insert into private.guest_activity as a (user_id)
    values (uid)
    on conflict (user_id) do update set
        changes = case
            when a.window_start <= now() - interval '1 minute' then 1
            else a.changes + 1
        end,
        window_start = case
            when a.window_start <= now() - interval '1 minute' then now()
            else a.window_start
        end,
        last_active_at = now()
    returning a.changes into used;

    if used > 60 then
        raise exception using
            message = 'guest_rate_limit',
            detail = 'The limit is 60 changes per minute.';
    end if;
    return null;
end;
$$;

-- Guests in total: 300, so guest data can't fill the database that real
-- accounts share.
create function private.check_guest_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('noctus:guest_total', 0)
    );
    if (select count(*) from auth.users u where u.is_anonymous) >= 300 then
        raise exception using
            message = 'guest_total_limit',
            detail = 'Guest mode is full right now.';
    end if;
    return new;
end;
$$;

-- New functions can be run by everyone unless that is taken away.
revoke all on all functions in schema private from public, anon, authenticated;

create trigger guest_change_count before insert or update or delete on public.boards
    for each statement execute function private.count_guest_change();
create trigger guest_change_count before insert or update or delete on public.folders
    for each statement execute function private.count_guest_change();
create trigger guest_change_count before insert or update or delete on public.properties
    for each statement execute function private.count_guest_change();
create trigger guest_change_count before insert or update or delete on public.property_options
    for each statement execute function private.count_guest_change();
create trigger guest_change_count before insert or update or delete on public.entries
    for each statement execute function private.count_guest_change();
create trigger guest_change_count before insert or update or delete on public.cell_values
    for each statement execute function private.count_guest_change();

create trigger board_limit before insert or update of owner_id on public.boards
    for each row execute function private.check_board_limit();
create trigger row_limit before insert or update of board_id on public.entries
    for each row execute function private.check_row_limit();
create trigger guest_column_limit before insert or update of board_id on public.properties
    for each row execute function private.check_column_limit();
create trigger guest_option_limit before insert or update of property_id on public.property_options
    for each row execute function private.check_option_limit();
create trigger guest_folder_limit before insert or update of owner_id on public.folders
    for each row execute function private.check_folder_limit();
create trigger guest_cell_match before insert or update of entry_id, property_id on public.cell_values
    for each row execute function private.check_guest_cell();

create trigger guest_text_length before insert or update on public.boards
    for each row execute function private.check_text_length('title', 'description');
create trigger guest_text_length before insert or update on public.folders
    for each row execute function private.check_text_length('name');
create trigger guest_text_length before insert or update on public.properties
    for each row execute function private.check_text_length('name', 'type');
create trigger guest_text_length before insert or update on public.property_options
    for each row execute function private.check_text_length('label', 'color');
create trigger guest_text_length before insert or update on public.cell_values
    for each row execute function private.check_text_length(
        'value_text', 'value_number', 'value_grade', 'value_weight'
    );

-- Only fires for guests, so Google sign-ups never go through it.
create trigger guest_total_limit before insert on auth.users
    for each row when (new.is_anonymous)
    execute function private.check_guest_total();

commit;
