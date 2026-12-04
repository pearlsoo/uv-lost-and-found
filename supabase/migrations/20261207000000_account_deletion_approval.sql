create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  status text not null default 'PENDING',
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  constraint account_deletion_request_status_check check (status in ('PENDING', 'APPROVED')),
  constraint account_deletion_request_reason_check check (char_length(trim(reason)) between 1 and 1000)
);

create unique index if not exists account_deletion_request_pending_uq
  on public.account_deletion_requests(user_id)
  where status = 'PENDING';

alter table public.account_deletion_requests enable row level security;
drop policy if exists "account_deletion_requests_select_own_or_admin"
  on public.account_deletion_requests;
create policy "account_deletion_requests_select_own_or_admin"
  on public.account_deletion_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

revoke all on public.account_deletion_requests from anon, public, authenticated;
grant select on public.account_deletion_requests to authenticated;

create or replace function public.approve_account_deletion_request(
  p_request_id uuid,
  p_reviewed_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  deletion_request public.account_deletion_requests%rowtype;
begin
  if not exists (
    select 1 from public.admin_users
    where singleton = true and user_id = p_reviewed_by
  ) then
    raise exception 'Admin privileges required';
  end if;

  select * into deletion_request
  from public.account_deletion_requests
  where id = p_request_id and status = 'PENDING'
  for update;

  if deletion_request.id is null then
    raise exception 'Pending account deletion request not found';
  end if;
  if exists (
    select 1 from public.admin_users
    where user_id = deletion_request.user_id
  ) then
    raise exception 'The designated admin account cannot be deleted';
  end if;

  perform public.soft_delete_account(
    deletion_request.user_id,
    p_reviewed_by,
    'OWNER',
    deletion_request.reason
  );

  update public.account_deletion_requests
  set status = 'APPROVED',
      reviewed_at = now(),
      reviewed_by = p_reviewed_by
  where id = p_request_id;

  return deletion_request.user_id;
end;
$$;

revoke all on function public.approve_account_deletion_request(uuid, uuid)
from public, anon, authenticated;
grant execute on function public.approve_account_deletion_request(uuid, uuid)
to service_role;
