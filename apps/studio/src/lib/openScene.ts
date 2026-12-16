import type { Scene } from '@unysonplus/scene-player/types';
import { validateScene } from '@unysonplus/scene-player/validate';
import { beatsScene, checkBeats, isOutline } from './outline';

/**
 * Reads whatever an AI (or a person) hands the Studio: a scene file, an outline ("beats"), or a chat answer with
 * either of them inside. File › Open, the Scene file tab, the start box and outline links all go through here, so they
 * accept the same things and explain a problem the same way.
 */

export type Opened = { ok: true; scene: Scene; from: 'scene' | 'outline'; warnings: string[]; /** Pictures named by file only, which the Studio cannot see. */ missing: string[] };
export type ReadResult = Opened | { ok: false; errors: string[] };

/** The page written for AIs: both formats, with examples. */
export const FOR_AI_URL = 'https://docs.unysonplus.com/kinetic-scenes/for-ai';

/** Where the JSON object that starts at `from` ends; -1 when it never closes (an answer that was cut short). */
function objectEnd(text: string, from: number): number {
  let depth = 0, quoted = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) return i;
  }
  return -1;
}

/** A comma before a closing bracket: the slip chat apps make most. Words in quotes are left alone. */
const noTrailingCommas = (s: string) => s.replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (_m, quoted, end) => quoted ?? end);

function parse(s: string): { data?: unknown; error?: string } {
  let error = '';
  // As written, then without trailing commas, then with curly quotes made straight.
  for (const t of [s, noTrailingCommas(s), noTrailingCommas(s.replace(/[“”]/g, '"'))]) {
    try { return { data: JSON.parse(t) }; } catch (e) { error ||= `Not valid JSON: ${(e as Error).message}`; }
  }
  return { error };
}

/** The JSON in a text: the text itself, or the biggest object in a chat answer (in a code block, between sentences). */
export function findJson(raw: string): { data?: unknown; error?: string } {
  const text = raw.replace(/^﻿/, '').trim();
  if (!text) return { error: 'There is nothing here yet.' };
  if (text.startsWith('{') && text.endsWith('}')) return parse(text);
  let best = '', cut = false;
  for (let i = text.indexOf('{'); i >= 0;) {
    const end = objectEnd(text, i);
    if (end < 0) { cut = true; break; }
    if (end - i + 1 > best.length) best = text.slice(i, end + 1);
    i = text.indexOf('{', end + 1);
  }
  if (best && !cut) return parse(best);
  if (cut) return { error: 'The JSON stops before its end, so the answer was probably cut short. Ask the AI to send the whole file again in one block, or a shorter video.' };
  return { error: 'There is no scene in this text. Paste the whole answer, with its block of JSON (it starts with { and ends with }).' };
}

