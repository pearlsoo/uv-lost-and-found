create or replace function public.enforce_profile_username_format()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.role = 'Student' then
    if char_length(new.username) <> 8 or new.username !~ '^[0-9]+$' then
      raise exception 'Student ID must be exactly 8 digits';
    end if;
  elsif new.role in ('Faculty', 'Staff') then
    if char_length(new.username) not between 8 and 15
      or new.username !~ '^[A-Za-z0-9]+$' then
      raise exception 'Username must be 8-15 letters or numbers';
    end if;
  else
    raise exception 'Invalid account role';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_profile_username_format()
from public, anon, authenticated;

drop trigger if exists profiles_enforce_username_format on public.profiles;
create trigger profiles_enforce_username_format
before insert or update of username, role on public.profiles
for each row execute function public.enforce_profile_username_format();

create or replace function public.enforce_username_change_request_format()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  account_role text;
begin
  select p.role into account_role
  from public.profiles p
  where p.id = new.user_id;

  if account_role = 'Student' then
    if char_length(new.requested_username) <> 8
      or new.requested_username !~ '^[0-9]+$' then
      raise exception 'Student ID must be exactly 8 digits';
    end if;
  elsif account_role in ('Faculty', 'Staff') then
    if char_length(new.requested_username) not between 8 and 15
      or new.requested_username !~ '^[A-Za-z0-9]+$' then
      raise exception 'Username must be 8-15 letters or numbers';
    end if;
  else
    raise exception 'Invalid account role';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_username_change_request_format()
from public, anon, authenticated;

drop trigger if exists username_requests_enforce_username_format
on public.username_change_requests;
create trigger username_requests_enforce_username_format
before insert or update of user_id, requested_username
on public.username_change_requests
for each row execute function public.enforce_username_change_request_format();
