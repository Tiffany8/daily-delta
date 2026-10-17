import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted, not next/font/google: the Google loader fetches CSS at build
// time, and on 2026-10-16 a Google Fonts hiccup failed a production deploy
// of code that had built fine minutes earlier. A build that can fail for
// reasons outside the repo is a reliability hole. Latin variable files from
// Fontsource (OFL, licences alongside in app/fonts/).
const display = localFont({
  src: "./fonts/playfair-display-latin-wght-normal.woff2",
  weight: "400 900",
  variable: "--font-display",
});
const editorial = localFont({
  src: [
    { path: "./fonts/source-serif-4-latin-wght-normal.woff2", style: "normal" },
    { path: "./fonts/source-serif-4-latin-wght-italic.woff2", style: "italic" },
  ],
  weight: "200 900",
  variable: "--font-editorial",
});
const body = localFont({
  src: "./fonts/dm-sans-latin-wght-normal.woff2",
  weight: "100 1000",
  variable: "--font-body",
});
const mono = localFont({
  src: "./fonts/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Delta",
  description: "Three things that moved, most weekday mornings.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${editorial.variable} ${body.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* apply a stored theme override before first paint (see ThemeToggle) */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
