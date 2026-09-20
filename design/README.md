# Design reference — Daily Delta v2

Static mockups. Open in a browser; no server, no build.

The layout-and-colour fix (fluid column, contrast-checked tokens, solid tag
fills) has been applied to the reader and folded into PRD §9.5, which is the
record. The fix doc itself is deleted; everything it specified lives in §9.5.

## These are phone frames, not layouts

Every root element carries `width: 390px; height: <n>px` because the design tool
required a fixed frame. **Both are artefacts.** Copying that width produces a
390px ribbon on a desktop screen. The real container is fluid with a
`max-width` — see the fix doc.

| File | Screen |
|---|---|
| `today-light.html` | The daily, light — the primary screen |
| `today-dark.html` | The daily, dark |
| `weekly.html` | Sunday: concept diagram, quiz, task |
| `first-run.html` | Add-to-home-screen + notification opt-in |
| `quiet-day.html` | `items: []` — a valid, deliberate output |
| `archive.html` | Item-level archive, one row mid-swipe |
| `kept.html` | The Kept shelf |
| `tokens.html` | Palette, type, tags, layout rules |

Colours here are the corrected, contrast-checked set. PRD §9.5 stays
authoritative; where it and these disagree, the PRD wins.

## Three rules these encode

1. **Terracotta marks only what you can act on.** As a border or dot it's
   `#c17c74`; as text `#96483E`; as a filled button `#A8574C`. Same role, three
   values, because contrast requirements differ by use.
2. **Rules, not boxes.** Hairlines on a continuous ground. Card each item and
   three items start reading as a feed.
3. **One job per typeface.** Newsreader for dates and headlines, DM Sans for body
   and controls, JetBrains Mono for machine facts. Never body copy in mono.
