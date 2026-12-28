-- Migration 2: Add pdf_chunks (page-level RAG index), courses/modules/lessons,
-- enrollments, progress, quizzes/questions/attempts, and admin profile insert policy.
--
-- Notes:
--   * Never alters already-applied migration 20261227215447_create_platform_schema_and_rls.sql.
--   * All tables live in `public`, enable RLS explicitly, and grant zero access to `anon`.
--   * Reuses private.is_active_user(), private.is_active_admin(), private.is_active_teacher_or_admin().

-- Allow active admins to create new active user profiles via POST /api/admin/users
-- without bypassing RLS.
create policy "profiles_insert_admin"
  on public.profiles
  for insert
  to authenticated
  with check ((select private.is_active_admin()));

-- ---------------------------------------------------------------------------
-- 1. PDF page chunks for grounded FreeModel AI Tutor & Unlimited Quizzes
-- ---------------------------------------------------------------------------

create table public.pdf_chunks (
  id             uuid primary key default gen_random_uuid(),
  source_key     text not null check (btrim(source_key) <> '' and source_key not like '%..%'),
  source_type    text not null default 'library' check (source_type in ('course', 'library', 'upload')),
  document_title text not null check (btrim(document_title) <> ''),
  branch         text not null default 'Common'
                   check (branch in ('CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common')),
  semester       integer not null default 1 check (semester between 1 and 8),
  subject        text not null default 'General',
  page_number    integer not null check (page_number >= 1),
  chunk_text     text not null check (btrim(chunk_text) <> ''),
  owner_id       text not null default auth.uid() references public.profiles(user_id) on delete cascade,
  created_at     timestamptz not null default now(),
  constraint pdf_chunks_source_page_unique unique (source_key, page_number)
);

create index pdf_chunks_source_key_idx on public.pdf_chunks (source_key, page_number);
create index pdf_chunks_owner_idx on public.pdf_chunks (owner_id);
create index pdf_chunks_fts_idx on public.pdf_chunks using gin (to_tsvector('english', chunk_text));

alter table public.pdf_chunks enable row level security;

create policy "pdf_chunks_select_active"
  on public.pdf_chunks for select to authenticated
  using ((select private.is_active_user()));

create policy "pdf_chunks_insert_active"
  on public.pdf_chunks for insert to authenticated
  with check (
    (select private.is_active_user())
    and owner_id = (select auth.uid())
  );

create policy "pdf_chunks_update_owner_or_admin"
  on public.pdf_chunks for update to authenticated
  using (
    (select private.is_active_admin())
    or ((select private.is_active_user()) and owner_id = (select auth.uid()))
  )
  with check (
    (select private.is_active_admin())
    or ((select private.is_active_user()) and owner_id = (select auth.uid()))
  );

create policy "pdf_chunks_delete_owner_or_admin"
  on public.pdf_chunks for delete to authenticated
  using (
    (select private.is_active_admin())
    or ((select private.is_active_user()) and owner_id = (select auth.uid()))
  );

grant select, insert, update, delete on public.pdf_chunks to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Courses, modules, lessons, enrollments, and progress
-- ---------------------------------------------------------------------------

create table public.courses (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (btrim(title) <> ''),
  description  text not null default '',
  subject      text not null default '',
  branch       text not null default 'Common'
                 check (branch in ('CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common')),
  semester     integer not null default 1 check (semester between 1 and 8),
  published    boolean not null default false,
  teacher_id   text not null default auth.uid() references public.profiles(user_id) on delete cascade,
  teacher_name text not null default '',
  created_at   timestamptz not null default now()
);

create index courses_teacher_idx on public.courses (teacher_id);
create index courses_published_branch_idx on public.courses (published, branch, semester);

alter table public.courses enable row level security;

create policy "courses_select_active"
  on public.courses for select to authenticated
  using (
    (select private.is_active_user())
    and (published or teacher_id = (select auth.uid()) or (select private.is_active_admin()))
  );

create policy "courses_insert_staff"
  on public.courses for insert to authenticated
  with check ((select private.is_active_teacher_or_admin()) and teacher_id = (select auth.uid()));

create policy "courses_update_owner_or_admin"
  on public.courses for update to authenticated
  using ((select private.is_active_admin()) or ((select private.is_active_teacher_or_admin()) and teacher_id = (select auth.uid())))
  with check ((select private.is_active_admin()) or ((select private.is_active_teacher_or_admin()) and teacher_id = (select auth.uid())));

