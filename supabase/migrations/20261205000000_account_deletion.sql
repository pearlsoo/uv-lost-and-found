alter table public.profiles
  add column if not exists deleted_at timestamptz;

create index if not exists profiles_deleted_created_idx
  on public.profiles(deleted_at, created_at desc);

create table if not exists public.account_deletion_audit (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  deleted_by uuid references public.profiles(id) on delete set null,
  source text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint account_deletion_source_check check (source in ('OWNER', 'ADMIN')),
  constraint account_deletion_reason_length_check check (char_length(trim(reason)) between 1 and 1000)
);

alter table public.account_deletion_audit enable row level security;
drop policy if exists "account_deletion_audit_select_admin" on public.account_deletion_audit;
create policy "account_deletion_audit_select_admin" on public.account_deletion_audit
  for select to authenticated using (public.is_admin());
revoke all on public.account_deletion_audit from anon;
revoke all on public.account_deletion_audit from public, authenticated;
grant select on public.account_deletion_audit to authenticated;

create or replace function public.enforce_post_edit_rules()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.owner_id <> old.owner_id then
    raise exception 'Post ownership cannot be changed';
  end if;
  if current_setting('app.account_deletion_redaction', true) = 'on' then
    return new;
  end if;
  if (new.post_type is distinct from old.post_type
      or new.name is distinct from old.name
      or new.location is distinct from old.location
      or new.event_date is distinct from old.event_date
      or new.description is distinct from old.description) then
    if old.edit_count >= 1 then
      raise exception 'This post has already been edited';
    end if;
    new.edit_count := 1;
    new.edited_at := now();
  end if;
  return new;
end;
$$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'is_disabled'
  ) then
    execute 'update public.profiles
      set deleted_at = coalesce(updated_at, now()), avatar_path = null
      where is_disabled = true and deleted_at is null';
  end if;
end;
$$;

insert into public.account_deletion_audit(user_id, deleted_by, source, reason, created_at)
select p.id,
       (select user_id from public.admin_users where singleton = true),
       'ADMIN',
       'Legacy disabled account migrated to Deleted status.',
       coalesce(p.updated_at, now())
from public.profiles p
where p.deleted_at is not null
  and not exists (
    select 1 from public.account_deletion_audit a where a.user_id = p.id
  );

do $$
begin
  perform set_config('app.account_deletion_redaction', 'on', true);
  update public.lost_found_posts
  set name = 'This post was deleted because the account no longer exists.',
      location = '',
      event_date = null,
      description = ''
  where owner_id in (select id from public.profiles where deleted_at is not null);
  perform set_config('app.account_deletion_redaction', 'off', true);
end;
$$;

update public.post_comments
set text = case
      when parent_comment_id is null then 'This comment was deleted because the account no longer exists.'
      else 'This reply was deleted because the account no longer exists.'
    end
where author_id in (select id from public.profiles where deleted_at is not null);

update public.username_change_requests
set status = 'DENIED', reviewed_at = now()
where status = 'PENDING'
  and user_id in (select id from public.profiles where deleted_at is not null);

update public.password_reset_requests
set status = 'DISMISSED', reviewed_at = now()
where status = 'PENDING'
  and user_id in (select id from public.profiles where deleted_at is not null);

update public.item_claims
set evidence = '', status = 'WITHDRAWN', updated_at = now()
where status = 'PENDING'
  and claimant_id in (select id from public.profiles where deleted_at is not null);

update public.notifications
set message = 'A deleted account interacted with this content.'
where actor_id in (select id from public.profiles where deleted_at is not null);

update public.reports r
set post_name_snapshot = case
      when exists (
        select 1 from public.lost_found_posts p
        where p.id = r.post_id and p.owner_id in (select id from public.profiles where deleted_at is not null)
      ) then 'This post was deleted because the account no longer exists.'
      else r.post_name_snapshot
    end,
    reported_content_snapshot = case
      when r.target_type = 'POST' and exists (
        select 1 from public.lost_found_posts p
        where p.id = r.post_id and p.owner_id in (select id from public.profiles where deleted_at is not null)
      ) then 'This post was deleted because the account no longer exists.'
      when exists (
        select 1 from public.post_comments c
        where c.id = r.comment_id and c.author_id in (select id from public.profiles where deleted_at is not null)
      ) then case
        when r.target_type = 'REPLY' then 'This reply was deleted because the account no longer exists.'
        else 'This comment was deleted because the account no longer exists.'
      end
      else r.reported_content_snapshot
    end
where r.post_id in (
    select id from public.lost_found_posts
    where owner_id in (select id from public.profiles where deleted_at is not null)
  )
  or r.comment_id in (
    select id from public.post_comments
    where author_id in (select id from public.profiles where deleted_at is not null)
  );

delete from public.post_photos
where post_id in (
  select id from public.lost_found_posts
  where owner_id in (select id from public.profiles where deleted_at is not null)
);

create or replace function public.is_active_user(p_user_id uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.profiles
    where id = p_user_id and deleted_at is null
  );
