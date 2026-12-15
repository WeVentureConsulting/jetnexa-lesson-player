import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import AccordionPopout from './AccordionPopout';
import GoldAudioBar from './GoldAudioBar';
import { useAudioExcerpt } from './useAudioExcerpt';

const JAMI_AUDIO_NOTE_RE = /<p[^>]*>\s*(?:<[^>]+>)*\s*Jami\s*,?\s*please\s+create\s+(?:an?\s+)?audio\s+file\s+for\s+this\s+section\.?\s*(?:<\/[^>]+>)*\s*<\/p>|\bJami\s*,?\s*please\s+create\s+(?:an?\s+)?audio\s+file\s+for\s+this\s+section\.?/gi;
const LEGACY_STACK_PROMPT_RE = /(?:<p[^>]*>\s*(?:<[^>]+>\s*)*)?\b(?:flip|click|select|tap)\s+(?:each|the)\s+(?:\+\s*sign|\+|card|cards|button|buttons|tab|tabs|item|items|marker|markers|step|steps|topic|topics|box|boxes|panel|panels)\s+(?:below\s+)?to\s+learn\s+more\s*[:.!]?(?:\s*<\/[^>]+>)*\s*(?:<\/p>)?/gi;
const EMPTY_P_RE = /<p[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi;
function stripRiseInlineStyles(htmlStr: string): string {
  return htmlStr.replace(/\sstyle=(["'])([\s\S]*?)\1/gi, (_m, q, inner) => {
    const cleaned = String(inner)
      .split(';')
      .map((decl) => decl.trim())
      .filter((decl) => {
        if (!decl) return false;
        const prop = decl.split(':')[0].trim().toLowerCase();
        return !['font-family', 'font-size', 'line-height', 'letter-spacing', 'color', 'background', 'background-color'].includes(prop);
      })
      .join('; ');
    return cleaned ? ` style=${q}${cleaned}${q}` : '';
  });
}
function stripJami(s: string) { return stripRiseInlineStyles(String(s || '').replace(JAMI_AUDIO_NOTE_RE, '').replace(LEGACY_STACK_PROMPT_RE, '').replace(EMPTY_P_RE, '')); }

export type SourceBlock = Record<string, any>;
export type AssetMap = Record<string, string>;
export type CheckResponseState = Record<string, any>;
export type PopoutAudioConfig = {
  hasButtonClip: (id: string) => boolean;
  isButtonCompleted?: (id: string) => boolean;
  renderAudio: (opts: {
    id: string;
    title: string;
    completed: boolean;
    onComplete: () => void;
    onUnavailable: () => void;
  }) => ReactNode;
  completedIds?: Set<string>;
  onPopoutOpenChange?: (open: boolean) => void;
};
export type VoRange = [number, number];
export type ButtonAudioConfig = {
  source: string;
  ranges: Record<string, VoRange>;
  completed: Set<string>;
  onSelect?: (id: string) => void;
  onPlay?: (id: string) => void;
  onEnded?: (id: string) => void;
  onClose?: () => void;
};

function ButtonRangeAudioBar({
  id,
  title,
  source,
  range,
  completed,
  onPlay,
  onComplete,
  onUnavailable,
}: {
  id: string;
  title: string;
  source: string;
  range: VoRange;
  completed: boolean;
  onPlay?: () => void;
  onComplete: () => void;
  onUnavailable: () => void;
}) {
  const playback = useAudioExcerpt(source, { ranges: [{ start: range[0], end: range[1] }] });
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;
  useEffect(() => {
    if (playback.error) onUnavailableRef.current();
  }, [playback.error]);
  return (
    <div className="l2-audio l2-popout-audio">
      <GoldAudioBar
        source={playback.url}
        blockId={id}
        testId={`button-audio-${id}`}
        voUnlocked={completed}
        autoStartDelayMs={300}
        ariaLabel={`Narration for ${plainText(title)}`}
        ariaBusy={Boolean(!playback.url && !playback.error)}
        onAudioPlay={onPlay}
        onVoComplete={onComplete}
        onError={() => onUnavailableRef.current()}
      />
      {playback.error && <p className="l2-media-error" role="alert">{playback.error}</p>}
    </div>
  );
}

export function shuffleItems<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const html = (value?: string) => ({ __html: stripJami(value ?? '') });
const plainText = (value?: string) =>
  stripJami(value ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const filename = (key: string) => decodeURIComponent(key.split('/').pop() ?? key);

function mediaUrl(key: string | undefined, assets: AssetMap) {
  if (!key) return '';
  if (/^(https?:|data:|blob:)/i.test(key)) return key;
  const name = filename(key);
  return assets[key] ?? assets[name] ?? key;
}

function capitalizeFirstAlpha(text: string): string {
  return text.replace(/^((?:<[^>]+>|s)*)([a-z])/, (_, lead, ch) => lead + ch.toUpperCase());
}

export function formatKcFeedback(raw: string, isCorrect: boolean): string {
  const prefix = isCorrect ? 'Correct.' : 'Incorrect.';
  let cleaned = (raw || '').trim();
  if (!cleaned) return prefix;

  // Unwrap Rise 360 outer <div ...>...</div> wrappers so feedback never drops onto a new block below Correct./Incorrect.
  while (/^<div\b[^>]*>[\s\S]*<\/div>$/i.test(cleaned)) {
    const inner = cleaned.replace(/^<div\b[^>]*>/i, '').replace(/<\/div>$/i, '').trim();
    if (/<\/div>[\s\S]*<div\b/i.test(inner)) break;
    cleaned = inner;
  }

  // Strip leading empty paragraphs or line breaks
  cleaned = cleaned.replace(/^(?:<p\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>\s*|<br\s*\/?>\s*)+/gi, '').trim();
  if (!cleaned.replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, '').trim()) return prefix;

  const leadPhrase = '(?:(?:this|that)(?:\\s+is|\'s)\\s+)?(?:correct|incorrect)\\s*[.,!:\\-—–]?\\s*';
  const wrappedLeadRe = new RegExp(`^(<p\\b[^>]*>\\s*)<(strong|b|span)\\b[^>]*>\\s*${leadPhrase}<\\/\\2>\\s*(?:<br\\s*\\/?>\\s*)*`, 'i');
  const plainLeadInPRe = new RegExp(`^(<p\\b[^>]*>\\s*)${leadPhrase}(?:<br\\s*\\/?>\\s*)*`, 'i');
  const leadRe = new RegExp(`^${leadPhrase}`, 'i');

  if (/^<p\b[^>]*>/i.test(cleaned)) {
    cleaned = cleaned.replace(wrappedLeadRe, '$1').replace(plainLeadInPRe, '$1');
    // If stripping left the first <p> empty (e.g. <p>Incorrect.</p><p>Actual feedback</p>), drop that empty first <p>
    cleaned = cleaned.replace(/^(?:<p\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>\s*)+/gi, '').trim();
    if (!cleaned.replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, '').trim()) return prefix;

    if (/^<p\b[^>]*>/i.test(cleaned)) {
      const openTag = cleaned.match(/^<p\b[^>]*>/i)?.[0] ?? '<p>';
      const rest = cleaned.replace(/^<p\b[^>]*>/i, '').trim();
      return `${openTag}${prefix} ${capitalizeFirstAlpha(rest)}`;
    }
  }

  cleaned = cleaned.replace(leadRe, '').replace(/^(?:<br\s*\/?>\s*)+/gi, '').trim();
  if (!cleaned.replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, '').trim()) return prefix;
  return `${prefix} ${capitalizeFirstAlpha(cleaned)}`;
}