create policy "courses_delete_owner_or_admin"
  on public.courses for delete to authenticated
  using ((select private.is_active_admin()) or ((select private.is_active_teacher_or_admin()) and teacher_id = (select auth.uid())));

grant select, insert, update, delete on public.courses to authenticated;

create table public.course_modules (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses(id) on delete cascade,
  title       text not null check (btrim(title) <> ''),
  description text not null default '',
  position    integer not null default 1 check (position >= 1),
  created_at  timestamptz not null default now()
);

create index course_modules_course_idx on public.course_modules (course_id, position);

alter table public.course_modules enable row level security;

create policy "course_modules_select_active"
  on public.course_modules for select to authenticated
  using ((select private.is_active_user()));

create policy "course_modules_write_staff"
  on public.course_modules for insert to authenticated
  with check ((select private.is_active_teacher_or_admin()));

create policy "course_modules_update_staff"
  on public.course_modules for update to authenticated
  using ((select private.is_active_teacher_or_admin()))
  with check ((select private.is_active_teacher_or_admin()));

create policy "course_modules_delete_staff"
  on public.course_modules for delete to authenticated
  using ((select private.is_active_teacher_or_admin()));

grant select, insert, update, delete on public.course_modules to authenticated;

create table public.course_lessons (
  id                uuid primary key default gen_random_uuid(),
  module_id         uuid not null references public.course_modules(id) on delete cascade,
  title             text not null check (btrim(title) <> ''),
  content_md        text not null default '',
  estimated_minutes integer not null default 15 check (estimated_minutes >= 1),
  position          integer not null default 1 check (position >= 1),
  created_at        timestamptz not null default now()
);

create index course_lessons_module_idx on public.course_lessons (module_id, position);

alter table public.course_lessons enable row level security;

create policy "course_lessons_select_active"
  on public.course_lessons for select to authenticated
  using ((select private.is_active_user()));

create policy "course_lessons_insert_staff"
  on public.course_lessons for insert to authenticated
  with check ((select private.is_active_teacher_or_admin()));

create policy "course_lessons_update_staff"
  on public.course_lessons for update to authenticated
  using ((select private.is_active_teacher_or_admin()))
  with check ((select private.is_active_teacher_or_admin()));

create policy "course_lessons_delete_staff"
  on public.course_lessons for delete to authenticated
  using ((select private.is_active_teacher_or_admin()));

grant select, insert, update, delete on public.course_lessons to authenticated;

