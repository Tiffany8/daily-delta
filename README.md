# Design reference — Daily Delta v2

Static mockups. Open any of them in a browser; they need no server and no build.
They are **reference, not code to copy** — the markup is inline-styled for the
design tool that produced them. The values are what matter.

| File | Screen |
|---|---|
| `today-light.html` | The daily, light mode — the primary screen |
| `today-dark.html` | The daily, dark mode |
| `weekly.html` | Sunday: concept diagram, quiz, task |
| `first-run.html` | Add-to-home-screen + notification opt-in |
| `quiet-day.html` | `items: []` — a valid and deliberate output |
| `archive.html` | Item-level archive, one row shown mid-swipe |
| `kept.html` | The Kept shelf |
| `tokens.html` | Palette, type, tags, and the three layout rules |

The authoritative token list is **PRD §9.5**, in copy-pasteable CSS variables.
Where these files and the PRD disagree, the PRD wins.

Three rules these encode that are easy to lose in a rewrite:

1. Terracotta (`#c17c74`) marks **only things you can act on** — the action row,
   links, Done, the task. Everything else is ink on paper.
2. Items are separated by **hairlines, not cards**. Card each item and three
   items start reading as a feed.
3. Each typeface has one job: Newsreader for dates and headlines, DM Sans for
   body and controls, JetBrains Mono for every machine fact. Body copy never
   goes in mono.
