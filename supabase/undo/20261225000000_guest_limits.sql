-- Removes everything the guest_limits migration added. Boards, rows and
-- cells aren't touched. Turn guest sign-in off before running this.

begin;

set local lock_timeout = '5s';

-- Supabase owns auth.users, so the trigger there can't be dropped directly.
-- Dropping its function with cascade removes that one trigger too.
drop function private.check_guest_total() cascade;

drop trigger guest_change_count on public.boards;
drop trigger guest_change_count on public.folders;
drop trigger guest_change_count on public.properties;
drop trigger guest_change_count on public.property_options;
drop trigger guest_change_count on public.entries;
drop trigger guest_change_count on public.cell_values;

drop trigger board_limit on public.boards;
drop trigger row_limit on public.entries;
drop trigger guest_column_limit on public.properties;
drop trigger guest_option_limit on public.property_options;
drop trigger guest_folder_limit on public.folders;
drop trigger guest_cell_match on public.cell_values;

drop trigger guest_text_length on public.boards;
drop trigger guest_text_length on public.folders;
drop trigger guest_text_length on public.properties;
drop trigger guest_text_length on public.property_options;
drop trigger guest_text_length on public.cell_values;

drop table private.guest_activity;
drop function private.count_guest_change();
drop function private.check_guest_cell();
drop function private.check_text_length();
drop function private.check_folder_limit();
drop function private.check_option_limit();
drop function private.check_column_limit();
drop function private.check_row_limit();
drop function private.check_board_limit();
drop function private.lock_parent(text, uuid);
drop function private.is_guest(uuid);

-- Fails on purpose if something else was added to this schema since.
drop schema private;

commit;
