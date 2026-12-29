-- Lets a guest move their boards into an account they already have.
--
-- A guest who is new to Noctus doesn't need this. Google gets linked to the
-- guest user itself, so the boards never have to move.
--
-- Undo script: supabase/undo/20261228000000_guest_transfer.sql

begin;

set local lock_timeout = '5s';

-- One pending move per guest. Only a hash of the token is kept, so reading
-- this table isn't enough to take someone's boards.
create table private.guest_transfers (
    guest_id uuid primary key references auth.users (id) on delete cascade,
    token_hash bytea not null unique,
    expires_at timestamptz not null
);
revoke all on private.guest_transfers from public, anon, authenticated;
-- No policies on purpose: only the functions below should ever touch this.
alter table private.guest_transfers enable row level security;

-- Step 1, called while still signed in as the guest. The token proves later
-- on that whoever is claiming the boards was really that guest.
create function public.start_guest_transfer()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    uid uuid := auth.uid();
    token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
    if uid is null or not private.is_guest(uid) then
        raise exception 'guest_transfer_not_a_guest';
    end if;

    insert into private.guest_transfers (guest_id, token_hash, expires_at)
    values (uid, sha256(convert_to(token, 'UTF8')), now() + interval '1 hour')
    on conflict (guest_id) do update set
        token_hash = excluded.token_hash,
        expires_at = excluded.expires_at;
    return token;
end;
$$;

-- Step 2, called after signing in to the account. Being signed in proves the
-- account is theirs, and the token proves the guest was. Everything happens
-- or nothing does, so a failed move can be tried again with the same token.
create function public.claim_guest_transfer(transfer_token text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    uid uuid := auth.uid();
    guest uuid;
    folder_offset integer;
    moved integer;
begin
    if uid is null or private.is_guest(uid) then
        raise exception 'guest_transfer_needs_account';
    end if;

    delete from private.guest_transfers t
    where t.token_hash = sha256(convert_to(transfer_token, 'UTF8')) and t.expires_at > now()
    returning t.guest_id into guest;

    -- The lock stops the guest from being turned into an account of its own
    -- in another tab while this is running.
    perform 1 from auth.users u where u.id = guest and u.is_anonymous for update;
    if not found then
        raise exception 'guest_transfer_expired';
    end if;

    -- Waits for any board or folder the guest is adding right now, so it
    -- comes along too.
    perform private.lock_parent('boards', guest);
    perform private.lock_parent('folders', guest);

    -- Guest folders go after the ones the account already has.
    select coalesce(max(f.sort_order) + 1, 0) into folder_offset
    from public.folders f where f.owner_id = uid;
    update public.folders f
    set owner_id = uid, sort_order = f.sort_order + folder_offset
    where f.owner_id = guest;

    update public.boards b set owner_id = uid where b.owner_id = guest;
    get diagnostics moved = row_count;

    -- The guest is empty now and nobody can sign in to it again.
    delete from auth.users u where u.id = guest and u.is_anonymous;
    return moved;
end;
$$;

revoke all on function public.start_guest_transfer() from public, anon;
revoke all on function public.claim_guest_transfer(text) from public, anon;
grant execute on function public.start_guest_transfer() to authenticated;
grant execute on function public.claim_guest_transfer(text) to authenticated;

commit;
