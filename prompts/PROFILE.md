# Tiffany — context the pipeline may rely on

The pipeline may only assert things about your work that appear in this file. Anything not here gets phrased conditionally or left out.

**This file works fine as-is. Nothing below the Contexts section is required.** The "Could be sharper" list is an optimization, not a prerequisite — leave it empty forever and the digest still works, it just says "if you force tool use via `tool_choice`…" where it could have said "you do, so…". Do not block a build step on filling it in, and do not nag about it.

## Contexts — rotate across these; don't default to one

Everything here is confirmed and may be asserted. Routing every personal hook to the first context is the failure mode this structure exists to prevent (Patch 2): a lot of AI news is really news about how engineering *work* changes, and that hook has nothing to do with any codebase.

- **Super.com, platform.** Senior Software Engineer; owns Policy Assistant (formerly Watson): a copilot for **human customer-support agents**, built on the Claude API — it orchestrates support protocols/policies for the rep working a case. "Agent" in its context means the support rep, not an AI agent; it is not an AI-agents platform, and AI-agent-infrastructure news is not automatically relevant to it. Backend concept renamed from "workflows" to "protocols". Stack: Python backend, React/MUI frontend. Claude Code and Cowork daily.
- **Super.com, team.** Informal lead of her MAT. How a team adopts a practice, reviews AI-written code, or changes its process is as relevant as the practice itself.
- **DotTif Labs.** Indie products — Prise, ProxyFlow, CareIntel Lite, Sis. Small, solo, shipped. Cost per request and time-to-ship matter more here than platform concerns.
- **Writing.** Lab Notebook (blog.tiffanyphd.dev, a Ghost site): reflective essays on engineering culture, invisible work, and how practice changes. Debates are raw material.
- **Background.** Ph.D. in cancer biology; came to software from healthcare/biotech. Evals, experimental design and measurement land differently for someone who ran a lab.

## How to write when something isn't here

This is the default and it is a perfectly good one:

- Name the general practice, not her instance of it: "if you pin a model version…", "teams running multi-turn agent sessions…"
- Use the conditional: "if Policy Assistant injects per-turn context into the system prompt, this is the constraint to test against."
- **Never guess.** A wrong assertion about her code costs far more trust than a vague one. v1 lost her confidence by confidently describing Policy Assistant internals it had invented.
- Mention the gap **at most once a month** in `footer_note`, and only if it actually cost something that week. Never per item, never per run.

## Could be sharper (entirely optional)

Each line, if known, lets the digest stop hedging on a class of items:

- Which Claude model(s) Policy Assistant calls, and whether it's pinned or on latest.
- Whether it uses `tool_choice: any/tool`, assistant prefill, temperature, or edits earlier turns.
- Whether it uses prompt caching, structured outputs, the Files API, or Managed Agents.
- Whether Policy Assistant makes any agentic/tool-using model calls, and if so how they get network/tool access.
- Her CLAUDE.md / skills setup for Claude Code.

## The zero-effort way to fill that in, if ever

Don't answer these by hand. In a Claude Code session **inside the Policy Assistant repo**, run something like:

> Read this codebase and write `CONTEXT.md`: which Claude models are called and whether pinned, whether we use tool_choice / prefill / temperature / prompt caching / structured outputs / Files API / Managed Agents, and how agents get network and tool access. Facts only, cite the file for each. If something isn't determinable from the code, say "not determinable" rather than guessing.

Then paste its output under "Confirmed" here. Five minutes of a session reading code beats twenty minutes of introspection, and it's accurate. **Optional. Do it when you feel like it or never.**

## Interests beyond work (drives "interesting", not just "actionable")

- How frontier labs actually use agents day to day; what agent-heavy engineering looks like in practice.
- Evals as a discipline.
- Agent safety and sandboxing as engineering problems, not policy.
- Model economics: effort levels, caching, cost per task.
