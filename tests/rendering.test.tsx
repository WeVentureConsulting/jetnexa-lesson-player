import CompletionSlide from '../src/CompletionSlide.tsx';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RiseBlock } from '../src/BlockRenderers';

const markVisited = () => undefined;

test('preserves the approved image and text paired layout', () => {
  const markup = renderToStaticMarkup(<RiseBlock markVisited={markVisited}
    assetUrls={{ 'pilot.jpg': '/media/pilot.jpg' }} block={{
      id: 'paired', type: 'preflightPair', sections: [
        [{ id: 'image', type: 'image', items: [{ media: { image: { key: 'pilot.jpg' } } }] }],
        [{ id: 'aside', type: 'text', items: [{ paragraph: '<p>Pilot responsibility remains unchanged.</p>' }] }],
      ],
    }} />);
  assert.match(markup, /tbm-preflight-sections--paired/);
  assert.match(markup, /src="\/media\/pilot.jpg"/);
  assert.match(markup, /Pilot responsibility remains unchanged\./);
  assert.equal((markup.match(/Pilot responsibility remains unchanged\./g) ?? []).length, 1);
  assert.equal((markup.match(/data-preflight-column/g) ?? []).length, 2);
});

test('preserves source reference button labels and descriptions', () => {
  const markup = renderToStaticMarkup(<RiseBlock markVisited={markVisited} block={{
    id: 'reference', type: 'interactive', variant: 'button', items: [{
      id: 'faa', label: 'Click Here', description: '<p>FAA Wake Vortex Encounters and Mitigation</p>',
      destination: 'https://www.faa.gov/',
    }],
  }} />);
  assert.match(markup, /source-links-reference/);
  assert.match(markup, /FAA Wake Vortex Encounters and Mitigation/);
  assert.match(markup, /<button[^>]*>Click Here<\/button>/);
});

test('CompletionSlide renders cover-matched layout without checkmark badge', () => {
  const html = renderToStaticMarkup(
    <CompletionSlide title="Wake Turbulence Content" onRestart={() => {}} kicker="Recurrent Training" />,
  );
  assert.match(html, /l2-gold-completion-scrim/);
  assert.match(html, /Wake Turbulence Content is Complete/);
  assert.match(html, /Recurrent Training/);
  assert.match(html, /data-testid="restart-module"/);
  assert.doesNotMatch(html, /l2-gold-completion-badge/);
  assert.doesNotMatch(html, /✓/);
});
