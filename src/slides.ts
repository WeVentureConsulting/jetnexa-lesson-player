import type { SourceBlock } from './BlockRenderers';

export type LessonRecord = { title: string; items: SourceBlock[] };

export type GoldSlideGroup = {
  blocks: SourceBlock[];
  boundary?: SourceBlock;
  lessonNumber: number;
  lessonTitle: string;
};

/**
 * Locked Gold Standard Prohibited-Copy Sanitizer:
 * Universally removes Rise 360 user-command OST ("Click each + below...",
 * "Select each + sign...", "Flip each card below...", "Select the arrows below...",
 * "Click the arrow above...", "Complete the content above...") across all modules.
 */
const RISE_PLACEHOLDER_RE = /<p[^>]*>\s*<strong>\s*Finding a way\s*<\/strong>\s*<\/p>\s*<p[^>]*>\s*Where the road leads, I will go\.[\s\S]*?ferocious beauty\.\s*<\/p>/gi;
const JAMI_AUDIO_NOTE_RE = /<p[^>]*>\s*(?:<[^>]+>)*\s*Jami\s*,?\s*please\s+create\s+(?:an?\s+)?audio\s+file\s+for\s+this\s+section\.?\s*(?:<\/[^>]+>)*\s*<\/p>|\bJami\s*,?\s*please\s+create\s+(?:an?\s+)?audio\s+file\s+for\s+this\s+section\.?/gi;

export function sanitizeGoldText(value: string): string {
  let result = value
    .replace(/Flip each card below to(?:\s|&nbsp;)+learn more\.?/gi, '')
    .replace(/Select each (?:\+ sign|tab|marker|card)(?: below)? to(?:\s|&nbsp;)+learn more\.?/gi, '')
    .replace(/Click each(?:\s|<[^>]*>)*(?:\+|marker|tab|card)(?:\s|<[^>]*>)*below to(?:\s|&nbsp;)+learn more\.?/gi, '')
    .replace(/Select the arrows below to(?:\s|&nbsp;)+learn more\.?/gi, '')
    .replace(/Click the arrow above[^<]*(?:\.{3,}|[.!?]|$)/gi, '')
    .replace(/Complete the content above[^<]*(?:\.{3,}|[.!?]|$)/gi, '')
    .replace(/\bJami\s*,?\s*please\s+create\s+(?:an?\s+)?audio\s+file\s+for\s+this\s+section\.?/gi, '');
  for (let pass = 0; pass < 4; pass += 1) {
    result = result.replace(/<(p|div|em|strong)(?:\s[^>]*)?>\s*<\/\1>/gi, '');
  }
  return String(result).replace(JAMI_AUDIO_NOTE_RE, '');
}

export function sanitizeGoldRecord<T>(value: T): T {
  if (typeof value === 'string') return sanitizeGoldText(value) as T;
  if (Array.isArray(value)) return value.map(sanitizeGoldRecord) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, sanitizeGoldRecord(entry)])
    ) as T;
  }
  return value;
}

/**
 * Locked Gold Standard Slide Builder:
 * - Sanitizes prohibited Rise user-command OST automatically
 * - Numbers lessons sequentially starting at Lesson 01
 * - Strips Knowledge Check banner images before pagination
 * - Guarantees every Knowledge Check block is isolated on its own separate slide
 *   with zero audio bars and zero trailing non-KC blocks
 */
export function createGoldSlides(rawLessons: LessonRecord[]): GoldSlideGroup[] {
  const lessons = sanitizeGoldRecord(rawLessons);
  return lessons.flatMap((lesson, lessonIndex) => {
    const rawGroups: Array<{ blocks: SourceBlock[]; boundary?: SourceBlock }> = [];
    let buf: SourceBlock[] = [];
    for (const block of lesson.items ?? []) {
      if (block.type === 'divider' && block.family === 'continue') {
        if (buf.length) rawGroups.push({ blocks: buf, boundary: block });
        buf = [];
      } else {
        buf.push(block);
      }
    }
    if (buf.length) rawGroups.push({ blocks: buf });

    const out: GoldSlideGroup[] = [];
    for (const group of rawGroups) {
      const cleaned = group.blocks.filter(
        (block, index) => !(block.type === 'image' && group.blocks[index + 1]?.type === 'knowledgeCheck')
      );
      const hasKc = cleaned.some((b) => b.type === 'knowledgeCheck');
      if (!hasKc) {
        if (cleaned.length) {
          out.push({
            blocks: cleaned,
            boundary: group.boundary,
            lessonNumber: lessonIndex + 1,
            lessonTitle: lesson.title,
          });
        }
        continue;
      }
      let nonKcBuf: SourceBlock[] = [];
      const flushNonKc = () => {
        const meaningful = nonKcBuf.filter((b) => !(b.type === 'multimedia' && b.variant === 'audio') || nonKcBuf.length > 1);
        if (meaningful.length) {
          out.push({
            blocks: meaningful,
            lessonNumber: lessonIndex + 1,
            lessonTitle: lesson.title,
          });
        }
        nonKcBuf = [];
      };
      for (const b of cleaned) {
        if (b.type === 'knowledgeCheck') {
          flushNonKc();
          out.push({
            blocks: [b],
            boundary: group.boundary,
            lessonNumber: lessonIndex + 1,
            lessonTitle: lesson.title,
          });
        } else {
          nonKcBuf.push(b);
        }
      }
      flushNonKc();
    }
    return out;
  });
}
