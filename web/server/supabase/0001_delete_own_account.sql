-- Lets a logged-in member delete their own login, and nobody else's (plan/adr/0012-launch-safety.md).
-- The credits server calls it with the member's own token, so no service key has to live in the Worker.
-- Applied once to the Supabase project "dealermaster". Supabase's advisor points out that logged-in users
-- may run it: that is the purpose.

create or replace function public.delete_own_account() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not logged in' using errcode = '28000';
  end if;
  -- Sessions and everything else of the user go with it (on delete cascade).
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
