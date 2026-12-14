import defaultWhiteLogoUrl from './assets/jetnexa-logo-white.png';
export interface CompletionSlideProps {
  title: string;
  onRestart: () => void;
  restartLabel?: string;
  kicker?: string;
  logoUrl?: string;
}

/**
 * Locked Gold Standard Final / Completion Slide:
 * - Formatted to match the cover slide (dark gradient + subtle grid + bottom scrim)
 * - No checkmark badge
 * - Bottom-left kicker + "{title} is Complete" heading, compact bottom-right Restart button
 */
export default function CompletionSlide({
  title,
  onRestart,
  restartLabel = 'Restart',
  kicker = 'Module Complete',
  logoUrl = defaultWhiteLogoUrl,
}: CompletionSlideProps) {
  return (
    <section
      className="l2-electrical-completion l2-gold-completion"
      aria-labelledby="gold-completion-title"
      data-testid="module-completion-slide"
    >
      <div className="l2-gold-completion-scrim">
        {logoUrl ? <img className="l2-gold-completion-logo" src={logoUrl} alt="" /> : null}
        {kicker ? <span className="l2-gold-completion-kicker">{kicker}</span> : null}
        <h2 id="gold-completion-title">{title} is Complete</h2>
      </div>
      <button
        type="button"
        className="l2-btn l2-gold-completion-restart"
        onClick={onRestart}
        data-testid="restart-module"
      >
        {restartLabel}
      </button>
    </section>
  );
}
