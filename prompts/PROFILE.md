# Tiffany — context the pipeline may rely on

The pipeline may only assert things about your work that appear in this file. Anything else must be phrased conditionally ("if you force tool use via tool_choice…") or left out. Edit freely; the pipeline reads it every run.

## Confirmed (from you)

- Senior Software Engineer at Super.com; informal lead on your MAT.
- Own Policy Assistant (formerly Watson): a protocol-orchestration / agent-copilot platform on the Claude API. Backend concept is being renamed from "workflows" to "protocols".
- Stack: Python backend, React/MUI frontend. Claude Code and Cowork daily.
- DotTif Labs: indie products (Prise, ProxyFlow, CareIntel Lite, Sis) and blog.tiffanyphd.dev.
- Ph.D. in cancer biology; came to software from healthcare/biotech.

## Unknown — fill in or grant repo access (each one changes what the digest can say)

- Which Claude model(s) Policy Assistant calls, and whether it's pinned or on latest.
- Whether it uses `tool_choice: any/tool`, assistant prefill, temperature, or edits earlier turns — the Fable 5.1 breaking changes only matter if yes.
- Whether you use prompt caching, structured outputs, the Files API, or Managed Agents.
- How agents in Policy Assistant get network/tool access (sandbox story).
- Your CLAUDE.md / skills setup for Claude Code — what's loaded, what's custom.
- What you're actively building this month.

## Interests beyond work (drives "interesting", not just "actionable")

- How frontier labs actually use agents day to day; what "agent-heavy engineering" looks like in practice.
- Evals as a discipline (Hamel's lane).
- Agent safety and sandboxing as engineering problems, not policy.
- Model economics: effort levels, caching, cost per task.
- (add yours)

## Repo access — the better fix

Two routes once you're ready: link this session to your computer and connect the Policy Assistant repo folder (the pipeline greps it at run time — read-only), or add a `CONTEXT.md` you regenerate from the repo weekly. Either makes the "Unknown" section disappear.
