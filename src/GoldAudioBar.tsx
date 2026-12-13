import { useEffect, useRef } from 'react';

export interface GoldAudioBarProps {
  source: string;
  blockId: string;
  measure?: boolean;
  voUnlocked?: boolean;
  onVoComplete?: (blockId: string) => void;
  onError?: () => void;
}

/**
 * Locked Gold Standard Weather Hazards Audio Bar:
 * - Full-width, 40px tall, controls-only native <audio controls controlsList="nodownload">
 * - Playback speed always unlocked (never resets playbackRate)
 * - Auto-starts 1s after slide entry
 * - Blocks forward scrubbing on first listen (tolerance scaled with playbackRate); rewind allowed
 * - Unlocks free seeking and triggers onVoComplete on natural completion
 */
export default function GoldAudioBar({
  source,
  blockId,
  measure = false,
  voUnlocked = false,
  onVoComplete,
  onError,
}: GoldAudioBarProps) {
  const ref = useRef<HTMLAudioElement>(null);
  const maxWatchedRef = useRef(0);
  const completedRef = useRef(voUnlocked);

  useEffect(() => {
    completedRef.current = voUnlocked;
  }, [voUnlocked]);

  useEffect(() => {
    maxWatchedRef.current = 0;
    completedRef.current = voUnlocked;
    if (measure) return;
    const timer = window.setTimeout(() => {
      const el = ref.current;
      if (el && el.paused && !el.ended) {
        el.play().catch(() => {});
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [source, blockId, measure]);

  return (
    <audio
      ref={ref}
      controls
      controlsList="nodownload"
      preload={measure ? 'none' : 'metadata'}
      src={measure ? undefined : source}
      data-source-audio={source}
      data-testid={`audio-player-${blockId}`}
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
        onVoComplete?.(blockId);
      }}
    />
  );
}
