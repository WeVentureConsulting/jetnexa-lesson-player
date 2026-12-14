import { useState } from 'react';
import defaultWhiteLogoUrl from './assets/jetnexa-logo-white.png';
import defaultBlackLogoUrl from './assets/jetnexa-logo-black.png';
import GoldPagedLesson, { type GoldPagedSlide, type PopoutAudioMap } from './GoldPagedLesson';
import CompletionSlide from './CompletionSlide';
import type { AssetMap, SourceBlock } from './BlockRenderers';

export interface GoldModulePlayerProps {
  title: string;
  kicker: string;
  slides: GoldPagedSlide[];
  assetUrls?: AssetMap;
  audioDurations?: Record<string, number>;
  popoutAudioMap?: PopoutAudioMap;
  getSlideAudioUrl?: (slide: GoldPagedSlide, audioBlock: SourceBlock, defaultUrl?: string) => string | undefined;
  coverLogoUrl?: string;
  headerLogoUrl?: string;
  startLabel?: string;
  restartLabel?: string;
}

export default function GoldModulePlayer({
  title,
  kicker,
  slides,
  assetUrls,
  audioDurations,
  popoutAudioMap,
  getSlideAudioUrl,
  coverLogoUrl = defaultWhiteLogoUrl,
  headerLogoUrl = defaultBlackLogoUrl,
  startLabel = 'Start',
  restartLabel = 'Restart',
}: GoldModulePlayerProps) {
  const [phase, setPhase] = useState<'cover' | 'slides' | 'complete'>('cover');
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());

  const markVisited = (id: string) => {
    setCompleted((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleRestart = () => {
    setCompleted(new Set());
    setPhase('cover');
  };

  return (
    <main className="l2-root" data-testid="gold-module-player">
      <div className="l2-preview-label" data-testid="module-title-pill">{title}</div>
      <div className="l2-shell">
        {phase === 'cover' ? (
          <section className="pt-slide-cover" data-testid="cover-slide">
            <img className="pt-cover-logo" src={coverLogoUrl} alt="jetNEXA" />
            <div className="pt-cover-content">
              <p className="pt-cover-kicker">{kicker}</p>
              <h1 className="pt-cover-title">{title}</h1>
              <button type="button" className="pt-button" onClick={() => setPhase('slides')} data-testid="player-start">
                {startLabel}
              </button>
            </div>
          </section>
        ) : phase === 'complete' ? (
          <CompletionSlide
            kicker={kicker}
            title={title}
            logoUrl={coverLogoUrl}
            restartLabel={restartLabel}
            onRestart={handleRestart}
          />
        ) : (
          <GoldPagedLesson
            slides={slides}
            completed={completed}
            markVisited={markVisited}
            assetUrls={assetUrls}
            audioDurations={audioDurations}
            popoutAudioMap={popoutAudioMap}
            getSlideAudioUrl={getSlideAudioUrl}
            headerLogoUrl={headerLogoUrl}
            onExit={() => setPhase('cover')}
            onFinish={() => setPhase('complete')}
          />
        )}
      </div>
    </main>
  );
}
