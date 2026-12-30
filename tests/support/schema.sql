-- A stand-in for the parts of the database that existed before
-- supabase/migrations: Supabase's own roles and auth tables, and the base
-- tables. Written from src/lib/types.ts and the README for the tests only,
-- it's not a copy of the live database. A new column goes in here too, or in
-- a migration.

create role anon;
create role authenticated;
create role service_role bypassrls;

create schema auth;
grant usage on schema auth, public to anon, authenticated, service_role;

create table auth.users (
    id uuid primary key default gen_random_uuid(),
    aud text not null default 'authenticated',
    role text not null default 'authenticated',
    email text unique,
    is_anonymous boolean not null default false,
    created_at timestamptz default now(),
    last_sign_in_at timestamptz default now()
);

create table auth.sessions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    refreshed_at timestamp
);

create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

create type property_type as enum ('text', 'number', 'date', 'boolean', 'select', 'grade');

create table folders (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references auth.users (id) on delete cascade,
    name text not null,
    sort_order integer not null default 0,
    created_at timestamptz not null default now()
);

create table boards (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references auth.users (id) on delete cascade,
    title text not null,
    description text,
    folder_id uuid references folders (id) on delete set null,
    created_at timestamptz not null default now()
);

create table properties (
    id uuid primary key default gen_random_uuid(),
    board_id uuid not null references boards (id) on delete cascade,
    name text not null,
    type property_type not null,
    sort_order integer not null default 0,
    created_at timestamptz not null default now()
);

create table property_options (
    id uuid primary key default gen_random_uuid(),
    property_id uuid not null references properties (id) on delete cascade,
    label text not null,
    color text,
    sort_order integer not null default 0,
    created_at timestamptz not null default now()
);

create table entries (
    id uuid primary key default gen_random_uuid(),
    board_id uuid not null references boards (id) on delete cascade,
    sort_order integer not null default 0,
    created_at timestamptz not null default now()
);

create table cell_values (
    id uuid primary key default gen_random_uuid(),
    entry_id uuid not null references entries (id) on delete cascade,
    property_id uuid not null references properties (id) on delete cascade,
    value_text text,
    value_number numeric,
    value_date timestamptz,
    value_boolean boolean,
    value_option_id uuid references property_options (id) on delete set null,
    value_grade numeric,
    value_weight numeric,
    created_at timestamptz not null default now(),
    unique (entry_id, property_id)
);

alter table folders enable row level security;
alter table boards enable row level security;
alter table properties enable row level security;
alter table property_options enable row level security;
alter table entries enable row level security;
alter table cell_values enable row level security;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- People only reach their own things. The later ones lean on the policy of
-- the table above them.
create policy own on folders using (owner_id = auth.uid());
create policy own on boards using (owner_id = auth.uid());
create policy own on properties using (exists (select 1 from boards b where b.id = board_id));
create policy own on entries using (exists (select 1 from boards b where b.id = board_id));
create policy own on property_options using (exists (select 1 from properties p where p.id = property_id));
create policy own on cell_values using (exists (select 1 from entries e where e.id = entry_id));
