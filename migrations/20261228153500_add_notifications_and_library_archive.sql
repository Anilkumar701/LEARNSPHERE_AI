-- Migration 3: Add cross-role `notifications` table and `academic_year` archive
-- column on `library_resources`.
--
-- Notes:
--   * Never alters applied migrations.
--   * Zero grants to `anon`; RLS enabled on `public.notifications`.

create table public.notifications (
  id             uuid primary key default gen_random_uuid(),
  recipient_id   text references public.profiles(user_id) on delete cascade,
  recipient_role text not null default 'student'
                   check (recipient_role in ('student', 'teacher', 'admin', 'all')),
  sender_name    text not null default 'LearnSphere AI',
  sender_role    text not null default 'system'
                   check (sender_role in ('student', 'teacher', 'admin', 'system')),
  title          text not null check (btrim(title) <> ''),
  message        text not null check (btrim(message) <> ''),
  link           text,
  is_read        boolean not null default false,
  created_at     timestamptz not null default now()
);

create index notifications_recipient_id_idx on public.notifications (recipient_id, is_read, created_at desc);
create index notifications_recipient_role_idx on public.notifications (recipient_role, created_at desc);

alter table public.notifications enable row level security;

create policy "notifications_select_own_or_role"
  on public.notifications
  for select
  to authenticated
  using (
    recipient_id = (select auth.uid())
    or recipient_role = 'all'
    or recipient_role = (select private.my_role())
    or (select private.is_active_admin())
  );

create policy "notifications_update_own_or_role"
  on public.notifications
  for update
  to authenticated
  using (
    recipient_id = (select auth.uid())
    or recipient_role = 'all'
    or recipient_role = (select private.my_role())
    or (select private.is_active_admin())
  )
  with check (
    recipient_id = (select auth.uid())
    or recipient_role = 'all'
    or recipient_role = (select private.my_role())
    or (select private.is_active_admin())
  );

create policy "notifications_insert_active"
  on public.notifications
  for insert
  to authenticated
  with check ((select private.is_active_user()));

grant select, insert, update on public.notifications to authenticated;

-- Permanent Digital Library & Archive Store: tag uploads by Academic Year / Batch
alter table public.library_resources
  add column if not exists academic_year text not null default '2025-26';

create index if not exists library_resources_archive_idx
  on public.library_resources (academic_year, branch, category, created_at desc);
