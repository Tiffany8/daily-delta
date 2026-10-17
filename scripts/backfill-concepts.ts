// One-time: give past quiz-worthy items a concept, so the skills map starts
// with five weeks of history instead of empty. One model call names concepts
// across all items at once — so related items share a name — then links them.
//   npm run backfill:concepts -- --dry-run    print the mapping, write nothing
//   npm run backfill:concepts                 write concepts + item_concepts

import "./env";
import { callModel, parseJson } from "../src/pipeline/model";

const dryRun = process.argv.includes("--dry-run");
const MODEL = process.env.GRADE_MODEL ?? "anthropic/claude-sonnet-5.5";

async function main() {
  const { pool } = await import("../src/lib/db");
  const { linkConcept } = await import("../src/lib/skills");
  const { rows } = await pool.query(`
    select s.item_id, it.item->>'headline' as headline, it.item->>'topic' as topic,
           it.item->'primer'->>'term' as primer_term, left(it.item->>'why_it_matters', 280) as why
    from item_state s
    join digests d on d.id = s.first_seen
    cross join lateral (
      select i as item from jsonb_array_elements(d.data->'items') i where i->>'id' = s.item_id limit 1
    ) it
    where (it.item->>'quiz_worthy')::boolean is true
      and not exists (select 1 from item_concepts ic where ic.item_id = s.item_id)
    order by d.date
  `);
  console.log(`${rows.length} quiz-worthy items without a concept`);
  if (!rows.length) return pool.end();

  const call = await callModel({
    model: MODEL,
    maxOutputTokens: 8000,
    timeoutMs: 240_000,
    system: `You name the concept each item teaches, for a learner's skills map of AI-engineering ideas.
A concept is 1–4 lowercase words naming an idea that could be quizzed — "prompt caching", "context inertia", "sandbox escape channels" — never a company, product launch, or news event.
Items that teach the same idea MUST share the exact same name. Prefer fewer, sharper concepts. Use the primer term when one is given and it names the idea.
Reply with ONE JSON array and nothing else: [{"item_id": "...", "concept": "..."}] — one entry per item.`,
    messages: [{ role: "user", content: JSON.stringify(rows, null, 1) }],
  });
  const mapping = parseJson<{ item_id: string; concept: string }[]>(call.text);
  const topicOf = new Map(rows.map((r: any) => [r.item_id, r.topic]));
  const known = new Set(rows.map((r: any) => r.item_id));

  const byConcept = new Map<string, string[]>();
  for (const m of mapping) {
    if (!known.has(m.item_id) || !m.concept) continue;
    byConcept.set(m.concept, [...(byConcept.get(m.concept) ?? []), m.item_id]);
  }
  for (const [c, ids] of [...byConcept].sort()) console.log(`  ${c}  ←  ${ids.join(", ")}`);
  console.log(`${byConcept.size} concepts from ${mapping.length} items · $${call.costUsd.toFixed(4)}`);

  if (!dryRun) {
    for (const m of mapping) {
      if (known.has(m.item_id) && m.concept) await linkConcept(pool, m.item_id, m.concept, topicOf.get(m.item_id) ?? null);
    }
    console.log("written");
  } else console.log("(dry run — nothing written)");
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