$$;
revoke all on function public.is_active_user(uuid) from public;
grant execute on function public.is_active_user(uuid) to authenticated;

create or replace function public.protect_account_deletion_state()
returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if old.deleted_at is not null and new.deleted_at is null then
    raise exception 'Deleted accounts cannot be restored';
  end if;
  if new.deleted_at is distinct from old.deleted_at
     and coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Account status can only be changed by a trusted server action';
  end if;
  return new;
end;
$$;
drop trigger if exists protect_account_deletion_state on public.profiles;
create trigger protect_account_deletion_state before update on public.profiles
for each row execute function public.protect_account_deletion_state();

create or replace function public.soft_delete_account(
  p_user_id uuid,
  p_deleted_by uuid,
  p_source text,
  p_reason text
)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_source not in ('OWNER', 'ADMIN') then
    raise exception 'Invalid deletion source';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 1 and 1000 then
    raise exception 'A deletion reason between 1 and 1000 characters is required';
  end if;
  if exists (select 1 from public.admin_users where user_id = p_user_id) then
    raise exception 'The designated admin account cannot be deleted';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Account not found';
  end if;
  if exists (select 1 from public.profiles where id = p_user_id and deleted_at is not null) then
    raise exception 'Account is already deleted';
  end if;

  perform set_config('app.account_deletion_redaction', 'on', true);
  update public.lost_found_posts
  set name = 'This post was deleted because the account no longer exists.',
      location = '',
      event_date = null,
      description = ''
  where owner_id = p_user_id;
  perform set_config('app.account_deletion_redaction', 'off', true);

  update public.post_comments
  set text = case
        when parent_comment_id is null then 'This comment was deleted because the account no longer exists.'
        else 'This reply was deleted because the account no longer exists.'
      end
  where author_id = p_user_id;

  update public.profiles
  set deleted_at = now(), avatar_path = null
  where id = p_user_id;

  update public.username_change_requests
  set status = 'DENIED', reviewed_at = now(), reviewed_by = p_deleted_by
  where user_id = p_user_id and status = 'PENDING';

  update public.password_reset_requests
  set status = 'DISMISSED', reviewed_at = now(), reviewed_by = p_deleted_by
  where user_id = p_user_id and status = 'PENDING';

  update public.item_claims
  set evidence = '',
      status = 'WITHDRAWN',
      reviewed_by = p_deleted_by,
      reviewed_at = now(),
      updated_at = now()
  where status = 'PENDING'
    and (
      claimant_id = p_user_id
      or post_id in (
        select id from public.lost_found_posts where owner_id = p_user_id
      )
    );

  update public.notifications
  set message = 'A deleted account interacted with this content.'
  where actor_id = p_user_id;

  update public.reports r
  set post_name_snapshot = case
        when exists (
          select 1 from public.lost_found_posts p
          where p.id = r.post_id and p.owner_id = p_user_id
        ) then 'This post was deleted because the account no longer exists.'
        else r.post_name_snapshot
      end,
      reported_content_snapshot = case
        when r.target_type = 'POST' and exists (
          select 1 from public.lost_found_posts p
          where p.id = r.post_id and p.owner_id = p_user_id
        ) then 'This post was deleted because the account no longer exists.'
        when exists (
          select 1 from public.post_comments c
          where c.id = r.comment_id and c.author_id = p_user_id
        ) then case
          when r.target_type = 'REPLY' then 'This reply was deleted because the account no longer exists.'
          else 'This comment was deleted because the account no longer exists.'
        end
        else r.reported_content_snapshot
      end
  where r.post_id in (select id from public.lost_found_posts where owner_id = p_user_id)
     or r.comment_id in (select id from public.post_comments where author_id = p_user_id);

  insert into public.account_deletion_audit(user_id, deleted_by, source, reason)
  values (p_user_id, p_deleted_by, p_source, trim(p_reason));

  delete from public.post_photos
  where post_id in (select id from public.lost_found_posts where owner_id = p_user_id);
