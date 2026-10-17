// The DotTif Labs footer every DotTif site carries (card-game, stashed, improv:
// accent dot + "Built by DotTif Labs", © year in mono, a hairline above).
// Diff's accent dot is the clay.
export function LabsFooter() {
  return (
    <footer className="labs-footer">
      <div className="labs-footer-inner">
        <span className="labs-badge">
          <span className="labs-dot" aria-hidden="true" />
          Built by DotTif Labs
        </span>
        <span className="labs-year">© {new Date().getFullYear()}</span>
      </div>
    </footer>
  );
}
