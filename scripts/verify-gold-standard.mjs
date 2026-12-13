import fs from 'node:fs';
import path from 'node:path';

const files = ['src/GoldAudioBar.tsx', 'src/AccordionPopout.tsx', 'src/BlockRenderers.tsx', 'src/player.css'];
const combined = files.map((f) => fs.readFileSync(path.resolve(f), 'utf8')).join('\n');

const banned = ['Check answer', 'Check answers', 'Check matches', 'Select one answer', 'Complete the content above', 'Click each +', 'Manrope', 'DM Mono', 'overscroll-behavior: contain', 'noplaybackrate'];
const required = ['function shuffleItems', 'controlsList="nodownload"', 'AccordionPopout', 'formatKcFeedback', 'Inter', 'border-radius: 999px'];

const fails = [];
for (const b of banned) if (combined.includes(b)) fails.push('BANNED: ' + b);
for (const r of required) if (!combined.includes(r)) fails.push('MISSING: ' + r);

if (fails.length) {
  console.error('GOLD STANDARD GATE FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('GOLD STANDARD GATE PASSED (0 issues across all locked player files)');
