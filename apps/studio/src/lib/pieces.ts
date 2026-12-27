import type { Clip, Layer, Scene } from '@unysonplus/scene-player/types';
import { findLayer, layersIn } from './sceneOps';

/**
 * Ready-made pieces from short-form video: a comment box that types and gets a reply, a prompt bar, a chat, a
 * file drop, an editing timeline, a growth chart, cards, checklists, title cards… Each is an ordinary group of
 * layers and clips (times from the group's start), inserted at the playhead and edited like anything else.
 * Laid out for a vertical video; they work on any stage.
 */

export interface Piece {
  id: string; name: string; description: string; build: () => Layer;
  /** A second layer that goes ABOVE a cut-out person (the first goes under them): the near half of a ring that passes behind the person. */
  front?: () => Layer;
}

let n = 0;
const C = (preset: string, start: number, duration: number, params?: Record<string, unknown>, ease?: string): Clip => ({ id: `${preset}-${n++}`, preset, start, duration, ...(params ? { params } : {}), ...(ease ? { ease } : {}) });
const text = (id: string, t: string, x: number, y: number, fontSize: number, extra: Record<string, unknown> = {}): Layer => {
  const { box, style, ...rest } = extra;
  return { id, type: 'text', text: t, box: { x, y, ...(box as object ?? {}) }, style: { fontSize, fontWeight: 700, color: '#ffffff', ...(style as object ?? {}) }, clips: [], ...rest } as Layer;
};
const rect = (id: string, x: number, y: number, w: number, h: number, extra: Record<string, unknown> = {}): Layer => ({ id, type: 'shape', shape: 'rect', fill: '#ffffff', box: { x, y, w, h }, clips: [], ...extra } as Layer);
const group = (id: string, name: string, layers: Layer[], clips: Clip[] = []): Layer => ({ id, type: 'group', name, layers, clips } as Layer);
const MONO = 'JetBrains Mono';
const SERIF = 'Playfair Display';

