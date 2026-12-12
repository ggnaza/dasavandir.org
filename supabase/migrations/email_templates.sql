-- Editable invitation emails (ADR-0015). One global template per kind plus an optional
-- per-course override. Only the service role reads/writes (RLS on, no policies): every
-- access goes through /api/email-templates, which does the authorization.
-- Additive + idempotent.

create table if not exists email_templates (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  course_id uuid references courses(id) on delete cascade,
  scope text generated always as (coalesce(course_id::text, 'global')) stored,
  subject text not null,
  design jsonb not null,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table email_templates drop constraint if exists email_templates_kind_check;
alter table email_templates add constraint email_templates_kind_check
  check (kind in ('course_invite', 'course_enrolled', 'attestation_invite'));

alter table email_templates drop constraint if exists email_templates_attestation_global;
alter table email_templates add constraint email_templates_attestation_global
  check (kind <> 'attestation_invite' or course_id is null);

alter table email_templates drop constraint if exists email_templates_kind_scope_key;
alter table email_templates add constraint email_templates_kind_scope_key unique (kind, scope);

create index if not exists email_templates_course_id_idx on email_templates (course_id);

alter table email_templates enable row level security;
