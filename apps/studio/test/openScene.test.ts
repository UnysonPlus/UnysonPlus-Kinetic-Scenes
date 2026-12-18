// What AIs hand the Studio: an outline, a scene file, or a chat answer with one of them inside.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findJson, openedNote, withPictures, problemsForAi, readOutlineLink, readScene, readSceneText } from '../src/lib/openScene.ts';
import { OUTLINE_GUIDE, chatPrompt } from '../src/lib/chatPrompt.ts';
import { KINDS } from '../src/lib/outline.ts';
import { lintScene } from '@unysonplus/scene-player/lint';
import { PRESET_CATALOG } from '@unysonplus/scene-player/catalog';

/** A real answer from a chat app (its own invented coffee brand), which the Studio used to refuse. */
const CHAT = {
  title: 'More Than Just Coffee', format: '9x16',
  brand: { bg: '#121212', fg: '#F4EFE8', accent: '#B8895B', font: 'Jost', transition: 'wipe' },
  beats: [
    { kind: 'headline', text: 'MORE THAN JUST COFFEE', sub: 'A little ritual. A better day.', seconds: 7 },
    { kind: 'headline', text: 'SLOW DOWN', sub: 'Take a breath. Make a moment.', seconds: 7 },
    { kind: 'list', text: 'MADE WITH INTENTION', items: ['Carefully selected beans', 'Small-batch roasting', 'Freshly ground', 'Made by skilled hands'], seconds: 12 },
    { kind: 'headline', text: 'FIND YOUR MOMENT', sub: 'A familiar comfort in every cup.', seconds: 8 },
    { kind: 'proof', text: 'GOOD DAYS START HERE', sub: 'Your daily pause. Your perfect pour.', seconds: 9 },
    { kind: 'headline', text: 'MAKE TODAY YOURS', sub: 'One cup at a time.', seconds: 8 },
    { kind: 'close', text: 'NOIR COFFEE', lines: ['MORE THAN JUST COFFEE', 'Find your everyday ritual', '@noircoffee'], seconds: 9 },
  ],
};
const open = (text: string) => { const r = readSceneText(text); assert.ok(r.ok, r.ok ? '' : r.errors.join('; ')); return r; };
const refused = (text: string) => { const r = readSceneText(text); assert.ok(!r.ok); return r.errors.join('; '); };

test('an outline from a chat app opens as a scene of its own length', () => {
  const r = open(JSON.stringify(CHAT, null, 2));
  assert.equal(r.from, 'outline');
  assert.equal(r.scene.duration, 60);
  assert.equal(r.scene.markers?.length, 7);
  assert.deepEqual(r.warnings, []);
});

test('every preset an outline uses is one the player has', () => {
  const ids = new Set(PRESET_CATALOG.map((p) => p.id));
  for (const transition of ['slash', 'wipe', 'fade']) for (const format of ['9x16', '1x1', '4x5', '16x9']) {
    const r = readScene({ ...CHAT, format, brand: { ...CHAT.brand, transition } });
    assert.ok(r.ok);
    for (const l of r.scene.layers) for (const c of l.clips) assert.ok(ids.has(c.preset), c.preset);
  }
});