function stripChoiceLetterPrefix(raw: string): string {
  if (!raw) return '';
  if (/^<p\b[^>]*>/i.test(raw.trim())) {
    return raw.trim().replace(/^(<p\b[^>]*>\s*(?:<(?:strong|b)\b[^>]*>\s*)?)[A-Za-z]\s*[.)]\s*(?:<\/(?:strong|b)>\s*)?/i, '$1');
  }
  return raw.trim().replace(/^(?:<(?:strong|b)\b[^>]*>\s*)?[A-Za-z]\s*[.)]\s*(?:<\/(?:strong|b)>\s*)?/i, '');
}

function longestFeedback(question: SourceBlock) {
  const entries = [
    question.feedback,
    question.feedbackCorrect,
    question.feedbackIncorrect,
    ...(question.answers ?? []).map((answer: SourceBlock) => answer.feedback),
  ].filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);
  return entries.sort((a, b) => b.length - a.length)[0] ?? '';
}

function TextBlock({ block }: { block: SourceBlock }) {
  const [zoomSrc, setZoomSrc] = useState<{ src: string; alt: string } | null>(null);
  const note = block.family === 'impact' && block.variant === 'note';
  const impact = !note && (block.family === 'impact' || block.variant === 'b' || block.variant === 'heading' || block.variant === 'subheading' || block.variant === 'statement');
  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && target.tagName === 'IMG') {
      const img = target as HTMLImageElement;
      if (img.src) setZoomSrc({ src: img.src, alt: img.alt || 'Expanded diagram' });
    }
  };
  return (
    <section className={`l2-block ${impact ? 'l2-impact' : 'l2-text'}${note ? ' l2-note' : ''}`} data-testid={`content-block-${block.id}`} onClick={handleClick}>
      {(block.items ?? []).map((item: SourceBlock, index: number) => (
        <div key={item.id ?? index}>
          {item.heading && !isPlaceholderHeading(item.heading) && <div dangerouslySetInnerHTML={html(item.heading)} />}
          {item.paragraph && <div dangerouslySetInnerHTML={html(item.paragraph)} />}
          {!item.heading && !item.paragraph && item.title && <h2 className="l2-heading" dangerouslySetInnerHTML={html(item.title)} />}
          {!item.paragraph && item.description && <div className="l2-body-html" dangerouslySetInnerHTML={html(item.description)} />}
        </div>
      ))}
      {zoomSrc && createPortal(
        <button type="button" className="l2-image-zoom" onClick={() => setZoomSrc(null)} aria-label="Close expanded image">
          <img src={zoomSrc.src} alt={zoomSrc.alt} />
        </button>,
        document.body
      )}
    </section>
  );
}

function ListBlock({ block, measure }: { block: SourceBlock; measure?: boolean }) {
  const items = block.items ?? [];
  const definitionLabels = items.map((item: SourceBlock) =>
    item.paragraph?.match(/<strong>\s*(WARNING|CAUTION|NOTE)\s*<\/strong>/i)?.[1]?.toUpperCase()
  );
  if (definitionLabels.join('|') === 'WARNING|CAUTION|NOTE') {
    return (
      <Accordion
        block={{
          ...block,
          items: items.map((item: SourceBlock, index: number) => ({
            ...item,
            title: `${definitionLabels[index]}:`,
            description: item.paragraph?.replace(/<strong>\s*(WARNING|CAUTION|NOTE)\s*<\/strong>\s*:\s*(?:&nbsp;)?/i, '') ?? '',
          })),
        }}
        className="l2-definition-accordion"
        measure={measure}
      />
    );
  }
  const hasDefinitions = items.some((entry: SourceBlock) => entry.title && (entry.paragraph || entry.description));
  if (hasDefinitions) {
    return (
      <Accordion
        block={{
          ...block,
          items: items.map((entry: SourceBlock, index: number) => ({
            id: entry.id ?? `${block.id}-item-${index}`,
            title: entry.title,
            description: entry.paragraph ?? entry.description,
          })),
        }}
        className="l2-definition-accordion"
        measure={measure}
      />
    );
  }
  return (
    <ol className="l2-block l2-list" data-testid={`content-list-${block.id}`}>
      {items.map((item: SourceBlock, index: number) => (
        <li className="l2-list-item" key={item.id ?? index} data-testid={`list-item-${item.id ?? index}`}>
          <span className="l2-list-number" aria-label={`Item ${item.number ?? index + 1}`}>{item.number ?? index + 1}</span>
          <div dangerouslySetInnerHTML={html(item.paragraph ?? item.description ?? item.title)} />
        </li>
      ))}
    </ol>
  );
}

function SourceLinkButtons({ block }: { block: SourceBlock }) {
  return <section className="l2-block l2-text" data-testid={`source-links-${block.id}`}>
    {(block.items ?? []).map((item: SourceBlock) => <div key={item.id}>
      <div dangerouslySetInnerHTML={html(item.description)} />
      <button type="button" className="l2-btn l2-btn--secondary"
        onClick={() => window.open(item.destination, '_blank', 'noopener,noreferrer')}>
        {item.label}
      </button>
    </div>)}
  </section>;
}

