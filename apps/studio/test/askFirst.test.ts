import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lengthIn, missingIn, shapeIn, stylesFor, voiceIn } from '../src/lib/askFirst.ts';
import { BUILT_IN_STYLES } from '../src/lib/styles.ts';

test('a request that says it all asks nothing', () => {
  const m = missingIn('A 30 second Instagram reel for my bakery with a voice-over', { voiceAvailable: true });
  assert.deepEqual(m, { shape: false, length: false, voice: false });
});

test('only what is missing is asked', () => {
  assert.deepEqual(missingIn('A video about our new coffee', { voiceAvailable: true }), { shape: true, length: true, voice: true });
  assert.deepEqual(missingIn('A YouTube video about our new coffee', { voiceAvailable: false }), { shape: false, length: true, voice: false });
  // A web animation loops: no length and no voice to ask about.
  assert.deepEqual(missingIn('A hero animation for my website', { voiceAvailable: true }), { shape: false, length: false, voice: false });
});

test('shapes, lengths and voices are read the ways people write them', () => {
  assert.equal(shapeIn('make a TikTok')?.id, 'reel');
  assert.equal(shapeIn('9:16 please')?.id, 'reel');
  assert.equal(shapeIn('square post')?.id, 'square');
  assert.equal(shapeIn('16x9 for youtube')?.id, 'wide');
  assert.equal(shapeIn('a banner for our landing page')?.id, 'web');
  assert.equal(shapeIn('a video about bread'), null);
  assert.equal(lengthIn('a 45-second ad'), 45);
  assert.equal(lengthIn('about 1 minute'), 60);
  assert.equal(lengthIn('half a minute long'), 30);
  assert.equal(lengthIn('our 2024 results'), null);
  assert.equal(voiceIn('narrated by a calm voice'), true);
  assert.equal(voiceIn('music only, no talking'), true);
  assert.equal(voiceIn('three tips for bakers'), false);
});

test('styles that fit the words come first', () => {
  const picked = stylesFor('a watercolor painted explainer', BUILT_IN_STYLES);
  assert.equal(picked.length, 3);
  assert.ok(picked.some((s) => /water|paint/i.test(`${s.name} ${s.description}`)), picked.map((s) => s.name).join(', '));
  assert.equal(stylesFor('zzzz', BUILT_IN_STYLES).length, 3);
});
