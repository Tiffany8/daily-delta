-- Skills map (BUILD step 7, PRD §4.6 / §8): a pipeline input first, a view second.
-- A concept is what a quiz-worthy item teaches ("prompt caching", "context
-- inertia"); several items over months can teach the same one. Its state is
-- derived from item_state (seen / acted / verified) plus a spaced-review
-- schedule kept here. No score, no streak — interval_days is a schedule, not
-- a number she sees as achievement.

create table concepts (
  id               text primary key,          -- kebab slug, stable
  name             text not null,             -- "prompt caching"
  topic            text,                      -- prompting|models|agents|tooling|research|industry
  created_at       timestamptz not null default now(),
  last_verified_at timestamptz,               -- last correct quiz answer / task done
  last_failed_at   timestamptz,               -- last wrong answer: earns a primer, re-quiz soon
  interval_days    int,                       -- spaced review: 7 → 14 → 30 → 60; null until first verified
  next_review_on   date                       -- when the weekly quiz should check it again
);

create table item_concepts (
  item_id    text not null references item_state(item_id) on delete cascade,
  concept_id text not null references concepts(id) on delete cascade,
  primary key (item_id, concept_id)
);
create index on item_concepts (concept_id);

alter table concepts      enable row level security;
alter table item_concepts enable row level security;