function ImageBlock({ block, assets }: { block: SourceBlock; assets: AssetMap }) {
  const item = block.items?.[0];
  const image = item?.media?.image ?? item?.image ?? item?.media;
  const key = image?.useCrushedKey && image?.crushedKey ? image.crushedKey : image?.key ?? image?.url ?? image?.originalUrl ?? item?.src;
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [usingOriginal, setUsingOriginal] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  if (!key) return null;
  const fallback = image?.originalUrl && image.originalUrl !== key ? mediaUrl(image.originalUrl, assets) : '';
  const src = usingOriginal && fallback ? fallback : mediaUrl(key, assets);
  const imageError = () => {
    if (fallback && !usingOriginal) setUsingOriginal(true);
    else setFailed(true);
  };
  const caption = plainText(item?.alt ?? item?.caption);
  return (
    <figure className="l2-block" data-testid={`content-image-${block.id}`}>
      <button
        ref={btnRef}
        className="l2-image-button"
        type="button"
        onClick={() => setZoomed(true)}
        aria-label={caption ? `Zoom image: ${caption}` : 'Zoom image'}
      >
        <img className="l2-image" src={src} width={image?.dimensions?.originalWidth ?? 1680} height={image?.dimensions?.originalHeight ?? 420} alt={caption} onError={imageError} loading="lazy" />
      </button>
      {item?.caption && <figcaption className="l2-image-gallery-caption" dangerouslySetInnerHTML={html(item.caption)} />}
      {(() => {
        const rawHeading = typeof item?.heading === 'string' ? item.heading : '';
        const headingClean = plainText(rawHeading).trim();
        const showHeading = headingClean.length > 0 && headingClean !== 'Heading';
        const rawParagraph = typeof item?.paragraph === 'string' ? item.paragraph : '';
        const showParagraph = plainText(rawParagraph).trim().length > 0;
        if (!showHeading && !showParagraph) return null;
        return (
          <div className="l2-text l2-image-aside-text">
            {showHeading && <div className="l2-text-heading" dangerouslySetInnerHTML={html(rawHeading)} />}
            {showParagraph && <div dangerouslySetInnerHTML={html(rawParagraph)} />}
          </div>
        );
      })()}
      {failed && <p className="l2-media-error" role="alert">Image unavailable.</p>}
      {zoomed &&
        createPortal(
          <button className="l2-image-zoom" type="button" onClick={() => setZoomed(false)} aria-label="Close image">
            <img src={src} alt={caption || 'Expanded image'} onError={imageError} />
          </button>,
          btnRef.current?.closest('dialog') ?? document.body
        )}
    </figure>
  );
}

function ImageGallery({ block, assets }: { block: SourceBlock; assets: AssetMap }) {
  return (
    <section className="l2-block l2-image-gallery" data-testid={`content-gallery-${block.id}`}>
      {(block.items ?? []).map((item: SourceBlock, index: number) => (
        <div className="l2-image-gallery-item" key={item.id ?? index}>
          <ImageBlock block={{ ...block, items: [item] }} assets={assets} />
        </div>
      ))}
    </section>
  );
}

function Multimedia({
  block,
  assets,
  measure,
  voUnlocked = false,
  onVoComplete,
  overrideRanges,
  autoPlay = true,
  audioRefCallback,
  onAudioPlay,
  onClipEnded,
  trackLabel,
}: {
  block: SourceBlock;
  assets: AssetMap;
  measure: boolean;
  voUnlocked?: boolean;
  onVoComplete?: (id: string) => void;
  overrideRanges?: VoRange[];
  autoPlay?: boolean;
  audioRefCallback?: (el: HTMLAudioElement | null) => void;
  onAudioPlay?: () => void;
  onClipEnded?: () => void;
  trackLabel?: string;
}) {
  const item = block.items?.[0];
  const isVideo = block.variant === 'video';
  const media = item?.media?.[isVideo ? 'video' : 'audio'] ?? item?.media;
  const key = media?.key ?? media?.url;
  const [failed, setFailed] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [usingAlternate, setUsingAlternate] = useState(false);
  const primarySource = key ? mediaUrl(key, assets) : '';
  const alternateSource = media?.url && media.url !== key ? mediaUrl(media.url, assets) : '';
  const source = usingAlternate && alternateSource ? alternateSource : primarySource;
  const overrideExcerpt = overrideRanges?.length ? { ranges: overrideRanges.map(([start, end]) => ({ start, end })) } : undefined;
  const excerpt = !isVideo && !measure ? (overrideExcerpt ?? media?.excerpt) : undefined;
  const playback = useAudioExcerpt(source, excerpt);
  const onUnavailableRef = useRef<(() => void) | undefined>(block.onAudioUnavailable);
  onUnavailableRef.current = block.onAudioUnavailable;

  useEffect(() => {
    if (!isVideo && playback.error) onUnavailableRef.current?.();
  }, [isVideo, playback.error]);

  if (!key) return null;
  const mediaError = () => {
    if (alternateSource && !usingAlternate) setUsingAlternate(true);
    else {
      setFailed(true);
      if (!isVideo) onUnavailableRef.current?.();
    }
  };
  if (isVideo) {
    return (
      <section className="l2-block l2-video">
        <video
          controls
          playsInline
          preload={measure ? 'none' : 'metadata'}
          src={source}
          poster={media?.poster ? mediaUrl(media.poster, assets) : undefined}
          onError={mediaError}
        />
        <button
          type="button"
          className="l2-btn l2-btn--secondary l2-caption-toggle"
          aria-label="Toggle captions"
          aria-pressed={captionsEnabled}
          onClick={() => setCaptionsEnabled((v) => !v)}
        >
          CC
        </button>
        {captionsEnabled && <p className="l2-caption-unavailable" role="status">Captions are not available for this video.</p>}
        {failed && <p className="l2-media-error" role="alert">Video unavailable.</p>}
      </section>
    );
  }
  const completed = Boolean(block.audioCompleted || voUnlocked);
  const handleComplete = () => {
    block.onAudioComplete?.();
    if (onClipEnded) onClipEnded();
    else onVoComplete?.(block.id);
  };
  return (
    <section className="l2-block l2-audio" data-vo-track={trackLabel}>
      <GoldAudioBar
        source={playback.url}
        blockId={block.id}
        measure={measure}
        voUnlocked={completed}
        autoPlay={autoPlay}
        autoStartDelayMs={block.audioAutoStartDelayMs ?? 1000}
        pausedByPopout={Boolean(block.audioPausedByPopout)}
        ariaLabel={trackLabel ?? block.audioAriaLabel ?? 'Narration for this slide'}
        ariaBusy={Boolean(excerpt && !playback.url && !playback.error)}
        audioRefCallback={audioRefCallback}
        onAudioPlay={onAudioPlay}
        onVoComplete={handleComplete}
        onError={excerpt ? () => { setFailed(true); onUnavailableRef.current?.(); } : mediaError}
      />
      {(failed || playback.error) && <p className="l2-media-error" role="alert">{playback.error ?? 'Audio unavailable.'}</p>}
    </section>
  );
}

/**
 * Locked Gold Standard Single-Button Pop-Out Hook:
 * Clicking one button opens a modal with ONLY that button's title, its dedicated audio bar, and its content.
 */
