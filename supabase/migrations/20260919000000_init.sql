-- Daily Delta v2 — initial schema (PRD §5).
-- Access model (PRD §13.2): RLS is enabled on every table with NO policies.
-- Nothing is readable or writable through PostgREST/anon; all access goes
-- through server code (Next.js server components, Inngest functions) holding
-- the service role key / direct connection, which bypasses RLS. See README.

-- Run log. Every execution, successful or not.
-- (Created before digests: digests.run_id references it.)
create table runs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  status      text not null default 'running'
                check (status in ('running','ok','failed','quiet')),
  cost_usd    numeric(10,4),
  models      jsonb,                          -- {extract: '...', select: '...'} actually used
  sources_ok  text[],
  sources_bad text[],                         -- with the status code, e.g. 'openai-news:403'
  error       text,
  notes       text
);

-- One row per edition. The digest JSON is the contract; keep it whole.
create table digests (
  id           text primary key,              -- '2026-09-18-daily'
  kind         text not null check (kind in ('daily','weekly')),
  date         date not null,
  data         jsonb not null,                -- the full digest object, PRD §6
  published_at timestamptz not null default now(),
  run_id       uuid references runs(id),
  audio_url    text                           -- PRD §11: out of scope, but not boxed out
);
create index on digests (date desc);

-- Per-item reading state. This is what v1 could not do: the tap reaches the pipeline.
create table item_state (
  item_id      text primary key,
  mastery      text not null default 'unseen'
                 check (mastery in ('unseen','seen','acted','verified')),
  thumbed      boolean not null default false, -- §8.0a; there is no downvote
  thumb_reason text check (thumb_reason in ('useful','interesting','well_made')),
  thumbed_at   timestamptz,
  first_seen   text references digests(id),
  carry_count  int not null default 0,
  kept         boolean not null default false, -- on the Kept shelf; exempt from expiry (§8.1)
  kept_note    text,                           -- optional one line: why it was worth keeping
  kept_at      timestamptz,
  removed      boolean not null default false, -- hidden from the archive by hand
  expires_on   date,                           -- set on first render to date + 60; null once kept
  updated_at   timestamptz not null default now()
);
create index on item_state (kept) where kept;
create index on item_state (expires_on);

-- Editable config, so changing the rules doesn't need a deploy.
create table pipeline_docs (
  key        text primary key,                -- 'prompt' | 'sources' | 'profile' | 'prd'
  markdown   text not null,
  updated_at timestamptz not null default now()
);

-- Web push subscription(s). Usually one row.
create table push_subscriptions (
  endpoint   text primary key,
  keys       jsonb not null,                  -- {p256dh, auth}
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);

-- RLS: enabled everywhere, no policies = deny all through the API surface.
alter table runs               enable row level security;
alter table digests            enable row level security;
alter table item_state         enable row level security;
alter table pipeline_docs      enable row level security;
alter table push_subscriptions enable row level security;
