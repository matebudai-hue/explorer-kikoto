begin;
create table public.explorer_trainer_report_notes (
  cohort_id uuid not null references public.explorer_cohorts(id) on delete cascade,
  question_key text not null check (length(question_key) between 1 and 500),
  revision text not null check (length(revision) between 1 and 200),
  topic text not null default '' check (length(topic) <= 100),
  discussed_on date,
  note text not null default '' check (length(note) <= 2000),
  needs_review boolean not null default false,
  primary key (cohort_id, question_key, revision)
);
alter table public.explorer_trainer_report_notes enable row level security;
revoke all on public.explorer_trainer_report_notes from public, anon, authenticated;
grant select, insert, update on public.explorer_trainer_report_notes to authenticated;
create policy trainer_report_notes_admin on public.explorer_trainer_report_notes
  for all to authenticated
  using ((select public.explorer_is_admin()))
  with check ((select public.explorer_is_admin()));
commit;
