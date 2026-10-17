-- Draft → preview → commit for pipeline_docs (/admin). The live docs stay
-- identical to git; an edit is a draft until committed, and a preview run
-- uses drafts while publishing nothing.

create table doc_drafts (
  key        text primary key references pipeline_docs(key) on delete cascade,
  markdown   text not null,
  base_md5   text not null,          -- md5 of the live doc when the draft began: commit refuses if the repo moved since
  updated_at timestamptz not null default now()
);

-- A preview run's result. Deliberately not in runs/digests: a preview must not
-- touch reliability stats, source-health streaks, editions, carry, or push.
create table previews (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('daily','weekly')),
  date        date not null,
  status      text not null default 'running' check (status in ('running','ok','failed')),
  drafts      jsonb not null,        -- {key: markdown} used for this run
  digest      jsonb,
  cost_usd    numeric(10,4),
  notes       text,
  error       text,
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);

alter table doc_drafts enable row level security;
alter table previews   enable row level security;