function usePopoutState(
  blockId: string,
  items: SourceBlock[],
  measure: boolean,
  onVisited?: (id: string) => void,
  popoutAudio?: PopoutAudioConfig
) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [visited, setVisited] = useState<string[]>([]);
  const [clicked, setClicked] = useState<string[]>([]);
  const hasPopoutAudio = Boolean(popoutAudio && !measure);
  const onPopoutOpenChangeRef = useRef(popoutAudio?.onPopoutOpenChange);
  onPopoutOpenChangeRef.current = popoutAudio?.onPopoutOpenChange;

  const isCompleted = (id: string) =>
    popoutAudio?.isButtonCompleted
      ? popoutAudio.isButtonCompleted(id)
      : visited.includes(id) || Boolean(popoutAudio?.completedIds?.has(id));

  const completeButton = (id: string) => {
    setVisited((current) => (current.includes(id) ? current : [...current, id]));
    onVisited?.(id);
  };

  useEffect(() => {
    if (!hasPopoutAudio) return;
    onPopoutOpenChangeRef.current?.(openId !== null);
  }, [openId, hasPopoutAudio]);

  useEffect(() => {
    if (!hasPopoutAudio) return;
    return () => { onPopoutOpenChangeRef.current?.(false); };
  }, [hasPopoutAudio]);

  const isReviewed = (id: string) => clicked.includes(id) || isCompleted(id);

  const openButton = (id: string) => {
    setClicked((cur) => (cur.includes(id) ? cur : [...cur, id]));
    setOpenId(id);
    const hasClip = Boolean(hasPopoutAudio && popoutAudio?.hasButtonClip(id));
    if (!hasClip && !visited.includes(id)) {
      completeButton(id);
    }
  };

  const selected = items.find((item: SourceBlock, index: number) => (item.id ?? `${blockId}-${index}`) === openId) ?? null;
  const allComplete = items.every((item: SourceBlock, index: number) => isCompleted(item.id ?? `${blockId}-${index}`));

  return { openId, setOpenId, selected, hasPopoutAudio, isCompleted, isReviewed, completeButton, openButton, allComplete };
}

function Accordion({
  block,
  onVisited,
  className = '',
  assets = {},
  measure = false,
  popoutAudio,
}: {
  block: SourceBlock;
  onVisited?: (id: string) => void;
  className?: string;
  assets?: AssetMap;
  measure?: boolean;
  popoutAudio?: PopoutAudioConfig;
}) {
  const items = block.items ?? [];
  const { openId, setOpenId, selected, hasPopoutAudio, isCompleted, isReviewed, completeButton, openButton, allComplete } =
    usePopoutState(block.id, items, measure, onVisited, popoutAudio);

  return (
    <div className="l2-popout-stack-wrap">
      {items.length > 0 && !measure && <p className="l2-popout-stack-prompt" data-testid="popout-stack-prompt">Select each item below to learn more:</p>}
    <section
      className={`l2-block l2-accordion ${items.length >= 4 ? 'l2-accordion--columns ' : ''}${className}${measure ? ' l2-interaction-measure' : ''}`}
      data-testid={`accordion-${block.id}`}
      data-complete={allComplete}
    >
      {items.map((item: SourceBlock, index: number) => {
        const id = item.id ?? `${block.id}-${index}`;
        const expanded = openId === id;
        return (
          <div className="l2-accordion-item" key={id}>
            <button
              type="button"
              className="l2-accordion-trigger"
              aria-haspopup="dialog"
              aria-expanded={expanded}
              onClick={() => openButton(id)}
              data-reviewed={isReviewed(id) ? "true" : undefined}
              data-testid={`accordion-toggle-${id}`}
            >
              <span dangerouslySetInnerHTML={html(item.title)} />
              <span aria-hidden="true">{expanded ? <ChevronUp size={19} /> : <ChevronDown size={19} />}</span>
            </button>
          </div>
        );
      })}
      {!measure && selected && openId && (
        <AccordionPopout title={selected.title ?? ''} onClose={() => setOpenId(null)}>
          {hasPopoutAudio && popoutAudio?.hasButtonClip(openId) ? (
            <div className="tbm-popout-audio" key={`audio-${openId}`} data-testid={`popout-audio-${openId}`}>
              {popoutAudio.renderAudio({
                id: openId,
                title: plainText(selected.title),
                completed: isCompleted(openId),
                onComplete: () => completeButton(openId),
                onUnavailable: () => undefined,
              })}
            </div>
          ) : selected.media?.audio ? (
            <section className="l2-block l2-audio">
              <GoldAudioBar source={mediaUrl(selected.media.audio.key ?? selected.media.audio.url, assets)} blockId={`${block.id}-${openId}`} />
            </section>
          ) : null}
          <div className="l2-accordion-panel">
            <div dangerouslySetInnerHTML={html(selected.description ?? selected.paragraph)} />
            {selected.media?.image && <ImageBlock block={{ ...block, items: [selected] }} assets={assets} />}
          </div>
        </AccordionPopout>
      )}
    </section>
    </div>
  );
}

function SourceTabs({
  block,
  onVisited,
  assets = {},
  measure = false,
  popoutAudio,
}: {
  block: SourceBlock;
  onVisited?: (id: string) => void;
  assets?: AssetMap;
  measure?: boolean;
  popoutAudio?: PopoutAudioConfig;
}) {
  return <Accordion block={block} onVisited={onVisited} className="l2-source-tabs" assets={assets} measure={measure} popoutAudio={popoutAudio} />;
}

