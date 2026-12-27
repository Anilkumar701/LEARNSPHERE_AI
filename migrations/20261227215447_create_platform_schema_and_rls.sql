-- Create complete LearnSphere AI platform schema, constraints, indexes,
-- private non-recursive RBAC helpers, guard triggers, grants, and strict RLS.
--
-- Tables created in public:
--   1. public.profiles
--   2. public.course_materials
--   3. public.library_resources
--   4. public.student_xp_logs
--   5. public.achievements
--
-- Notes (AWS Amplify Gen 3 / PostgreSQL):
--   * Owner/user ID columns use `text` to match `auth.uid()` and `auth."user"(id)`.
--   * No grants are given to `anon`; this platform requires authenticated access.
--   * SECURITY DEFINER helpers live in the `private` schema (not exposed via /rest/rpc)
--     with `set search_path = ''` and schema-qualified names to avoid RLS recursion (42P17).
--   * Unapproved (`pending_approval`) and `rejected` users can read only their own
--     profile row (so the UI can display their verification status) and cannot read
--     or write any confidential platform table.
--   * `student_xp_logs` and `achievements` are read-only to clients; writes are
--     server-side only (`service_role`).

-- ---------------------------------------------------------------------------
-- 1. Core tables in public
-- ---------------------------------------------------------------------------

create table public.profiles (
  user_id        text primary key default auth.uid() references auth."user"(id) on delete cascade,
  full_name      text not null check (btrim(full_name) <> ''),
  email          text not null unique check (btrim(email) <> ''),
  branch         text not null default 'Common'
                   check (branch in ('CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common')),
  role           text not null default 'student'
                   check (role in ('student', 'teacher', 'admin')),
  institution_id text,
  status         text not null default 'pending_approval'
                   check (status in ('pending_approval', 'active', 'rejected')),
  xp             integer not null default 0 check (xp >= 0),
  streak_days    integer not null default 0 check (streak_days >= 0),
  created_at     timestamptz not null default now(),
  constraint profiles_privileged_requires_institution_id
    check (
      role = 'student'
      or (institution_id is not null and btrim(institution_id) <> '')
    )
);

create index profiles_role_status_idx on public.profiles (role, status);
create index profiles_branch_idx on public.profiles (branch);

create table public.course_materials (
  id         uuid primary key default gen_random_uuid(),
  course_id  text not null check (btrim(course_id) <> '' and course_id !~ '[/\\]|\.\.'),
  topic_id   text not null check (btrim(topic_id) <> '' and topic_id !~ '[/\\]|\.\.'),
  teacher_id text not null default auth.uid() references public.profiles(user_id) on delete cascade,
  title      text not null check (btrim(title) <> ''),
  branch     text not null
               check (branch in ('CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common')),
  semester   integer not null check (semester between 1 and 8),
  subject    text not null check (btrim(subject) <> ''),
  s3_key     text not null unique,
  file_type  text not null check (btrim(file_type) <> ''),
  created_at timestamptz not null default now(),
  constraint course_materials_s3_key_format
    check (
      s3_key like ('materials/' || branch || '/' || course_id || '/' || topic_id || '/%')
      and char_length(s3_key) > char_length('materials/' || branch || '/' || course_id || '/' || topic_id || '/')
      and s3_key not like '%..%'
      and position('\' in s3_key) = 0
      and s3_key not like '%//%'
    )
);

create index course_materials_teacher_idx on public.course_materials (teacher_id);
create index course_materials_course_topic_idx on public.course_materials (course_id, topic_id);
create index course_materials_browse_idx on public.course_materials (branch, semester, subject, created_at desc);

create table public.library_resources (
  id            uuid primary key default gen_random_uuid(),
  uploader_id   text not null default auth.uid() references public.profiles(user_id) on delete cascade,
  uploader_role text not null
                  check (uploader_role in ('student', 'teacher', 'admin')),
  title         text not null check (btrim(title) <> ''),
  branch        text not null
                  check (branch in ('CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common')),
  semester      integer not null check (semester between 1 and 8),
  subject       text not null check (btrim(subject) <> ''),
  category      text not null
                  check (category in ('Course Notes', 'Reference Books', 'Exam Prep')),
  s3_key        text not null unique,
  is_verified   boolean not null default false,
  created_at    timestamptz not null default now(),
  constraint library_resources_s3_key_format
    check (
      s3_key not like '%..%'
      and position('\' in s3_key) = 0
      and s3_key not like '%//%'
      and (
        (
          uploader_role = 'student'
          and s3_key like ('student-uploads/' || branch || '/' || uploader_id || '/%')
          and char_length(s3_key) > char_length('student-uploads/' || branch || '/' || uploader_id || '/')
        )
        or (
          uploader_role in ('teacher', 'admin')
          and s3_key like ('materials/' || branch || '/%')
          and char_length(s3_key) > char_length('materials/' || branch || '/')
        )
      )
    )
);

create index library_resources_uploader_idx on public.library_resources (uploader_id);
create index library_resources_verified_browse_idx on public.library_resources (is_verified, branch, semester, category, created_at desc);

create table public.student_xp_logs (
  id          uuid primary key default gen_random_uuid(),
  student_id  text not null references public.profiles(user_id) on delete cascade,
  action_type text not null check (btrim(action_type) <> ''),
  xp_earned   integer not null check (xp_earned > 0),
  created_at  timestamptz not null default now()
);

create index student_xp_logs_student_created_idx on public.student_xp_logs (student_id, created_at desc);

create table public.achievements (
  id          uuid primary key default gen_random_uuid(),
  student_id  text not null references public.profiles(user_id) on delete cascade,
  badge_key   text not null check (btrim(badge_key) <> ''),
  badge_title text not null check (btrim(badge_title) <> ''),
  unlocked_at timestamptz not null default now(),
  constraint achievements_student_badge_unique unique (student_id, badge_key)
);

create index achievements_student_idx on public.achievements (student_id, unlocked_at desc);

-- ---------------------------------------------------------------------------
-- 2. Private RBAC helper functions (not exposed by /rest/rpc)
-- ---------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.user_id = (select auth.uid())
$$;

create or replace function private.my_status()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.status
  from public.profiles p
  where p.user_id = (select auth.uid())
$$;

create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.status = 'active'
  )
$$;

create or replace function private.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.status = 'active'
      and p.role = 'admin'
  )
