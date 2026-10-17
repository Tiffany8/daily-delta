import { isSignedIn } from "@/lib/auth";
import { HomeScreenStep, MarkWelcomed, NudgeButton } from "@/components/Pwa";

export const dynamic = "force-dynamic";

// First run (PRD §9.2, design/first-run.html): install, then one nudge.
// Reached automatically on the first launch from the home screen, and from
// the footer any time after.
export default async function WelcomePage() {
  const signedIn = await isSignedIn();
  return (
    <div className="frame fr">
      <MarkWelcomed />
      <a className="back-link" href="/">
        ‹&nbsp; Today
      </a>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="fr-icon" src="/icon-192.png" alt="" width={52} height={52} />
      <h1 className="page-title">Diff</h1>
      <p className="fr-lede">
        Three things that moved, most weekday mornings. Sixty seconds. Two steps and you&rsquo;ll never have to
        come looking for it.
      </p>
      <div className="fr-steps">
        <HomeScreenStep />
        <div className="fr-step nudge">
          <div className="fr-row">
            <div className="fr-mark">
              <svg viewBox="0 0 18 18" width="11" height="11" aria-hidden="true">
                <path d="M9 2.4c-2.4 0-4 1.8-4 4.1 0 3.4-1.2 4.3-1.6 4.7-.3.3-.1.8.3.8h10.6c.4 0 .6-.5.3-.8-.4-.4-1.6-1.3-1.6-4.7 0-2.3-1.6-4.1-4-4.1Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                <path d="M7.4 14.4a1.7 1.7 0 0 0 3.2 0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </div>
            <div className="fr-text">
              <h2>One nudge at 6:30</h2>
              <p>The top headline, once, when the edition lands. Tap it and you&rsquo;re reading.</p>
            </div>
          </div>
          <NudgeButton signedIn={signedIn} />
        </div>
      </div>
      {/* the no-badge rule (PRD §9.3), said plainly — the mockup's wording read as cryptic */}
      <p className="fr-promise">
        No red number on the icon, ever. Skip a few days and nothing piles up — you&rsquo;ll just see today&rsquo;s.
      </p>
      <a className="fr-skip" href="/">
        Read today&rsquo;s edition
      </a>
    </div>
  );
}