function SourceSteps({
  block,
  onVisited,
  assets = {},
  measure = false,
  popoutAudio,
}: {
  block: SourceBlock;
  onVisited?: (id: string) => void;
  assets?: AssetMap;
  measure?: boolean;
  popoutAudio?: PopoutAudioConfig;
}) {
  const items = (block.items ?? []).filter((item: SourceBlock) => !item.isHidden);
  const { openId, setOpenId, selected, hasPopoutAudio, isCompleted, isReviewed, completeButton, openButton, allComplete } =
    usePopoutState(block.id, items, measure, onVisited, popoutAudio);

  return (
    <div className="l2-popout-stack-wrap">
      {items.length > 0 && !measure && <p className="l2-popout-stack-prompt" data-testid="popout-stack-prompt">Select each item below to learn more:</p>}
    <section
      className={`l2-block l2-steps${items.length >= 4 ? ' l2-accordion--columns' : ''}${measure ? ' l2-interaction-measure' : ''}`}
      data-testid={`steps-${block.id}`}
      data-complete={allComplete}
    >
      {items.map((item: SourceBlock, index: number) => {
        const id = item.id ?? `${block.id}-${index}`;
        const expanded = openId === id;
        const label = item.title || item.date || `Step ${index + 1}`;
        return (
          <div className="l2-accordion-item" key={id}>
            <button
              type="button"
              className="l2-accordion-trigger"
              aria-haspopup="dialog"
              aria-expanded={expanded}
              onClick={() => openButton(id)}
              data-reviewed={isReviewed(id) ? "true" : undefined}
              data-testid={`step-toggle-${id}`}
            >
              <span dangerouslySetInnerHTML={html(label)} />
              <span aria-hidden="true">{expanded ? <ChevronUp size={19} /> : <ChevronDown size={19} />}</span>
            </button>
          </div>
        );
      })}
      {!measure && selected && openId && (
        <AccordionPopout title={selected.title || selected.date || ''} onClose={() => setOpenId(null)}>
          {hasPopoutAudio && popoutAudio?.hasButtonClip(openId) ? (
            <div className="tbm-popout-audio" key={`audio-${openId}`} data-testid={`popout-audio-${openId}`}>
              {popoutAudio.renderAudio({
                id: openId,
                title: plainText(selected.title || selected.date),
                completed: isCompleted(openId),
                onComplete: () => completeButton(openId),
                onUnavailable: () => undefined,
              })}
            </div>
          ) : selected.media?.audio ? (
            <section className="l2-block l2-audio">
              <GoldAudioBar source={mediaUrl(selected.media.audio.key ?? selected.media.audio.url, assets)} blockId={`${block.id}-${openId}`} />
            </section>
          ) : null}
          <div className="l2-accordion-panel">
            {selected.media?.image && <ImageBlock block={{ ...block, items: [selected] }} assets={assets} />}
            {Boolean(plainText(selected.description)) && <div dangerouslySetInnerHTML={html(selected.description)} />}
          </div>
        </AccordionPopout>
      )}
    </section>
    </div>
  );
}

function Flashcards({
  block,
  onVisited,
  assets = {},
  measure = false,
  popoutAudio,
}: {
  block: SourceBlock;
  onVisited: (id: string) => void;
  assets?: AssetMap;
  measure?: boolean;
  popoutAudio?: PopoutAudioConfig;
}) {
  const items = block.items ?? [];
  const { openId, setOpenId, selected, hasPopoutAudio, isCompleted, isReviewed, completeButton, openButton, allComplete } =
    usePopoutState(block.id, items, measure, onVisited, popoutAudio);

  return (
    <div className="l2-popout-stack-wrap">
      {items.length > 0 && !measure && <p className="l2-popout-stack-prompt" data-testid="popout-stack-prompt">Select each item below to learn more:</p>}
    <section
      className={`l2-block l2-accordion l2-flashcards-accordion${items.length >= 4 ? ' l2-accordion--columns' : ''}${measure ? ' l2-interaction-measure' : ''}`}
      data-testid={`flashcards-${block.id}`}
      data-complete={allComplete}
    >
      {items.map((item: SourceBlock, index: number) => {
        const id = item.id ?? `${block.id}-${index}`;
        const front = item.front?.description ?? item.title ?? item.description ?? '';
        const expanded = openId === id;
        return (
          <div className="l2-accordion-item" key={id}>
            <button
              type="button"
              className="l2-accordion-trigger"
              aria-haspopup="dialog"
              aria-expanded={expanded}
              onClick={() => openButton(id)}
              data-reviewed={isReviewed(id) ? 'true' : undefined}
              data-testid={`flashcard-${id}`}
            >
              <span dangerouslySetInnerHTML={html(front)} />
              <span aria-hidden="true">{expanded ? <ChevronUp size={19} /> : <ChevronDown size={19} />}</span>
            </button>
          </div>
        );
      })}
      {!measure && selected && openId && (
        <AccordionPopout title={selected.front?.description ?? selected.title ?? ''} onClose={() => setOpenId(null)}>
          {hasPopoutAudio && popoutAudio?.hasButtonClip(openId) ? (
            <div className="tbm-popout-audio" key={`audio-${openId}`} data-testid={`popout-audio-${openId}`}>
              {popoutAudio.renderAudio({
                id: openId,
                title: plainText(selected.front?.description ?? selected.title),
                completed: isCompleted(openId),
                onComplete: () => completeButton(openId),
                onUnavailable: () => undefined,
              })}
            </div>
          ) : selected.media?.audio ? (
            <section className="l2-block l2-audio">
              <GoldAudioBar source={mediaUrl(selected.media.audio.key ?? selected.media.audio.url, assets)} blockId={`${block.id}-${openId}`} />
            </section>
          ) : null}
          <div className="l2-accordion-panel" dangerouslySetInnerHTML={html(selected.back?.description ?? selected.description)} />
        </AccordionPopout>
      )}
    </section>
    </div>
  );
}

function SortingActivity({ block, onComplete, measure = false }: { block: SourceBlock; onComplete: (id: string) => void; measure?: boolean }) {
  const rawItems: SourceBlock[] = block.items ?? [];
  const items = useMemo(() => (measure || rawItems.length < 2 ? rawItems : shuffleItems(rawItems)), [block.id, measure]);
  const piles = block.piles ?? [];
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const [correct, setCorrect] = useState(false);
  const retry = () => { setAssignments({}); setFeedback(''); setCorrect(false); };
  const check = () => {
    const isCorrect = items.length > 0 && items.every((item: SourceBlock) => assignments[item.id] === String(item.pileId));
    setCorrect(isCorrect);
    setFeedback(formatKcFeedback(isCorrect ? 'All items are grouped correctly.' : 'Some items are in a different group. Review your selections and try again.', isCorrect));
    if (isCorrect) { onComplete(block.id); items.forEach((item: SourceBlock) => onComplete(item.id)); }
  };
  return (
    <section className="l2-block l2-sort-activity" data-testid={`sorting-${block.id}`} data-complete={correct}>
      <ol className="l2-block l2-list">
        {items.map((item: SourceBlock, index: number) => (
          <li className="l2-list-item l2-sort-item" key={item.id ?? index}>
            <span className="l2-list-number" aria-label={`Item ${index + 1}`}>{index + 1}</span>
            <div className="l2-sort-content">
              <div dangerouslySetInnerHTML={html(item.title)} />
              <select
                className="l2-match-select"
                aria-label={`Group for ${plainText(item.title)}`}
                value={assignments[item.id] ?? ''}
                disabled={correct}
                onChange={(event) => {
                  setAssignments((current) => ({ ...current, [item.id]: event.target.value }));
                  setFeedback('');
                }}
              >
                <option value="">Select a group</option>
                {piles.map((pile: SourceBlock) => <option key={pile.id} value={String(pile.id)}>{pile.title}</option>)}
              </select>
            </div>
          </li>
        ))}
      </ol>
      <div className="l2-check-actions">
        <button type="button" className="l2-btn" disabled={correct || items.some((item: SourceBlock) => !assignments[item.id])} onClick={check} data-testid={`check-sorting-${block.id}`}>
          Submit
        </button>
        {feedback && !correct && (
          <button type="button" className="l2-btn l2-btn--secondary" onClick={retry} data-testid={`retry-sorting-${block.id}`}>
            <RotateCcw size={13} />
            Retry
          </button>
        )}
      </div>
      {feedback && <p className={`l2-feedback ${correct ? 'l2-feedback--correct' : 'l2-feedback--incorrect'}`} data-correct={correct} role="status">{feedback}</p>}
    </section>
  );
}