$$;

create or replace function private.is_active_teacher_or_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.status = 'active'
      and p.role in ('teacher', 'admin')
  )
$$;

revoke execute on function private.my_role() from public, anon;
revoke execute on function private.my_status() from public, anon;
revoke execute on function private.is_active_user() from public, anon;
revoke execute on function private.is_active_admin() from public, anon;
revoke execute on function private.is_active_teacher_or_admin() from public, anon;

grant execute on function private.my_role() to authenticated;
grant execute on function private.my_status() to authenticated;
grant execute on function private.is_active_user() to authenticated;
grant execute on function private.is_active_admin() to authenticated;
grant execute on function private.is_active_teacher_or_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Column-immutability guard triggers (invoker; service_role bypasses)
-- ---------------------------------------------------------------------------

create or replace function private.enforce_profile_update_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if new.user_id is distinct from old.user_id then
      raise exception 'user_id cannot be changed' using errcode = '42501';
    end if;
    if new.email is distinct from old.email then
      raise exception 'email cannot be changed directly' using errcode = '42501';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'created_at cannot be changed' using errcode = '42501';
    end if;
    if new.xp is distinct from old.xp or new.streak_days is distinct from old.streak_days then
      raise exception 'xp and streak_days are server-managed' using errcode = '42501';
    end if;

    -- Non-admin users cannot escalate role or self-approve status.
    if not coalesce((select private.is_active_admin()), false) then
      if new.role is distinct from old.role then
        raise exception 'only active admins can change role' using errcode = '42501';
      end if;
      if new.status is distinct from old.status then
        raise exception 'only active admins can change approval status' using errcode = '42501';
      end if;
    end if;
  end if;

  return new;
end;
$$;

create trigger profiles_enforce_update_guard
  before update on public.profiles
  for each row
  execute function private.enforce_profile_update_guard();

create or replace function private.enforce_library_resource_update_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if new.uploader_id is distinct from old.uploader_id then
      raise exception 'uploader_id cannot be changed' using errcode = '42501';
    end if;
    if new.uploader_role is distinct from old.uploader_role then
      raise exception 'uploader_role cannot be changed' using errcode = '42501';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'created_at cannot be changed' using errcode = '42501';
    end if;

    if new.is_verified is distinct from old.is_verified
       and not coalesce((select private.is_active_teacher_or_admin()), false) then
      raise exception 'only active teachers or admins can verify resources' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger library_resources_enforce_update_guard
  before update on public.library_resources
  for each row
  execute function private.enforce_library_resource_update_guard();

-- ---------------------------------------------------------------------------
-- 4. Enable Row-Level Security (RLS) on every public table
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.course_materials enable row level security;
alter table public.library_resources enable row level security;
alter table public.student_xp_logs enable row level security;
alter table public.achievements enable row level security;

-- ---------------------------------------------------------------------------
-- 5. RLS Policies
-- ---------------------------------------------------------------------------

-- ---- public.profiles ----
-- Own profile is readable even when pending_approval / rejected so the SPA can
-- render the Verification Pending or Rejected screen. Active admins read all;
-- active teachers can read active student profiles.
create policy "profiles_select_own_or_authorized"
  on public.profiles
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_active_admin())
    or (
      (select private.my_status()) = 'active'
      and (select private.my_role()) = 'teacher'
      and role = 'student'
      and status = 'active'
    )
  );

-- Students self-activate; teachers/admins MUST start as pending_approval with
-- a non-empty institution_id. Users can only insert their own row at 0 XP.
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and xp = 0
    and streak_days = 0
    and (
      (role = 'student' and status = 'active')
      or (
        role in ('teacher', 'admin')
        and status = 'pending_approval'
        and institution_id is not null
        and btrim(institution_id) <> ''
      )
    )
  );

