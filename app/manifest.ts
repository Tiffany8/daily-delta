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
      { src: "/icon.svg?v=3", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png?v=3", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png?v=3", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png?v=3", sizes: "1024x1024", type: "image/png", purpose: "maskable" },
    ],
  };
}
