-- Tables that came after the first release, so a database that already exists gets them too.

-- A Google Sheet that follows this workspace. The key is shared with the script inside the sheet.
create table lms.sheets (
  workspace_id uuid primary key references lms.workspaces on delete cascade,
  person_id uuid not null references lms.people on delete cascade,
  site text not null,                 -- the address of the LMS, for the links in the sheet
  script_url text not null,
  sheet_url text not null default '',
  title text not null default '',
  key text not null unique,
  asked int not null default 1,       -- counts the changes that want to be in the sheet
  sent int not null default 0,        -- the last change that is in the sheet
  parts jsonb not null default '{}',  -- a hash of every part the sheet has
  busy_until timestamptz,             -- someone is sending until then
  error text not null default '',
  linked_at timestamptz,              -- empty until the script has answered for the first time
  sent_at timestamptz
);
alter table lms.sheets enable row level security;
