import type { MetadataRoute } from "next";

// PWA manifest (PRD §9.2; values from design/README.md). Icon URLs carry
// ?v=N: bump it whenever the icon art changes, or caches (the service
// worker's v1 did, iOS's own may) keep serving the old art.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Diff",
    short_name: "Diff",
    description: "Three things that moved, most weekday mornings.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f8f7f4",
    theme_color: "#1a1a2e",
    icons: [
      // PNG only. An SVG "any" entry was listed first, and /icon.svg is not
      // public/icon.svg at all: Next's app/icon.svg convention (the favicon)
      // owns that path. iOS picked it, couldn't use it, and fell back to a
      // letter tile — the "plain D" on her home screen.
      { src: "/apple-touch-icon.png?v=4", sizes: "180x180", type: "image/png" },
      { src: "/icon-192.png?v=4", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png?v=4", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png?v=4", sizes: "1024x1024", type: "image/png", purpose: "maskable" },
    ],
  };
}