function useScrollSlideTop(id: string | undefined, measure?: boolean) {
  const ref = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (measure) return;
    const scroller = ref.current?.closest('.l2-body, .da62-fit-box') as HTMLElement | null;
    if (scroller) {
      scroller.scrollTop = 0;
      requestAnimationFrame(() => { scroller.scrollTop = 0; });
    }
  }, [id, measure]);
  return ref;
}

function MultipleChoiceCheck({
  block,
  onComplete,
  useSourceFeedbackMode,
  measure,
}: {
  block: SourceBlock;
  onComplete?: (id: string) => void;
  useSourceFeedbackMode: boolean;
  measure: boolean;
}) {
  const question = block.items?.[0] ?? {};
  const sourceAnswers = question.answers ?? [];
  const answers = useMemo(
    () => (measure || sourceAnswers.length <= 2 ? sourceAnswers : shuffleItems(sourceAnswers)),
    [block.id, measure]
  );
  const [selected, setSelected] = useState('');
  const [feedback, setFeedback] = useState(measure ? longestFeedback(question) : '');
  const [correct, setCorrect] = useState(false);
  const kcRef = useScrollSlideTop(block.id, measure);

  const submit = () => {
    const answer = sourceAnswers.find((entry: SourceBlock) => entry.id === selected);
    if (!answer) return;
    const isCorrect = Boolean(answer.correct);
    setCorrect(isCorrect);
    const fallbackFeedback = isCorrect ? question.feedbackCorrect : question.feedbackIncorrect;
    const sourceFeedback = question.feedback ?? fallbackFeedback ?? answer.feedback ?? '';
    const preferQuestionFeedback = useSourceFeedbackMode || String(question.feedbackType || '').toUpperCase() === 'ANY';
    setFeedback(formatKcFeedback(preferQuestionFeedback ? sourceFeedback : (answer.feedback ?? sourceFeedback), isCorrect));
    if (isCorrect) onComplete?.(block.id);
  };
  const retry = () => { setSelected(''); setFeedback(''); setCorrect(false); };

  return (
    <section ref={kcRef} className="l2-block l2-check" data-testid={`knowledge-check-${block.id}`} data-complete={correct}>
      <h2 className="l2-check-title" dangerouslySetInnerHTML={html(question.title)} />
      <div className="l2-choices" role="radiogroup" aria-label={plainText(question.title)}>
        {answers.map((answer: SourceBlock, idx: number) => (
          <label className="l2-choice" key={answer.id} data-testid={`choice-${answer.id}`}>
            <input
              type="radio"
              name={`question-${block.id}`}
              value={answer.id}
              checked={selected === answer.id}
              disabled={correct}
              onChange={() => { setSelected(answer.id); setFeedback(''); setCorrect(false); }}
              data-testid={`choice-input-${answer.id}`}
            />
            {answers.length >= 3 && <span className="l2-choice-letter">{String.fromCharCode(65 + idx)}.</span>}
            <span dangerouslySetInnerHTML={html(answers.length >= 3 ? stripChoiceLetterPrefix(answer.title) : answer.title)} />
          </label>
        ))}
      </div>
      <div className="l2-check-actions">
        <button type="button" className="l2-btn" onClick={submit} disabled={!selected || correct} data-testid={`check-answer-${block.id}`}>
          Submit
        </button>
        {feedback && !correct && (
          <button type="button" className="l2-btn l2-btn--secondary" onClick={retry} data-testid={`retry-answer-${block.id}`}>
            <RotateCcw size={13} />
            Retry
          </button>
        )}
      </div>
      {feedback && (
        <div className={`l2-feedback ${correct ? 'l2-feedback--correct' : 'l2-feedback--incorrect'}`} data-correct={correct} role="status" data-testid={`feedback-${block.id}`} dangerouslySetInnerHTML={html(feedback)} />
      )}
    </section>
  );
}

function MultipleResponseCheck({ block, onComplete, measure }: { block: SourceBlock; onComplete?: (id: string) => void; measure: boolean }) {
  const question = block.items?.[0] ?? {};
  const sourceAnswers = question.answers ?? [];
  const answers = useMemo(
    () => (measure || sourceAnswers.length <= 2 ? sourceAnswers : shuffleItems(sourceAnswers)),
    [block.id, measure]
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState(measure ? longestFeedback(question) : '');
  const [correct, setCorrect] = useState(false);
  const kcRef = useScrollSlideTop(block.id, measure);

  const toggle = (id: string) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
    setFeedback('');
    setCorrect(false);
  };
  const submit = () => {
    const expected = sourceAnswers.filter((entry: SourceBlock) => entry.correct).map((entry: SourceBlock) => entry.id);
    const isCorrect = expected.length === selected.length && expected.every((id: string) => selected.includes(id));
    setCorrect(isCorrect);
    const raw = isCorrect ? question.feedbackCorrect ?? question.feedback ?? 'All correct answers selected.' : question.feedbackIncorrect ?? question.feedback ?? 'Review the selections and try again.';
    setFeedback(formatKcFeedback(raw, isCorrect));
    if (isCorrect) onComplete?.(block.id);
  };
  const retry = () => { setSelected([]); setFeedback(''); setCorrect(false); };
  const titleAlreadyHasPrompt = /select all that apply/i.test(plainText(question.title));

  return (
    <section ref={kcRef} className="l2-block l2-check" data-testid={`knowledge-check-${block.id}`} data-complete={correct}>
      <h2 className="l2-check-title" dangerouslySetInnerHTML={html(question.title)} />
      {!titleAlreadyHasPrompt && <p className="l2-check-prompt">Select all that apply.</p>}
      <div className="l2-choices" role="group" aria-label={plainText(question.title)}>
        {answers.map((answer: SourceBlock, idx: number) => (
          <label className="l2-choice" key={answer.id} data-testid={`choice-${answer.id}`}>
            <input type="checkbox" checked={selected.includes(answer.id)} disabled={correct} onChange={() => toggle(answer.id)} data-testid={`choice-input-${answer.id}`} />
            {answers.length >= 3 && <span className="l2-choice-letter">{String.fromCharCode(65 + idx)}.</span>}
            <span dangerouslySetInnerHTML={html(answers.length >= 3 ? stripChoiceLetterPrefix(answer.title) : answer.title)} />
          </label>
        ))}
      </div>
      <div className="l2-check-actions">
        <button type="button" className="l2-btn" onClick={submit} disabled={!selected.length || correct} data-testid={`check-answer-${block.id}`}>
          Submit
        </button>
        {feedback && !correct && (
          <button type="button" className="l2-btn l2-btn--secondary" onClick={retry} data-testid={`retry-answer-${block.id}`}>
            <RotateCcw size={13} />
            Retry
          </button>
        )}
      </div>
      {feedback && (
        <div className={`l2-feedback ${correct ? 'l2-feedback--correct' : 'l2-feedback--incorrect'}`} data-correct={correct} role="status" data-testid={`feedback-${block.id}`} dangerouslySetInnerHTML={html(feedback)} />
      )}
    </section>
  );
}