export const PIECES: Piece[] = [
  {
    id: 'comment', name: 'Comment box', description: 'A comment box types a word ("EDIT"), sends it with a heart, and a reply pops up: the comment call to action.',
    build: () => group('comment', 'Comment box', [
      rect('box', 50, 14, 84, 6.5, { radius: 3.5, clips: [C('pop', 0, 0.35)] }),
      text('ph', 'Add a comment…', 22, 14, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 500, color: '#8a8f98' }, clips: [C('fade', 0.5, 0.15, { direction: 'out' })] }),
      text('word', 'EDIT', 22, 14, 4, { box: { anchor: 'left' }, style: { fontSize: 4, fontWeight: 800, color: '#111111' }, clips: [C('text-typewriter', 0.55, 0.5)] }),
      { id: 'send', type: 'shape', shape: 'ellipse', fill: '#ff3b5c', box: { x: 85, y: 14, w: 5, ratio: 1 }, clips: [C('pop', 1.2, 0.3), C('burst', 1.3, 0.5, { color: '#ff3b5c' })] } as Layer,
      rect('reply', 46, 22, 70, 5.5, { fill: '#f1f2f4', radius: 2.8, clips: [C('stack-in', 1.7, 0.4)] }),
      text('replyt', 'Sent. Check your DMs.', 16, 22, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 600, color: '#111111' }, clips: [C('fade', 1.9, 0.3)] }),
    ]),
  },
  {
    id: 'comment-dm', name: 'Comment to DM', description: 'The "comment LINK and I\u2019ll send it to you" call to action: a comment box types the word and sends it, the screen swipes to a direct-message chat in a generic phone style, the typing dots show, and the link arrives as a card with a notification sound. Change the word, the name, the message and the link.',
    build: () => {
      // The comment (0 to 3.7 s, long enough to read the reply), the swipe to the messages, then the link arriving (5.4 s).
      const SWIPE = 3.7, DOTS = 4.3, MSG = 4.8, LINK = 5.4;
      const out = [C('slide', SWIPE, 0.45, { direction: 'out', from: 'left', distance: 110 }, 'power3.in')];
      const dmIn = withSound(C('slide', SWIPE, 0.5, { direction: 'in', from: 'right', distance: 110 }, 'power3.out'), 'swish');
      return group('comment-dm', 'Comment to DM', [
        group('comment-part', 'The comment', [
          rect('box', 50, 40, 84, 6.5, { radius: 3.5, clips: [C('pop', 0, 0.35)] }),
          text('ph', 'Add a comment…', 22, 40, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 500, color: '#6b7078' }, end: 1.0, clips: [C('fade', 0.85, 0.15, { direction: 'out' })] }),
          text('word', 'LINK', 22, 40, 4, { box: { anchor: 'left' }, style: { fontSize: 4, fontWeight: 800, color: '#111111' }, start: 1.05, clips: [withSound(C('text-typewriter', 1.1, 0.45), 'typing')] }),
          { id: 'send', type: 'shape', shape: 'ellipse', fill: '#ff3b5c', box: { x: 85, y: 40, w: 5, ratio: 1 }, clips: [withSound(C('pop', 1.55, 0.3), 'pop'), C('burst', 1.65, 0.5, { color: '#ff3b5c' })] } as Layer,
          rect('reply', 46, 48, 70, 5.5, { fill: '#f1f2f4', radius: 2.8, clips: [C('stack-in', 1.95, 0.4)] }),
          text('replyt', 'Sent. Check your DMs.', 16, 48, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 600, color: '#111111' }, clips: [C('fade', 2.1, 0.3)] }),
        ], out),
        group('dm-part', 'The messages', [
          rect('screen', 50, 42, 90, 56, { fill: '#0f1115', radius: 3, clips: [] }),
          { id: 'dm-avatar', type: 'shape', shape: 'ellipse', fill: 'linear-gradient(135deg,#2ad38b,#0e7c66)', box: { x: 15, y: 19, w: 8, ratio: 1 }, clips: [] } as Layer,
          text('dm-name', 'your.brand', 22, 17.8, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 800, color: '#ffffff' } }),
          text('dm-status', 'Active now', 22, 21.6, 3.1, { box: { anchor: 'left' }, style: { fontSize: 3.1, fontWeight: 500, color: '#9aa1ab' } }),
          rect('dm-rule', 50, 25, 90, 0.15, { fill: '#2a2e36', clips: [] }),
          rect('mine', 74, 30.5, 22, 5.4, { fill: '#3b82f6', radius: 2.7, clips: [] }),
          text('minet', 'LINK', 74, 30.5, 3.2, { style: { fontSize: 3.2, fontWeight: 700, color: '#ffffff' } }),
          ...[0, 1, 2].map((k) => ({ id: `dot${k}`, type: 'shape', shape: 'ellipse', fill: '#9aa1ab', box: { x: 15.5 + k * 3.2, y: 38, w: 2, ratio: 1 },
            clips: [C('fade', DOTS, 0.15), C('pulse', DOTS + 0.1 + k * 0.1, 0.35, { scale: 1.35, times: 1 }), C('fade', MSG - 0.1, 0.15, { direction: 'out' })] }) as Layer),
          rect('theirs', 36, 38, 56, 5.6, { fill: '#2a2d34', radius: 2.8, clips: [C('stack-in', MSG, 0.35)] }),
          text('theirst', 'Here is the link you asked for', 11, 38, 3, { box: { anchor: 'left' }, style: { fontSize: 3, fontWeight: 500, color: '#ffffff' }, clips: [C('fade', MSG + 0.1, 0.25)] }),
          rect('card', 40, 51, 64, 18, { fill: '#1d2027', radius: 2.4, clips: [withSound(C('stack-in', LINK, 0.45, { lift: 80 }, 'back.out(1.6)'), 'notify')] }),
          rect('thumb', 40, 46, 64, 8, { fill: 'linear-gradient(120deg,#2ad38b,#00B295 55%,#0e7c66)', radius: 2.4, clips: [C('fade', LINK + 0.15, 0.3)] }),
          text('card-title', 'The free guide', 11, 53.3, 3.3, { box: { anchor: 'left' }, style: { fontSize: 3.3, fontWeight: 800, color: '#ffffff' }, clips: [C('fade', LINK + 0.2, 0.3)] }),
          text('card-url', 'your-site.com/guide', 11, 57.2, 3.1, { box: { anchor: 'left' }, style: { fontSize: 3.1, fontWeight: 500, color: '#9aa1ab' }, clips: [C('fade', LINK + 0.25, 0.3)] }),
          text('seen', 'Seen', 72, 63.5, 3.1, { box: { anchor: 'right' }, style: { fontSize: 3.1, fontWeight: 500, color: '#6b7280' }, clips: [C('fade', LINK + 0.9, 0.3)] }),
        ], [dmIn]),
      ]);
    },
  },
  {
    id: 'prompt', name: 'Prompt bar', description: 'A prompt typed into an AI prompt bar, then the send button pressed.',
    build: () => group('prompt', 'Prompt bar', [
      rect('bar', 50, 80, 86, 7, { fill: '#ffffff', radius: 3.5, clips: [C('slide', 0, 0.45, { from: 'bottom' })] }),
      text('typed', 'Edit this in my style', 12, 80, 3.6, { box: { anchor: 'left' }, style: { fontSize: 3.6, fontWeight: 500, color: '#1b1d22' }, clips: [C('text-typewriter', 0.5, 1.1, { caret: true })] }),
      { id: 'go', type: 'shape', shape: 'ellipse', fill: '#ff6a2b', box: { x: 87, y: 80, w: 5.2, ratio: 1 }, clips: [C('pop', 0.3, 0.3), C('pulse', 1.8, 0.4)] } as Layer,
    ]),
  },
  {
    id: 'chat', name: 'Chat window', description: 'A chat: your message lands, then the reply is typed and ticks through its steps (an AI doing the work).',
    build: () => group('chat', 'Chat window', [
      rect('win', 50, 45, 86, 44, { fill: '#fbfaf7', radius: 2.5, clips: [C('pop', 0, 0.4)] }),
      text('title', 'Assistant', 12, 27, 3.6, { box: { anchor: 'left' }, style: { fontSize: 3.6, fontWeight: 800, color: '#d9572a' }, clips: [C('fade', 0.2, 0.3)] }),
      rect('me', 62, 34, 50, 6, { fill: '#e9e6df', radius: 2.5, clips: [C('stack-in', 0.5, 0.35)] }),
      text('met', 'Edit this video, caption every word', 62, 34, 3.2, { style: { fontSize: 3.2, fontWeight: 500, color: '#222222' }, clips: [C('fade', 0.6, 0.3)] }),
      text('ai', 'On it.', 12, 43, 3, { box: { anchor: 'left' }, style: { fontSize: 3, fontWeight: 600, color: '#222222' }, clips: [C('text-typewriter', 1.1, 0.4)] }),
      text('s1', 'Cut the pauses', 18, 49, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 500, color: '#333333' }, clips: [C('fade', 1.6, 0.25), C('tick', 1.7, 0.4, { color: '#d9572a' })] }),
      text('s2', 'Caption every word', 18, 55, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 500, color: '#333333' }, clips: [C('fade', 2.1, 0.25), C('tick', 2.2, 0.4, { color: '#d9572a' })] }),
      text('s3', 'Add the effects', 18, 61, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 500, color: '#333333' }, clips: [C('fade', 2.6, 0.25), C('tick', 2.7, 0.4, { color: '#d9572a' })] }),
    ]),
  },
  {
    id: 'filedrop', name: 'File drop', description: 'A dashed drop zone ("Drop your raw video here"), a file card drops into it, and the outline turns solid: received.',
    build: () => group('filedrop', 'File drop', [
      rect('zone', 50, 45, 76, 24, { fill: 'rgba(255,255,255,0.04)', stroke: '#9aa3ad', strokeWidth: 0.3, dash: 1.4, radius: 2, clips: [C('fade', 0, 0.3), C('march', 0.3, 1.2), C('dash-solid', 1.6, 0.4)] }),
      text('hint', 'Drop your raw video here', 50, 45, 3.2, { style: { fontSize: 3.2, fontWeight: 600, color: '#c9d1da' }, clips: [C('fade', 0.2, 0.3), C('fade', 1.0, 0.2, { direction: 'out' })] }),
      rect('file', 50, 45, 40, 7, { fill: '#ffffff', radius: 1.2, clips: [C('stack-in', 1.1, 0.4)] }),
      text('fname', 'raw-video.mov', 50, 45, 3.4, { style: { fontSize: 3.4, fontWeight: 700, color: '#1d2733', fontFamily: MONO }, clips: [C('fade', 1.25, 0.3)] }),
    ]),
  },
  {
    id: 'timeline', name: 'Editing timeline', description: 'A video editor\'s timeline: clips slide into three tracks and the playhead runs across.',
    build: () => group('timeline', 'Editing timeline', [
      rect('panel', 50, 72, 92, 18, { fill: '#15181d', radius: 1.5, clips: [C('slide', 0, 0.4, { from: 'bottom' })] }),
      rect('v1', 30, 67, 36, 3.6, { fill: '#3b82f6', radius: 0.6, clips: [C('grow', 0.4, 0.4)] }),
      rect('v2', 66, 67, 30, 3.6, { fill: '#6366f1', radius: 0.6, clips: [C('grow', 0.55, 0.4)] }),
      rect('t1', 40, 72, 56, 3.6, { fill: '#f59e0b', radius: 0.6, clips: [C('grow', 0.7, 0.4)] }),
      rect('a1', 50, 77, 80, 3.6, { fill: '#10b981', radius: 0.6, clips: [C('grow', 0.85, 0.4)] }),
      rect('head', 10, 72, 0.5, 15, { fill: '#ff3b47', clips: [C('fade', 1.2, 0.2), C('keyframes', 1.2, 2, { frames: [{ t: 0, x: 0 }, { t: 2, x: 400 }] }, 'none')] }),
    ]),
  },
  {
    id: 'growth', name: 'Growth chart', description: 'A line climbs up the chart while a counter rolls up to "10×": growth, results.',
    build: () => group('growth', 'Growth chart', [
      rect('card', 50, 50, 84, 34, { fill: '#10141a', radius: 2, stroke: '#2b3644', strokeWidth: 0.15, clips: [C('pop', 0, 0.4)] }),
      { id: 'line', type: 'path', d: 'M 0 95 C 30 92, 55 80, 70 55 S 90 8, 100 2', stroke: '#ff3b47', strokeWidth: 0.6, glow: 0.6, arrow: 'end', box: { x: 50, y: 54, w: 70, h: 24 }, clips: [C('draw', 0.3, 1.6)] } as Layer,
      text('count', '10×', 80, 38, 7, { style: { fontSize: 7, fontWeight: 900, color: '#ffffff' }, clips: [C('fade', 0.3, 0.2), C('odometer', 0.3, 1.6, { from: 1 })] }),
    ]),
  },
  {
    id: 'storyboard', name: 'Storyboard deck', description: 'Four storyboard cards fly in and fan out, one after another.',
    build: () => group('storyboard', 'Storyboard deck', ['Hook', 'Problem', 'Demo', 'Call to action'].map((label, i) =>
      group(`card${i}`, label, [
        rect(`c${i}`, 22 + i * 19, 50, 17, 26, { fill: '#fbfaf6', radius: 1, stroke: '#d8d2c4', strokeWidth: 0.15 }),
        text(`n${i}`, String(i + 1), 22 + i * 19, 42, 5, { style: { fontSize: 5, fontWeight: 900, color: '#d9572a', fontFamily: SERIF } }),
        text(`l${i}`, label, 22 + i * 19, 56, 3.2, { style: { fontSize: 3.2, fontWeight: 700, color: '#333333' } }),
      ], [C('strip-in', i * 0.18, 0.45, { from: i % 2 ? 'left' : 'right', tilt: (i - 1.5) * 5 })]))),
  },
  {
    id: 'icons', name: 'App icons, one struck off', description: 'A row of app icons wobbles, then one is struck through and falls away ("you won\'t need this one").',
    build: () => group('icons', 'App icons', ['#1d1d1f', '#7c3aed', '#ec4899', '#2563eb'].map((fill, i) => ({
      id: `icon${i}`, type: 'shape', shape: 'rect', fill, radius: 2.2, box: { x: 20 + i * 20, y: 30, w: 15, ratio: 1 },
      clips: [C('pop', i * 0.1, 0.35), C('jiggle', 0.6, 1.2), ...(i === 1 ? [C('strike', 1.4, 0.9)] : [])],
    } as Layer))),
  },
  {
    id: 'checklist', name: 'Checklist that counts', description: 'A counter rolls up while each line of a checklist ticks off: "20 effects, all done".',
    build: () => group('checklist', 'Checklist', [
      text('num', '20', 12, 20, 11, { box: { anchor: 'left' }, style: { fontSize: 11, fontWeight: 900, color: '#ff4a2b' }, clips: [C('odometer', 0, 2.2, { from: 0 })] }),
      text('of', '/ 20 effects', 36, 22, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 700, color: '#ffffff' }, clips: [C('fade', 0.1, 0.3)] }),
      ...['Orbit', 'Snap zoom', 'Gravity drop', 'Paper cut-out', 'Frame break'].map((t, i) =>
        text(`i${i}`, t, 20, 34 + i * 6, 3, { box: { anchor: 'left' }, style: { fontSize: 3, fontWeight: 600, color: '#dfe5ec' }, clips: [C('fade', 0.3 + i * 0.35, 0.2), C('tick', 0.35 + i * 0.35, 0.4, { color: '#ff4a2b' })] })),
    ]),
  },
  {
    id: 'storm', name: 'Headline storm', description: 'Tilted headline strips fly in from alternating sides and pile up.',
    build: () => group('storm', 'Headline storm', ['EDITING JUST GOT FAST', 'ONE PROMPT. TWENTY EFFECTS.', 'EVERY WORD CAPTIONED', 'MOTION ON EVERY CUT', 'READY TO POST'].map((t, i) =>
      text(`h${i}`, t, 50 + (i % 2 ? -6 : 6), 18 + i * 9, 3.4, {
        style: { fontSize: 3.4, fontWeight: 900, color: i % 3 === 1 ? '#ffffff' : '#111111' }, pill: { fill: i % 3 === 1 ? '#e8202a' : '#ffffff', padX: 0.5, padY: 0.25, radius: 0.1 },
        clips: [C('strip-in', i * 0.22, 0.4, { from: i % 2 ? 'left' : 'right', tilt: [-6, 4, -3, 7, -5][i] })],
      }))),
  },
  {
    id: 'hook', name: 'Kinetic hook', description: 'The hook in two big words, slammed in over a bar that wipes across: the first two seconds.',
    build: () => group('hook', 'Kinetic hook', [
      rect('bar', 50, 16, 100, 13, { fill: '#111111', clips: [C('wipe', 0, 0.3)] }),
      text('w1', 'KINETIC', 50, 13, 13, { style: { fontSize: 13, fontWeight: 900, color: '#ffffff' }, clips: [C('text-slam', 0.15, 0.45)] }),
      text('w2', 'HOOK', 50, 24, 13, { style: { fontSize: 13, fontWeight: 900, color: '#ffffff' }, pill: { fill: '#e8202a', padX: 0.2, padY: 0, radius: 0 }, clips: [C('gravity-drop', 0.45, 0.8)] }),
    ]),
  },
  {
    id: 'titlecard', name: 'Title card', description: 'A full-screen title card: a running timecode above a big serif title, rising in.',
    build: () => group('titlecard', 'Title card', [
      rect('bg', 50, 50, 100, 100, { fill: '#f1ede4', clips: [C('fade', 0, 0.2)] }),
      text('tc', '00:00:00:00', 50, 38, 3.2, { style: { fontSize: 3.2, fontWeight: 500, color: '#6b6457', fontFamily: MONO }, clips: [C('timecode', 0, 2.5, { from: 3725 })] }),
      text('title', 'TITLE\nCARD', 50, 50, 15, { style: { fontSize: 15, fontWeight: 400, color: '#1c2a24', fontFamily: SERIF, lineHeight: 0.95, align: 'center' }, clips: [C('text-rise', 0.2, 0.7)] }),
    ]),
  },
  {
    id: 'intertitle', name: 'Intertitle', description: 'A silent-film card: an ornate frame draws in round a line of italic serif text.',
    build: () => group('intertitle', 'Intertitle', [
      rect('bg', 50, 50, 100, 100, { fill: '#1d3b30', clips: [C('fade', 0, 0.3)] }),
      rect('outer', 50, 50, 70, 46, { fill: 'transparent', stroke: '#e9e1cc', strokeWidth: 0.25, radius: 0.3, clips: [C('grow', 0.2, 0.5)] }),
      rect('inner', 50, 50, 64, 40, { fill: 'transparent', stroke: '#e9e1cc', strokeWidth: 0.12, radius: 0.3, clips: [C('grow', 0.35, 0.5)] }),
      text('words', 'Intertitle.', 50, 50, 8, { style: { fontSize: 8, fontWeight: 400, color: '#e9e1cc', fontFamily: SERIF, italic: true }, clips: [C('fade', 0.6, 0.6)] }),
    ]),
  },
  {
    id: 'receipt', name: 'Receipt', description: 'A slip prints out of the top of the screen line by line: the effect\'s name, the total.',
    build: () => group('receipt', 'Receipt', [
      group('slip', 'Slip', [
        rect('paper', 40, 16, 70, 28, { fill: '#fbfaf3' }),
        text('l1', 'EFFECT NAME', 10, 7, 2.8, { box: { anchor: 'left' }, style: { fontSize: 2.8, fontWeight: 500, color: '#555555', fontFamily: MONO } }),
        text('l2', 'RECEIPT\nPRINTER', 10, 14, 5.2, { box: { anchor: 'left' }, style: { fontSize: 5.2, fontWeight: 700, color: '#111111', fontFamily: MONO, lineHeight: 1 } }),
        text('l3', 'TOTAL        2 WORDS', 10, 21.5, 2.8, { box: { anchor: 'left' }, style: { fontSize: 2.8, fontWeight: 500, color: '#555555', fontFamily: MONO } }),
      ], [C('receipt', 0, 1.2)]),
    ]),
  },
  {
    id: 'screenplay', name: 'Screenplay page', description: 'A screenplay page typed line by line, then a line highlighted.',
    build: () => group('screenplay', 'Screenplay page', [
      rect('page', 50, 50, 100, 100, { fill: '#f4f0e6', clips: [C('fade', 0, 0.2)] }),
      text('scene', 'INT. GREEN ROOM - DAY', 10, 30, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 500, color: '#222222', fontFamily: MONO }, clips: [C('text-typewriter', 0.2, 0.6)] }),
      text('who', 'PRESENTER', 50, 38, 3.4, { style: { fontSize: 3.4, fontWeight: 500, color: '#222222', fontFamily: MONO }, clips: [C('text-typewriter', 0.9, 0.3)] }),
      text('line', 'Kinetic hook.\nTitle card dive.\nScreenplay page.', 50, 47, 3.4, { style: { fontSize: 3.4, fontWeight: 500, color: '#222222', fontFamily: MONO, align: 'center', lineHeight: 1.3 }, clips: [C('text-typewriter', 1.3, 1.2), C('select-box', 2.7, 0.4, { word: 5, words: 2, color: '#f5c542' })] }),
    ]),
  },
  {
    id: 'masthead', name: 'Magazine cover', description: 'A magazine masthead, cover lines and an issue badge. Put it under a person cut out of the footage so the title sits behind their head.',
    build: () => group('masthead', 'Magazine cover', [
      text('mast', 'TAKE', 50, 13, 30, { style: { fontSize: 30, fontWeight: 900, color: '#e8202a', letterSpacing: -0.04 }, clips: [C('fade', 0, 0.4)] }),
      text('issue', 'OCTOBER 2026 · ISSUE No. 1', 50, 4, 2.8, { style: { fontSize: 2.8, fontWeight: 700, color: '#ffffff', letterSpacing: 0.2 }, clips: [C('fade', 0.3, 0.4)] }),
      text('line1', 'MOTION\nMADE\nEASY', 86, 46, 4.2, { box: { anchor: 'right' }, style: { fontSize: 4.2, fontWeight: 900, color: '#ffffff', align: 'right', lineHeight: 0.95 }, clips: [C('strip-in', 0.5, 0.4, { from: 'right', tilt: 0 })] }),
      { id: 'badge', type: 'shape', shape: 'ellipse', fill: '#e8202a', box: { x: 84, y: 68, w: 14, ratio: 1 }, clips: [C('pop', 0.8, 0.4)] } as Layer,
      text('badget', '20\nEFFECTS', 84, 68, 2.6, { style: { fontSize: 2.6, fontWeight: 900, color: '#ffffff', align: 'center', lineHeight: 0.95 }, clips: [C('fade', 0.9, 0.3)] }),
    ]),
  },
  {
    id: 'loadout', name: 'Loadout', description: 'Five locked slots fill one by one while a counter steps 0/5 to 5/5 and a card names each item: a stack, a toolkit, the steps of a setup. Change the names, then stretch the group to your voice-over.',
    build: () => {
      const items = ['Project', 'Words', 'Sound', 'Stems', '3D'];
      const step = 1.6, first = 0.9, accent = '#e0603a', ink = '#1d1f24', dim = '#9aa0a8';
      const at = (i: number) => first + i * step;
      const slots = items.flatMap((name, i) => {
        const x = 18 + i * 16;
        return [
          rect(`slot${i + 1}`, x, 20, 12, 6.75, { fill: 'rgba(0,0,0,0)', stroke: dim, strokeWidth: 0.25, dash: 1, radius: 1.2,
            clips: [C('stack-in', 0.15 + i * 0.07, 0.4), C('dash-solid', at(i), 0.3), C('recolor', at(i), 0.3, { to: accent }), C('pop', at(i), 0.35, { from: 0.8 })] }),
          text(`mark${i + 1}`, '?', x, 20, 3.4, { style: { fontSize: 3.4, fontWeight: 700, color: dim, fontFamily: MONO },
            clips: [C('fade', 0.25 + i * 0.07, 0.3), C('text-swap', at(i), 0.3, { to: String(i + 1).padStart(2, '0'), style: 'roll' }), C('recolor', at(i), 0.3, { to: '#ffffff' })] }),
          text(`tag${i + 1}`, 'LOCKED', x, 26, 1.7, { style: { fontSize: 1.7, fontWeight: 600, color: dim, fontFamily: MONO, letterSpacing: 0.08 },
            clips: [C('fade', 0.3 + i * 0.07, 0.3), C('text-swap', at(i) + 0.1, 0.3, { to: name.toUpperCase(), style: 'roll' }), C('recolor', at(i) + 0.1, 0.3, { to: ink })] }),
        ];
      });
      // The card names the item that just unlocked, one after another on the same layer.
      const swaps = items.slice(1).map((name, i) => C('text-swap', at(i + 1), 0.4, { to: name, style: 'slide' }));
      const numbers = items.slice(1).map((_, i) => C('text-swap', at(i + 1), 0.4, { to: `ITEM ${String(i + 2).padStart(2, '0')}`, style: 'roll' }));
      const counts = items.map((_, i) => C('text-swap', at(i), 0.3, { to: `${i + 1}/5`, style: 'roll' }));
      return group('loadout', 'Loadout', [
        text('kicker', 'THE FULL STACK', 12, 10, 2, { box: { anchor: 'left' }, style: { fontSize: 2, fontWeight: 600, color: dim, fontFamily: MONO, letterSpacing: 0.12 }, clips: [C('fade', 0, 0.3)] }),
        text('count', '0/5', 88, 10, 3, { box: { anchor: 'right' }, style: { fontSize: 3, fontWeight: 800, color: accent, fontFamily: MONO }, clips: [C('fade', 0, 0.3), ...counts] }),
        ...slots,
        rect('card', 50, 38, 76, 10, { fill: '#ffffff', stroke: '#e3e0da', strokeWidth: 0.2, radius: 1.6, clips: [C('stack-in', at(0) - 0.1, 0.45)] }),
        text('num', 'ITEM 01', 18, 35.6, 1.8, { box: { anchor: 'left' }, style: { fontSize: 1.8, fontWeight: 600, color: accent, fontFamily: MONO, letterSpacing: 0.1 }, clips: [C('fade', at(0) + 0.1, 0.3), ...numbers] }),
        text('name', items[0], 18, 39.4, 6, { box: { anchor: 'left', w: 64 }, style: { fontSize: 6, fontWeight: 900, color: ink, align: 'left', uppercase: true }, clips: [C('text-rise', at(0) + 0.15, 0.5), ...swaps] }),
      ]);
    },
  },
  {
    id: 'voicenote', name: 'Voice note', description: 'A voice message bubble: it pops in, the play button presses, the waveform plays through and the time counts up.',
    build: () => {
      const bars = Array.from({ length: 28 }, (_, i) => {
        const hgt = 1.2 + 3.2 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6));
        return rect(`bar${i + 1}`, 30 + i * 1.55, 14, 0.75, hgt, { fill: '#c9ced6', radius: 0.4, clips: [C('fade', 0.2, 0.2), C('recolor', 0.9 + i * 0.06, 0.15, { to: '#2ad38b' })] });
      });
      return group('voicenote', 'Voice note', [
        rect('bubble', 50, 14, 84, 9, { fill: '#ffffff', radius: 4.5, clips: [C('stack-in', 0, 0.4)] }),
        { id: 'play', type: 'shape', shape: 'ellipse', fill: '#2ad38b', box: { x: 18, y: 14, w: 6.5, ratio: 1 }, clips: [C('pop', 0.15, 0.3), C('pulse', 0.7, 0.3, { scale: 0.88, times: 1 })] } as Layer,
        text('icon', '▶', 18.4, 14, 3, { style: { fontSize: 3, fontWeight: 900, color: '#ffffff' }, clips: [C('fade', 0.2, 0.2)] }),
        ...bars,
        text('time', '0:12', 82, 14, 2.8, { style: { fontSize: 2.8, fontWeight: 700, color: '#5f6266', fontFamily: MONO }, clips: [C('fade', 0.2, 0.2), C('text-count', 0.9, 1.8, { from: 0 })] }),
        text('label', 'Voice note', 50, 21, 2.4, { style: { fontSize: 2.4, fontWeight: 700, color: '#ffffff' }, pill: { fill: 'rgba(0,0,0,0.55)', padX: 0.9, padY: 0.35, radius: 2 }, clips: [C('fade', 0.4, 0.3)] } as Record<string, unknown>),
      ]);
    },
  },
  {
    id: 'predict', name: 'Predict keys', description: 'A phone keyboard slides up, a sentence is typed, and the suggestion bar offers the next word, which is tapped: "your words, predicted".',
    build: () => {
      const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
      const keys = rows.flatMap((row, r) => row.split('').map((ch, i) => {
        const x = 50 + (i - (row.length - 1) / 2) * 8.6, y = 80 + r * 5.6;
        return [
          rect(`k${r}${i}`, x, y, 7.6, 4.6, { fill: '#ffffff', radius: 0.9, clips: [] }),
          text(`kt${r}${i}`, ch, x, y, 3, { style: { fontSize: 3, fontWeight: 500, color: '#1c1e22' } }),
        ];
      }).flat());
      return group('predict', 'Predict keys', [
        rect('board', 50, 85, 100, 26, { fill: '#d4d7dd', clips: [C('slide', 0, 0.45, { from: 'bottom' })] }),
        rect('field', 50, 66, 88, 6.5, { fill: '#ffffff', radius: 3.2, clips: [C('fade', 0.2, 0.3)] }),
        text('typed', 'Make the edit feel', 10, 66, 3.2, { box: { anchor: 'left' }, style: { fontSize: 3.2, fontWeight: 500, color: '#1c1e22' }, clips: [C('text-typewriter', 0.5, 1, { caret: true }), C('text-swap', 2.2, 0.3, { to: 'Make the edit feel alive', style: 'fade' })] }),
        rect('sug', 50, 73.5, 100, 4.6, { fill: '#c7cbd2', clips: [C('fade', 0.3, 0.3)] }),
        text('s1', 'fast', 20, 73.5, 2.8, { style: { fontSize: 2.8, fontWeight: 600, color: '#3a3d42' }, clips: [C('fade', 1.4, 0.2)] }),
        text('s2', 'alive', 50, 73.5, 2.8, { style: { fontSize: 2.8, fontWeight: 800, color: '#1c1e22' }, clips: [C('fade', 1.45, 0.2), C('pulse', 1.9, 0.3, { scale: 1.25, times: 1 })] }),
        text('s3', 'real', 80, 73.5, 2.8, { style: { fontSize: 2.8, fontWeight: 600, color: '#3a3d42' }, clips: [C('fade', 1.5, 0.2)] }),
        ...keys,
      ]);
    },
  },
  {
    id: 'frontpage', name: 'Newspaper front page', description: 'A newspaper front page: the paper\'s name, a huge headline, columns of text and a photo slot. Put a person cut out of the footage with Risograph or Engraving in the photo slot for "made the front page".',
    build: () => group('frontpage', 'Newspaper front page', [
      rect('paper', 50, 50, 100, 100, { fill: '#efe8d8', clips: [C('fade', 0, 0.3)] }),
      text('name', 'The Daily Reel', 50, 9, 8.6, { style: { fontSize: 8.6, fontWeight: 700, color: '#1d1b17', fontFamily: SERIF }, clips: [C('fade', 0.15, 0.4)] }),
      rect('rule1', 50, 14.4, 92, 0.25, { fill: '#1d1b17', clips: [C('grow', 0.3, 0.4, { from: 'left' })] }),
      text('date', 'FRIDAY · ONE EDITION · ALL THE NEWS THAT FITS', 50, 16, 1.9, { style: { fontSize: 1.9, fontWeight: 600, color: '#1d1b17', letterSpacing: 0.12 }, clips: [C('fade', 0.4, 0.3)] }),
      rect('rule2', 50, 17.6, 92, 0.25, { fill: '#1d1b17', clips: [C('grow', 0.4, 0.4, { from: 'left' })] }),
      text('head', 'BIG NEWS', 50, 25, 12, { style: { fontSize: 12, fontWeight: 900, color: '#1d1b17', fontFamily: SERIF }, clips: [C('text-slam', 0.6, 0.45)] }),
      text('deck', 'in one line, under the headline', 50, 32.5, 4, { style: { fontSize: 4, fontWeight: 400, color: '#1d1b17', fontFamily: SERIF, fontStyle: 'italic' }, clips: [C('fade', 0.9, 0.4)] }),
      rect('photo', 50, 58, 50, 36, { fill: '#d8d0bd', stroke: '#1d1b17', strokeWidth: 0.25, clips: [C('fade', 1, 0.4)] }),
      text('colL', 'The lead. The story starts here and runs down the column in small serif type, the way a front page reads.', 5, 58, 1.7, { box: { anchor: 'left', w: 18 }, style: { fontSize: 1.7, fontWeight: 400, color: '#1d1b17', fontFamily: SERIF, align: 'left', lineHeight: 1.3 }, clips: [C('fade', 1.2, 0.4)] }),
      text('colR', 'The ask. A second column on the right, with the details and a quote.', 95, 58, 1.7, { box: { anchor: 'right', w: 18 }, style: { fontSize: 1.7, fontWeight: 400, color: '#1d1b17', fontFamily: SERIF, align: 'left', lineHeight: 1.3 }, clips: [C('fade', 1.3, 0.4)] }),
      text('caption', 'Pictured: you, on the front page.', 50, 78, 1.9, { style: { fontSize: 1.9, fontWeight: 400, color: '#1d1b17', fontFamily: SERIF, fontStyle: 'italic' }, clips: [C('fade', 1.4, 0.4)] }),
    ]),
  },
  {
    id: 'banknote', name: 'Banknote', description: 'A banknote: an engraved border, serial numbers, a big value that rolls up like an odometer and an oval for the portrait. Put a person cut out of the footage with the Engraving preset (Oval on) in the oval.',
    build: () => group('banknote', 'Banknote', [
      rect('note', 50, 50, 94, 74, { fill: '#e6e2cf', stroke: '#2f4a3a', strokeWidth: 0.8, radius: 1, clips: [C('zoom', 0, 0.45)] }),
      rect('inner', 50, 50, 88, 69, { fill: 'rgba(0,0,0,0)', stroke: '#2f4a3a', strokeWidth: 0.25, radius: 0.6, clips: [C('draw', 0.3, 0.6)] }),
      text('serialL', 'AI 0274 553 VE', 22, 19, 2.2, { style: { fontSize: 2.2, fontWeight: 700, color: '#2f4a3a', fontFamily: MONO, letterSpacing: 0.08 }, clips: [C('fade', 0.4, 0.3)] }),
      text('serialR', 'AI 0274 553 VE', 78, 19, 2.2, { style: { fontSize: 2.2, fontWeight: 700, color: '#2f4a3a', fontFamily: MONO, letterSpacing: 0.08 }, clips: [C('fade', 0.4, 0.3)] }),
      { id: 'oval', type: 'shape', shape: 'ellipse', fill: 'rgba(0,0,0,0)', stroke: '#2f4a3a', strokeWidth: 0.5, box: { x: 50, y: 45, w: 46, h: 40 }, clips: [C('fade', 0.5, 0.4)] } as Layer,
      text('value', '174,953', 50, 72, 11, { style: { fontSize: 11, fontWeight: 700, color: '#2f4a3a', fontFamily: SERIF }, clips: [C('odometer', 0.7, 1.8)] }),
      text('legend', 'ONE PROMISE TO PAY THE BEARER', 50, 80.5, 1.9, { style: { fontSize: 1.9, fontWeight: 700, color: '#2f4a3a', letterSpacing: 0.14 }, clips: [C('fade', 1, 0.4)] }),
    ]),
  },
  {
    id: 'daydial', name: 'Day dial', description: 'A big dial with the days around it turns behind the speaker, like a calendar wheel. Put it under a person cut out of the footage.',
    build: () => {
      const n = 12;
      const ticks = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return text(`d${i + 1}`, `day ${i + 1}`, 50 + Math.sin(a) * 36, 40 - Math.cos(a) * 20.3, 3, { box: { rotate: (i / n) * 360 }, style: { fontSize: 3, fontWeight: 600, color: '#1d1b17', fontFamily: SERIF, fontStyle: 'italic' } });
      });
      return group('daydial', 'Day dial', [
        { id: 'face', type: 'shape', shape: 'ellipse', fill: '#efe8d8', stroke: '#1d1b17', strokeWidth: 0.3, box: { x: 50, y: 40, w: 90, ratio: 1 }, clips: [] } as Layer,
        { id: 'ring', type: 'shape', shape: 'ellipse', fill: 'rgba(0,0,0,0)', stroke: '#1d1b17', strokeWidth: 0.2, box: { x: 50, y: 40, w: 64, ratio: 1 }, clips: [] } as Layer,
        ...ticks,
      ], [C('fade', 0, 0.4), C('keyframes', 0, 4, { frames: [{ t: 0, rotate: -50 }, { t: 4, rotate: 40 }] })]);
    },
  },
  {
    id: 'giantcaps', name: 'Giant captions', description: 'Big captions from the voice-over, each word slamming in as it is said (transcribe the voice first).',
    build: () => ({ id: 'giant', type: 'captions', name: 'Giant captions', box: { x: 50, y: 62, w: 86 }, style: { fontSize: 9, fontWeight: 900, color: '#ffffff' }, uppercase: true, maxWords: 2, motion: 'slam', mode: 'word', highlight: '#ffd166', clips: [] } as Layer),
  },
  {
    id: 'reply', name: 'Replying to a comment', description: 'A viewer’s comment as a sticker at the top of a reel ("Reply to @name’s comment" and the question), popping in with a tilt: open a reel by answering a question. Change the name and the words.',
    build: () => group('reply', 'Replying to a comment', [
      rect('card', 50, 17.5, 84, 14, { radius: 2.4, fill: '#ffffff', box: { x: 50, y: 17.5, w: 84, h: 14, rotate: -2 }, clips: [withSound(C('pop', 0, 0.4, { from: 0.6 }, 'back.out(1.8)'), 'pop'), C('jiggle', 0.5, 1.2, { angle: 1.2, speed: 3 })] }),
      { id: 'avatar', type: 'shape', shape: 'ellipse', fill: 'linear-gradient(135deg,#2ad38b,#0e7c66)', box: { x: 16, y: 14, w: 7, ratio: 1, rotate: -2 }, clips: [C('pop', 0.15, 0.3)] } as Layer,
      text('who', 'Reply to @your.viewer’s comment', 22.5, 13.6, 3.1, { box: { anchor: 'left', rotate: -2 }, style: { fontSize: 3.1, fontWeight: 600, color: '#6b7280' }, clips: [C('fade', 0.2, 0.25)] }),
      text('ask', 'Is there a free way to do this?', 12, 20, 4.6, { box: { anchor: 'left', w: 76, rotate: -2 }, style: { fontSize: 4.6, fontWeight: 800, color: '#111111', align: 'left', lineHeight: 1.15 }, clips: [C('text-typewriter', 0.35, 0.9)] }),
    ]),
  },
  {
    id: 'tierlist', name: 'Tier list', description: 'A tier list: S to D rows in their colours, and items that drop into their rows one by one with a sound. Change the items, the rows they land in and when.',
    build: () => {
      const tiers = [['S', '#ff7f7f'], ['A', '#ffbf7f'], ['B', '#ffdf7f'], ['C', '#bfff7f'], ['D', '#7fbfff']] as const;
      const items: Array<[string, number]> = [['Speed', 0], ['Price', 1], ['Design', 0], ['Support', 2], ['Updates', 3]];
      const rowY = (i: number) => 30 + i * 9.4;
      const slot = new Map<number, number>();
      return group('tierlist', 'Tier list', [
        text('title', 'RANKED', 50, 19, 6.5, { style: { fontSize: 6.5, fontWeight: 900, color: '#ffffff', letterSpacing: 0.04 }, clips: [C('text-slam', 0, 0.45)] }),
        ...tiers.flatMap(([t, color], i) => [
          rect(`row${t}`, 56, rowY(i), 74, 8.6, { fill: '#1b1f26', radius: 0.8, clips: [C('wipe', 0.15 + i * 0.07, 0.35, { from: 'left' })] }),
          rect(`tag${t}`, 13, rowY(i), 12, 8.6, { fill: color, radius: 0.8, clips: [C('pop', 0.2 + i * 0.07, 0.3)] }),
          text(`t${t}`, t, 13, rowY(i), 5, { style: { fontSize: 5, fontWeight: 900, color: '#111111' }, clips: [C('fade', 0.25 + i * 0.07, 0.2)] }),
        ]),
        ...items.map(([label, tier], k) => {
          const n = slot.get(tier) ?? 0; slot.set(tier, n + 1);
          const at = 1 + k * 0.7;
          return text(`it${k}`, label, 31 + n * 19, rowY(tier), 3.3, {
            style: { fontSize: 3.3, fontWeight: 800, color: '#111111' }, pill: { fill: '#ffffff', padX: 0.7, padY: 0.45, radius: 0.4 },
            clips: [withSound(C('stack-in', at, 0.45, { lift: 120 }, 'back.out(1.6)'), 'pop')],
          });
        }),
      ]);
    },
  },
  {
    id: 'reveal', name: 'Reveal board', description: 'A numbered board whose answers are covered, then uncovered one by one with a sound, like a game show: top 5 lists, "the answers you got wrong". Change the answers and the times.',
    build: () => {
      const answers = ['Your first answer', 'The second one', 'A surprising third', 'The fourth', 'And the top one'];
      const y = (i: number) => 26 + i * 11;
      return group('reveal', 'Reveal board', [
        text('title', 'TOP 5', 50, 15, 7, { style: { fontSize: 7, fontWeight: 900, color: '#ffffff' }, clips: [C('text-slam', 0, 0.45)] }),
        ...answers.flatMap((a, i) => {
          const at = 1.2 + i * 1.1;
          return [
            rect(`bar${i}`, 50, y(i), 86, 9, { fill: '#ffffff', radius: 1.2, clips: [C('slide', 0.15 + i * 0.08, 0.35, { from: 'right' })] }),
            { id: `n${i}`, type: 'shape', shape: 'ellipse', fill: '#ff4a2b', box: { x: 14, y: y(i), w: 7, ratio: 1 }, clips: [C('pop', 0.3 + i * 0.08, 0.3)] } as Layer,
            text(`d${i}`, String(i + 1), 14, y(i), 3.8, { style: { fontSize: 3.8, fontWeight: 900, color: '#ffffff' }, clips: [C('fade', 0.35 + i * 0.08, 0.2)] }),
            text(`a${i}`, a, 22, y(i), 3.6, { box: { anchor: 'left', w: 60 }, style: { fontSize: 3.6, fontWeight: 800, color: '#111111', align: 'left' }, clips: [C('text-rise', at + 0.1, 0.4)] }),
            rect(`cover${i}`, 55.5, y(i), 70, 6.4, { fill: '#2b3038', radius: 0.8, clips: [C('fade', 0.4 + i * 0.08, 0.2), withSound(C('wipe', at, 0.35, { direction: 'out', from: 'left' }), 'reveal')] }),
          ];
        }),
      ]);
    },
  },
  {
    id: 'follow-button', name: 'Follow button', description: 'A profile card in a generic phone style: the Follow button is tapped (a ripple, a little press) and flips to a grey "Following". Change the name, the count and the colours.',
    build: () => group('follow-button', 'Follow button', [
      rect('card', 50, 50, 86, 15, { fill: '#16181d', radius: 3, clips: [C('pop', 0, 0.4)] }),
      { id: 'avatar', type: 'shape', shape: 'ellipse', fill: '#2ad38b', box: { x: 17, y: 50, w: 10, ratio: 1 }, clips: [C('pop', 0.15, 0.35)] } as Layer,
      text('name', 'Your Channel', 26, 47.6, 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 800, color: '#ffffff' }, clips: [C('fade', 0.25, 0.3)] }),
      text('count', '12.4K followers', 26, 52.4, 2.6, { box: { anchor: 'left' }, style: { fontSize: 2.6, fontWeight: 500, color: '#9aa1ab' }, clips: [C('fade', 0.3, 0.3)] }),
      rect('btn', 77, 50, 23, 6.5, { fill: '#ff3b5c', radius: 3.25, clips: [C('pop', 0.4, 0.35), C('pulse', 1.2, 0.24, { scale: 0.9, times: 1 }), C('recolor', 1.32, 0.25, { to: '#2b2f36' })] }),
      text('label', 'Follow', 77, 50, 3, { style: { fontSize: 3, fontWeight: 800, color: '#ffffff' }, clips: [C('fade', 0.5, 0.25), withSound(C('text-swap', 1.32, 0.3, { to: 'Following', style: 'roll' }), 'tap')] }),
      { id: 'tap', type: 'shape', shape: 'ellipse', fill: 'rgba(255,255,255,0.35)', box: { x: 77, y: 50, w: 9, ratio: 1 }, clips: [C('zoom', 1.15, 0.2, { scale: 0.3 }), C('fade', 1.3, 0.25, { direction: 'out' })] } as Layer,
    ]),
  },
  {
    id: 'toggles', name: 'Toggle switches', description: 'A settings panel in a generic phone style whose switches turn on one line at a time: the knob slides across and the track turns green. Change the lines, the times and the colour.',
    build: () => {
      const lines = ['Dark mode', 'Notifications', 'Auto-save'];
      const y = (i: number) => 40 + i * 10;
      const at = (i: number) => 0.9 + i * 0.6;
      return group('toggles', 'Toggle switches', [
        rect('panel', 50, 50, 86, 34, { fill: '#16181d', radius: 3, clips: [C('pop', 0, 0.4)] }),
        ...lines.flatMap((l, i) => [
          text(`t${i}`, l, 12, y(i), 3.4, { box: { anchor: 'left' }, style: { fontSize: 3.4, fontWeight: 600, color: '#ffffff' }, clips: [C('fade', 0.2 + i * 0.08, 0.3)] }),
          rect(`track${i}`, 80, y(i), 11, 6, { fill: '#3a3f47', radius: 3, clips: [C('fade', 0.25 + i * 0.08, 0.3), C('recolor', at(i), 0.25, { to: '#2ad38b' })] }),
          { id: `knob${i}`, type: 'shape', shape: 'ellipse', fill: '#ffffff', box: { x: 77.5, y: y(i), w: 5, ratio: 1 },
            clips: [C('fade', 0.3 + i * 0.08, 0.3), withSound(C('keyframes', at(i), 0.3, { frames: [{ t: 0, x: 0 }, { t: 0.3, x: 100 }] }, 'power3.out'), 'click')] } as Layer,
        ]),
      ]);
    },
  },
  {
    id: 'notifications', name: 'Notifications', description: 'Phone notifications in a generic style stack up one by one, each with a soft glow as it lands: sales, sign-ups, messages. Change the words and the app colours.',
    build: () => {
      const items: Array<[string, string, string]> = [['New sale', '$48.00 from a new customer', '#2ad38b'], ['New subscriber', 'Someone joined your list', '#5580ff'], ['Payment received', '$120.00 has arrived', '#ffb020']];
      const y = (i: number) => 22 + i * 10;
      const at = (i: number) => 0.2 + i * 0.7;
      return group('notifications', 'Notifications', items.flatMap(([title, body, tint], i) => [
        rect(`card${i}`, 50, y(i), 88, 8.5, { fill: 'rgba(32,35,41,0.94)', radius: 2.4, clips: [withSound(C('stack-in', at(i), 0.4), 'notify'), C('glow', at(i) + 0.2, 0.4, { color: tint, size: 1, strength: 0.7 }), C('glow', at(i) + 0.9, 0.5, { direction: 'out', color: tint, size: 1, strength: 0.7 })] }),
        { id: `icon${i}`, type: 'shape', shape: 'rect', fill: tint, radius: 1.4, box: { x: 12, y: y(i), w: 5.5, ratio: 1 }, clips: [C('stack-in', at(i), 0.4)] } as Layer,
        text(`title${i}`, title, 18.5, y(i) - 1.6, 2.7, { box: { anchor: 'left' }, style: { fontSize: 2.7, fontWeight: 800, color: '#ffffff' }, clips: [C('stack-in', at(i), 0.4)] }),
        text(`body${i}`, body, 18.5, y(i) + 1.7, 2.4, { box: { anchor: 'left' }, style: { fontSize: 2.4, fontWeight: 500, color: '#a8adb5' }, clips: [C('stack-in', at(i), 0.4)] }),
        text(`time${i}`, 'now', 90, y(i) - 1.6, 2.1, { box: { anchor: 'right' }, style: { fontSize: 2.1, fontWeight: 500, color: '#8a8f98' }, clips: [C('stack-in', at(i), 0.4)] }),
      ]));
    },
  },
  {
    id: 'glass-widgets', name: 'Glass widgets', description: 'Four frosted-glass widgets float in around the speaker and drift gently: a stat tile, a progress ring that fills, a calendar date and a now-playing card. Over footage, the glass blurs the video behind it. Change the words, the numbers and where they sit.',
    build: () => {
      const glass = { fill: 'rgba(255,255,255,0.13)', stroke: 'rgba(255,255,255,0.38)', strokeWidth: 0.18, frost: 1.4 };
      const drift = (at: number, i: number) => C('float', at + 0.5, 6, { height: 1.6 + (i % 2) * 0.6, cycles: 2 }, 'sine.inOut');
      const widget = (id: string, name: string, at: number, i: number, layers: Layer[]) => group(id, name, layers, [C('pop', at, 0.45), drift(at, i)]);
      // A ring drawn to 72%: from the top, clockwise (path units are 0-100 across the ring's own box).
      const arc = 'M 50 5 A 45 45 0 1 1 5.79 58.43';
      const ring = 'M 50 5 A 45 45 0 1 1 49.99 5';
      return group('glass-widgets', 'Glass widgets', [
        widget('stat', 'Stat tile', 0.2, 0, [
          rect('statg', 22, 30, 32, 12, { ...glass, radius: 2.6 }),
          text('statk', 'Views this week', 9, 26.6, 2.3, { box: { anchor: 'left' }, style: { fontSize: 2.3, fontWeight: 600, color: 'rgba(255,255,255,0.75)' } }),
          text('statv', '248K', 9, 31.6, 5.2, { box: { anchor: 'left' }, style: { fontSize: 5.2, fontWeight: 900, color: '#ffffff' }, clips: [C('text-count', 0.4, 1.2, { from: 0 })] }),
        ]),
        widget('ringw', 'Progress ring', 0.55, 1, [
          { id: 'ringg', type: 'shape', shape: 'rect', ...glass, radius: 3, box: { x: 79, y: 29, w: 24, ratio: 1 }, clips: [] } as Layer,
          { id: 'track', type: 'path', d: ring, stroke: 'rgba(255,255,255,0.22)', strokeWidth: 0.9, box: { x: 79, y: 29, w: 16, ratio: 1 }, clips: [] } as Layer,
          { id: 'fill', type: 'path', d: arc, stroke: '#2ad38b', strokeWidth: 0.9, glow: 0.4, box: { x: 79, y: 29, w: 16, ratio: 1 }, clips: [C('draw', 0.35, 1.3, undefined, 'power2.out')] } as Layer,
          text('pct', '72%', 79, 29, 3.6, { style: { fontSize: 3.6, fontWeight: 800, color: '#ffffff' }, clips: [C('text-count', 0.35, 1.3, { from: 0 })] }),
        ]),
        widget('cal', 'Calendar', 0.9, 2, [
          { id: 'calg', type: 'shape', shape: 'rect', ...glass, radius: 2.6, box: { x: 19, y: 63, w: 20, ratio: 0.9 }, clips: [] } as Layer,
          text('calm', 'NOV', 19, 58.6, 2.3, { style: { fontSize: 2.3, fontWeight: 800, color: '#ff6b6b', letterSpacing: 0.15 } }),
          text('cald', '25', 19, 64, 7.5, { style: { fontSize: 7.5, fontWeight: 800, color: '#ffffff' } }),
        ]),
        widget('np', 'Now playing', 1.25, 3, [
          rect('npg', 71, 64, 48, 11.5, { ...glass, radius: 2.6 }),
          { id: 'art', type: 'shape', shape: 'rect', fill: 'linear-gradient(135deg,#ff7a59,#a14dff)', radius: 1.2, box: { x: 54, y: 64, w: 8, ratio: 1 }, clips: [] } as Layer,
          text('npk', 'Now playing', 60.5, 61, 2.1, { box: { anchor: 'left' }, style: { fontSize: 2.1, fontWeight: 600, color: 'rgba(255,255,255,0.7)' } }),
          text('nps', 'Your song title', 60.5, 64.6, 2.9, { box: { anchor: 'left' }, style: { fontSize: 2.9, fontWeight: 800, color: '#ffffff' } }),
          rect('npbar', 73, 68.2, 25, 0.9, { fill: 'rgba(255,255,255,0.22)', radius: 0.45, clips: [C('progress', 0.2, 5, { from: 10, to: 70, color: '#ffffff' }, 'none')] }),
        ]),
      ]);
    },
  },
  {
    id: 'match-cut', name: 'Match cut', description: 'Five front pages cut in one after another on each spoken word while one big word stays locked in the same place on top. Change the headlines, the word and how fast it cuts (Cut through on the Pages group).',
    build: () => {
      const pages: Array<[string, string, string]> = [['#f4efe4', '#1c1e22', 'Everyone is talking about it'], ['#1c1e22', '#ffffff', 'The week it changed'], ['#e8f0ff', '#13306b', 'Is it worth the hype?'], ['#fff3d6', '#5a3b00', 'What nobody tells you'], ['#ffe3e3', '#7a0e1c', 'The real story']];
      return group('match-cut', 'Match cut', [
        group('pages', 'Pages', pages.map(([bg, ink, head], i) => group(`page${i}`, `Page ${i + 1}`, [
          rect(`paper${i}`, 50, 50, 100, 178, { fill: bg }),
          text(`mast${i}`, 'THE DAILY', 50, 12, 6.5, { style: { fontFamily: SERIF, fontSize: 6.5, fontWeight: 900, color: ink, letterSpacing: 0.1 } }),
          rect(`rule${i}`, 50, 16, 86, 0.4, { fill: ink }),
          text(`head${i}`, head, 50, 24, 5, { box: { w: 86 }, style: { fontFamily: SERIF, fontSize: 5, fontWeight: 800, color: ink, align: 'center' } }),
          rect(`col${i}a`, 28, 74, 40, 30, { fill: 'rgba(0,0,0,0.08)' }),
          rect(`col${i}b`, 72, 74, 40, 30, { fill: 'rgba(0,0,0,0.08)' }),
        ])), [C('cut-through', 0, 2, { every: 0.4 })]),
        text('locked', 'AI', 50, 50, 22, { style: { fontSize: 22, fontWeight: 900, color: '#ff3b47' }, clips: [C('pop', 0, 0.25)] }),
      ]);
    },
  },
  {
    id: 'profile-grid', name: 'Profile grid', description: 'The speaker shrinks into the centre tile of a 3 by 3 grid of reel covers while the other eight pop in one by one, each with its view count. Change the covers (any picture or colour) and the counts.',
    build: () => {
      const counts = ['1.2M', '84K', '310K', '2.4M', '56K', '730K', '98K', '1.9M'];
      const fills = ['linear-gradient(160deg,#ff7a59,#a14dff)', 'linear-gradient(160deg,#2ad38b,#0b6e7a)', 'linear-gradient(160deg,#5580ff,#1c1e22)', 'linear-gradient(160deg,#ffb020,#ff3b47)', 'linear-gradient(160deg,#13b1cd,#5580ff)', 'linear-gradient(160deg,#1c1e22,#5f6266)', 'linear-gradient(160deg,#ff3b5c,#ffb020)', 'linear-gradient(160deg,#00b295,#2ad38b)'];
      const spots: Array<[number, number]> = [[17.5, 18.5], [50, 18.5], [82.5, 18.5], [17.5, 50], [82.5, 50], [17.5, 81.5], [50, 81.5], [82.5, 81.5]];
      return group('profile-grid', 'Profile grid', spots.flatMap(([x, y], i) => [
        { id: `tile${i}`, type: 'shape', shape: 'rect', fill: fills[i], radius: 1.6, box: { x, y, w: 31, ratio: 9 / 16 }, clips: [withSound(C('pop', 0.5 + i * 0.12, 0.35), 'soft-pop')] } as Layer,
        text(`views${i}`, `▶ ${counts[i]}`, x - 13, y + 12.5, 2.6, { box: { anchor: 'left' }, style: { fontSize: 2.6, fontWeight: 800, color: '#ffffff' }, clips: [C('fade', 0.6 + i * 0.12, 0.25)] }),
      ]), [C('shrink-into', 0, 0.7, { size: 31, at: 'center', radius: 1.6 })]);
    },
  },
  {
    id: 'card-carousel', name: 'Card carousel', description: 'Six reel covers spin round the speaker on a tilted 3D ring and pass behind a cut-out person on the far side: two copies of the ring, the far half under the person and the near half over them. Change the covers (any picture or colour) and the speed (Carousel, on both groups).',
    build: () => carouselHalf('far'),
    front: () => carouselHalf('near'),
  },
  {
    id: 'halftone-page', name: 'Halftone paper page', description: 'A cream paper page fills the frame, the speaker shrinks into the bottom-right corner, and their words build up at the top in serif type with the keywords in red (wrap a keyword in *asterisks*). Put Risograph on the cut-out person for the halftone dots.',
    build: () => group('halftone-page', 'Halftone paper page', [
      rect('paper', 50, 50, 100, 178, { fill: 'radial-gradient(120% 90% at 30% 20%, #faf5e8 0%, #efe6d0 70%, #e6dbc0 100%)' }),
      text('words', 'The *one* habit that made my videos *ten times* better', 8, 20, 6.4, {
        box: { anchor: 'left', w: 84 },
        style: { fontFamily: SERIF, fontSize: 6.4, fontWeight: 700, color: '#1c1e22', align: 'left', lineHeight: 1.08, accent: '#d7263d' },
        clips: [C('text-rise', 0.4, 2.2, { by: 'words', stagger: 0.18 })],
      }),
      rect('rule', 50, 36, 84, 0.3, { fill: '#1c1e22', clips: [C('wipe', 2.6, 0.5, { from: 'left' })] }),
    ], [C('shrink-into', 0, 0.8, { size: 50, at: 'bottom-right', radius: 0 })]),
  },
  {
    id: 'key-rain', name: 'Keyboard rain', description: 'Keyboard keys rain down one after another, bounce and pile up at the bottom of the frame, behind a cut-out speaker. Change the keys (each is a text layer) and their times.',
    build: () => {
      const keys = ['Ctrl', 'C', 'V', 'Z', 'Esc', 'Tab', 'Shift', 'S', 'A', 'Enter', 'Alt', 'X', 'F', 'Space'];
      return group('key-rain', 'Keyboard rain', keys.map((k, i) => {
        const x = 8 + ((i * 37) % 86);
        const y = 92 - (i % 3) * 4.2 - Math.floor(i / 7) * 3;
        const r0 = ((i * 53) % 50) - 25, r1 = ((i * 29) % 30) - 15;
        return text(`key${i}`, k, x, y, 3.2, {
          box: { rotate: 0 },
          style: { fontSize: 3.2, fontWeight: 700, color: '#1c1e22' },
          pill: { fill: '#f4f5f7', stroke: '#c9ccd2', strokeWidth: 0.15, radius: 1.1, padX: 1.3, padY: 0.7 },
          clips: [C('keyframes', 0.15 + i * 0.16, 1.1, { frames: [{ t: 0, y: -2600, rotate: r0 }, { t: 1.1, y: 0, rotate: r1, ease: 'bounce.out' }] }, 'power2.in')],
        });
      }));
    },
  },
  {
    id: 'doodles', name: 'Marker doodles', description: 'Yellow marker doodles draw themselves round the speaker one after another: a crown, a star, a sparkle, an arrow and a squiggle under the chin. With the face found (Follow the face), they follow it. Change the colour and the times.',
    build: () => {
      const ink = '#ffd23f';
      const d = (id: string, path: string, x: number, y: number, w: number, extra: Record<string, unknown>, at: number) =>
        ({ id, type: 'path', d: path, stroke: ink, strokeWidth: 0.6, box: { x, y, w, ...extra }, clips: [C('draw', at, 0.5)] } as Layer);
      return group('doodles', 'Marker doodles', [
        d('crown', 'M 0 80 L 10 20 L 30 55 L 50 5 L 70 55 L 90 20 L 100 80 Z', 50, 21, 18, { h: 9 }, 0.1),
        d('star', 'M 50 0 L 61 35 L 98 35 L 68 57 L 79 91 L 50 70 L 21 91 L 32 57 L 2 35 L 39 35 Z', 23, 30, 9, { ratio: 1 }, 0.45),
        d('spark', 'M 50 0 L 50 100 M 0 50 L 100 50 M 18 18 L 82 82 M 82 18 L 18 82', 79, 27, 6, { ratio: 1 }, 0.75),
        { ...d('arrow', 'M 100 8 Q 45 0 6 82', 80, 44, 16, { h: 10 }, 1.05), arrow: 'end' } as Layer,
        d('squiggle', 'M 0 50 Q 12 5 25 50 T 50 50 T 75 50 T 100 50', 50, 57, 30, { h: 4 }, 1.4),
      ], [C('follow', 0, 6, { at: 'face' })]);
    },
  },
  {
    id: 'logo-link', name: 'Logo link', description: 'Two logos pop in beside the speaker’s face, joined by a dashed line that draws itself across behind the head and then marches. Put your own logo pictures in the two circles (replace the letters) and change the labels.',
    build: () => group('logo-link', 'Logo link', [
      { id: 'logoA', type: 'shape', shape: 'ellipse', fill: '#ffffff', box: { x: 22, y: 30, w: 14, ratio: 1 }, clips: [withSound(C('pop', 0, 0.35), 'pop')] } as Layer,
      text('logoAt', 'A', 22, 30, 6, { style: { fontSize: 6, fontWeight: 900, color: '#1c1e22' }, clips: [C('fade', 0.1, 0.2)] }),
      { id: 'logoB', type: 'shape', shape: 'ellipse', fill: '#ffffff', box: { x: 78, y: 30, w: 14, ratio: 1 }, clips: [withSound(C('pop', 0.3, 0.35), 'pop')] } as Layer,
      text('logoBt', 'B', 78, 30, 6, { style: { fontSize: 6, fontWeight: 900, color: '#1c1e22' }, clips: [C('fade', 0.4, 0.2)] }),
      { id: 'link', type: 'path', d: 'M 0 70 Q 50 0 100 70', stroke: '#ffffff', strokeWidth: 0.45, dash: 1.2, box: { x: 50, y: 26, w: 42, h: 9 }, clips: [C('draw', 0.6, 0.6), C('march', 1.2, 4)] } as Layer,
      text('labelA', 'Your app', 22, 38.5, 2.6, { style: { fontSize: 2.6, fontWeight: 700, color: '#ffffff' }, clips: [C('fade', 0.3, 0.3)] }),
      text('labelB', 'Their app', 78, 38.5, 2.6, { style: { fontSize: 2.6, fontWeight: 700, color: '#ffffff' }, clips: [C('fade', 0.6, 0.3)] }),
    ]),
  },
  {
    id: 'glitch-bar', name: 'Glitchy progress bar', description: 'An "Uninstalling…" panel whose bar crawls, stalls at 38%, jumps to 94%, shakes and then glitches out of the frame: for "delete that app" or "the old way is gone". Change the words, the numbers and the times.',
    build: () => group('glitch-bar', 'Glitchy progress bar', [
      rect('panel', 50, 50, 82, 22, { fill: '#111418', radius: 2, stroke: 'rgba(255,255,255,0.12)', strokeWidth: 0.2 }),
      text('title', 'Uninstalling…', 13, 45, 3.2, { box: { anchor: 'left' }, style: { fontSize: 3.2, fontWeight: 700, color: '#ffffff' } }),
      text('pct', '0%', 87, 45, 3.2, { box: { anchor: 'right' }, style: { fontSize: 3.2, fontWeight: 700, color: '#ff6b6b' },
        clips: [C('text-swap', 0.6, 0.2, { to: '12%', style: 'roll' }), C('text-swap', 1.1, 0.2, { to: '37%', style: 'roll' }), C('text-swap', 1.9, 0.2, { to: '38%', style: 'roll' }), C('text-swap', 2.5, 0.2, { to: '94%', style: 'roll' })] }),
      rect('track', 50, 53, 74, 2.2, { fill: '#2a2f37', radius: 1.1,
        clips: [C('progress', 0.3, 0.9, { from: 0, to: 37, color: '#ff3b47' }, 'power1.out'), C('progress', 1.2, 1, { from: 37, to: 38, color: '#ff3b47' }, 'none'), C('progress', 2.3, 0.4, { from: 38, to: 94, color: '#ff3b47' }, 'power2.in')] }),
    ], [C('pop', 0, 0.35), C('shake', 2.75, 0.3), withSound(C('tr-glitch', 3.05, 0.55, { direction: 'out', intensity: 90 }), 'glitch')]),
  },
  {
    id: 'phone-fan', name: 'Phone fan', description: 'Five phones are dealt in one at a time and fan out like a hand of cards behind the speaker, each screen a reel cover. Change the screens (any picture or colour) and the times.',
    build: () => {
      const angles = [-28, -14, 0, 14, 28];
      const fills = ['linear-gradient(160deg,#ff7a59,#a14dff)', 'linear-gradient(160deg,#2ad38b,#0b6e7a)', 'linear-gradient(160deg,#5580ff,#1c1e22)', 'linear-gradient(160deg,#ffb020,#ff3b47)', 'linear-gradient(160deg,#13b1cd,#5580ff)'];
      return group('phone-fan', 'Phone fan', angles.map((a, i) => {
        const x = 50 + a * 0.95, y = 46 + Math.abs(a) * 0.13;
        return group(`phone${i}`, `Phone ${i + 1}`, [
          { id: `body${i}`, type: 'shape', shape: 'rect', fill: '#0f1115', stroke: '#3a3f47', strokeWidth: 0.2, radius: 2.4, box: { x, y, w: 20, ratio: 0.47, rotate: a }, clips: [] } as Layer,
          { id: `screen${i}`, type: 'shape', shape: 'rect', fill: fills[i], radius: 1.8, box: { x, y, w: 18.2, ratio: 0.45, rotate: a }, clips: [] } as Layer,
        ], [withSound(C('slide', 0.15 + i * 0.18, 0.45, { from: 'bottom' }), 'slide')]);
      }));
    },
  },
];

