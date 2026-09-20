# Design reference — Delta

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

A drawn **D** with the accent dot in the bowl, on Prise's exact construction —
1024 box, 224 radius, 40px strokes, 96px dot. Deliberately not a `.T`-style
monogram: a `.D` next to `.T` reads as a parent variant, not a sibling product.

| File | Use |
|---|---|
| `icon.svg` | app icon, 1024 |
| `icon-maskable.svg` | Android/PWA maskable, art inside the centre 80% |
| `favicon.svg` | the plain dot, matching `favicon-dot.svg` in the brand folder |
| `icon-dd.svg` | alternate two-D mark, unused unless the name goes back to two words |

iOS ignores SVG for home-screen icons — at build step 6, export `icon.svg` to
PNG at 180×180 for `apple-touch-icon` and 1024×1024 for maskable.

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