function MatchingCheck({ block, onComplete, measure }: { block: SourceBlock; onComplete?: (id: string) => void; measure: boolean }) {
  const question = block.items?.[0] ?? {};
  const pairs = question.answers ?? [];
  const options = useMemo(
    () => (measure ? pairs.map((p: SourceBlock) => p.matchTitle) : shuffleItems(pairs.map((p: SourceBlock) => p.matchTitle))),
    [block.id, measure]
  );
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState(measure ? longestFeedback(question) : '');
  const [correct, setCorrect] = useState(false);

  const submit = () => {
    const isCorrect = pairs.every((pair: SourceBlock) => selections[pair.id] === pair.matchTitle);
    setCorrect(isCorrect);
    const raw = isCorrect ? question.feedbackCorrect ?? question.feedback ?? 'All matches are correct.' : question.feedbackIncorrect ?? question.feedback ?? 'Review the matches and try again.';
    setFeedback(formatKcFeedback(raw, isCorrect));
    if (isCorrect) onComplete?.(block.id);
  };
  const retry = () => { setSelections({}); setFeedback(''); setCorrect(false); };

  return (
    <section className="l2-block l2-check" data-testid={`knowledge-check-${block.id}`} data-complete={correct}>
      <h2 className="l2-check-title" dangerouslySetInnerHTML={html(question.title)} />
      <div className="l2-match-list">
        {pairs.map((pair: SourceBlock) => (
          <label className="l2-match-row" key={pair.id}>
            <span className="l2-match-term" dangerouslySetInnerHTML={html(pair.title)} />
            <select
              className="l2-match-select"
              value={selections[pair.id] ?? ''}
              disabled={correct}
              onChange={(event) => { setSelections((cur) => ({ ...cur, [pair.id]: event.target.value })); setFeedback(''); setCorrect(false); }}
            >
              <option value="">Select match</option>
              {options.map((opt: string) => <option key={opt} value={opt}>{plainText(opt)}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className="l2-check-actions">
        <button type="button" className="l2-btn" onClick={submit} disabled={Object.keys(selections).length < pairs.length || correct} data-testid={`check-matches-${block.id}`}>
          Submit
        </button>
        {feedback && !correct && (
          <button type="button" className="l2-btn l2-btn--secondary" onClick={retry} data-testid={`retry-matches-${block.id}`}>
            <RotateCcw size={13} />
            Retry
          </button>
        )}
      </div>
      {feedback && (
        <div className={`l2-feedback ${correct ? 'l2-feedback--correct' : 'l2-feedback--incorrect'}`} data-correct={correct} role="status" dangerouslySetInnerHTML={html(feedback)} />
      )}
    </section>
  );
}

export function AccordionPageProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

const RiseAssetContext = createContext<AssetMap>({});

export function RiseAssetProvider({ assets, urls, assetUrls, children }: { [key: string]: any; assets?: AssetMap; urls?: AssetMap; assetUrls?: AssetMap; children: ReactNode }) {
  const value = assets || urls || assetUrls || {};
  return <RiseAssetContext.Provider value={value}>{children}</RiseAssetContext.Provider>;
}

export const shouldShowCompletionHint = (..._args: any[]) => false;
export const sanitizePresentationHtml = cleanPresentationHtml;
export const sanitizePresentationText = cleanPresentationHtml;

const RISE_PLACEHOLDER_HEADINGS = new Set([
  'heading',
  'subheading',
  'paragraph',
  'title',
  'subtitle',
  'add a heading',
  'add a title',
  'click to edit',
  'finding a way',
  'where the road leads',
]);

function isPlaceholderHeading(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const plain = raw.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  return !plain || RISE_PLACEHOLDER_HEADINGS.has(plain);
}

export function cleanPresentationHtml(html: string): string {
  return String(html || '')
    .replace(/\s*Jami\s*,?\s*please\s+create\s+(?:an?\s+)?audio\s+file\s+for\s+this\s+section\.?\s*/gi, '').replace(/\s*(?:click|select)\s+each\s+\+(?:\s+sign)?\s+below\s+to\s+learn\s+more\.?/gi, '').replace(/\s*click\s+the\s+arrow\s+above\s+for\s+an\s+audio\s+version\s+of\s+this\s+section\.?/gi, '').replace(/\s*complete\s+the\s+content\s+above\s+before\s+moving\s+on\.?/gi, '');
}

export function RiseImage({ block, assets, mediaUrls, src, alt = '', caption }: { [key: string]: any; block?: SourceBlock; assets?: AssetMap; mediaUrls?: AssetMap; src?: string; alt?: string; caption?: string }) {
  const ctxAssets = useContext(RiseAssetContext);
  const resolved = { ...ctxAssets, ...(assets || {}), ...(mediaUrls || {}) };
  if (block) return <ImageBlock block={block} assets={resolved} />;
  if (!src) return null;
  return <ImageBlock block={{ id: src, type: 'image', variant: 'centered', items: [{ id: src, media: { image: { src, alt } as any }, caption }] }} assets={resolved} />;
}

export function LockedTopAudioBar(props: {
  [key: string]: any;
  src?: string;
  url?: string;
  source?: string;
  slideKey?: string;
  clipKey?: string;
  blockId?: string;
  alreadyCompleted?: boolean;
  completed?: boolean;
  voUnlocked?: boolean;
  onComplete?: (...args: any[]) => void;
  onAudioComplete?: (...args: any[]) => void;
  onVoComplete?: (...args: any[]) => void;
}) {
  const audioSrc = props.source || props.src || props.url || '';
  if (!audioSrc) return null;
  const id = props.slideKey || props.clipKey || props.blockId || audioSrc;
  return (
    <GoldAudioBar
      source={audioSrc}
      blockId={id}
      voUnlocked={Boolean(props.alreadyCompleted ?? props.completed ?? props.voUnlocked)}
      onVoComplete={() => {
        props.onComplete?.(id);
        props.onAudioComplete?.(id);
        props.onVoComplete?.(id);
      }}
    />
  );
}

export function RiseBlock({
  block,
  markVisited,
  assetUrls: propAssetUrls,
  mediaUrls,
  assets: propAssets,
  audioDurations: _audioDurations,
  stripParagraphTags: _stripParagraphTags,
  randomizeChoices: _randomizeChoices,
  randomizeAnswers: _randomizeAnswers,
  renderGallery: _renderGallery,
  compactNotes: _compactNotes,
  showListenButton: _showListenButton,
  useSourceFeedbackMode = false,
  measure = false,
  voUnlocked = false,
  alreadyCompleted = false,
  hideAudio = false,
  onVoComplete,
  onAudioComplete,
  popoutAudio,
  buttonAudio,
  overrideRanges,
  autoPlay = true,
  audioRefCallback,
  onAudioPlay,
  onClipEnded,
  trackLabel,
}: {
  block: SourceBlock;
  markVisited: (id: string) => void;
  assetUrls?: AssetMap;
  mediaUrls?: AssetMap;
  assets?: AssetMap;
  audioDurations?: Record<string, number | string>;
  stripParagraphTags?: boolean;
  randomizeChoices?: boolean;
  randomizeAnswers?: boolean;
  renderGallery?: boolean;
  compactNotes?: boolean;
  showListenButton?: boolean;
  renderAccordionItem?: any;
  renderTextAside?: boolean;
  popoutAudioByItemId?: any;
  [key: string]: any;
  useSourceFeedbackMode?: boolean;
  measure?: boolean;
  voUnlocked?: boolean;
  alreadyCompleted?: boolean;
  hideAudio?: boolean;
  onVoComplete?: (id: string) => void;
  onAudioComplete?: () => void;
  popoutAudio?: PopoutAudioConfig;
  buttonAudio?: ButtonAudioConfig;
  overrideRanges?: VoRange[];
  autoPlay?: boolean;
  audioRefCallback?: (el: HTMLAudioElement | null) => void;
  onAudioPlay?: () => void;
  onClipEnded?: () => void;
  trackLabel?: string;
}) {
  const ctxAssets = useContext(RiseAssetContext);
  const assetUrls: AssetMap = propAssetUrls ?? mediaUrls ?? propAssets ?? ctxAssets ?? {};
  const effectivePopoutAudio: PopoutAudioConfig | undefined = useMemo(() => {
    if (popoutAudio) return popoutAudio;
    if (!buttonAudio) return undefined;
    return {
      hasButtonClip: (id: string) => Boolean(buttonAudio.ranges[id]),
      isButtonCompleted: (id: string) => buttonAudio.completed.has(id),
      completedIds: buttonAudio.completed,
      onPopoutOpenChange: (open: boolean) => {
        if (!open) buttonAudio.onClose?.();
      },
      renderAudio: ({ id, title, completed, onComplete, onUnavailable }) => {
        const range = buttonAudio.ranges[id];
        if (!range) return null;
        return (
          <ButtonRangeAudioBar
            id={id}
            title={title}
            source={buttonAudio.source}
            range={range}
            completed={completed}
            onPlay={() => {
              buttonAudio.onSelect?.(id);
              buttonAudio.onPlay?.(id);
            }}
            onComplete={() => {
              buttonAudio.onEnded?.(id);
              onComplete();
            }}
            onUnavailable={onUnavailable}
          />
        );
      },
    };
  }, [popoutAudio, buttonAudio]);
  switch (block.type) {
    case 'preflightPair':
      return <section className={`tbm-preflight-sections ${block.sections.length > 1 ? 'tbm-preflight-sections--paired' : ''} ${block.continuationLayout ? 'tbm-procedure-continuation' : ''}`}>
        {block.sections.map((section: SourceBlock[]) => <div data-preflight-column key={section[0].id}>
          {section.map((child: SourceBlock) => <div data-source-block={child.sourceId ?? child.id} key={child.id}>
            <RiseBlock block={child} markVisited={markVisited} assetUrls={assetUrls}
              useSourceFeedbackMode={useSourceFeedbackMode} measure={measure}
              voUnlocked={voUnlocked} onVoComplete={onVoComplete} popoutAudio={effectivePopoutAudio} />
          </div>)}
        </div>)}
      </section>;
    case 'text':
      return <TextBlock block={block} />;
    case 'list':
      return <ListBlock block={block} measure={measure} />;
    case 'image':
      return block.family === 'gallery' ? <ImageGallery block={block} assets={assetUrls} /> : <ImageBlock block={block} assets={assetUrls} />;
    case 'multimedia':
      if (hideAudio && block.variant === 'audio') return null;
      return <Multimedia block={block} assets={assetUrls} measure={measure} voUnlocked={Boolean(voUnlocked || alreadyCompleted)} onVoComplete={(id) => { onVoComplete?.(id); onAudioComplete?.(); }} overrideRanges={overrideRanges} autoPlay={autoPlay} audioRefCallback={audioRefCallback} onAudioPlay={onAudioPlay} onClipEnded={onClipEnded ? () => { onClipEnded(); onAudioComplete?.(); } : undefined} trackLabel={trackLabel} />;
    case 'interactive':
      if (block.variant === 'button') return <SourceLinkButtons block={block} />;
      if (block.variant === 'accordion') return <Accordion block={block} onVisited={markVisited} assets={assetUrls} measure={measure} popoutAudio={effectivePopoutAudio} />;
      if (block.family === 'flashcard') return <Flashcards block={block} onVisited={markVisited} assets={assetUrls} measure={measure} popoutAudio={effectivePopoutAudio} />;
      if (block.variant === 'tabs') return <SourceTabs block={block} onVisited={markVisited} assets={assetUrls} measure={measure} popoutAudio={effectivePopoutAudio} />;
      if (block.variant === 'process' || block.variant === 'timeline') return <SourceSteps block={block} onVisited={markVisited} assets={assetUrls} measure={measure} popoutAudio={effectivePopoutAudio} />;
      if (block.variant === 'sorting') return <SortingActivity block={block} onComplete={markVisited} measure={measure} />;
      return null;
    case 'knowledgeCheck': {
      const variant = String(block.variant ?? '').toLowerCase();
      if (variant === 'multiple choice') return <MultipleChoiceCheck block={block} onComplete={markVisited} useSourceFeedbackMode={useSourceFeedbackMode} measure={measure} />;
      if (variant === 'multiple response') return <MultipleResponseCheck block={block} onComplete={markVisited} measure={measure} />;
      if (variant === 'matching') return <MatchingCheck block={block} onComplete={markVisited} measure={measure} />;
      return null;
    }
    default:
      return null;
  }
}
