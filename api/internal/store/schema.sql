create schema lms;

-- One workspace is one committee, one term, or one visitor trying the sample.
create table lms.workspaces (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('template', 'sample', 'live')),
  name text not null,
  join_code text not null unique,
  feed_code text not null unique,
  settings jsonb not null default '{}',
  opened_from text,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
create index on lms.workspaces (expires_at);
create index on lms.workspaces (opened_from, created_at);

create table lms.functions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  code text not null,
  name text not null,
  position int not null default 0,
  removed_at timestamptz,
  unique (workspace_id, id)
);

-- The steps of an exchange. A skill can point at the step it moves.
create table lms.stages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  code text not null,
  name text not null,
  about text not null default '',
  position int not null default 0,
  removed_at timestamptz,
  unique (workspace_id, id)
);

-- A skill without a function belongs to everyone.
create table lms.skills (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  name text not null,
  about text not null default '',
  function_id uuid,
  stage_id uuid,
  position int not null default 0,
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, function_id) references lms.functions (workspace_id, id) on delete set null (function_id),
  foreign key (workspace_id, stage_id) references lms.stages (workspace_id, id) on delete set null (stage_id)
);

create table lms.people (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  name text not null,
  function_id uuid,
  role text not null default 'member' check (role in ('admin', 'lead', 'member')),
  sample boolean not null default false,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, function_id) references lms.functions (workspace_id, id) on delete set null (function_id)
);
create index on lms.people (workspace_id, created_at desc);

create table lms.sessions (
  hash text primary key,
  workspace_id uuid not null references lms.workspaces on delete cascade,
  person_id uuid not null references lms.people on delete cascade,
  kind text not null default 'session' check (kind in ('session', 'link')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on lms.sessions (person_id);

create table lms.courses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  title text not null,
  summary text not null default '',
  cover text not null default 'clover',
  function_id uuid,
  owner text not null default '',
  review_on date,
  status text not null default 'draft' check (status in ('draft', 'published')),
  sample boolean not null default false,
  position int not null default 0,
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, function_id) references lms.functions (workspace_id, id) on delete set null (function_id)
);

create table lms.topics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  course_id uuid not null,
  title text not null,
  position int not null default 0,
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, course_id) references lms.courses (workspace_id, id) on delete cascade
);
create index on lms.topics (course_id);

create table lms.lessons (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  topic_id uuid not null,
  title text not null,
  summary text not null default '',
  kind text not null default 'video' check (kind in ('video', 'slides', 'reading')),
  media_url text not null default '',
  poster_url text not null default '',
  captions_url text not null default '',
  body text not null default '',
  seconds numeric not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published')),
  position int not null default 0,
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, topic_id) references lms.topics (workspace_id, id) on delete cascade
);
create index on lms.lessons (topic_id);

create table lms.questions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  lesson_id uuid not null,
  skill_id uuid,
  prompt text not null,
  options jsonb not null,
  answer text not null,
  explanation text not null default '',
  level text not null default 'Understand',
  stop_at numeric,
  position int not null default 0,
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, lesson_id) references lms.lessons (workspace_id, id) on delete cascade,
  foreign key (workspace_id, skill_id) references lms.skills (workspace_id, id) on delete set null (skill_id)
);
create index on lms.questions (lesson_id);
create index on lms.questions (skill_id);

create table lms.cards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  lesson_id uuid not null,
  skill_id uuid,
  question_id uuid,
  front text not null,
  back text not null,
  position int not null default 0,
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, lesson_id) references lms.lessons (workspace_id, id) on delete cascade,
  foreign key (workspace_id, skill_id) references lms.skills (workspace_id, id) on delete set null (skill_id),
  foreign key (workspace_id, question_id) references lms.questions (workspace_id, id) on delete set null (question_id)
);
create index on lms.cards (lesson_id);
create index on lms.cards (skill_id);

-- Something to do outside the app, with proof a team lead can check.
create table lms.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  lesson_id uuid not null,
  skill_id uuid,
  title text not null,
  prompt text not null default '',
  proof text not null default '',
  position int not null default 0,
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, lesson_id) references lms.lessons (workspace_id, id) on delete cascade,
  foreign key (workspace_id, skill_id) references lms.skills (workspace_id, id) on delete set null (skill_id)
);
create index on lms.tasks (lesson_id);

create table lms.progress (
  workspace_id uuid not null references lms.workspaces on delete cascade,
  person_id uuid not null,
  lesson_id uuid not null,
  seconds numeric not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (person_id, lesson_id),
  foreign key (workspace_id, person_id) references lms.people (workspace_id, id) on delete cascade,
  foreign key (workspace_id, lesson_id) references lms.lessons (workspace_id, id) on delete cascade
);
create index on lms.progress (workspace_id, started_at desc);

