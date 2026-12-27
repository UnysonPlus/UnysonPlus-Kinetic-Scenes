import { START_FORMATS, type StartFormat } from './start';
import type { SceneStyle } from './styles';

/**
 * Ask before building: when a request for a new scene leaves out the shape, the length or the voice, AI assist asks
 * (up to three short questions, and a few styles that fit the words) instead of guessing. Nothing is asked about what
 * the request already says.
 */
const KEY = 'upw-ask-first';

export function askFirstOn(): boolean {
  try { return localStorage.getItem(KEY) !== '0'; } catch { return true; }
}
export function setAskFirst(on: boolean) {
  try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '0'); } catch { /* private window */ }
}

/** The shape a request names, or null when it names none. */
export function shapeIn(text: string): StartFormat | null {
  const t = text.toLowerCase();
  const by = (id: string) => START_FORMATS.find((f) => f.id === id)!;
  if (/\b(reels?|shorts?|tik ?tok|stor(y|ies)|vertical|portrait|9 ?[:x/] ?16)\b/.test(t)) return by('reel');
  if (/\b(square|1 ?[:x/] ?1)\b/.test(t)) return by('square');
  if (/\b(youtube|landscape|widescreen|wide video|16 ?[:x/] ?9|presentation|slides?)\b/.test(t)) return by('wide');
  if (/\b(hero|banner|website animation|web animation|for (my|a|the|our) (web ?site|home ?page|landing page)|on (my|a|the|our) (web ?site|page)|loop(ing)? animation)\b/.test(t)) return by('web');
  return null;
}

/** The length a request names, in seconds, or null. */
export function lengthIn(text: string): number | null {
  const t = text.toLowerCase();
  const m = t.match(/\b(\d{1,3}(?:\.\d)?)\s*-?\s*(s|secs?|seconds?|m|mins?|minutes?)\b/);
  if (m) return Math.round(Number(m[1]) * (/^m/.test(m[2]) ? 60 : 1));
  if (/\b(half a minute)\b/.test(t)) return 30;
  if (/\b(a|one) minute\b/.test(t)) return 60;
  if (/\b(two|2) minutes?\b/.test(t)) return 120;
  return null;
}

/** Whether a request says anything about a voice (yes or no). */
export function voiceIn(text: string): boolean {
  return /\b(voice|voiced|voices|voice-?over|narrat\w*|spoken|speak\w*|talk\w*|silent|no sound|music only|without (a )?voice|captions only|mute)\b/i.test(text);
}

export interface Missing { shape: boolean; length: boolean; voice: boolean }

/**
 * What a typed request leaves out. The length is asked only for a video (a web animation loops), and the voice only
 * when a voice-over can be made (the AI Dev Kit's agent) and for a video.
 */
export function missingIn(text: string, { voiceAvailable }: { voiceAvailable: boolean }): Missing {
  const shape = shapeIn(text);
  const isVideo = !shape || !!shape.video;
  return {
    shape: !shape,
    length: isVideo && lengthIn(text) === null,
    voice: voiceAvailable && isVideo && !voiceIn(text),
  };
}
export const anyMissing = (m: Missing) => m.shape || m.length || m.voice;

/**
 * A few styles that fit the words of a request: the ones whose name and description share the most words with it,
 * then a varied default set, never the person's brand kits (they choose those themselves).
 */
export function stylesFor(text: string, styles: SceneStyle[], count = 3): SceneStyle[] {
  // British and American spellings meet (colour and color).
  const norm = (t: string) => t.toLowerCase().replace(/our\b/g, 'or').match(/[a-z]{4,}/g) ?? [];
  const words = new Set(norm(text));
  const pool = styles.filter((s) => !s.brand && !s.custom);
  const score = (s: SceneStyle) => norm(`${s.name} ${s.description}`).filter((w) => words.has(w)).length;
  const ranked = pool.map((s, i) => ({ s, k: score(s), i })).sort((a, b) => b.k - a.k || a.i - b.i);
  const picked = ranked.filter((r) => r.k > 0).slice(0, count).map((r) => r.s);
  for (const r of ranked) if (picked.length < count && !picked.includes(r.s)) picked.push(r.s);
  return picked;
}