/** A clip with a built-in sound that plays as it starts. */
function withSound(c: Clip, name: string): Clip { return { ...c, sound: { name } }; }

/** One half of the Card carousel: six reel covers on the Carousel ring, showing only its far or its near side. */
function carouselHalf(half: 'far' | 'near'): Layer {
  const fills = ['linear-gradient(160deg,#ff7a59,#a14dff)', 'linear-gradient(160deg,#2ad38b,#0b6e7a)', 'linear-gradient(160deg,#5580ff,#1c1e22)', 'linear-gradient(160deg,#ffb020,#ff3b47)', 'linear-gradient(160deg,#13b1cd,#5580ff)', 'linear-gradient(160deg,#ff3b5c,#ffb020)'];
  return group(`carousel-${half}`, half === 'far' ? 'Card carousel (behind)' : 'Card carousel (in front)',
    fills.map((f, i) => ({ id: `cover-${half}${i}`, type: 'shape', shape: 'rect', fill: f, radius: 1.2, stroke: 'rgba(255,255,255,0.6)', strokeWidth: 0.2, box: { x: 50, y: 42, w: 15, ratio: 9 / 16 }, clips: [] } as Layer)),
    [C('fade', 0, 0.4), C('carousel', 0, 8, { radius: 32, tilt: 0.25, turns: 1, half }, 'none')]);
}

