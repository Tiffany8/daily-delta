// Seed pipeline_docs from prompts/ (PRD §5): the files stay the source of
// truth in git; the table is what the pipeline reads, so the rules are
// editable without a deploy. Re-running overwrites the table from the repo —
// run it on deploy, not on a schedule, or hand edits would be lost.

import "./env";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const DOCS: Record<string, string> = {
  prompt: join(root, "prompts", "PIPELINE_PROMPT.md"),
  sources: join(root, "prompts", "SOURCES.md"),
  profile: join(root, "prompts", "PROFILE.md"),
  prd: join(root, "PRD.md"),
};

async function main() {
  const { pool } = await import("../src/lib/db");
  for (const [key, path] of Object.entries(DOCS)) {
    const markdown = readFileSync(path, "utf8");
    await pool.query(
      `insert into pipeline_docs (key, markdown) values ($1, $2)
       on conflict (key) do update set markdown = excluded.markdown, updated_at = now()`,
      [key, markdown]
    );
    console.log(`seeded pipeline_docs.${key} (${markdown.length} chars)`);
  }
  await pool.end();
}

main();