-- Active users may update their own editable profile fields (guard trigger
-- locks role, status, xp, streak_days, email, user_id, created_at).
create policy "profiles_update_own_active"
  on public.profiles
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and status = 'active'
  )
  with check (
    user_id = (select auth.uid())
    and status = 'active'
  );

-- Active admins may update any profile (e.g. approve/reject role requests).
create policy "profiles_update_admin"
  on public.profiles
  for update
  to authenticated
  using ((select private.is_active_admin()))
  with check ((select private.is_active_admin()));

-- Only active admins may delete profile rows directly.
create policy "profiles_delete_admin"
  on public.profiles
  for delete
  to authenticated
  using ((select private.is_active_admin()));

-- ---- public.course_materials ----
-- Only active authenticated users can read course materials.
create policy "course_materials_select_active"
  on public.course_materials
  for select
  to authenticated
  using ((select private.is_active_user()));

-- Only active teachers and admins can publish materials as themselves.
create policy "course_materials_insert_teacher_or_admin"
  on public.course_materials
  for insert
  to authenticated
  with check (
    (select private.is_active_teacher_or_admin())
    and teacher_id = (select auth.uid())
  );

-- Owning active teacher or active admin may update course materials.
create policy "course_materials_update_owner_or_admin"
  on public.course_materials
  for update
  to authenticated
  using (
    (select private.is_active_admin())
    or (
      (select private.is_active_teacher_or_admin())
      and teacher_id = (select auth.uid())
    )
  )
  with check (
    (select private.is_active_admin())
    or (
      (select private.is_active_teacher_or_admin())
      and teacher_id = (select auth.uid())
    )
  );

-- Owning active teacher or active admin may delete course materials.
create policy "course_materials_delete_owner_or_admin"
  on public.course_materials
  for delete
  to authenticated
  using (
    (select private.is_active_admin())
    or (
      (select private.is_active_teacher_or_admin())
      and teacher_id = (select auth.uid())
    )
  );

-- ---- public.library_resources ----
-- Only active authenticated users can browse library resources.
create policy "library_resources_select_active"
  on public.library_resources
  for select
  to authenticated
  using ((select private.is_active_user()));

-- Active users upload as themselves with their actual role. Students cannot
-- create pre-verified entries (is_verified must be false).
create policy "library_resources_insert_active"
  on public.library_resources
  for insert
  to authenticated
  with check (
    (select private.is_active_user())
    and uploader_id = (select auth.uid())
    and uploader_role = (select private.my_role())
    and (
      is_verified = false
      or (select private.is_active_teacher_or_admin())
    )
  );

-- Uploaders (active) may edit their own resource metadata (trigger blocks
-- self-verification). Active teachers and admins may update/verify any resource.
create policy "library_resources_update_owner_or_reviewer"
  on public.library_resources
  for update
  to authenticated
  using (
    (select private.is_active_teacher_or_admin())
    or (
      (select private.is_active_user())
      and uploader_id = (select auth.uid())
    )
  )
  with check (
    (select private.is_active_teacher_or_admin())
    or (
      (select private.is_active_user())
      and uploader_id = (select auth.uid())
    )
  );

-- Uploaders (active) or active admins may delete library resources.
create policy "library_resources_delete_owner_or_admin"
  on public.library_resources
  for delete
  to authenticated
  using (
    (select private.is_active_admin())
    or (
      (select private.is_active_user())
      and uploader_id = (select auth.uid())
    )
  );

-- ---- public.student_xp_logs ----
-- Active students read only their own XP logs; active teachers/admins read all.
-- No insert/update/delete policies for authenticated (server-managed only).
create policy "student_xp_logs_select_own_or_staff"
  on public.student_xp_logs
  for select
  to authenticated
  using (
    (
      (select private.is_active_user())
      and student_id = (select auth.uid())
    )
    or (select private.is_active_teacher_or_admin())
  );

-- ---- public.achievements ----
-- Active students read only their own badges; active teachers/admins read all.
-- No insert/update/delete policies for authenticated (server-managed only).
create policy "achievements_select_own_or_staff"
  on public.achievements
  for select
  to authenticated
  using (
    (
      (select private.is_active_user())
      and student_id = (select auth.uid())
    )
    or (select private.is_active_teacher_or_admin())
  );

-- ---------------------------------------------------------------------------
-- 6. Explicit least-privilege GRANTs (zero access for anon)
-- ---------------------------------------------------------------------------

-- profiles: column-level INSERT/UPDATE grants because user_id is a non-generated PK
-- and xp/streak_days/created_at are server-managed.
grant select on public.profiles to authenticated;
grant insert (full_name, email, branch, role, institution_id, status) on public.profiles to authenticated;
grant update (full_name, branch, institution_id, role, status) on public.profiles to authenticated;
grant delete on public.profiles to authenticated;

-- course_materials: UUID PK with default gen_random_uuid().
grant select, insert, update, delete on public.course_materials to authenticated;

-- library_resources: UUID PK with default gen_random_uuid().
grant select, insert, update, delete on public.library_resources to authenticated;

-- student_xp_logs & achievements: strictly read-only for clients (service_role writes).
grant select on public.student_xp_logs to authenticated;
grant select on public.achievements to authenticated;
