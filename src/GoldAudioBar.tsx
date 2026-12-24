import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface GoldAudioBarProps {
  source?: string;
  blockId: string;
  measure?: boolean;
  voUnlocked?: boolean;
  autoPlay?: boolean;
  autoStartDelayMs?: number;
  pausedByPopout?: boolean;
  ariaLabel?: string;
  ariaBusy?: boolean;
  testId?: string;
  audioRefCallback?: (el: HTMLAudioElement | null) => void;
  onAudioPlay?: () => void;
  onVoComplete?: (blockId: string) => void;
  onError?: () => void;
}

const SPEED_STEPS = [1, 1.25, 1.5, 2] as const;

/**
 * Locked Gold Standard Weather Hazards Audio Bar (v2.1.0):
 * - Full-width, 40px tall, controls-only native <audio controls> + inline speed cycle pill (1x / 1.25x / 1.5x / 2x)
 * - Uses controlsList="nodownload noplaybackrate" so Chromium's 3-dot overflow menu never opens and never jumps Rise 360 scroll
 * - Auto-starts after autoStartDelayMs (default 1000ms) when autoPlay is true
 * - Pauses and saves exact position while a pop-out modal is open; resumes on close only if playing before
 * - Blocks forward scrubbing on first listen (tolerance scaled with playbackRate); rewind allowed
 * - Unlocks free seeking and triggers onVoComplete on natural completion
 */
export default function GoldAudioBar({
  source,
  blockId,
  measure = false,
  voUnlocked = false,
  autoPlay = true,
  autoStartDelayMs = 1000,
  pausedByPopout = false,
  ariaLabel = 'Narration for this slide',
  ariaBusy = false,
  testId,
  audioRefCallback,
  onAudioPlay,
  onVoComplete,
  onError,
}: GoldAudioBarProps) {
  const ref = useRef<HTMLAudioElement>(null);
  const [speedIndex, setSpeedIndex] = useState(0);
  const maxWatchedRef = useRef(0);
  const completedRef = useRef(voUnlocked);
  const wasPlayingBeforePopoutRef = useRef(false);
  const savedTimeRef = useRef<number | null>(null);
  const pausedByPopoutRef = useRef(pausedByPopout);
  pausedByPopoutRef.current = pausedByPopout;
  const autoPlayRef = useRef(autoPlay);
  autoPlayRef.current = autoPlay;
  const onCompleteRef = useRef(onVoComplete);
  onCompleteRef.current = onVoComplete;

  const speed = SPEED_STEPS[speedIndex];

  useEffect(() => {
    if (voUnlocked) completedRef.current = true;
  }, [voUnlocked]);

  useLayoutEffect(() => {
    if (measure) return;
    const scroller = ref.current?.closest('.l2-body, .da62-fit-box') as HTMLElement | null;
    if (scroller) {
      scroller.scrollTop = 0;
      requestAnimationFrame(() => { scroller.scrollTop = 0; });
    }
  }, [source, blockId, measure]);

  useEffect(() => {
    maxWatchedRef.current = 0;
    completedRef.current = voUnlocked;
    wasPlayingBeforePopoutRef.current = false;
    savedTimeRef.current = null;
    const el = ref.current;
    if (el) el.playbackRate = speed;
    return () => { el?.pause(); };
  }, [source, blockId]);

  useEffect(() => {
    if (ref.current) ref.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (measure || !source || pausedByPopout || !autoPlay) return;
    if (completedRef.current || savedTimeRef.current !== null) return;
    const timer = window.setTimeout(() => {
      const el = ref.current;
      if (autoPlayRef.current && !pausedByPopoutRef.current && el && el.paused && !el.ended) {
        el.playbackRate = SPEED_STEPS[speedIndex];
        void el.play().catch(() => {});
      }
    }, autoStartDelayMs);
    return () => window.clearTimeout(timer);
  }, [source, blockId, measure, autoPlay, autoStartDelayMs, pausedByPopout]);

  useEffect(() => {
    const el = ref.current;
    if (!el || measure) return;
    if (pausedByPopout) {
      // Narration that has not started yet keeps its pending auto-start after the pop-out closes.
      if (el.played.length === 0) return;
      const playing = !el.paused && !el.ended;
      wasPlayingBeforePopoutRef.current = playing;
      savedTimeRef.current = el.currentTime;
      if (playing) el.pause();
    } else if (savedTimeRef.current !== null) {
      const resumeAt = savedTimeRef.current;
      const shouldResume = wasPlayingBeforePopoutRef.current;
      savedTimeRef.current = null;
      wasPlayingBeforePopoutRef.current = false;
      try { el.currentTime = resumeAt; } catch { /* ignore */ }
      if (shouldResume && !el.ended) void el.play().catch(() => {});
    }
  }, [pausedByPopout, measure]);

  const cycleSpeed = () => {
    setSpeedIndex((i) => (i + 1) % SPEED_STEPS.length);
  };

  return (
    <div className="l2-audio-row">
      <audio
        ref={(el) => {
          (ref as React.MutableRefObject<HTMLAudioElement | null>).current = el;
          if (el) el.playbackRate = speed;
          audioRefCallback?.(el);
        }}
        controls
        controlsList="nodownload noplaybackrate"
        preload={measure ? 'none' : 'metadata'}
        src={measure ? undefined : source}
        aria-label={ariaLabel}
        aria-busy={ariaBusy}
        data-source-audio={source}
        data-testid={testId ?? `audio-player-${blockId}`}
        onPlay={onAudioPlay}
        onError={onError}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (completedRef.current) return;
          const tol = Math.max(1.5, (el.playbackRate || 1) * 1.5);
          if (el.currentTime > maxWatchedRef.current + tol) {
            el.currentTime = maxWatchedRef.current;
          } else if (el.currentTime > maxWatchedRef.current) {
            maxWatchedRef.current = el.currentTime;
          }
        }}
        onSeeking={(e) => {
          const el = e.currentTarget;
          if (!completedRef.current && el.currentTime > maxWatchedRef.current + 0.5) {
            el.currentTime = maxWatchedRef.current;
          }
        }}
        onEnded={() => {
          completedRef.current = true;
          onCompleteRef.current?.(blockId);
        }}
      />
      <button
        type="button"
        className="l2-speed-btn"
        onClick={cycleSpeed}
        aria-label={`Playback speed ${speed}x. Click to change.`}
        title="Playback speed"
        data-testid={`audio-speed-${blockId}`}
      >
        {speed}x
      </button>
    </div>
  );
}
