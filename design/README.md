# Design reference — Diff (née Delta)

Static mockups. Open in a browser; no server, no build.

## These are phone frames, not layouts

Every root element carries `width: 390px; height: <n>px` because the design tool
required a fixed frame. **Both are artefacts.** Copying that width produces a
390px ribbon on a desktop screen. The container is fluid with a `max-width` —
34rem on mobile, 40rem above 900px, and no fixed height anywhere.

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

Scientific Clarity ground, accent `#80513d`. PRD §9.5 is authoritative; where it
and these disagree, the PRD wins.

## Three rules these encode

1. **The accent marks only what you can act on** — action rows, links, Done, the
   task. It is the only warm colour on a cool page, which is what makes that
   legible. Tags use their own hues and never borrow it.
2. **Rules, not boxes.** Hairlines on a continuous ground. Card each item and
   three items start reading as a feed.
3. **One job per typeface.** Playfair Display for the date and headlines, Source
   Serif 4 for editorial italics, DM Sans for body and controls, JetBrains Mono
   for machine facts. Never body copy in mono.

## Identity (`icons/`)

A drawn **D** beside a **git diff gutter** — one line removed (`−`, muted), two
added (`+`, accent) — on Prise's construction: 1024 box, 224 radius, 40px
strokes. Chosen 2026-10-16 over the original accent-dot D (kept as
`icon-dot.svg`): Delta is about change, and a diff is how engineers see change.
The gutter is drawn bold — 52px strokes, `−` in `#b4b4c6`, `+` in `#e3a283` (a
light tint of the accent) — because the first version (40px, `#8a8a9c`/`#c08a72`)
vanished on her phone: at home-screen size, under iOS dark/tinted icon dimming,
only the white D survived. Check any redraw at 60px *and* dimmed.

| File | Use |
|---|---|
| `icon.svg` | app icon, 1024 — D + diff gutter |
| `icon-dot.svg` | the original accent-dot D, superseded |
| `icon-maskable.svg` | Android/PWA maskable, art inside the centre 80% |
| `favicon.svg` | the plain dot, matching `favicon-dot.svg` in the brand folder |
| `icon-dd.svg` | alternate two-D mark, unused unless the name goes back to two words |

iOS ignores SVG for home-screen icons — step 6 exports PNGs into `public/`:
`apple-touch-icon.png` (180, from the full-bleed maskable art, since iOS rounds
the corners itself), `icon-192.png`, `icon-512.png`, `icon-maskable.png` (1024).
The manifest lists PNGs only: `/icon.svg` belongs to Next's `app/icon.svg`
favicon convention, and an SVG manifest icon made iOS fall back to a letter tile.

Manifest for step 6:

```json
{
  "name": "Delta",
  "short_name": "Delta",
  "start_url": "/",
  "scope": "/",
  "display": "standalone",
  "background_color": "#f8f7f4",
  "theme_color": "#1a1a2e",
  "icons": [
    { "src": "/icon.svg", "sizes": "any", "type": "image/svg+xml" },
    { "src": "/icon-maskable.png", "sizes": "1024x1024", "type": "image/png", "purpose": "maskable" }
  ]
}
```
