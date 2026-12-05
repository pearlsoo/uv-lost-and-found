alter table public.account_deletion_requests
  add column if not exists reviewed_reason text;

alter table public.account_deletion_requests
  drop constraint if exists account_deletion_request_status_check;
alter table public.account_deletion_requests
  add constraint account_deletion_request_status_check
  check (status in ('PENDING', 'APPROVED', 'DENIED'));

alter table public.account_deletion_requests
  drop constraint if exists account_deletion_request_reviewed_reason_check;
alter table public.account_deletion_requests
  add constraint account_deletion_request_reviewed_reason_check
  check (
    reviewed_reason is null
    or char_length(trim(reviewed_reason)) between 1 and 1000
  );

create or replace function public.deny_account_deletion_request(
  p_request_id uuid,
  p_reviewed_by uuid,
  p_reviewed_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  deletion_request public.account_deletion_requests%rowtype;
  reviewer_profile_id uuid;
  denial_reason text := trim(p_reviewed_reason);
begin
  if not exists (
    select 1
    from public.admin_users
    where singleton = true and user_id = p_reviewed_by
  ) then
    raise exception 'Admin privileges required';
  end if;

  select id into reviewer_profile_id
  from public.profiles
  where id = p_reviewed_by;

  if denial_reason is null or char_length(denial_reason) not between 1 and 1000 then
    raise exception 'The denial reason must be between 1 and 1000 characters';
  end if;

  select * into deletion_request
  from public.account_deletion_requests
  where id = p_request_id and status = 'PENDING'
  for update;

  if deletion_request.id is null then
    raise exception 'Pending account deletion request not found';
  end if;

  update public.account_deletion_requests
  set status = 'DENIED',
      reviewed_at = now(),
  reviewed_by = reviewer_profile_id,
      reviewed_reason = denial_reason
  where id = p_request_id;

  insert into public.notifications(recipient_id, actor_id, notification_type, message)
  values (
    deletion_request.user_id,
    reviewer_profile_id,
    'ACCOUNT_DELETION_DENIED',
    format('Your account deletion request was denied. Admin reason: %s', denial_reason)
  );

  return deletion_request.user_id;
end;
$$;

revoke all on function public.deny_account_deletion_request(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.deny_account_deletion_request(uuid, uuid, text)
to service_role;
