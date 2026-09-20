// carry — code, not a model (PRD §8). At each daily run, any Tier 1 (or 1.5)
// item still at seen-or-below is re-included with carry_count + 1; after 3
// carries it ages out silently. Tier 2 items never carry — if it mattered,
// convergence brings it back. Cap 4, freshest first.

import { pool } from "../lib/db";
import type { Item } from "../lib/digest";

export async function computeCarry(excludeIds: string[]): Promise<Item[]> {
  const { rows } = await pool.query(
    `
    select s.item_id, s.carry_count, s.mastery, it.item
    from item_state s
    join digests d on d.id = s.first_seen
    cross join lateral (
      select i as item from jsonb_array_elements(d.data->'items') i
      where i->>'id' = s.item_id limit 1
    ) it
    where s.mastery in ('unseen','seen')
      and not s.removed
      and s.carry_count < 3
      and (it.item->>'tier')::numeric < 2
      and s.item_id <> all($1::text[])
    order by d.date desc, s.item_id
    limit 4
    `,
    [excludeIds]
  );
  return rows.map((r: any) => ({
    ...(r.item as Item),
    carry_count: r.carry_count + 1,
    mastery: r.mastery,
  }));
}

/** item ids whose item_state.carry_count must be bumped at persist */
export function carriedIds(items: Item[]): string[] {
  return items.map((i) => i.id);
}
