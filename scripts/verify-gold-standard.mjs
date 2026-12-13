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
];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (/\.(tsx?|jsx?|css|html)$/.test(entry.name)) out.push(p);
  }
  return out;
}

const failures = [];
for (const file of walk(targetDir)) {
  const content = fs.readFileSync(file, 'utf8');
  for (const term of BANNED) {
    // Allow regex definitions inside slides.ts sanitizer
    if (file.endsWith('slides.ts') && ['Complete the content above', 'Click each +', 'Click the arrow above'].includes(term)) continue;
    if (content.includes(term)) {
      failures.push(`${path.relative(process.cwd(), file)}: contains banned pattern "${term}"`);
    }
  }
}

if (failures.length) {
  console.error('GOLD STANDARD GATE FAILED:');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log(`GOLD STANDARD GATE PASSED (${walk(targetDir).length} files scanned, 0 violations)`);
