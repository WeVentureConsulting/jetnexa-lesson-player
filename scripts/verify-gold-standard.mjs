#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const targetDir = process.argv[2] || path.resolve(process.cwd(), 'src');
const BANNED = [
  'Check answer',
  'Check answers',
  'Check matches',
  'Select one answer',
  'Complete the content above',
  'Click each +',
  'Click the arrow above',
  'Recurring Training',
  'Recurrent — Training',
  'Manrope',
  'DM Mono',
  'overscroll-behavior: contain',
  'courseLabel="Module"',
  '?lesson=',
  'noplaybackrate',
  'onRateChange',
  'tbm-popout-tabs',
  'PagedCheck',
  'checkPaging',
  'packSourceTopic',
  'data-check-part',
  'data-check-intro',
  'strong, b { font-weight: inherit',
  'Preparing audio',
  'useAdaptiveParts',
  'fitContentParts',
  'packPages',
  'pairSlidePages',
];

const POPOUT_VARIANTS = new Set(['accordion', 'flashcard', 'flashcards', 'tabs', 'process', 'timeline']);

function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p, exts));
    else if (exts.test(entry.name)) out.push(p);
  }
  return out;
}

const codeFiles = walk(targetDir, /\.(tsx?|jsx?|css|html)$/);
const jsonFiles = walk(targetDir, /\.json$/);
const failures = [];
let allCodeText = '';

for (const file of codeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  allCodeText += '\n' + content;
  const rel = path.relative(process.cwd(), file);
  for (const term of BANNED) {
    if (file.endsWith('slides.ts') && ['Complete the content above', 'Click each +', 'Click the arrow above'].includes(term)) continue;
    if (content.includes(term)) {
      failures.push(`${rel}: contains banned pattern "${term}"`);
    }
  }
  if (/(Accordion|Popout)\.tsx$/i.test(file) && /<DialogContent\b/.test(content)) {
    failures.push(`${rel}: uses Radix <DialogContent> instead of locked <AccordionPopout>`);
  }
}

const hasPopoutMap = /POPOUT_ITEM_AUDIO_BY_ID|popoutNarration|popoutAudioMap/i.test(allCodeText);
if (true) {
  for (const jf of jsonFiles) {
    const base = path.basename(jf);
    if (/-source\.json$/i.test(base) || !allCodeText.includes(base)) continue;
    if (/(?:^|\/)da42\/(?:lesson-02|module-01)\//.test(jf) && jsonFiles.some((f) => /da42\/module-0[2-9]\//.test(f))) continue;
    let data;
    try { data = JSON.parse(fs.readFileSync(jf, 'utf8')); } catch { continue; }
    const rootToScan = Array.isArray(data?.lessons) ? data.lessons : Array.isArray(data?.items) ? data.items : data;
    const blocks = [];
    const collect = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(collect); return; }
      if (node.type === 'interactive' && (POPOUT_VARIANTS.has(String(node.variant || '').toLowerCase()) || POPOUT_VARIANTS.has(String(node.family || '').toLowerCase()))) {
        blocks.push(node);
      }
      Object.values(node).forEach(collect);
    };
    collect(rootToScan);
    const narrationJsonText = jsonFiles.filter((f) => /narration|timing|alignment|cues|popout/i.test(path.basename(f))).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    const mappedCorpus = allCodeText + '\n' + narrationJsonText;
    for (const b of blocks) {
      const missing = (b.items || []).filter((it) => it?.id && !mappedCorpus.includes(it.id));
      if (missing.length) {
        failures.push(`${path.relative(process.cwd(), jf)}: interactive ${b.family || b.variant} block ${b.id} has ${missing.length}/${(b.items || []).length} unmapped pop-out item(s) (${missing.map((m) => m.id).slice(0, 3).join(', ')})`);
      }
    }
  }
}

if (failures.length) {
  console.error('GOLD STANDARD GATE FAILED:');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log(`GOLD STANDARD GATE PASSED (${codeFiles.length} code files + ${jsonFiles.length} JSON files scanned, 0 violations)`);
