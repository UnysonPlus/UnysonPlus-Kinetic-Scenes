// Line charts from numbers: parsing, the moments the line reaches each point, and the view that follows the tip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateScene } from '@unysonplus/scene-player/validate';
import { lintScene } from '@unysonplus/scene-player/lint';
import type { Layer, Scene } from '@unysonplus/scene-player/types';
import { addLineChart, buildLineChart, parseChartData } from '../src/lib/lineChart';

const scene = (aspect: [number, number] = [16, 9], layers: unknown[] = []) => ({
  format: 'unysonplus-scene', version: 1, title: 't', duration: 3, playback: { trigger: 'load', loop: false },
  stage: { breakpoints: [{ id: 'd', label: 'D', minWidth: 0, aspect }] }, layers, audio: [],
}) as unknown as Scene;
const flat = (list: Layer[], out: Layer[] = []) => { list.forEach((l) => { out.push(l); if (l.type === 'group') flat(l.layers, out); }); return out; };
const months = 'Jan 12\nFeb 18\nMar 15\nApr 22\nMay 30\nJun 28\nJul 35\nAug 41\nSep 39\nOct 48\nNov 55\nDec 63';

test('numbers are read from lines, CSV and with units', () => {
  assert.deepEqual(parseChartData('Jan 10\nFeb, 1.5k\n"Mar";$2,400\nApr: 40%\nbad line\n'), [
    { label: 'Jan', value: 10 }, { label: 'Feb', value: 1500 }, { label: 'Mar', value: 2400 }, { label: 'Apr', value: 40 },
  ]);
  assert.deepEqual(parseChartData('month,sales\n2024 Q1,-3\n'), [{ label: '2024 Q1', value: -3 }]);
  assert.equal(parseChartData('2.5M users 2.5M').length, 1);
});

test('too few or too many points are refused', () => {
  assert.throws(() => buildLineChart({ points: [{ label: 'a', value: 1 }] }, 16 / 9));
  assert.throws(() => buildLineChart({ points: Array.from({ length: 61 }, (_, i) => ({ label: `${i}`, value: i })) }, 16 / 9));
});

test('the line reaches each point in order, ending when the draw ends', () => {
  const c = buildLineChart({ points: parseChartData(months), at: 1, seconds: 6 }, 16 / 9);
  assert.equal(c.times.length, 12);
  assert.equal(c.times[0], 1.5);
  assert.equal(c.times[11], 7.5);
  for (let i = 1; i < c.times.length; i++) assert.ok(c.times[i] > c.times[i - 1]);
  // each value pops the moment the line gets there
  const all = flat([c.layer]);
  const v5 = all.find((l) => l.id === 'chart-v5')!;
  assert.ok(Math.abs(v5.clips[0].start + 1 - c.times[5]) < 0.02);
});

test('with more points than fit, the plot pans; with few it stays still', () => {
  const pan = buildLineChart({ points: parseChartData(months), window: 6 }, 16 / 9);
  assert.equal(pan.follows, true);
  const plot = flat([pan.layer]).find((l) => l.id === 'chart-plot')!;
  const frames = (plot.clips[0].params as { frames: Array<{ t: number; x: number }> }).frames;
  assert.equal(frames[0].x, 0);
  assert.ok(frames[frames.length - 1].x < -30, `pans far enough: ${frames[frames.length - 1].x}`);
  for (let i = 1; i < frames.length; i++) assert.ok(frames[i].x <= frames[i - 1].x, 'never pans back');

  const still = buildLineChart({ points: parseChartData('a 1\nb 3\nc 2') }, 16 / 9);
  assert.equal(still.follows, false);
  assert.equal(flat([still.layer]).find((l) => l.id === 'chart-plot')!.clips.length, 0);
});

test('the tip rides the line and pulses at the end', () => {
  const c = buildLineChart({ points: parseChartData(months), seconds: 5 }, 9 / 16);
  const tip = flat([c.layer]).find((l) => l.id === 'chart-tip')!;
  const follow = tip.clips.find((k) => k.preset === 'follow-path')!;
  assert.equal((follow.params as { path: string }).path, 'chart-line');
  assert.equal(follow.ease, 'none');
  const line = flat([c.layer]).find((l) => l.id === 'chart-line')!;
  assert.equal(line.clips[0].start, follow.start);
  assert.equal(line.clips[0].duration, follow.duration);
});

test('added charts get their own ids, lengthen the scene and pass the checks', () => {
  let s = scene([9, 16]);
  s = addLineChart(s, { points: parseChartData(months), title: 'Sales', prefix: '$', suffix: 'k' }).scene;
  s = addLineChart(s, { points: parseChartData('a 1\nb 2') }).scene;
  const ids = flat(s.layers).map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('chart2'));
  assert.ok(s.duration >= 5.3);
  const v = validateScene(s); assert.deepEqual(v.errors, []);
  // The points sit past the stage until the pan brings them in: the edge check judges them by the pan, not their box.
  assert.deepEqual(lintScene(s).filter((i) => i.severity === 'warn').map((i) => i.message), []);
  assert.ok(s.stage.fonts?.some((f) => f.family === 'Montserrat'));
});
