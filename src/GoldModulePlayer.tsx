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
  storageKey?: string;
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
  storageKey,
  startLabel = 'Start',
  restartLabel = 'Restart',
}: GoldModulePlayerProps) {
  const [phase, setPhase] = useState<'cover' | 'slides' | 'complete'>('cover');
  const [slideIndex, setSlideIndex] = useState<number>(() => {
    if (!storageKey || typeof window === 'undefined') return 0;
    try {
      const raw = JSON.parse(window.localStorage.getItem(storageKey) || 'null');
      return typeof raw?.slideIndex === 'number' ? raw.slideIndex : 0;
    } catch { return 0; }
  });
  const [completed, setCompleted] = useState<Set<string>>(() => {
    if (!storageKey || typeof window === 'undefined') return new Set();
    try {
      const raw = JSON.parse(window.localStorage.getItem(storageKey) || 'null');
      return new Set(Array.isArray(raw?.completed) ? raw.completed : []);
    } catch { return new Set(); }
  });
  const persist = (nextIdx: number, nextCompleted: Set<string>) => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ slideIndex: nextIdx, completed: [...nextCompleted] }));
    } catch {}
  };

  const markVisited = (id: string) => {
    setCompleted((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      persist(slideIndex, next);
      return next;
    });
  };

  const handleRestart = () => {
    const empty = new Set<string>();
    setCompleted(empty);
    setSlideIndex(0);
    persist(0, empty);
    setPhase('cover');
  };

  return (
    <main className="l2-preview" data-testid="gold-module-player">
      <div className="l2-preview-label" data-testid="module-title-pill">{title}</div>
      <div className={`l2-shell${phase === 'slides' ? ' l2-shell--lesson' : ''}`}>
        {phase === 'cover' ? (
          <div className="l2-cover-frame" data-testid="cover-slide">
            <section className="pt-slide-cover">
              <img className="pt-slide-cover-logo" src={coverLogoUrl} alt="jetNEXA" />
              <span className="pt-slide-cover-kicker">{kicker}</span>
              <h2>{title}</h2>
            </section>
            <button
              type="button"
              className="pt-button pt-screen-start"
              onClick={() => setPhase('slides')}
              data-testid="player-start"
            >
              {startLabel}
            </button>
          </div>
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
            initialSlideIndex={slideIndex}
            onSlideChange={(idx) => { setSlideIndex(idx); persist(idx, completed); }}
            onExit={() => setPhase('cover')}
            onFinish={() => setPhase('complete')}
          />
        )}
      </div>
    </main>
  );
}
