import defaultHeaderLogoUrl from './assets/jetnexa-logo-black.png';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RiseBlock, type AssetMap, type PopoutAudioConfig, type SourceBlock } from './BlockRenderers';
import GoldAudioBar from './GoldAudioBar';

export interface GoldPagedSlide {
  blocks: SourceBlock[];
  boundary?: SourceBlock;
  lessonNumber?: number;
  lessonTitle?: string;
}

export interface PopoutAudioMap {
  openingByKey?: Record<string, string>;
  itemById?: Record<string, string>;
  closingByKey?: Record<string, { id: string; url: string }>;
}

export interface GoldPagedLessonProps {
  slides: GoldPagedSlide[];
  completed: ReadonlySet<string>;
  markVisited: (id: string) => void;
  assetUrls?: AssetMap;
  mediaUrls?: AssetMap;
  audioDurations?: Record<string, number>;
  getPopoutAudio?: (slide: GoldPagedSlide, onPopoutOpenChange: (open: boolean) => void) => PopoutAudioConfig | undefined;
  popoutAudioMap?: PopoutAudioMap;
  getSlideAudioUrl?: (slide: GoldPagedSlide, audioBlock: SourceBlock, defaultUrl?: string) => string | undefined;
  headerLogoUrl?: string;
  initialSlideIndex?: number;
  onSlideChange?: (index: number) => void;
  onExit: () => void;
  onFinish: () => void;
}

function isAudioBlock(block: SourceBlock): boolean {
  return block.type === 'multimedia' && block.variant === 'audio';
}

function isKnowledgeCheckBlock(block: SourceBlock): boolean {
  return block.type === 'knowledgeCheck' || block.family === 'knowledgeCheck';
}

function isKcBannerImage(block: SourceBlock): boolean {
  if (block.type !== 'image') return false;
  let raw = JSON.stringify(block).toLowerCase();
  try { raw = decodeURIComponent(decodeURIComponent(raw)); } catch {}
  return (
    raw.includes('knowledge_check') ||
    raw.includes('knowledge-check') ||
    raw.includes('knowledge check') ||
    raw.includes('kc_banner') ||
    raw.includes('kc-banner') ||
    raw.includes('welcome banner') ||
    raw.includes('welcome_banner') ||
    raw.includes('welcome-banner') ||
    (raw.includes('jetnexa') && raw.includes('banner'))
  );
}

function requiredBlockIds(blocks: SourceBlock[]): string[] {
  const ids: string[] = [];
  for (const block of blocks) {
    if (isKnowledgeCheckBlock(block)) {
      ids.push(block.id);
      continue;
    }
    if (block.type === 'interactive') {
      const variant = block.variant || block.family || '';
      if (['accordion', 'tabs', 'process', 'timeline', 'flashcard', 'flashcards', 'sorting', 'matching'].includes(variant)) {
        if (['sorting', 'matching'].includes(variant)) {
          ids.push(block.id);
        } else {
          for (const item of block.items || []) {
            // Process and timeline activities never render hidden steps, so they cannot be required.
            if (item?.id && !(item.isHidden && (variant === 'process' || variant === 'timeline'))) ids.push(item.id);
          }
        }
      }
    }
  }
  return ids;
}

function safeDecode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

function resolveAudioUrl(block: SourceBlock, assets: AssetMap): string | undefined {
  const item = block.items?.[0];
  const audio = item?.media?.audio;
  if (!audio) return undefined;
  const candidates = [audio.url, audio.key, audio.crushedKey, audio.originalUrl].filter(Boolean) as string[];
  for (const key of candidates) {
    if (assets[key]) return assets[key];
    const decoded = safeDecode(key);
    if (assets[decoded]) return assets[decoded];
    const bare = key.split('/').pop();
    if (bare && assets[bare]) return assets[bare];
    const decodedBare = bare ? safeDecode(bare) : '';
    if (decodedBare && assets[decodedBare]) return assets[decodedBare];
    if (/^(https?:\/\/|\/|data:|blob:)/.test(key)) return key;
  }
  return undefined;
}

