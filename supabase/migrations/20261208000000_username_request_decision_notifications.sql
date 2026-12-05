create or replace function public.approve_username_change(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_row public.username_change_requests%rowtype;
  reviewer_profile_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin privileges required';
  end if;

  select id into reviewer_profile_id
  from public.profiles
  where id = auth.uid();

  select * into request_row
  from public.username_change_requests
  where id = p_request_id and status = 'PENDING'
  for update;

  if request_row.id is null then
    raise exception 'Pending request not found';
  end if;
  if lower(request_row.requested_username) = 'admin' then
    raise exception 'Username reserved';
  end if;
  if exists (
    select 1
    from public.profiles
    where lower(username) = lower(request_row.requested_username)
      and id <> request_row.user_id
  ) then
    raise exception 'Username already taken';
  end if;

  update public.profiles
  set username = request_row.requested_username,
      updated_at = now()
  where id = request_row.user_id;

  update public.username_change_requests
  set status = 'APPROVED',
      reviewed_at = now(),
      reviewed_by = reviewer_profile_id
  where id = p_request_id;

  insert into public.notifications(recipient_id, actor_id, notification_type, message)
  values (
    request_row.user_id,
    reviewer_profile_id,
    'USERNAME_APPROVED',
    format('Your username change request was approved. Your new username is %s.', request_row.requested_username)
  );
end;
$$;

create or replace function public.deny_username_change(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_row public.username_change_requests%rowtype;
  reviewer_profile_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin privileges required';
  end if;

  select id into reviewer_profile_id
  from public.profiles
  where id = auth.uid();

  select * into request_row
  from public.username_change_requests
  where id = p_request_id and status = 'PENDING'
  for update;

  if request_row.id is null then
    raise exception 'Pending request not found';
  end if;

  update public.username_change_requests
  set status = 'DENIED',
      reviewed_at = now(),
      reviewed_by = reviewer_profile_id
  where id = p_request_id;

  insert into public.notifications(recipient_id, actor_id, notification_type, message)
  values (
    request_row.user_id,
    reviewer_profile_id,
    'USERNAME_DENIED',
    format(
      'Your username change request for "%s" was denied. You may submit a new request with a different username.',
      request_row.requested_username
    )
  );
end;
$$;

revoke all on function public.approve_username_change(uuid), public.deny_username_change(uuid) from public;
grant execute on function public.approve_username_change(uuid), public.deny_username_change(uuid) to authenticated;
