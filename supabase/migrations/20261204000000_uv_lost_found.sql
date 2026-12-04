create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  email text,
  full_name text not null default '',
  role text not null default 'Student',
  program text not null default '',
  year_level text not null default 'N/A',
  avatar_path text,
  is_disabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_role_check check (role in ('Student','Faculty','Staff')),
  constraint profiles_year_level_check check (year_level in ('1st yr','2nd yr','3rd yr','4th yr','5th yr','N/A')),
  constraint profiles_username_length_check check (char_length(trim(username)) between 3 and 100)
);
create unique index if not exists profiles_username_lower_uq on public.profiles(lower(username));
create unique index if not exists profiles_email_lower_uq on public.profiles(lower(email)) where email is not null;

create table if not exists public.admin_users (
  singleton boolean primary key default true,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint admin_users_singleton_check check (singleton = true)
);

insert into public.admin_users(singleton,user_id)
values (true,'21230701-4675-4969-ab37-16839d6ed53a')
on conflict (singleton) do nothing;

create table if not exists public.lost_found_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  post_type text not null,
  name text not null,
  location text not null default '',
  event_date date,
  description text not null default '',
  status text not null default 'ACTIVE',
  edit_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edited_at timestamptz,
  constraint posts_type_check check (post_type in ('Lost','Found')),
  constraint posts_status_check check (status in ('ACTIVE','RESOLVED')),
  constraint posts_edit_count_check check (edit_count between 0 and 1)
);
create index if not exists posts_owner_idx on public.lost_found_posts(owner_id);
create index if not exists posts_status_created_idx on public.lost_found_posts(status,created_at desc);
create index if not exists posts_type_created_idx on public.lost_found_posts(post_type,created_at desc);

create table if not exists public.post_photos (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.lost_found_posts(id) on delete cascade,
  storage_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique(post_id,storage_path)
);
create index if not exists post_photos_post_idx on public.post_photos(post_id,sort_order);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.lost_found_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_comment_id uuid references public.post_comments(id) on delete cascade,
  reply_to_comment_id uuid references public.post_comments(id) on delete set null,
  text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint comments_text_check check (char_length(trim(text)) between 1 and 5000)
);
create index if not exists comments_post_created_idx on public.post_comments(post_id,created_at);
create index if not exists comments_author_idx on public.post_comments(author_id);
create index if not exists comments_parent_idx on public.post_comments(parent_comment_id);

create table if not exists public.username_change_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  current_username text not null,
  requested_username text not null,
  status text not null default 'PENDING',
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  constraint username_request_status_check check (status in ('PENDING','APPROVED','DENIED'))
);
create unique index if not exists username_request_pending_uq on public.username_change_requests(user_id) where status='PENDING';

create table if not exists public.password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'PENDING',
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  constraint password_request_status_check check (status in ('PENDING','APPROVED','DISMISSED'))
);
create unique index if not exists password_request_pending_uq on public.password_reset_requests(user_id) where status='PENDING';

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null,
  post_id uuid references public.lost_found_posts(id) on delete set null,
  comment_id uuid references public.post_comments(id) on delete set null,
  post_name_snapshot text,
  reported_content_snapshot text,
  reported_user_id uuid references public.profiles(id) on delete set null,
  reason text not null,
  status text not null default 'PENDING',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  constraint reports_type_check check (target_type in ('POST','COMMENT','REPLY')),
  constraint reports_status_check check (status in ('PENDING','DISMISSED','RESOLVED')),
  constraint reports_target_check check (
    (target_type='POST' and post_id is not null and comment_id is null)
    or
    (target_type in ('COMMENT','REPLY') and post_id is not null and comment_id is not null)
  )
);
create index if not exists reports_status_created_idx on public.reports(status,created_at desc);
create index if not exists reports_post_idx on public.reports(post_id);
create index if not exists reports_comment_idx on public.reports(comment_id);

