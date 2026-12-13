export interface CompletionSlideProps {
  title: string;
  onRestart: () => void;
  restartLabel?: string;
}

/**
 * Locked Gold Standard Final / Completion Slide:
 * - Centered inside the 16:9 player shell
 * - Clear completion badge, "{title} is Complete" heading, and Restart button
 */
export default function CompletionSlide({
  title,
  onRestart,
  restartLabel = 'Restart',
}: CompletionSlideProps) {
  return (
    <section
      className="l2-electrical-completion l2-gold-completion"
      aria-labelledby="gold-completion-title"
      data-testid="module-completion-slide"
    >
      <div className="l2-gold-completion-badge" aria-hidden="true">✓</div>
      <h2 id="gold-completion-title">{title} is Complete</h2>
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