export default function GoldPagedLesson({
  slides,
  completed,
  markVisited,
  assetUrls,
  mediaUrls,
  audioDurations,
  getPopoutAudio,
  popoutAudioMap,
  getSlideAudioUrl,
  headerLogoUrl = defaultHeaderLogoUrl,
  initialSlideIndex = 0,
  onSlideChange,
  onExit,
  onFinish,
}: GoldPagedLessonProps) {
  const assets = assetUrls || mediaUrls || {};
  // Saved positions count slides after knowledge checks are split out, so only
  // clamp against that final list (safeIndex below), never the incoming one.
  const [slideIndex, setSlideIndex] = useState(() => Math.max(0, initialSlideIndex));
  const [popoutOpen, setPopoutOpen] = useState(false);
  const bodyRef = useRef<HTMLElement | null>(null);

  const normalizedSlides = useMemo(() => {
    // 1. Permanently enforce 1 Knowledge Check per slide, strip KC banner images,
    //    and drop empty slides inside the player itself so local slide builders can never drift.
    const isolated: GoldPagedSlide[] = [];
    for (const slide of slides) {
      const slideHasKc = (slide.blocks || []).some(isKnowledgeCheckBlock);
      const cleanBlocks = (slide.blocks || []).filter((b, idx, arr) => {
        if (isKcBannerImage(b)) return false;
        if (slideHasKc && b.type === 'image' && b.variant === 'full') {
          const nextNonAudio = arr.slice(idx + 1).find((n) => !isAudioBlock(n));
          if (nextNonAudio && isKnowledgeCheckBlock(nextNonAudio)) return false;
        }
        return true;
      });
      let buffer: SourceBlock[] = [];
      for (const block of cleanBlocks) {
        if (isKnowledgeCheckBlock(block)) {
          const nonAudio = buffer.filter((b) => !isAudioBlock(b));
          if (nonAudio.length > 0) {
            isolated.push({ ...slide, blocks: buffer });
          }
          buffer = [];
          isolated.push({ ...slide, blocks: [block] });
        } else {
          buffer.push(block);
        }
      }
      if (buffer.filter((b) => !isAudioBlock(b)).length > 0) {
        isolated.push({ ...slide, blocks: buffer });
      }
    }

    // 2. Normalize sequential lesson numbering starting strictly at Lesson 01
    const lessonOrder: string[] = [];
    const perLessonCounts = new Map<string, number>();
    const rawKeys = isolated.map((s, idx) => (s.lessonNumber ?? 1) + '::' + (s.lessonTitle ?? '') || 'lesson-' + idx);
    for (const k of rawKeys) {
      if (!perLessonCounts.has(k)) {
        lessonOrder.push(k);
        perLessonCounts.set(k, 0);
      }
      perLessonCounts.set(k, (perLessonCounts.get(k) || 0) + 1);
    }
    const seenPerLesson = new Map<string, number>();
    return isolated.map((slide, idx) => {
      const k = rawKeys[idx];
      const seqLessonNumber = lessonOrder.indexOf(k) + 1;
      const slideInLesson = (seenPerLesson.get(k) || 0) + 1;
      seenPerLesson.set(k, slideInLesson);
      return {
        ...slide,
        seqLessonNumber,
        slideInLesson,
        totalInLesson: perLessonCounts.get(k) || 1,
      };
    });
  }, [slides]);

  const safeIndex = Math.min(Math.max(0, slideIndex), Math.max(0, normalizedSlides.length - 1));
  const activeSlide = normalizedSlides[safeIndex];

  const onSlideChangeRef = useRef(onSlideChange);
  onSlideChangeRef.current = onSlideChange;

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
    setPopoutOpen(false);
    onSlideChangeRef.current?.(safeIndex);
  }, [safeIndex]);

  if (!activeSlide) return null;

  const isKcSlide = activeSlide.blocks.some(isKnowledgeCheckBlock);
  const audioBlock = isKcSlide ? undefined : activeSlide.blocks.find(isAudioBlock);
  const rawAudioKey = audioBlock?.items?.[0]?.media?.audio?.key || audioBlock?.items?.[0]?.media?.audio?.url || '';
  const rawAudioName = safeDecode(rawAudioKey.split('/').pop() || rawAudioKey);
  const mappedOpening = popoutAudioMap?.openingByKey?.[rawAudioName] || popoutAudioMap?.openingByKey?.[rawAudioKey];
  const rawAudioSrc = mappedOpening || (audioBlock ? resolveAudioUrl(audioBlock, assets) : undefined);
  const audioSrc = audioBlock && getSlideAudioUrl ? getSlideAudioUrl(activeSlide, audioBlock, rawAudioSrc) : rawAudioSrc;
  const builtInPopoutAudio: PopoutAudioConfig | undefined = popoutAudioMap?.itemById ? {
    hasButtonClip: (id: string) => Boolean(popoutAudioMap.itemById?.[id]),
    isButtonCompleted: (id: string) => completed.has(id),
    completedIds: new Set(completed),
    onPopoutOpenChange: setPopoutOpen,
    renderAudio: ({ id, completed: done, onComplete }) => (
      <GoldAudioBar
        key={'popout-' + id}
        source={popoutAudioMap.itemById?.[id]}
        blockId={'popout-' + id}
        voUnlocked={done}
        autoPlay
        autoStartDelayMs={0}
        testId={'popout-audio-' + id}
        onVoComplete={onComplete}
      />
    ),
  } : undefined;
  const popoutAudio = getPopoutAudio ? getPopoutAudio(activeSlide, setPopoutOpen) : builtInPopoutAudio;
  const audioGateId = audioBlock && audioSrc ? 'vo:' + audioBlock.id : null;

  const contentBlocks = activeSlide.blocks.filter((b) => !isAudioBlock(b) && !isKcBannerImage(b));

  const reqIds = requiredBlockIds(contentBlocks);
  const audioReady = !audioGateId || completed.has(audioGateId);
  const interactionsReady = reqIds.every((id) => completed.has(id));
  const closingEntry = popoutAudioMap?.closingByKey?.[rawAudioName] || popoutAudioMap?.closingByKey?.[rawAudioKey];
  const closingGateId = closingEntry ? 'vo:closing:' + closingEntry.id : null;
  const closingReady = !closingGateId || completed.has(closingGateId);
  const showClosingAudio = Boolean(closingEntry && audioReady && interactionsReady && !popoutOpen);
  const canContinue = audioReady && interactionsReady && closingReady;

  const lessonStr = String(activeSlide.seqLessonNumber).padStart(2, '0');
  const slideStr = String(activeSlide.slideInLesson).padStart(2, '0');
  const totalStr = String(activeSlide.totalInLesson).padStart(2, '0');

  const handleBack = () => {
    if (safeIndex > 0) setSlideIndex(safeIndex - 1);
    else onExit();
  };

  const handleContinue = () => {
    if (!canContinue) return;
    if (safeIndex + 1 < normalizedSlides.length) setSlideIndex(safeIndex + 1);
    else onFinish();
  };

  return (
    <>
      <div className="l2-content-header">
        <header className="pt-brand-header">
          {headerLogoUrl ? (
            <img className="pt-brand-logo" src={headerLogoUrl} alt="jetNEXA" />
          ) : (
            <span className="pt-brand-logo" style={{ fontWeight: 700, fontSize: 15, display: 'inline-flex', alignItems: 'center' }}>jetNEXA</span>
          )}
          <div className="pt-brand-heading">
            <h1 className="pt-brand-title" data-testid="lesson-title">
              {activeSlide.lessonTitle || ('Lesson ' + lessonStr)}
            </h1>
          </div>
        </header>
      </div>

      <article ref={bodyRef} className="l2-body" data-testid={'gold-slide-' + (safeIndex + 1)}>
        {showClosingAudio && closingEntry ? (
          <GoldAudioBar
            key={closingGateId!}
            source={closingEntry.url}
            blockId={closingGateId!}
            voUnlocked={completed.has(closingGateId!)}
            autoPlay
            autoStartDelayMs={300}
            pausedByPopout={popoutOpen}
            testId="gold-slide-closing-audio"
            onVoComplete={() => markVisited(closingGateId!)}
          />
        ) : audioBlock && audioSrc ? (
          <GoldAudioBar
            key={audioGateId!}
            source={audioSrc}
            blockId={audioGateId!}
            voUnlocked={completed.has(audioGateId!)}
            autoPlay
            autoStartDelayMs={1000}
            pausedByPopout={popoutOpen}
            testId="gold-slide-audio"
            onVoComplete={() => markVisited(audioGateId!)}
          />
        ) : null}

        <div className="l2-content">
          {contentBlocks.map((block) => (
            <RiseBlock
              key={block.id}
              block={block}
              markVisited={markVisited}
              assetUrls={assets}
              mediaUrls={assets}
              audioDurations={audioDurations}
              renderGallery
              compactNotes
              popoutAudio={popoutAudio}
            />
          ))}
        </div>
      </article>

      <footer className="pt-lesson-footer l2-footer">
        <div className="pt-footer-actions">
          <button type="button" className="pt-button pt-button--secondary pt-button--compact" onClick={handleBack} data-testid="player-back">Back</button>
          <button type="button" className="pt-button pt-button--compact" disabled={!canContinue} onClick={handleContinue} data-testid="player-continue">Continue</button>
        </div>
        <span className="pt-footer-meta" data-testid="player-slide-metadata">
          LESSON {lessonStr} / SLIDE {slideStr}/{totalStr}
        </span>
      </footer>
    </>
  );
}
