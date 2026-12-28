-- Migration 4: Help Desk Agent, Feedback & Query Status Portal
-- Creates `public.support_tickets` and `public.ticket_messages` with strict RLS.
-- Zero grants to `anon`; reuses existing private RBAC helpers.

create table if not exists public.support_tickets (
  id             uuid primary key default gen_random_uuid(),
  ticket_code    text not null unique check (btrim(ticket_code) <> ''),
  user_id        text not null references public.profiles(user_id) on delete cascade,
  user_name      text not null check (btrim(user_name) <> ''),
  user_email     text not null check (btrim(user_email) <> ''),
  user_role      text not null check (user_role in ('student', 'teacher', 'admin')),
  category       text not null check (category in (
                   'Technical Issue',
                   'Account & Role Verification',
                   'Course / PDF Material',
                   'AI Tutor / Quiz',
                   'Feature Feedback',
                   'Other'
                 )),
  subject        text not null check (btrim(subject) <> ''),
  description    text not null check (btrim(description) <> ''),
  attachment_url text,
  priority       text not null default 'Medium' check (priority in ('Low', 'Medium', 'High')),
  status         text not null default 'Open' check (status in ('Open', 'In Progress', 'Resolved', 'Closed')),
  assigned_role  text not null default 'admin' check (assigned_role in ('admin', 'teacher')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets (status, priority, created_at desc);
create index if not exists support_tickets_category_idx on public.support_tickets (category, assigned_role);

alter table public.support_tickets enable row level security;

create policy "support_tickets_select_scoped"
  on public.support_tickets for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_active_admin())
    or ((select private.my_role()) = 'teacher' and assigned_role = 'teacher')
  );

create policy "support_tickets_insert_own"
  on public.support_tickets for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "support_tickets_update_staff"
  on public.support_tickets for update to authenticated
  using (
    (select private.is_active_admin())
    or ((select private.my_role()) = 'teacher' and assigned_role = 'teacher')
  )
  with check (
    (select private.is_active_admin())
    or ((select private.my_role()) = 'teacher' and assigned_role = 'teacher')
  );

grant select, insert, update on public.support_tickets to authenticated;

create table if not exists public.ticket_messages (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references public.support_tickets(id) on delete cascade,
  sender_id   text not null references public.profiles(user_id) on delete cascade,
  sender_name text not null check (btrim(sender_name) <> ''),
  sender_role text not null check (sender_role in ('student', 'teacher', 'admin', 'system')),
  message     text not null check (btrim(message) <> ''),
  is_ai_reply boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at asc);

alter table public.ticket_messages enable row level security;

create policy "ticket_messages_select_scoped"
  on public.ticket_messages for select to authenticated
  using (
    exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id
        and (
          t.user_id = (select auth.uid())
          or (select private.is_active_admin())
          or ((select private.my_role()) = 'teacher' and t.assigned_role = 'teacher')
        )
    )
  );

create policy "ticket_messages_insert_scoped"
  on public.ticket_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id
        and (
          t.user_id = (select auth.uid())
          or (select private.is_active_admin())
          or ((select private.my_role()) = 'teacher' and t.assigned_role = 'teacher')
        )
    )
  );

grant select, insert on public.ticket_messages to authenticated;
