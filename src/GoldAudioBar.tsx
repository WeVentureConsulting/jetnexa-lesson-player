import { useEffect, useRef } from 'react';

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

/**
 * Locked Gold Standard Weather Hazards Audio Bar:
 * - Full-width, 40px tall, controls-only native <audio controls controlsList="nodownload">
 * - Playback speed always unlocked (never resets playbackRate)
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

  useEffect(() => {
    if (voUnlocked) completedRef.current = true;
  }, [voUnlocked]);

  useEffect(() => {
    maxWatchedRef.current = 0;
    completedRef.current = voUnlocked;
    wasPlayingBeforePopoutRef.current = false;
    savedTimeRef.current = null;
    const el = ref.current;
    return () => { el?.pause(); };
  }, [source, blockId]);

  useEffect(() => {
    if (measure || !source || pausedByPopout || !autoPlay) return;
    if (completedRef.current || savedTimeRef.current !== null) return;
    const timer = window.setTimeout(() => {
      const el = ref.current;
      if (autoPlayRef.current && !pausedByPopoutRef.current && el && el.paused && !el.ended) {
        void el.play().catch(() => {});
      }
    }, autoStartDelayMs);
    return () => window.clearTimeout(timer);
  }, [source, blockId, measure, autoPlay, autoStartDelayMs, pausedByPopout]);

  useEffect(() => {
    const el = ref.current;
    if (!el || measure) return;
    if (pausedByPopout) {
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

  return (
    <audio
      ref={(el) => {
        (ref as React.MutableRefObject<HTMLAudioElement | null>).current = el;
        audioRefCallback?.(el);
      }}
      controls
      controlsList="nodownload"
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
  );
}