create table if not exists public.item_claims (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.lost_found_posts(id) on delete cascade,
  claimant_id uuid not null references public.profiles(id) on delete cascade,
  evidence text not null default '',
  status text not null default 'PENDING',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint claims_status_check check (status in ('PENDING','APPROVED','REJECTED','WITHDRAWN'))
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  post_id uuid references public.lost_found_posts(id) on delete cascade,
  comment_id uuid references public.post_comments(id) on delete cascade,
  notification_type text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_recipient_created_idx on public.notifications(recipient_id,created_at desc);
create index if not exists notifications_unread_idx on public.notifications(recipient_id) where read_at is null;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path=public as $$
begin new.updated_at=now(); return new; end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
drop trigger if exists posts_updated_at on public.lost_found_posts;
create trigger posts_updated_at before update on public.lost_found_posts
for each row execute function public.set_updated_at();
drop trigger if exists comments_updated_at on public.post_comments;
create trigger comments_updated_at before update on public.post_comments
for each row execute function public.set_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  selected_role text;
begin
  selected_role := coalesce(nullif(trim(new.raw_user_meta_data->>'role'),''),'Student');
  if selected_role not in ('Student','Faculty','Staff') then selected_role := 'Student'; end if;
  insert into public.profiles(id,username,email,full_name,role,program,year_level)
  values(
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'username'),''),split_part(coalesce(new.email,new.phone,new.id::text),'@',1)),
    new.email,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),''),
    selected_role,
    coalesce(nullif(trim(new.raw_user_meta_data->>'program'),''),''),
    coalesce(nullif(trim(new.raw_user_meta_data->>'year_level'),''),'N/A')
  )
  on conflict(id) do update set email=excluded.email,updated_at=now();
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_auth_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.admin_users where singleton=true and user_id=auth.uid());
$$;

create or replace function public.lookup_password_reset_email(p_identifier text)
returns text language plpgsql security definer set search_path=public as $$
declare found_email text;
begin
  select email into found_email from public.profiles
  where lower(username)=lower(trim(p_identifier)) and is_disabled=false and email is not null limit 1;
  return found_email;
end;
$$;
revoke all on function public.lookup_password_reset_email(text) from public;
grant execute on function public.lookup_password_reset_email(text) to anon,authenticated;

create or replace function public.submit_password_reset_request(p_identifier text)
returns boolean language plpgsql security definer set search_path=public as $$
declare target_id uuid;
begin
  select id into target_id from public.profiles
  where lower(username)=lower(trim(p_identifier)) and is_disabled=false limit 1;
  if target_id is null then return false; end if;
  insert into public.password_reset_requests(user_id) values(target_id) on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.submit_password_reset_request(text) from public;
grant execute on function public.submit_password_reset_request(text) to anon,authenticated;