create table lms.answers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  person_id uuid not null,
  question_id uuid not null,
  choice text not null,
  correct boolean not null,
  sure boolean not null,
  attempt int not null,
  created_at timestamptz not null default now(),
  unique (person_id, question_id, attempt),
  foreign key (workspace_id, person_id) references lms.people (workspace_id, id) on delete cascade,
  foreign key (workspace_id, question_id) references lms.questions (workspace_id, id) on delete cascade
);
create index on lms.answers (workspace_id, created_at desc);
create index on lms.answers (question_id);

create table lms.reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  person_id uuid not null,
  card_id uuid not null,
  known boolean not null,
  gap_days int not null default 0,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, person_id) references lms.people (workspace_id, id) on delete cascade,
  foreign key (workspace_id, card_id) references lms.cards (workspace_id, id) on delete cascade
);
create index on lms.reviews (workspace_id, created_at desc);
create index on lms.reviews (card_id);

-- Where each card stands for each person. Box 2 and up means it was known again days later.
create table lms.recall (
  workspace_id uuid not null references lms.workspaces on delete cascade,
  person_id uuid not null,
  card_id uuid not null,
  box int not null default 0,
  due_on date not null,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (person_id, card_id),
  foreign key (workspace_id, person_id) references lms.people (workspace_id, id) on delete cascade,
  foreign key (workspace_id, card_id) references lms.cards (workspace_id, id) on delete cascade
);
create index on lms.recall (workspace_id);

create table lms.checks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  task_id uuid not null,
  person_id uuid not null,
  note text not null default '',
  link text not null default '',
  status text not null default 'sent' check (status in ('sent', 'confirmed', 'returned')),
  reply text not null default '',
  sent_at timestamptz not null default now(),
  checked_by uuid,
  checked_at timestamptz,
  unique (workspace_id, id),
  unique (person_id, task_id),
  foreign key (workspace_id, task_id) references lms.tasks (workspace_id, id) on delete cascade,
  foreign key (workspace_id, person_id) references lms.people (workspace_id, id) on delete cascade,
  foreign key (workspace_id, checked_by) references lms.people (workspace_id, id) on delete set null (checked_by)
);
create index on lms.checks (workspace_id, sent_at desc);

-- "This part is not clear." There is no person on this table on purpose.
create table lms.voices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  lesson_id uuid not null,
  function_id uuid,
  second numeric,
  kind text not null check (kind in ('unclear', 'outdated', 'idea')),
  body text not null default '',
  reply text not null default '',
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, lesson_id) references lms.lessons (workspace_id, id) on delete cascade,
  foreign key (workspace_id, function_id) references lms.functions (workspace_id, id) on delete set null (function_id)
);
create index on lms.voices (workspace_id, created_at desc);

create table lms.peaks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  function_id uuid,
  title text not null,
  starts_on date not null,
  ends_on date not null,
  skill_ids uuid[] not null default '{}',
  position int not null default 0,
  removed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, function_id) references lms.functions (workspace_id, id) on delete cascade
);

create table lms.decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  skill_id uuid not null,
  function_id uuid,
  cause text not null,
  problem text not null,
  action text not null,
  owner text not null default '',
  due_on date,
  leaf text not null check (leaf in ('understand', 'remember', 'apply', 'proven')),
  share_before numeric not null,
  share_after numeric,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, skill_id) references lms.skills (workspace_id, id) on delete cascade,
  foreign key (workspace_id, function_id) references lms.functions (workspace_id, id) on delete cascade
);
create index on lms.decisions (workspace_id, created_at desc);

-- Exchange numbers typed or pasted by the admin, so training can be read next to results.
create table lms.results (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  function_id uuid not null,
  stage_id uuid not null,
  month date not null,
  plan int not null default 0,
  actual int not null default 0,
  unique (workspace_id, function_id, stage_id, month),
  foreign key (workspace_id, function_id) references lms.functions (workspace_id, id) on delete cascade,
  foreign key (workspace_id, stage_id) references lms.stages (workspace_id, id) on delete cascade
);

create table lms.files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  name text not null,
  mime text not null,
  size int not null,
  body bytea not null,
  created_at timestamptz not null default now()
);
create index on lms.files (workspace_id);

create table lms.changes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references lms.workspaces on delete cascade,
  person_id uuid,
  entity text not null,
  entity_id uuid not null,
  action text not null check (action in ('create', 'update', 'remove')),
  label text not null default '',
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  foreign key (workspace_id, person_id) references lms.people (workspace_id, id) on delete set null (person_id)
);
create index on lms.changes (workspace_id, created_at desc);

create table lms.meta (key text primary key, value text not null);

-- Only this API talks to the database. Nothing here is open to Supabase's public roles.
do $$
declare name text;
begin
  for name in select tablename from pg_tables where schemaname = 'lms' loop
    execute format('alter table lms.%I enable row level security', name);
  end loop;
end $$;
