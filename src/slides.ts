import type { SourceBlock } from './BlockRenderers';

export type LessonRecord = { title: string; items: SourceBlock[] };

export type GoldSlideGroup = {
  blocks: SourceBlock[];
  boundary?: SourceBlock;
  lessonNumber: number;
  lessonTitle: string;
};

/**
 * Locked Gold Standard Slide Builder:
 * - Numbers lessons sequentially starting at Lesson 01
 * - Strips Knowledge Check banner images before pagination
 * - Guarantees every Knowledge Check block is isolated on its own separate slide
 *   with zero audio bars and zero trailing non-KC blocks
 */
export function createGoldSlides(lessons: LessonRecord[]): GoldSlideGroup[] {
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
      // Filter decorative Knowledge Check banner images before slide splitting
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
      // Split cleanly so every KC is on its own isolated slide with no audio or non-KC blocks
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