create or replace function public.approve_username_change(p_request_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare r public.username_change_requests%rowtype;
begin
  if not public.is_admin() then raise exception 'Admin privileges required'; end if;
  select * into r from public.username_change_requests where id=p_request_id and status='PENDING' for update;
  if r.id is null then raise exception 'Pending request not found'; end if;
  if lower(r.requested_username)='admin' then raise exception 'Username reserved'; end if;
  if exists(select 1 from public.profiles where lower(username)=lower(r.requested_username) and id<>r.user_id) then
    raise exception 'Username already taken';
  end if;
  update public.profiles set username=r.requested_username,updated_at=now() where id=r.user_id;
  update public.username_change_requests set status='APPROVED',reviewed_at=now(),reviewed_by=auth.uid() where id=p_request_id;
  insert into public.notifications(recipient_id,actor_id,notification_type,message)
  values(r.user_id,auth.uid(),'USERNAME_APPROVED',format('Your username change request was approved. Your new username is "%s".',r.requested_username));
end;
$$;

create or replace function public.deny_username_change(p_request_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare r public.username_change_requests%rowtype;
begin
  if not public.is_admin() then raise exception 'Admin privileges required'; end if;
  select * into r from public.username_change_requests where id=p_request_id and status='PENDING' for update;
  if r.id is null then raise exception 'Pending request not found'; end if;
  update public.username_change_requests set status='DENIED',reviewed_at=now(),reviewed_by=auth.uid() where id=p_request_id;
  insert into public.notifications(recipient_id,actor_id,notification_type,message)
  values(r.user_id,auth.uid(),'USERNAME_DENIED',format('Your username change request to "%s" was denied by the admin.',r.requested_username));
end;
$$;
revoke all on function public.approve_username_change(uuid),public.deny_username_change(uuid) from public;
grant execute on function public.approve_username_change(uuid),public.deny_username_change(uuid) to authenticated;

create or replace function public.create_comment_notification()
returns trigger language plpgsql security definer set search_path=public as $$
declare target_post public.lost_found_posts%rowtype; actor_name text; parent_author_id uuid;
begin
  select * into target_post from public.lost_found_posts where id=new.post_id;
  select full_name into actor_name from public.profiles where id=new.author_id;
  if target_post.owner_id<>new.author_id then
    insert into public.notifications(recipient_id,actor_id,post_id,comment_id,notification_type,message)
    values(target_post.owner_id,new.author_id,new.post_id,new.id,
      case when new.parent_comment_id is null then 'POST_COMMENT' else 'COMMENT_REPLY' end,
      format('%s %s on "%s".',coalesce(actor_name,'A user'),case when new.parent_comment_id is null then 'commented' else 'replied to a comment' end,target_post.name));
  end if;
  if new.parent_comment_id is not null then
    select author_id into parent_author_id from public.post_comments where id=new.parent_comment_id;
    if parent_author_id is not null and parent_author_id<>new.author_id and parent_author_id<>target_post.owner_id then
      insert into public.notifications(recipient_id,actor_id,post_id,comment_id,notification_type,message)
      values(parent_author_id,new.author_id,new.post_id,new.id,'COMMENT_REPLY',
        format('%s replied to your comment on "%s".',coalesce(actor_name,'A user'),target_post.name));
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists post_comment_notification on public.post_comments;
create trigger post_comment_notification after insert on public.post_comments
for each row execute function public.create_comment_notification();

create or replace function public.enforce_post_edit_rules()
returns trigger language plpgsql set search_path=public as $$
begin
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
  if new.owner_id <> old.owner_id then
    raise exception 'Post ownership cannot be changed';
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_post_edit_rules on public.lost_found_posts;
create trigger enforce_post_edit_rules before update on public.lost_found_posts
for each row execute function public.enforce_post_edit_rules();

alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.lost_found_posts enable row level security;
alter table public.post_photos enable row level security;
alter table public.post_comments enable row level security;
alter table public.username_change_requests enable row level security;
alter table public.password_reset_requests enable row level security;
alter table public.reports enable row level security;
alter table public.item_claims enable row level security;
alter table public.notifications enable row level security;

create policy "profiles_select_authenticated" on public.profiles for select to authenticated using(true);
create policy "profiles_update_self_or_admin" on public.profiles for update to authenticated
using(id=auth.uid() or public.is_admin()) with check(id=auth.uid() or public.is_admin());
create policy "profiles_delete_admin" on public.profiles for delete to authenticated using(public.is_admin());

create policy "admin_users_select_admin" on public.admin_users for select to authenticated using(public.is_admin());

create policy "posts_select_authenticated" on public.lost_found_posts for select to authenticated using(true);
create policy "posts_insert_owner" on public.lost_found_posts for insert to authenticated
with check(owner_id=auth.uid() and exists(select 1 from public.profiles where id=auth.uid() and is_disabled=false));
create policy "posts_update_owner_or_admin" on public.lost_found_posts for update to authenticated
using(owner_id=auth.uid() or public.is_admin()) with check(owner_id=auth.uid() or public.is_admin());
create policy "posts_delete_owner_or_admin" on public.lost_found_posts for delete to authenticated
using(owner_id=auth.uid() or public.is_admin());

create policy "post_photos_select_authenticated" on public.post_photos for select to authenticated using(true);
create policy "post_photos_insert_owner" on public.post_photos for insert to authenticated
with check(exists(select 1 from public.lost_found_posts p where p.id=post_id and p.owner_id=auth.uid()));
create policy "post_photos_delete_owner_or_admin" on public.post_photos for delete to authenticated
using(public.is_admin() or exists(select 1 from public.lost_found_posts p where p.id=post_id and p.owner_id=auth.uid()));

create policy "comments_select_authenticated" on public.post_comments for select to authenticated using(true);
create policy "comments_insert_author" on public.post_comments for insert to authenticated
with check(author_id=auth.uid());
create policy "comments_update_author_or_admin" on public.post_comments for update to authenticated
using(author_id=auth.uid() or public.is_admin()) with check(author_id=auth.uid() or public.is_admin());
create policy "comments_delete_author_or_admin" on public.post_comments for delete to authenticated
using(author_id=auth.uid() or public.is_admin());

create policy "username_requests_select_own_or_admin" on public.username_change_requests for select to authenticated
using(user_id=auth.uid() or public.is_admin());
create policy "username_requests_insert_own" on public.username_change_requests for insert to authenticated
with check(user_id=auth.uid());
create policy "username_requests_update_admin" on public.username_change_requests for update to authenticated
using(public.is_admin()) with check(public.is_admin());

create policy "password_requests_select_admin" on public.password_reset_requests for select to authenticated using(public.is_admin());
create policy "password_requests_update_admin" on public.password_reset_requests for update to authenticated
using(public.is_admin()) with check(public.is_admin());

create policy "reports_select_admin" on public.reports for select to authenticated
using(reporter_id=auth.uid() or public.is_admin());
create policy "reports_insert_reporter" on public.reports for insert to authenticated
with check(reporter_id=auth.uid());
create policy "reports_update_admin" on public.reports for update to authenticated
using(public.is_admin()) with check(public.is_admin());
create policy "reports_delete_reporter_or_admin" on public.reports for delete to authenticated
using(reporter_id=auth.uid() or public.is_admin());

create policy "claims_select_involved" on public.item_claims for select to authenticated using(
  claimant_id=auth.uid() or public.is_admin() or exists(select 1 from public.lost_found_posts p where p.id=post_id and p.owner_id=auth.uid()));
create policy "claims_insert_claimant" on public.item_claims for insert to authenticated with check(claimant_id=auth.uid());
create policy "claims_update_involved" on public.item_claims for update to authenticated using(
  claimant_id=auth.uid() or public.is_admin() or exists(select 1 from public.lost_found_posts p where p.id=post_id and p.owner_id=auth.uid()));

create policy "notifications_select_own" on public.notifications for select to authenticated using(recipient_id=auth.uid());
create policy "notifications_update_own" on public.notifications for update to authenticated
using(recipient_id=auth.uid()) with check(recipient_id=auth.uid());
create policy "notifications_delete_own_or_admin" on public.notifications for delete to authenticated
using(recipient_id=auth.uid() or public.is_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('avatars','avatars',true,5242880,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('post-photos','post-photos',true,10485760,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read" on storage.objects for select using(bucket_id='avatars');
drop policy if exists "avatars_insert_own" on storage.objects;
create policy "avatars_insert_own" on storage.objects for insert to authenticated
with check(bucket_id='avatars' and split_part(name,'/',1)=auth.uid()::text);
drop policy if exists "avatars_delete_own_or_admin" on storage.objects;
create policy "avatars_delete_own_or_admin" on storage.objects for delete to authenticated
using(bucket_id='avatars' and (split_part(name,'/',1)=auth.uid()::text or public.is_admin()));

drop policy if exists "post_photos_public_read" on storage.objects;
create policy "post_photos_public_read" on storage.objects for select using(bucket_id='post-photos');
drop policy if exists "post_photos_insert_owner" on storage.objects;
create policy "post_photos_insert_owner" on storage.objects for insert to authenticated
with check(bucket_id='post-photos' and split_part(name,'/',1)=auth.uid()::text);
drop policy if exists "post_photos_delete_owner_or_admin" on storage.objects;
create policy "post_photos_delete_owner_or_admin" on storage.objects for delete to authenticated
using(bucket_id='post-photos' and (split_part(name,'/',1)=auth.uid()::text or public.is_admin()));