end;
$$;
revoke all on function public.soft_delete_account(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.soft_delete_account(uuid, uuid, text, text) to service_role;

create or replace function public.purge_account_reports(p_user_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.reports r
  where r.reported_user_id = p_user_id
     or r.post_id in (select id from public.lost_found_posts where owner_id = p_user_id)
     or r.comment_id in (select id from public.post_comments where author_id = p_user_id);

  delete from public.notifications where actor_id = p_user_id;
end;
$$;
revoke all on function public.purge_account_reports(uuid) from public, anon, authenticated;
grant execute on function public.purge_account_reports(uuid) to service_role;

create or replace function public.lookup_password_reset_email(p_identifier text)
returns text language plpgsql security definer set search_path=public as $$
declare found_email text;
begin
  select email into found_email from public.profiles
  where lower(username)=lower(trim(p_identifier))
    and deleted_at is null and email is not null
  limit 1;
  return found_email;
end;
$$;

create or replace function public.submit_password_reset_request(p_identifier text)
returns boolean language plpgsql security definer set search_path=public as $$
declare target_id uuid;
begin
  select id into target_id from public.profiles
  where lower(username)=lower(trim(p_identifier))
    and deleted_at is null
  limit 1;
  if target_id is null then return false; end if;
  insert into public.password_reset_requests(user_id) values(target_id) on conflict do nothing;
  return true;
end;
$$;

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin" on public.profiles for update to authenticated
using(public.is_admin() or (id=auth.uid() and public.is_active_user()))
with check(public.is_admin() or (id=auth.uid() and public.is_active_user()));
drop policy if exists "profiles_delete_admin" on public.profiles;

drop policy if exists "posts_insert_owner" on public.lost_found_posts;
create policy "posts_insert_owner" on public.lost_found_posts for insert to authenticated
with check(owner_id=auth.uid() and public.is_active_user());
drop policy if exists "posts_update_owner_or_admin" on public.lost_found_posts;
create policy "posts_update_owner_or_admin" on public.lost_found_posts for update to authenticated
using(public.is_admin() or (owner_id=auth.uid() and public.is_active_user()))
with check(public.is_admin() or (owner_id=auth.uid() and public.is_active_user()));
drop policy if exists "posts_delete_owner_or_admin" on public.lost_found_posts;
create policy "posts_delete_owner_or_admin" on public.lost_found_posts for delete to authenticated
using(public.is_admin() or (owner_id=auth.uid() and public.is_active_user()));

drop policy if exists "post_photos_insert_owner" on public.post_photos;
create policy "post_photos_insert_owner" on public.post_photos for insert to authenticated
with check(public.is_active_user() and exists (
  select 1 from public.lost_found_posts p where p.id=post_id and p.owner_id=auth.uid()
));
drop policy if exists "post_photos_delete_owner_or_admin" on public.post_photos;
create policy "post_photos_delete_owner_or_admin" on public.post_photos for delete to authenticated
using(public.is_admin() or (public.is_active_user() and exists (
  select 1 from public.lost_found_posts p where p.id=post_id and p.owner_id=auth.uid()
)));

drop policy if exists "comments_insert_author" on public.post_comments;
create policy "comments_insert_author" on public.post_comments for insert to authenticated
with check(author_id=auth.uid() and public.is_active_user() and exists (
  select 1 from public.lost_found_posts p
  join public.profiles owner on owner.id=p.owner_id
  where p.id=post_id and owner.deleted_at is null
));
drop policy if exists "comments_update_author_or_admin" on public.post_comments;
create policy "comments_update_author_or_admin" on public.post_comments for update to authenticated
using(public.is_admin() or (author_id=auth.uid() and public.is_active_user()))
with check(public.is_admin() or (author_id=auth.uid() and public.is_active_user()));
drop policy if exists "comments_delete_author_or_admin" on public.post_comments;
create policy "comments_delete_author_or_admin" on public.post_comments for delete to authenticated
using(public.is_admin() or (author_id=auth.uid() and public.is_active_user()));

drop policy if exists "username_requests_insert_own" on public.username_change_requests;
create policy "username_requests_insert_own" on public.username_change_requests for insert to authenticated
with check(user_id=auth.uid() and public.is_active_user());

drop policy if exists "reports_insert_reporter" on public.reports;
create policy "reports_insert_reporter" on public.reports for insert to authenticated
with check(reporter_id=auth.uid() and public.is_active_user());

drop policy if exists "claims_insert_claimant" on public.item_claims;
create policy "claims_insert_claimant" on public.item_claims for insert to authenticated
with check(claimant_id=auth.uid() and public.is_active_user() and exists (
  select 1 from public.lost_found_posts p
  join public.profiles owner on owner.id=p.owner_id
  where p.id=post_id and owner.deleted_at is null
));
drop policy if exists "claims_update_involved" on public.item_claims;
create policy "claims_update_involved" on public.item_claims for update to authenticated
using(public.is_admin() or (public.is_active_user() and (
  claimant_id=auth.uid() or exists (
    select 1 from public.lost_found_posts p where p.id=post_id and p.owner_id=auth.uid()
  )
)))
with check(public.is_admin() or (public.is_active_user() and (
  claimant_id=auth.uid() or exists (
    select 1 from public.lost_found_posts p where p.id=post_id and p.owner_id=auth.uid()
  )
)));

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications for update to authenticated
using(recipient_id=auth.uid() and public.is_active_user())
with check(recipient_id=auth.uid() and public.is_active_user());

drop policy if exists "avatars_insert_own" on storage.objects;
create policy "avatars_insert_own" on storage.objects for insert to authenticated
with check(bucket_id='avatars' and split_part(name,'/',1)=auth.uid()::text and public.is_active_user());
drop policy if exists "post_photos_insert_owner" on storage.objects;
create policy "post_photos_insert_owner" on storage.objects for insert to authenticated
with check(bucket_id='post-photos' and split_part(name,'/',1)=auth.uid()::text and public.is_active_user());
