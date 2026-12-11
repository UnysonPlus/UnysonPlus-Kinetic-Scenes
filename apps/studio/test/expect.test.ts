// Timing promises (a layer's `expect`) and abrupt exits, as Check scene sees them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateScene } from '@unysonplus/scene-player/validate';
import { lintScene } from '@unysonplus/scene-player/lint';
import type { Scene } from '@unysonplus/scene-player/types';

const scene = (layers: unknown[]) => ({
  format: 'unysonplus-scene', version: 1, title: 't', duration: 10, playback: { trigger: 'load', loop: false },
  stage: { breakpoints: [{ id: 'd', label: 'D', minWidth: 0, aspect: [16, 9] }] }, layers,
}) as unknown as Scene;
const text = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: 'text', text: id, box: { x: 50, y: 50 }, style: { fontSize: 4 }, clips: [{ id: `${id}-in`, preset: 'fade', start: 2, duration: 0.5 }], ...extra });
const out = (id: string, start: number) => ({ id: `${id}-out`, preset: 'fade', start, duration: 0.5, params: { direction: 'out' } });
const found = (s: Scene, part: string) => lintScene(s).find((i) => i.id.startsWith(part));

test('a kept promise says nothing', () => {
  const s = scene([text('price', { clips: [{ id: 'a', preset: 'fade', start: 2, duration: 0.5 }, out('price', 6)], expect: { inBy: 2.5, hold: 3, goneBy: 6.5 } })]);
  assert.equal(found(s, 'expect:'), undefined);
});

test('each broken promise is found, and its fix keeps it', () => {
  const cases: Array<[string, Record<string, number>]> = [['expect:in:', { inBy: 1.5 }], ['expect:hold:', { hold: 5 }], ['expect:gone:', { goneBy: 5 }]];
  for (const [id, expect] of cases) {
    const s = scene([text('price', { clips: [{ id: 'a', preset: 'fade', start: 2, duration: 0.5 }, out('price', 6)], expect })]);
    const i = found(s, id);
    assert.ok(i, id);
    assert.ok(i!.fix, `${id} has a fix`);
    assert.equal(found(i!.fix!.apply(s), id), undefined, `${id} is kept after its fix`);
    assert.ok(validateScene(i!.fix!.apply(s)).ok);
  }
});

test('a promise on a layer that never leaves', () => {
  const s = scene([text('price', { expect: { goneBy: 5 } })]);
  const i = found(s, 'expect:gone:');
  assert.ok(i?.fix);
  assert.equal(found(i!.fix!.apply(s), 'expect:gone:'), undefined);
  assert.ok(found(scene([text('price', { expect: { hold: 8 } })]), 'expect:hold:'));
});

test('a promise on a layer inside a group uses the scene clock', () => {
  const s = scene([{ id: 'g', type: 'group', box: { x: 50, y: 50 }, start: 3, clips: [], layers: [text('price', { clips: [{ id: 'a', preset: 'fade', start: 0, duration: 0.5 }], expect: { inBy: 3 } })] }]);
  const i = found(s, 'expect:in:');
  assert.ok(i);
  assert.match(i!.message, /3\.5 s/);
});

test('a malformed promise is dropped, not fatal', () => {
  const r = validateScene(scene([text('a', { expect: { inBy: 'soon', hold: 2 } }), text('b', { expect: 'yes' })]));
  assert.ok(r.ok);
  assert.deepEqual((r.scene.layers[0] as { expect?: unknown }).expect, { hold: 2 });
  assert.equal((r.scene.layers[1] as { expect?: unknown }).expect, undefined);
  assert.equal(r.warnings.filter((w) => w.includes('expect')).length, 2);
});

test('an abrupt exit is noted, a handover is not', () => {
  const s = scene([text('badge', { end: 5 })]);
  const i = found(s, 'vanish:badge');
  assert.ok(i?.fix);
  const fixed = i!.fix!.apply(s);
  assert.ok(validateScene(fixed).ok);
  assert.equal(found(fixed, 'vanish:'), undefined);
  assert.equal(found(scene([text('badge', { end: 5 }), text('next', { start: 5, clips: [] })]), 'vanish:'), undefined);
  assert.equal(found(scene([text('badge', { end: 5, clips: [{ id: 'a', preset: 'fade', start: 2, duration: 0.5 }, out('badge', 4.5)] })]), 'vanish:'), undefined);
});
