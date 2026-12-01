-- Work updates (BUILD "Ideas": MCP server). Short dated notes about what she's
-- working on, logged from a Claude session through the MCP server. The select
-- stage reads the unexpired ones beside PROFILE.md: they steer selection and
-- may be referred to conditionally ("you mentioned…"), but are never asserted
-- as fact — PROFILE.md stays the only source of facts about her work. They
-- fade after three weeks; one worth keeping gets promoted into PROFILE.md.

create table work_updates (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  text       text not null check (char_length(text) between 3 and 280),
  context    text check (char_length(context) <= 40),   -- e.g. "Super.com, platform"
  expires_on date not null default (current_date + 21)
);
create index on work_updates (expires_on);

alter table work_updates enable row level security;
