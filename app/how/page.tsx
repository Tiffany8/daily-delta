import { HowItWorks } from "@/components/HowItWorks";
import { ThemeToggle } from "@/components/ThemeToggle";

// How Diff works — public on purpose (her call, 2026-10-16): it explains the
// system, it doesn't operate it, and it should open on any screen without a
// sign-in. Nothing here exposes prompts, runs, or her data; those stay in /admin.
export const metadata = { title: "How Diff works" };

export default function HowPage() {
  return (
    <div className="frame wide">
      <a className="back-link" href="/">
        ‹&nbsp; Today
      </a>
      <h1 className="page-title">How Diff works</h1>
      <HowItWorks />
      <footer className="archive-foot">
        <p className="expiry-note">Ordinary code, models at fixed points, and every tap read back.</p>
        <ThemeToggle />
      </footer>
    </div>
  );
}
