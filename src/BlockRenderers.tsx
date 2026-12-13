import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import AccordionPopout from './AccordionPopout';
import GoldAudioBar from './GoldAudioBar';

export type SourceBlock = Record<string, any>;
export type AssetMap = Record<string, string>;

export function shuffleItems<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const html = (value?: string) => ({ __html: value ?? '' });
const plainText = (value?: string) =>
  (value ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const filename = (key: string) => decodeURIComponent(key.split('/').pop() ?? key);

function mediaUrl(key: string | undefined, assets: AssetMap) {
  if (!key) return '';
  if (/^(https?:|data:|blob:)/i.test(key)) return key;
  const name = filename(key);
  return assets[key] ?? assets[name] ?? key;
}

export function formatKcFeedback(raw: string, isCorrect: boolean): string {
  const trimmed = (raw || '').trim();
  const prefix = isCorrect ? 'Correct.' : 'Incorrect.';
  if (!trimmed) return prefix;
  const plain = trimmed.replace(/<[^>]+>/g, '').trim();
  if (/^(correct|incorrect)\b/i.test(plain)) return trimmed;
  if (/^<p\b[^>]*>/i.test(trimmed)) return trimmed.replace(/^(<p\b[^>]*>)/i, `$1${prefix} `);
  return `${prefix} ${trimmed}`;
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
  const item = block.items?.[0] ?? {};
  const heading = item.heading ?? item.title;
  const body = item.paragraph ?? item.description;
  const isImpact = block.variant === 'heading' || block.variant === 'subheading' || block.variant === 'statement';
  return (
    <section className={`l2-block l2-text${isImpact ? ' l2-text--impact' : ''}`}>
      {heading && <h2 className="l2-heading" dangerouslySetInnerHTML={html(heading)} />}
      {body && <div className="l2-body-html" dangerouslySetInnerHTML={html(body)} />}
    </section>
  );
}

function ListBlock({ block, measure }: { block: SourceBlock; measure?: boolean }) {
  const items = block.items ?? [];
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
    <section className="l2-block l2-list">
      <ul className="l2-list-items">
        {items.map((item: SourceBlock, index: number) => (
          <li className="l2-list-item" key={item.id ?? index} dangerouslySetInnerHTML={html(item.paragraph ?? item.description ?? item.title)} />
        ))}
      </ul>
    </section>
  );
}

function ImageBlock({ block, assets }: { block: SourceBlock; assets: AssetMap }) {
  const item = block.items?.[0] ?? {};
  const media = item.media?.image ?? item.media;
  const src = mediaUrl(media?.key ?? media?.url ?? item.src, assets);
  const [zoomed, setZoomed] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  if (!src) return null;
  return (
    <figure className="l2-block l2-image">
      <button
        ref={btnRef}
        className="l2-image-button"
        type="button"
        onClick={() => block.settings?.zoomOnClick !== false && setZoomed(true)}
        aria-label="Open image"
      >
        <img src={src} alt={plainText(item.alt ?? item.caption)} loading="lazy" />
      </button>
      {item.caption && <figcaption className="l2-caption" dangerouslySetInnerHTML={html(item.caption)} />}
      {zoomed &&
        createPortal(
          <button className="l2-image-zoom" type="button" onClick={() => setZoomed(false)} aria-label="Close image">
            <img src={src} alt={plainText(item.alt ?? item.caption)} />
          </button>,
          btnRef.current?.closest('dialog') ?? document.body
        )}
    </figure>
  );
}

function ImageGallery({ block, assets }: { block: SourceBlock; assets: AssetMap }) {
  return (
    <div className="l2-block l2-gallery">
      {(block.items ?? []).map((item: SourceBlock, index: number) => (
        <ImageBlock key={item.id ?? index} block={{ ...block, items: [item] }} assets={assets} />
      ))}
    </div>
  );
}