/** Inserts a piece at the playhead (in the group being edited), with ids made unique; returns its id. */
export function insertPiece(scene: Scene, piece: Piece, at: number, scope: string | null): { scene: Scene; id: string } {
  const taken = new Set<string>();
  const collect = (list: Layer[]) => list.forEach((l) => { taken.add(l.id); l.clips.forEach((c) => taken.add(c.id)); if (l.type === 'group') collect(l.layers); });
  collect(scene.layers);
  const fresh = (base: string) => { let id = base, k = 2; while (taken.has(id)) id = `${base}-${k++}`; taken.add(id); return id; };
  const renew = (l: Layer): Layer => {
    const out = { ...l, id: fresh(l.id), clips: l.clips.map((c) => ({ ...c, id: fresh(c.id.replace(/-\d+$/, '')) })) } as Layer;
    if (out.type === 'group') return { ...out, layers: out.layers.map(renew) } as Layer;
    return out;
  };
  const layer = renew(piece.build());
  const front = piece.front ? renew(piece.front()) : null;
  // A group starts at the playhead; a lone layer (captions) follows the voice and starts at 0.
  for (const l of [layer, front]) if (l && l.type === 'group' && at > 0) (l as Layer & { start?: number }).start = Math.round(at * 100) / 100;
  // With the person cut out of the footage, a piece goes just under them (graphics behind the person); else on top.
  const add = (ls: Layer[]): Layer[] => {
    const k = ls.findIndex((l) => l.type === 'video' && /-person(-\d+)?$/.test(l.id));
    const placed = k >= 0 ? [...ls.slice(0, k), layer, ...ls.slice(k)] : [...ls, layer];
    // The near half goes on top, over the person.
    return front ? [...placed, front] : placed;
  };
  const list = layersIn(scene, scope);
  const next = scope && findLayer(scene, scope)
    ? { ...scene, layers: (function walk(ls: Layer[]): Layer[] { return ls.map((l) => (l.id === scope && l.type === 'group' ? ({ ...l, layers: add(l.layers) } as Layer) : l.type === 'group' ? ({ ...l, layers: walk(l.layers) } as Layer) : l)); })(scene.layers) }
    : { ...scene, layers: add(list) };
  return { scene: next, id: layer.id };
}