test('the whole chat answer works: words round it, a code block, a trailing comma, curly quotes', () => {
  const json = JSON.stringify(CHAT, null, 2);
  open(`Here is your outline {enjoy}!\n\n\`\`\`json\n${json}\n\`\`\`\n\nOpen Kinetic Scenes and paste it.`);
  open(json.replace('"@noircoffee"\n', '"@noircoffee",\n'));
  open(json.replace(/"/g, (_m, i: number) => (i % 2 ? '\u201c' : '\u201d')));
  open(JSON.stringify({ outline: CHAT }));
  assert.equal((findJson('{"a": "keep this, ] as it is",}').data as { a: string }).a, 'keep this, ] as it is');
});

test('what cannot be opened says why, in words an AI can act on', () => {
  assert.match(refused(JSON.stringify(CHAT).slice(0, 300)), /cut short/);
  assert.match(refused('Scene 1: coffee pours. Scene 2: a logo.'), /no scene in this text/);
  assert.match(refused('{"scenes": [1, 2]}'), /for-ai/);
  assert.match(refused('[]'), /no scene/);
  const bad = refused(JSON.stringify({ beats: [{ kind: 'intro', text: 'Hi' }, { kind: 'list', items: 'one' }, { kind: 'close' }, { kind: 'headline', text: 'x' }] }));
  assert.match(bad, /Beat 1: unknown kind "intro" \(use headline/);
  assert.match(bad, /Beat 2: "items" must be a list/);
  assert.match(bad, /close beat must be the last/);
  assert.match(problemsForAi(['a', 'b']), /- a\n- b$/);
});

test('numbers, charts and timelines open, however an AI writes them', () => {
  const beats = [
    { kind: 'number', text: '87%', sub: 'leave a slow page' }, { kind: 'number', text: '12,500+' },
    { kind: 'chart', text: 'Sales', labels: ['Jan', 'Feb'], values: ['$1,200', 2400.5], prefix: '$', highlight: 'jan' },
    { kind: 'chart', chart: 'line', labels: ['A', 'B', 'C'], values: [-2, 0, 3.5], unit: '%' },
    { kind: 'timeline', steps: [{ label: '2019', text: 'First shop' }, 'Step 2: Publish', 'Tell everyone'] },
  ];
  for (const format of ['16x9', '9x16', '1x1', '4x5']) {
    const r = open(JSON.stringify({ format, beats }));
    const words = r.scene.layers.flatMap((l) => (l.type === 'text' ? [l.text.replace(/\n/g, ' ')] : []));
    for (const w of ['87%', '12,500+', '$1,200', '$2,400.5', '-2%', '3.5%', '2019', 'First shop', 'Step 2', 'Publish', 'Tell everyone']) assert.ok(words.includes(w), `${format}: ${w}`);
    assert.doesNotMatch(JSON.stringify(r.scene.layers), /NaN|Infinity|null/);
    for (const l of r.scene.layers) for (const c of l.clips) assert.ok(c.start + c.duration <= (l.end ?? r.scene.duration) + 0.01 || c.preset === 'drift', `${format} ${l.name}: ${c.preset} ends after its beat`);
  }
});

test('a number may count up while it fades in, but not while another text effect runs', () => {
  const r = open(JSON.stringify({ format: '16x9', beats: [{ kind: 'number', text: '87%' }, { kind: 'timeline', steps: ['2019: First shop', '2024: Second shop'] }] }));
  const clash = (s: typeof r.scene) => lintScene(s).filter((i) => i.id.startsWith('overlap:')).length;
  assert.equal(clash(r.scene), 0);
  assert.doesNotMatch(lintScene(r.scene).map((i) => i.message).join(), /more than a second/);
  const typed = structuredClone(r.scene);
  for (const l of typed.layers) if (l.name === 'Number') l.clips.find((c) => c.preset === 'fade')!.preset = 'text-scramble';
  assert.equal(clash(typed), 1);
});

test('a chart or timeline that cannot be drawn says why', () => {
  const bad = (beat: object) => refused(JSON.stringify({ beats: [beat] }));
  assert.match(bad({ kind: 'number', text: 'Lots' }), /needs a number/);
  assert.match(bad({ kind: 'chart', labels: ['A', 'B'], values: [1, 'many'] }), /must be a number/);
  assert.match(bad({ kind: 'chart', labels: ['A'], values: [1, 2] }), /one of its "labels"/);
  assert.match(bad({ kind: 'chart', labels: ['A', 'B'], values: [1, -2] }), /below zero/);
  assert.match(bad({ kind: 'chart', labels: ['A', 'B'], values: [0, 0] }), /nothing to show/);
  assert.match(bad({ kind: 'chart', labels: [...'ABCDEFGHI'], values: [1, 2, 3, 4, 5, 6, 7, 8, 9] }), /at most 8/);
  assert.match(bad({ kind: 'timeline', steps: ['One'] }), /at least two/);
  assert.match(bad({ kind: 'timeline', steps: [{}, {}] }), /must be/);
});

test('a picture named by file becomes a stand-in, and the person is told', () => {
  const r = open(JSON.stringify({ beats: [{ kind: 'photo', image: 'coffee.jpg', text: 'Hi' }, { kind: 'photo', image: 'https://example.com/a.jpg' }] }));
  const src = r.scene.layers.flatMap((l) => (l.type === 'image' ? [l.src] : []));
  assert.match(src[0], /^data:image\/svg/);
  assert.equal(src[1], 'https://example.com/a.jpg');
  assert.match(openedNote(r), /One picture is a stand-in \(coffee\.jpg\)/);
  const own = withPictures(r, { 'coffee.jpg': 'data:image/png;base64,AA' });
  assert.deepEqual(own.scene.layers.flatMap((l) => (l.type === 'image' ? [l.src] : [])), ['data:image/png;base64,AA', 'https://example.com/a.jpg']);
  assert.deepEqual(own.missing, []);
  assert.doesNotMatch(openedNote(own), /stand-in/);
});

test('a scene file opens, also without its format label', () => {
  const r = readScene(CHAT);
  assert.ok(r.ok);
  const { format: _f, version: _v, ...rest } = r.scene;
  const again = open(JSON.stringify(rest));
  assert.equal(again.from, 'scene');
  assert.equal(openedNote(again), '');
});

test('colours that could load a file are not taken', () => {
  const r = open(JSON.stringify({ brand: { bg: 'url(https://evil.example/x)', accent: 'red;}' }, beats: [{ kind: 'headline', text: 'Hi', bg: 'linear-gradient(0deg, url(//x), red)' }] }));
  assert.doesNotMatch(JSON.stringify(r.scene), /url\(|;}/);
});

test('an outline link opens, encoded or not, and takes nothing but outlines', () => {
  const ok = readOutlineLink(`#outline=${encodeURIComponent(JSON.stringify({ ...CHAT, title: '100% coffee' }))}`);
  assert.ok(ok.ok);
  assert.equal(ok.scene.title, '100% coffee');
  assert.ok(readOutlineLink(`#outline=${JSON.stringify(CHAT)}`).ok);
  assert.ok(!readOutlineLink(`#outline=${encodeURIComponent(JSON.stringify(ok.scene))}`).ok);
  assert.ok(!readOutlineLink(`#outline=${encodeURIComponent(JSON.stringify(CHAT)).slice(0, 400)}`).ok);
});

test('the request given to chat AIs is right: its example opens, and it names every kind', () => {
  const prompt = chatPrompt({ about: 'A bakery', format: '16x9', seconds: 30 });
  assert.match(prompt, /A bakery/);
  assert.match(prompt, /FORMAT: "16x9"/);
  const example = OUTLINE_GUIDE.slice(OUTLINE_GUIDE.indexOf('{\n'), OUTLINE_GUIDE.indexOf('KINDS OF BEAT'));
  assert.equal(open(example).from, 'outline');
  for (const k of KINDS) assert.match(OUTLINE_GUIDE, new RegExp(`^- ${k}:`, 'm'));
});