function Multimedia({
  block,
  assets,
  measure,
  voUnlocked = false,
  onVoComplete,
}: {
  block: SourceBlock;
  assets: AssetMap;
  measure: boolean;
  voUnlocked?: boolean;
  onVoComplete?: (id: string) => void;
}) {
  const item = block.items?.[0];
  const isVideo = block.variant === 'video';
  const media = item?.media?.[isVideo ? 'video' : 'audio'] ?? item?.media;
  const key = media?.key ?? media?.url;
  const [failed, setFailed] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [usingAlternate, setUsingAlternate] = useState(false);
  if (!key) return null;
  const primarySource = mediaUrl(key, assets);
  const alternateSource = media?.url && media.url !== key ? mediaUrl(media.url, assets) : '';
  const source = usingAlternate && alternateSource ? alternateSource : primarySource;
  const mediaError = () => {
    if (alternateSource && !usingAlternate) setUsingAlternate(true);
    else setFailed(true);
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
  return (
    <section className="l2-block l2-audio">
      <GoldAudioBar source={source} blockId={block.id} measure={measure} voUnlocked={voUnlocked} onVoComplete={onVoComplete} onError={mediaError} />
      {failed && <p className="l2-media-error" role="alert">Audio unavailable.</p>}
    </section>
  );
}

function Accordion({
  block,
  onVisited,
  className = '',
  assets = {},
  measure = false,
}: {
  block: SourceBlock;
  onVisited?: (id: string) => void;
  className?: string;
  assets?: AssetMap;
  measure?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [visited, setVisited] = useState<string[]>([]);
  const items = block.items ?? [];
  const toggle = (id: string) => {
    const next = open === id ? null : id;
    setOpen(next);
    if (next && !visited.includes(id)) {
      setVisited((current) => [...current, id]);
      onVisited?.(id);
    }
  };
  const selected = items.find((item: SourceBlock, index: number) => (item.id ?? `${block.id}-${index}`) === open);
  return (
    <section
      className={`l2-block l2-accordion tbm-popout-tabs ${items.length >= 4 ? 'tbm-popout-tabs--columns' : ''} ${className}`}
      data-testid={`accordion-${block.id}`}
      data-complete={visited.length === items.length}
    >
      {items.map((item: SourceBlock, index: number) => {
        const id = item.id ?? `${block.id}-${index}`;
        const expanded = open === id;
        return (
          <div className="l2-accordion-item" key={id}>
            <button
              type="button"
              className="l2-accordion-trigger"
              aria-haspopup="dialog"
              aria-expanded={expanded}
              onClick={() => toggle(id)}
              data-testid={`accordion-toggle-${id}`}
            >
              <span dangerouslySetInnerHTML={html(item.title)} />
              <span aria-hidden="true">{expanded ? <ChevronUp size={19} /> : <ChevronDown size={19} />}</span>
            </button>
          </div>
        );
      })}
      {!measure && selected && (
        <AccordionPopout title={selected.title ?? ''} onClose={() => setOpen(null)}>
          <div className="l2-accordion-panel">
            {selected.media?.audio && (
              <section className="l2-block l2-audio">
                <GoldAudioBar source={mediaUrl(selected.media.audio.key ?? selected.media.audio.url, assets)} blockId={`${block.id}-${selected.id}`} />
              </section>
            )}
            <div dangerouslySetInnerHTML={html(selected.description ?? selected.paragraph)} />
            {selected.media?.image && <ImageBlock block={{ ...block, items: [selected] }} assets={assets} />}
          </div>
        </AccordionPopout>
      )}
    </section>
  );
}

function Flashcards({ block, onVisited }: { block: SourceBlock; onVisited: (id: string) => void }) {
  const [revealed, setRevealed] = useState<string[]>([]);
  const [visited, setVisited] = useState<string[]>([]);
  return (
    <section className="l2-block l2-flashcards" data-testid={`flashcards-${block.id}`} data-complete={visited.length === (block.items?.length ?? 0)}>
      {(block.items ?? []).map((item: SourceBlock, index: number) => {
        const id = item.id ?? `${block.id}-${index}`;
        const shown = revealed.includes(id);
        const copy = shown ? item.back?.description : item.front?.description;
        return (
          <button
            className="l2-flashcard"
            type="button"
            key={id}
            aria-pressed={shown}
            onClick={() => {
              setRevealed((cur) => (cur.includes(id) ? cur.filter((e) => e !== id) : [...cur, id]));
              if (!visited.includes(id)) {
                setVisited((cur) => [...cur, id]);
                onVisited(id);
              }
            }}
            data-testid={`flashcard-${id}`}
            dangerouslySetInnerHTML={html(copy ?? item.description ?? item.title)}
          />
        );
      })}
    </section>
  );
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

  const submit = () => {
    const answer = sourceAnswers.find((entry: SourceBlock) => entry.id === selected);
    if (!answer) return;
    const isCorrect = Boolean(answer.correct);
    setCorrect(isCorrect);
    const fallbackFeedback = isCorrect ? question.feedbackCorrect : question.feedbackIncorrect;
    const sourceFeedback = question.feedback ?? fallbackFeedback ?? answer.feedback ?? '';
    setFeedback(formatKcFeedback(useSourceFeedbackMode ? sourceFeedback : answer.feedback ?? sourceFeedback, isCorrect));
    if (isCorrect) onComplete?.(block.id);
  };
  const retry = () => {
    setSelected('');
    setFeedback('');
    setCorrect(false);
  };

  return (
    <section className="l2-block l2-check" data-testid={`knowledge-check-${block.id}`} data-complete={correct}>
      <h2 className="l2-check-title" dangerouslySetInnerHTML={html(question.title)} />
      <div className="l2-choices" role="radiogroup" aria-label={plainText(question.title)}>
        {answers.map((answer: SourceBlock) => (
          <label className="l2-choice" key={answer.id} data-testid={`choice-${answer.id}`}>
            <input
              type="radio"
              name={`question-${block.id}`}
              value={answer.id}
              checked={selected === answer.id}
              disabled={correct}
              onChange={() => {
                setSelected(answer.id);
                setFeedback('');
                setCorrect(false);
              }}
              data-testid={`choice-input-${answer.id}`}
            />
            <span dangerouslySetInnerHTML={html(answer.title)} />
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
        <div className={`l2-feedback ${correct ? 'l2-feedback--correct' : 'l2-feedback--incorrect'}`} role="status" dangerouslySetInnerHTML={html(feedback)} />
      )}
    </section>
  );
}

function MultipleResponseCheck({
  block,
  onComplete,
  measure,
}: {
  block: SourceBlock;
  onComplete?: (id: string) => void;
  measure: boolean;
}) {
  const question = block.items?.[0] ?? {};
  const sourceAnswers = question.answers ?? [];
  const answers = useMemo(
    () => (measure || sourceAnswers.length <= 2 ? sourceAnswers : shuffleItems(sourceAnswers)),
    [block.id, measure]
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState(measure ? longestFeedback(question) : '');
  const [correct, setCorrect] = useState(false);
  const titleAlreadySaysSelectAll = /select all that apply/i.test(plainText(question.title));

  const submit = () => {
    const expected = sourceAnswers.filter((a: SourceBlock) => a.correct).map((a: SourceBlock) => a.id).sort();
    const chosen = [...selected].sort();
    const isCorrect = expected.length === chosen.length && expected.every((id: string, i: number) => id === chosen[i]);
    setCorrect(isCorrect);
    const raw = question.feedback ?? (isCorrect ? question.feedbackCorrect : question.feedbackIncorrect) ?? '';
    setFeedback(formatKcFeedback(raw, isCorrect));
    if (isCorrect) onComplete?.(block.id);
  };
  const retry = () => {
    setSelected([]);
    setFeedback('');
    setCorrect(false);
  };

  return (
    <section className="l2-block l2-check" data-testid={`knowledge-check-${block.id}`} data-complete={correct}>
      <h2 className="l2-check-title" dangerouslySetInnerHTML={html(question.title)} />
      {!titleAlreadySaysSelectAll && <p className="l2-check-prompt">Select all that apply.</p>}
      <div className="l2-choices">
        {answers.map((answer: SourceBlock) => (
          <label className="l2-choice" key={answer.id} data-testid={`choice-${answer.id}`}>
            <input
              type="checkbox"
              checked={selected.includes(answer.id)}
              disabled={correct}
              onChange={() => {
                setSelected((cur) => (cur.includes(answer.id) ? cur.filter((id) => id !== answer.id) : [...cur, answer.id]));
                setFeedback('');
                setCorrect(false);
              }}
              data-testid={`choice-input-${answer.id}`}
            />
            <span dangerouslySetInnerHTML={html(answer.title)} />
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
        <div className={`l2-feedback ${correct ? 'l2-feedback--correct' : 'l2-feedback--incorrect'}`} role="status" dangerouslySetInnerHTML={html(feedback)} />
      )}
    </section>
  );
}

function MatchingCheck({ block, onComplete, measure }: { block: SourceBlock; onComplete?: (id: string) => void; measure: boolean }) {
  const question = block.items?.[0] ?? {};
  const pairs = question.answers ?? [];
  const sourceChoices = pairs.map((pair: SourceBlock) => plainText(pair.matchTitle));
  const choices = useMemo(() => (measure ? sourceChoices : shuffleItems(sourceChoices)), [block.id, measure]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState(measure ? longestFeedback(question) : '');
  const [correct, setCorrect] = useState(false);

  const check = () => {
    const isCorrect = pairs.every((pair: SourceBlock) => values[pair.id] === plainText(pair.matchTitle));
    setCorrect(isCorrect);
    const raw = question.feedback ?? (isCorrect ? question.feedbackCorrect : question.feedbackIncorrect) ?? '';
    setFeedback(formatKcFeedback(raw, isCorrect));
    if (isCorrect) onComplete?.(block.id);
  };
  const retry = () => {
    setValues({});
    setFeedback('');
    setCorrect(false);
  };

  return (
    <section className="l2-block l2-check" data-testid={`knowledge-check-${block.id}`} data-complete={correct}>
      <h2 className="l2-check-title" dangerouslySetInnerHTML={html(question.title)} />
      <div className="l2-matching">
        {pairs.map((pair: SourceBlock) => (
          <label className="l2-match-row" key={pair.id}>
            <span dangerouslySetInnerHTML={html(pair.title)} />
            <select
              value={values[pair.id] ?? ''}
              disabled={correct}
              onChange={(e) => {
                setValues((cur) => ({ ...cur, [pair.id]: e.target.value }));
                setFeedback('');
                setCorrect(false);
              }}
            >
              <option value="">Select match</option>
              {choices.map((choice: string, index: number) => (
                <option key={`${pair.id}-${index}`} value={choice}>
                  {choice}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="l2-check-actions">
        <button
          type="button"
          className="l2-btn"
          onClick={check}
          disabled={!pairs.length || pairs.some((pair: SourceBlock) => !values[pair.id]) || correct}
          data-testid={`check-matches-${block.id}`}
        >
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
        <div className={`l2-feedback ${correct ? 'l2-feedback--correct' : 'l2-feedback--incorrect'}`} role="status" dangerouslySetInnerHTML={html(feedback)} />
      )}
    </section>
  );
}

export function RiseBlock({
  block,
  markVisited,
  assetUrls = {},
  useSourceFeedbackMode = false,
  measure = false,
  voUnlocked = false,
  onVoComplete,
}: {
  block: SourceBlock;
  markVisited: (id: string) => void;
  assetUrls?: AssetMap;
  useSourceFeedbackMode?: boolean;
  measure?: boolean;
  voUnlocked?: boolean;
  onVoComplete?: (id: string) => void;
}) {
  switch (block.type) {
    case 'text':
      return <TextBlock block={block} />;
    case 'list':
      return <ListBlock block={block} measure={measure} />;
    case 'image':
      return block.family === 'gallery' ? <ImageGallery block={block} assets={assetUrls} /> : <ImageBlock block={block} assets={assetUrls} />;
    case 'multimedia':
      return <Multimedia block={block} assets={assetUrls} measure={measure} voUnlocked={voUnlocked} onVoComplete={onVoComplete} />;
    case 'interactive':
      if (block.variant === 'accordion') return <Accordion block={block} onVisited={markVisited} assets={assetUrls} measure={measure} />;
      if (block.family === 'flashcard') return <Flashcards block={block} onVisited={markVisited} />;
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