/** A stand-in for a picture named by file only (a web page has no folder to look in): its name, on a quiet card. */
export function standIn(name: string): string {
  const label = (name.split(/[\\/]/).pop() || 'picture').replace(/[<>&"']/g, '').slice(0, 40);
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900"><rect width="900" height="900" fill="#39414b"/><g transform="translate(135 10) scale(.7)" fill="none" stroke="#9aa6b2" stroke-width="10" stroke-linejoin="round"><rect x="330" y="310" width="240" height="180" rx="16"/><path d="m340 470 70-70 50 45 45-40 55 60"/><circle cx="510" cy="365" r="16"/></g><text x="450" y="412" fill="#c9d1d9" font-family="sans-serif" font-size="30" text-anchor="middle">${label}</text></svg>`)}`;
}

export function readScene(data: unknown): ReadResult {
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  let doc = isObj(data) ? data : {};
  // Some AIs wrap their answer: { "scene": { … } }.
  for (const k of ['scene', 'outline']) if (!doc.layers && !doc.beats && isObj(doc[k])) doc = doc[k];
  if (isOutline(doc)) {
    const problems = checkBeats(doc);
    if (problems.length) return { ok: false, errors: problems };
    const missing: string[] = [];
    const picture = (src: string) => {
      if (/^(https:\/\/|data:image\/)/i.test(src)) return src;
      if (!missing.includes(src)) missing.push(src);
      return standIn(src);
    };
    const r = validateScene(beatsScene(doc, { picture }));
    return r.ok ? { ok: true, scene: r.scene, from: 'outline', warnings: r.warnings, missing } : { ok: false, errors: r.errors };
  }
  if (!Array.isArray(doc.layers)) {
    return { ok: false, errors: [`This JSON is not a Kinetic Scenes file. Use an outline (an object with a "beats" list) or a whole scene file ("format": "unysonplus-scene", with "stage" and "layers"). Both are explained at ${FOR_AI_URL}`] };
  }
  // A scene with everything but its label is still a scene.
  const r = validateScene({ ...(doc.format === undefined ? { format: 'unysonplus-scene' } : {}), ...(doc.version === undefined ? { version: 1 } : {}), ...doc });
  return r.ok ? { ok: true, scene: r.scene, from: 'scene', warnings: r.warnings, missing: [] } : { ok: false, errors: r.errors };
}

export function readSceneText(text: string): ReadResult {
  const j = findJson(text);
  return j.error ? { ok: false, errors: [j.error] } : readScene(j.data);
}

/** Puts the person's own pictures (by the file name the AI used) where the stand-ins are. */
export function withPictures(r: Opened, pictures: Record<string, string>): Opened {
  const own = new Map(r.missing.filter((n) => pictures[n]).map((n) => [standIn(n), pictures[n]]));
  if (!own.size) return r;
  const layers = r.scene.layers.map((l) => (l.type === 'image' && own.has(l.src) ? { ...l, src: own.get(l.src)! } : l));
  return { ...r, scene: { ...r.scene, layers }, missing: r.missing.filter((n) => !pictures[n]) };
}

/** A picture file as an address to keep inside the scene. A big photo is made smaller: 1920 px is enough for any format. */
export async function pictureFile(file: File): Promise<string> {
  const src = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });
  const img = new Image();
  img.src = src;
  await img.decode();
  if (file.size < 700_000 || /svg|gif/.test(file.type)) return src;
  const k = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * k);
  canvas.height = Math.round(img.naturalHeight * k);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.88);
}

/** What to tell the person about an outline that opened ('' for a scene file). */
export function openedNote(r: Opened): string {
  if (r.from === 'scene') return '';
  const names = `${r.missing.slice(0, 3).join(', ')}${r.missing.length > 3 ? '…' : ''}`;
  return `Built ${r.scene.duration} seconds from the outline. Click any words to change them.${r.missing.length ? ` ${r.missing.length === 1 ? 'One picture is a stand-in' : `${r.missing.length} pictures are stand-ins`} (${names}): select ${r.missing.length === 1 ? 'its row' : 'each one’s row'} in the timeline and use Replace image.` : ''}`;
}

/** The problems, worded to paste back to the AI that wrote the file. */
export const problemsForAi = (errors: string[]) => `Kinetic Scenes could not open that. Fix these problems and send the whole JSON again in one code block:\n${errors.slice(0, 20).map((e) => `- ${e}`).join('\n')}`;

// ---- links: #outline=<the outline as JSON, percent-encoded> ----
// A chat AI can write this link itself, so the person clicks instead of copying. The part after # never reaches a
// server. Only outlines: their words, colours and pictures cannot carry code.
const PREFIX = '#outline=';
export const hasOutlineLink = () => location.hash.startsWith(PREFIX);
export function readOutlineLink(hash: string): ReadResult {
  let raw = hash.slice(PREFIX.length);
  try { raw = decodeURIComponent(raw); } catch { /* a stray % in the words: read it as it is */ }
  const j = findJson(raw);
  if (j.error) return { ok: false, errors: ['the link is damaged or was cut short. Ask the AI for the JSON itself and paste it in the start box'] };
  return isOutline(j.data) ? readScene(j.data) : { ok: false, errors: ['it does not hold an outline'] };
}
