"use client";

// Sun/moon toggle: moon shows in light (click for dark), sun in dark. Which
// icon is visible is pure CSS keyed off data-theme / prefers-color-scheme, so
// there's no client state and no wrong-icon flash. Clicking pins the other
// side in localStorage; picking what the OS already prefers clears the
// override instead, so the page follows the OS again. localStorage is
// separate between the installed PWA and the Safari tab (PRD §9.2) —
// acceptable for a display preference. A pre-paint script in layout.tsx
// applies the stored value before first render.
function toggle() {
  const root = document.documentElement;
  const systemDark = matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = root.dataset.theme ? root.dataset.theme === "dark" : systemDark;
  const next = isDark ? "light" : "dark";
  try {
    if ((next === "dark") === systemDark) localStorage.removeItem("theme");
    else localStorage.setItem("theme", next);
  } catch {}
  if ((next === "dark") === systemDark) delete root.dataset.theme;
  else root.dataset.theme = next;
}

export function ThemeToggle() {
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggle}
      aria-label="Switch between light and dark"
    >
      <svg
        className="moon"
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
      <svg
        className="sun"
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
      </svg>
    </button>
  );
}
