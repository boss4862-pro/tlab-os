-- Security hardening for the Supabase Security and Performance Advisors. Safe to run more than once.
-- 1. SECURITY DEFINER helpers move to schema "private", which the Data API does not expose,
--    so signed-in users can no longer call them over /rest/v1/rpc.
-- 2. public.like_post becomes SECURITY INVOKER; RLS and a private trigger do the privileged part.
-- 3. utm_events insert policy checks its input instead of "with check (true)".
-- 4. deployed_agents gets one permissive policy per action (no overlapping SELECT policies).

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Helpers used by RLS policies
-- ---------------------------------------------------------------------------
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active
  );
$$;

create or replace function private.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  );
$$;

-- ---------------------------------------------------------------------------
-- Trigger functions
-- ---------------------------------------------------------------------------
-- A profile is created for every new auth user. Role and tier are never taken from sign-up metadata.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 60), ''),
      nullif(left(split_part(coalesce(new.email, ''), '@', 1), 60), ''),
      'Member'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- The author name and badge come from the profile, so members cannot pose as the desk.
create or replace function private.stamp_community_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
begin
  if (select auth.uid()) is null then
    return new; -- service role / SQL editor
  end if;
  select * into p from public.profiles where id = (select auth.uid());
  new.user_id := (select auth.uid());
  new.likes := 0;
  new.created_at := now();
  if p.role = 'admin' then
    new.author := p.display_name;
    new.role_badge := 'Desk';
  else
    new.author := case
      when p.display_name is null or p.display_name ~* '(boss|tlab|admin|trade ?like|บอส|แอดมิน)' then 'Member'
      else p.display_name
    end;
    new.role_badge := 'Member';
    if (select count(*) from public.community_posts c
        where c.user_id = new.user_id and c.created_at > now() - interval '1 hour') >= 10 then
      raise exception 'โพสต์ถี่เกินไป กรุณารอสักครู่';
    end if;
  end if;
  return new;
end;
$$;

-- Counts a like once it is stored. Members have no UPDATE right on community_posts.
create or replace function private.bump_community_post_likes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.community_posts set likes = likes + 1 where id = new.post_id;
  return null;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

drop trigger if exists community_posts_stamp on public.community_posts;
create trigger community_posts_stamp
  before insert on public.community_posts
  for each row execute function private.stamp_community_post();

drop trigger if exists community_post_likes_bump on public.community_post_likes;
create trigger community_post_likes_bump
  after insert on public.community_post_likes
  for each row execute function private.bump_community_post_likes();

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_active_member() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Likes: SECURITY INVOKER, so RLS decides who may like
-- ---------------------------------------------------------------------------
grant insert (post_id) on public.community_post_likes to authenticated;

drop policy if exists likes_insert_own on public.community_post_likes;
create policy likes_insert_own on public.community_post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_member()));

-- The existing frontend keeps calling rpc('like_post', { p_post_id }).
create or replace function public.like_post(p_post_id bigint)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  total integer;
begin
  if (select auth.uid()) is null or not (select private.is_active_member()) then
    raise exception 'กรุณาเข้าสู่ระบบก่อนกดถูกใจ';
  end if;
  insert into public.community_post_likes (post_id) values (p_post_id)
  on conflict do nothing;
  select c.likes into total from public.community_posts c where c.id = p_post_id;
  return coalesce(total, 0);
end;
$$;

revoke execute on function public.like_post(bigint) from public, anon;
grant execute on function public.like_post(bigint) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Policies that used the public helpers
-- ---------------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists agents_owner on public.deployed_agents;
drop policy if exists agents_admin_read on public.deployed_agents;
drop policy if exists agents_select on public.deployed_agents;
create policy agents_select on public.deployed_agents for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists agents_insert on public.deployed_agents;
create policy agents_insert on public.deployed_agents for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists agents_update on public.deployed_agents;
create policy agents_update on public.deployed_agents for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists agents_delete on public.deployed_agents;
create policy agents_delete on public.deployed_agents for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists community_insert on public.community_posts;
create policy community_insert on public.community_posts for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_member()));
drop policy if exists community_delete on public.community_posts;
create policy community_delete on public.community_posts for delete to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists utm_insert on public.utm_events;
create policy utm_insert on public.utm_events for insert to anon, authenticated
  with check (
    char_length(event_type) between 1 and 40
    and char_length(page) <= 40
    and char_length(utm_source) <= 60
  );
drop policy if exists utm_admin_read on public.utm_events;
create policy utm_admin_read on public.utm_events for select to authenticated
  using ((select private.is_admin()));

drop policy if exists mt5_telemetry_admin on public.mt5_telemetry;
create policy mt5_telemetry_admin on public.mt5_telemetry for select to authenticated
  using ((select private.is_admin()));

drop policy if exists mt5_signals_admin_read on public.mt5_signals;
create policy mt5_signals_admin_read on public.mt5_signals for select to authenticated
  using ((select private.is_admin()));
drop policy if exists mt5_signals_admin_insert on public.mt5_signals;
create policy mt5_signals_admin_insert on public.mt5_signals for insert to authenticated
  with check ((select private.is_admin()));
drop policy if exists mt5_signals_admin_update on public.mt5_signals;
create policy mt5_signals_admin_update on public.mt5_signals for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists app_settings_admin on public.app_settings;
create policy app_settings_admin on public.app_settings for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists admin_snapshots_admin on public.admin_snapshots;
create policy admin_snapshots_admin on public.admin_snapshots for select to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Remove the old public helpers. Fails loudly if anything still depends on them.
-- ---------------------------------------------------------------------------
drop function if exists public.is_admin();
drop function if exists public.is_active_member();
drop function if exists public.handle_new_user();
drop function if exists public.stamp_community_post();

-- Project-level helper created by the Supabase dashboard, when present.
do $$
begin
  execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
exception when others then
  null;
end;
$$;