create table public.course_enrollments (
  user_id    text not null default auth.uid() references public.profiles(user_id) on delete cascade,
  course_id  uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

create index course_enrollments_course_idx on public.course_enrollments (course_id);

alter table public.course_enrollments enable row level security;

create policy "enrollments_select_own_or_staff"
  on public.course_enrollments for select to authenticated
  using (
    ((select private.is_active_user()) and user_id = (select auth.uid()))
    or (select private.is_active_teacher_or_admin())
  );

create policy "enrollments_insert_own"
  on public.course_enrollments for insert to authenticated
  with check ((select private.is_active_user()) and user_id = (select auth.uid()));

create policy "enrollments_delete_own_or_admin"
  on public.course_enrollments for delete to authenticated
  using (
    ((select private.is_active_user()) and user_id = (select auth.uid()))
    or (select private.is_active_admin())
  );

grant select on public.course_enrollments to authenticated;
grant insert (course_id) on public.course_enrollments to authenticated;
grant delete on public.course_enrollments to authenticated;

create table public.lesson_progress (
  user_id    text not null default auth.uid() references public.profiles(user_id) on delete cascade,
  lesson_id  uuid not null references public.course_lessons(id) on delete cascade,
  completed  boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create index lesson_progress_lesson_idx on public.lesson_progress (lesson_id);

alter table public.lesson_progress enable row level security;

create policy "lesson_progress_select_own_or_staff"
  on public.lesson_progress for select to authenticated
  using (
    ((select private.is_active_user()) and user_id = (select auth.uid()))
    or (select private.is_active_teacher_or_admin())
  );

create policy "lesson_progress_insert_own"
  on public.lesson_progress for insert to authenticated
  with check ((select private.is_active_user()) and user_id = (select auth.uid()));

create policy "lesson_progress_update_own"
  on public.lesson_progress for update to authenticated
  using ((select private.is_active_user()) and user_id = (select auth.uid()))
  with check ((select private.is_active_user()) and user_id = (select auth.uid()));

grant select on public.lesson_progress to authenticated;
grant insert (lesson_id, completed) on public.lesson_progress to authenticated;
grant update (completed, updated_at) on public.lesson_progress to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Quizzes, questions, and attempts
-- ---------------------------------------------------------------------------

create table public.quizzes (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (btrim(title) <> ''),
  description text not null default '',
  course_id   uuid references public.courses(id) on delete set null,
  module_id   uuid references public.course_modules(id) on delete set null,
  source_key  text,
  difficulty  text not null default 'Medium' check (difficulty in ('Easy', 'Medium', 'Hard')),
  created_by  text not null default auth.uid() references public.profiles(user_id) on delete cascade,
  published   boolean not null default true,
  created_at  timestamptz not null default now()
);

create index quizzes_course_idx on public.quizzes (course_id);
create index quizzes_created_by_idx on public.quizzes (created_by);

alter table public.quizzes enable row level security;

create policy "quizzes_select_active"
  on public.quizzes for select to authenticated
  using (
    (select private.is_active_user())
    and (published or created_by = (select auth.uid()) or (select private.is_active_teacher_or_admin()))
  );

create policy "quizzes_insert_active"
  on public.quizzes for insert to authenticated
  with check ((select private.is_active_user()) and created_by = (select auth.uid()));

create policy "quizzes_update_owner_or_admin"
  on public.quizzes for update to authenticated
  using ((select private.is_active_admin()) or ((select private.is_active_user()) and created_by = (select auth.uid())))
  with check ((select private.is_active_admin()) or ((select private.is_active_user()) and created_by = (select auth.uid())));

create policy "quizzes_delete_owner_or_admin"
  on public.quizzes for delete to authenticated
  using ((select private.is_active_admin()) or ((select private.is_active_user()) and created_by = (select auth.uid())));

grant select, insert, update, delete on public.quizzes to authenticated;

create table public.quiz_questions (
  id            uuid primary key default gen_random_uuid(),
  quiz_id       uuid not null references public.quizzes(id) on delete cascade,
  prompt        text not null check (btrim(prompt) <> ''),
  options       jsonb not null,
  correct_index integer not null check (correct_index between 0 and 3),
  explanation   text not null default '',
  topic         text not null default 'General',
  position      integer not null default 1 check (position >= 1)
);

create index quiz_questions_quiz_idx on public.quiz_questions (quiz_id, position);

alter table public.quiz_questions enable row level security;

create policy "quiz_questions_select_active"
  on public.quiz_questions for select to authenticated
  using ((select private.is_active_user()));

create policy "quiz_questions_insert_active"
  on public.quiz_questions for insert to authenticated
  with check ((select private.is_active_user()));

create policy "quiz_questions_update_staff"
  on public.quiz_questions for update to authenticated
  using ((select private.is_active_teacher_or_admin()))
  with check ((select private.is_active_teacher_or_admin()));

create policy "quiz_questions_delete_staff"
  on public.quiz_questions for delete to authenticated
  using ((select private.is_active_teacher_or_admin()));

grant select, insert, update, delete on public.quiz_questions to authenticated;

create table public.quiz_attempts (
  id            uuid primary key default gen_random_uuid(),
  quiz_id       uuid not null references public.quizzes(id) on delete cascade,
  student_id    text not null default auth.uid() references public.profiles(user_id) on delete cascade,
  quiz_title    text not null,
  score_percent numeric(5, 2) not null check (score_percent between 0 and 100),
  correct_count integer not null check (correct_count >= 0),
  total         integer not null check (total >= 1),
  answers       jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now()
);

create index quiz_attempts_student_idx on public.quiz_attempts (student_id, created_at desc);
create index quiz_attempts_quiz_idx on public.quiz_attempts (quiz_id);

alter table public.quiz_attempts enable row level security;

create policy "quiz_attempts_select_own_or_staff"
  on public.quiz_attempts for select to authenticated
  using (
    ((select private.is_active_user()) and student_id = (select auth.uid()))
    or (select private.is_active_teacher_or_admin())
  );

create policy "quiz_attempts_insert_own"
  on public.quiz_attempts for insert to authenticated
  with check ((select private.is_active_user()) and student_id = (select auth.uid()));

grant select, insert on public.quiz_attempts to authenticated;
