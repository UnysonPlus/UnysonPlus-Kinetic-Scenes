// Sound effects tied to motion, as Check scene sees them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateScene } from '@unysonplus/scene-player/validate';
import { lintScene } from '@unysonplus/scene-player/lint';
import type { Scene } from '@unysonplus/scene-player/types';

const scene = (layers: unknown[], audio: unknown[] = []) => ({
  format: 'unysonplus-scene', version: 1, title: 't', duration: 10, playback: { trigger: 'load', loop: false },
  stage: { breakpoints: [{ id: 'd', label: 'D', minWidth: 0, aspect: [16, 9] }] }, layers, audio,
}) as unknown as Scene;
const text = (id: string, start: number, extra: Record<string, unknown> = {}) => ({ id, type: 'text', text: id, box: { x: 50, y: 50 }, style: { fontSize: 4 }, clips: [{ id: `${id}-in`, preset: 'text-rise', start, duration: 0.6 }], ...extra });
const sfx = (id: string, name: string, start: number) => ({ id, src: `sfx:${name}`, start, role: 'sfx' });
const sfxIssues = (s: Scene) => lintScene(s).filter((i) => i.id.startsWith('sfx:'));

test('a sound on its move says nothing', () => {
  assert.deepEqual(sfxIssues(scene([text('a', 2)], [sfx('s1', 'swish', 2.05)])), []);
});

test('a sound that misses its move is moved onto it', () => {
  const s = scene([text('a', 2)], [sfx('s1', 'swish', 2.5)]);
  const [i] = sfxIssues(s);
  assert.equal(i.id, 'sfx:off:s1');
  assert.match(i.message, /misses the move it goes with by 0.5 s: "a" starts its Rise at 2 s/);
  const fixed = i.fix!.apply(s);
  assert.equal(fixed.audio![0].start, 2);
  assert.deepEqual(sfxIssues(fixed), []);
  assert.ok(validateScene(fixed).ok);
});

test('a pop may go with the end of a move, a swish only with its start', () => {
  assert.deepEqual(sfxIssues(scene([text('a', 2)], [sfx('s1', 'pop', 2.6)])), []);
  const [i] = sfxIssues(scene([text('a', 2)], [sfx('s1', 'pop', 3)]));
  assert.match(i.message, /by 0.4 s: "a" lands at 2.6 s/);
});

test('a hit is lined up by its loudest moment, so landing on the end of a move is right', () => {
  // An impact started a little early so its peak falls on the landing at 2.6 s.
  const s = scene([text('a', 2)], [sfx('s1', 'impact', 2.6)]);
  const off = sfxIssues(s)[0];
  if (off) { const fixed = off.fix!.apply(s); assert.deepEqual(sfxIssues(fixed), []); }
});

test('a sound where nothing moves is offered for removal', () => {
  const s = scene([text('a', 2)], [sfx('s1', 'pop', 7)]);
  const [i] = sfxIssues(s);
  assert.equal(i.id, 'sfx:still:s1');
  assert.equal(i.fix!.apply(s).audio!.length, 0);
});

test('an exit whoosh on an entrance gets the preset\'s own sound', () => {
  const s = scene([text('a', 2, { clips: [{ id: 'a-in', preset: 'text-rise', start: 2, duration: 0.6, sound: { name: 'whoosh-out' } }] })]);
  const [i] = sfxIssues(s);
  assert.equal(i.id, 'sfx:kind:a-in');
  assert.equal(i.fix!.label, 'Use "swish"');
  assert.deepEqual(sfxIssues(i.fix!.apply(s)), []);
});

test('physics landings and layered hits are left alone', () => {
  const landing = { id: 'physics-thud-1', name: 'Landing', src: 'sfx:thud', start: 7.3 };
  assert.deepEqual(sfxIssues(scene([text('a', 2)], [landing as never])), []);
  const layered = scene([text('a', 2, { clips: [{ id: 'a-in', preset: 'text-rise', start: 2, duration: 0.6, sound: { name: 'swish' } }] })], [sfx('s1', 'pop', 2.01)]);
  assert.deepEqual(sfxIssues(layered), []);
});
