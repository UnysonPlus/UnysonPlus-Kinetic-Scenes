import type { Scene } from '@unysonplus/scene-player/types';

/**
 * Tools › Make a logo animation: a logo file → a whole new scene where the logo reveals itself. A sting is a short
 * composition built round the logo (light, particles, a camera move and sound, all timed to one moment); a reveal is
 * the single Logo reveal clip on a plain background. The same scenes the AI Dev Kit's `logo_animation` tool makes
 * (studio-logo.mjs `stingScene`): keep the two in step.
 */
export type LogoSting = 'trace' | '3d-turn' | 'particles' | 'shatter' | 'glitch' | 'ink';
export type LogoStyle = 'draw' | 'trace' | 'letters' | 'wipe' | 'circle' | 'pop';
export type LogoChoice = { kind: 'sting'; id: LogoSting } | { kind: 'reveal'; id: LogoStyle };

export const STINGS: Array<{ id: LogoSting; name: string; text: string }> = [
  { id: 'trace', name: 'Light trace', text: 'Light races round every outline in the dark, the logo flashes in, a flare crosses the screen.' },
  { id: '3d-turn', name: '3D turn', text: 'The logo in brushed metal swings in out of the dark and lands on a low hit.' },
  { id: 'particles', name: 'Particle assemble', text: 'A cloud of grains swirls in the dark, then the wind carries them together into the logo.' },
  { id: 'shatter', name: 'Shatter and rebuild', text: 'Shards fly in and slam together into the logo; a ring of light goes out from the impact.' },
  { id: 'glitch', name: 'Glitch', text: 'The logo cuts in on a broken signal, hiccups once more, then locks.' },
  { id: 'ink', name: 'Ink and liquid', text: 'A drop splatters into a pool of ink and the logo is brushed on over it.' },
];
export const REVEALS: Array<{ id: LogoStyle; name: string; text: string; svgOnly?: boolean }> = [
  { id: 'draw', name: 'Draw, then fill', text: 'Each piece is drawn as an outline, left to right, then fills in.', svgOnly: true },
  { id: 'trace', name: 'Trace and flash', text: 'Light traces the outlines, then the logo flashes in and cools to its colours.', svgOnly: true },
  { id: 'letters', name: 'Letters rise', text: 'Each piece rises a little way and fades in, one after another.', svgOnly: true },
  { id: 'wipe', name: 'Wipe', text: 'The logo is uncovered behind a soft edge that sweeps across it.' },
  { id: 'circle', name: 'Circle opening', text: 'A circle grows from the middle and uncovers the logo.' },
  { id: 'pop', name: 'Pop and settle', text: 'The logo pops in, slightly too big, and settles.' },
];

export type LogoAspect = '16:9' | '9:16' | '1:1';
const FORMATS: Record<LogoAspect, [string, [number, number]]> = { '16:9': ['16x9', [16, 9]], '9:16': ['9x16', [9, 16]], '1:1': ['1x1', [1, 1]] };

export interface LogoFile {
  /** A data: address of the file (the layer's src). */
  src: string;
  /** The SVG's markup, when it is one. */
  svg: string | null;
  /** Width / height. */
  ratio: number;
  name: string;
}

export interface LogoOptions {
  choice: LogoChoice;
  accent: string;
  /** The 3D turn's metal. */
  metal: string;
  /** A #rrggbb, or 'transparent'. */
  background: string;
  aspect: LogoAspect;
  sound: boolean;
  /** Seconds the finished logo stays on at the end. */
  hold?: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const hex = (c: string, d: [number, number, number]) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
  return m ? ([0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number]) : d;
};
/** Mixes two #rrggbb colours (t = 0 is a, 1 is b). */
export function mix(a: string, b: string, t: number) {
  const A = hex(a, [13, 24, 26]), B = hex(b, [13, 24, 26]);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const rgba = (c: string, a: number) => `rgba(${hex(c, [255, 255, 255]).join(',')},${a})`;

/** The logo's shape from an SVG's viewBox or size, or a picture's own size. */
export function readLogo(file: File): Promise<LogoFile> {
  const name = file.name.replace(/\.[^.]+$/, '') || 'Logo';
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  return new Promise((ok, bad) => {
    const r = new FileReader();
    r.onerror = () => bad(new Error(`${file.name} could not be read.`));
    if (isSvg) {
      r.onload = () => {
        const svg = String(r.result);
        if (!/<svg[\s>]/i.test(svg.slice(0, 4000))) { bad(new Error(`${file.name} is not an SVG file.`)); return; }
        const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        ok({ src, svg, ratio: svgRatio(svg), name });
      };
      r.readAsText(file);
    } else {
      if (!/^image\//.test(file.type)) { bad(new Error('The logo must be an SVG, PNG, JPG or WebP file.')); return; }
      r.onload = () => {
        const src = String(r.result);
        const img = new Image();
        img.onload = () => ok({ src, svg: null, ratio: img.naturalWidth / img.naturalHeight || 1, name });
        img.onerror = () => bad(new Error(`${file.name} could not be read as a picture.`));
        img.src = src;
      };
      r.readAsDataURL(file);
    }
  });
}

export function svgRatio(text: string) {
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (vb && +vb[1] > 0 && +vb[2] > 0) return +vb[1] / +vb[2];
  const w = /<svg[^>]*\swidth\s*=\s*["']([\d.]+)/i.exec(text), h = /<svg[^>]*\sheight\s*=\s*["']([\d.]+)/i.exec(text);
  if (w && h && +w[1] > 0 && +h[1] > 0) return +w[1] / +h[1];
  return 1;
}

/** Why a choice can't be made from this logo, or null. */
export function cannotMake(logo: LogoFile | null, choice: LogoChoice): string | null {
  if (!logo || logo.svg) return null;
  if (choice.kind === 'sting') return 'Stings need the logo as an SVG: they trace its outlines, break it into shards or grains, or make it solid.';
  if (REVEALS.find((r) => r.id === choice.id)?.svgOnly) return 'This reveal needs the logo as an SVG. A PNG or JPG logo can Wipe, open from a Circle or Pop.';
  return null;
}

/** The finished scene. */
export function logoScene(logo: LogoFile, o: LogoOptions): Scene {
  const [fmt, aspect] = FORMATS[o.aspect] ?? FORMATS['16:9'];
  const transparent = o.background === 'transparent';
  const background = transparent ? '#0d181a' : (/^#[0-9a-f]{6}$/i.test(o.background) ? o.background : '#0d181a');
  const hold = o.hold ?? 1.2;
  // The logo's box: 56 % of a wide stage (70 % of a tall one), no taller than 40 % of it, in the logo's own shape.
  const stageRatio = aspect[0] / aspect[1];
  let w = stageRatio >= 1 ? 56 : 70;
  let h = (w / logo.ratio) * stageRatio;
  if (h > 40) { h = 40; w = (h * logo.ratio) / stageRatio; }
  const kind = o.choice.kind === 'sting' ? 'sting' : 'reveal';
  const base = logo.name.trim() || 'Logo';
  const named = /logo/i.test(base) ? `${base} ${kind}` : `${base} logo ${kind}`;
  const name = named.charAt(0).toUpperCase() + named.slice(1);
  const c = { name, fmt, aspect, transparent, background, media: logo.src, w, h, accent: o.accent, color: o.metal, hold, sound: o.sound };
  if (o.choice.kind === 'sting') return stingScene(o.choice.id, c) as unknown as Scene;

  const start = 0.3, seconds = 2.2, duration = r2(start + seconds + hold);
  return {
    format: 'unysonplus-scene', version: 1, title: name, duration, mode: 'video',
    video: { formats: [fmt], fps: 30, platform: 'none', ...(transparent ? { transparent: true } : {}) },
    stage: { breakpoints: [{ id: fmt, label: fmt.replace('x', ':'), minWidth: 0, aspect }], background: transparent ? 'transparent' : background },
    playback: { trigger: 'load', loop: false, posterTime: r2(start + seconds + 0.1) },
    layers: [{
      id: 'logo', type: 'image', name: 'Logo', src: logo.src, alt: 'Logo', fit: 'contain',
      box: { x: 50, y: 50, w: r2(w), h: r2(h) }, start: 0,
      clips: [{ id: 'logo-reveal', preset: 'logo-reveal', start, duration: seconds, params: { style: o.choice.id, direction: 'in', ...(o.choice.id === 'trace' || o.choice.id === 'draw' ? { stroke: mix(o.accent, '#ffffff', 0.25) } : {}) } }],
    }],
  } as unknown as Scene;
}

interface StingContext { name: string; fmt: string; aspect: [number, number]; transparent: boolean; background: string; media: string; w: number; h: number; accent: string; color: string; hold: number; sound: boolean; alt?: string }
type Json = Record<string, unknown>;

/** A sting's scene: the same composition as the kit's studio-logo.mjs `stingScene`. */
function stingScene(sting: LogoSting, c: StingContext) {
  const accent = /^#[0-9a-f]{6}$/i.test(String(c.accent || '')) ? c.accent : '#7fd8ff';
  const bg = c.transparent ? 'transparent' : c.background;
  const W = r2(c.w), H = r2(c.h);
  const sfx = (src: string, start: number, volume = 1) => ({ id: `sfx-${src.replace(/[^a-z]/g, '')}-${Math.round(start * 10)}`, src: `sfx:${src}`, start: r2(start), volume, role: 'sfx' });
  const layers: Json[] = [];
  if (!c.transparent) layers.push({ id: 'bg', type: 'shape', name: 'Background', shape: 'rect', box: { x: 50, y: 50, w: 100, h: 100 }, start: 0,
    fill: `radial-gradient(ellipse 70% 60% at 50% 50%, ${mix(c.background, '#ffffff', 0.06)} 0%, ${c.background} 55%, ${mix(c.background, '#000000', 0.6)} 100%)`, clips: [] });
  const audio: Json[] = [];
  let end = 0, poster = 0;
  const haze = (peak: number, settle: number): Json => ({ id: 'haze', type: 'shape', name: 'Light pool', shape: 'ellipse', box: { x: 50, y: 50, w: r2(W * 1.7), h: r2(H * 3.2) }, start: 0,
    fill: `radial-gradient(closest-side, ${rgba(accent, 0.42)}, ${rgba(accent, 0.12)} 55%, transparent)`, clips: [
      { id: 'haze-k', preset: 'keyframes', start: 0, duration: r2(settle + 0.9), params: { frames: [{ t: 0, opacity: 0, scale: 0.7 }, { t: r2(peak), opacity: 1, scale: 1.08, ease: 'power2.in' }, { t: r2(settle + 0.9), opacity: 0.45, scale: 1, ease: 'power2.out' }] } }] });
  const flare = (at: number): Json => ({ id: 'flare', type: 'shape', name: 'Flare', shape: 'rect', box: { x: 50, y: 50, w: 110, h: 0.5 }, start: 0,
    fill: `linear-gradient(90deg, transparent, ${rgba(accent, 0.5)} 30%, #ffffff 50%, ${rgba(accent, 0.5)} 70%, transparent)`, clips: [
      { id: 'flare-k', preset: 'keyframes', start: r2(at - 0.12), duration: 1, params: { frames: [{ t: 0, opacity: 0, scale: 0.25 }, { t: 0.12, opacity: 1, scale: 1, ease: 'power3.out' }, { t: 1, opacity: 0, scale: 1.25, ease: 'power2.out' }] } }] });
  const dust = (from: number, len: number): Json => ({ id: 'dust', type: 'shape', name: 'Dust', shape: 'rect', box: { x: 50, y: 50, w: 100, h: 100 }, start: 0, fill: 'transparent', clips: [
    { id: 'dust-p', preset: 'particles', start: r2(from), duration: r2(len), params: { count: 46, size: 0.35, speed: 0.04, direction: 'drift', color: mix(accent, '#ffffff', 0.5), twinkle: true } },
    { id: 'dust-k', preset: 'keyframes', start: r2(from), duration: 1.2, params: { frames: [{ t: 0, opacity: 0 }, { t: 1.2, opacity: 0.7 }] } }] });
  const glints = (sheenAt: number): Json[] => [
    { id: 'logo-glint', preset: 'glow', start: sheenAt, duration: 0.45, params: { direction: 'in', color: accent, size: 0.9, strength: 0.7 } },
    { id: 'logo-sheen', preset: 'sheen', start: sheenAt, duration: 1, params: { angle: 115, width: 18, strength: 0.6, color: '#ffffff' } },
    { id: 'logo-cool', preset: 'glow', start: r2(sheenAt + 0.45), duration: 0.9, params: { direction: 'out', color: accent, size: 0.9, strength: 0.7 } },
  ];
  const logo = (clips: Json[], start = 0): Json => ({ id: 'logo', type: 'image', name: 'Logo', src: c.media, alt: c.alt ?? 'Logo', fit: 'contain', box: { x: 50, y: 50, w: W, h: H }, start, clips });

  if (sting === 'trace') {
    const t0 = 0.35, trace = 2.9, hit = r2(t0 + trace * 0.644);
    const sheenAt = r2(t0 + trace + 0.35);
    end = r2(sheenAt + 1 + c.hold);
    poster = r2(sheenAt + 1.05);
    layers.push(haze(hit, hit + 0.4), dust(hit - 0.2, end - hit + 0.2), flare(hit));
    layers.push(logo([
      { id: 'logo-trace', preset: 'logo-reveal', start: t0, duration: trace, ease: 'power2.inOut', params: { style: 'trace', draw: 0.7, stagger: 0.5, stroke: mix(accent, '#ffffff', 0.25), width: 0.32 } },
      ...glints(sheenAt),
    ]));
    if (c.sound) audio.push(sfx('shimmer', t0, 0.55), sfx('riser', r2(hit - 1.55), 0.7), sfx('impact', r2(hit - 0.04), 0.9), sfx('sparkle', r2(sheenAt + 0.05), 0.5));
  } else if (sting !== '3d-turn') {
    // The four effect stings share their ending: the logo lands at `land` with a flare and a bloom of light, dust
    // drifts in, then a glint and a sheen cross it.
    const finish = (land: number) => {
      const sheenAt = r2(land + 0.75);
      end = r2(sheenAt + 1 + c.hold);
      poster = r2(sheenAt + 1.05);
      layers.push(haze(land, land + 0.4), dust(land - 0.1, end - land + 0.1), flare(land));
      return glints(sheenAt);
    };
    if (sting === 'particles') {
      const t0 = 0.3, build = 2.2, land = r2(t0 + 0.4 + build);
      const tail = finish(land);
      layers.splice(layers.length - 3, 0, { id: 'swarm', type: 'shape', name: 'Grains', shape: 'rect', box: { x: 50, y: 50, w: r2(W * 1.6), h: r2(H * 2.4) }, start: 0, fill: 'transparent', clips: [
        { id: 'swarm-p', preset: 'particles', start: 0, duration: r2(land + 0.3), params: { count: 90, size: 0.45, speed: 0.35, direction: 'drift', color: mix(accent, '#ffffff', 0.35), twinkle: true } },
        { id: 'swarm-k', preset: 'keyframes', start: 0, duration: r2(land + 0.3), params: { frames: [{ t: 0, opacity: 0, scale: 1.3 }, { t: 0.6, opacity: 0.9, scale: 1.2 }, { t: r2(land - 0.2), opacity: 0.8, scale: 0.85, ease: 'power2.in' }, { t: r2(land + 0.3), opacity: 0, scale: 0.7 }] } }] });
      layers.push(logo([{ id: 'logo-gather', preset: 'blow-away', start: r2(t0 + 0.4), duration: build, ease: 'power2.out', params: { direction: 'in', wind: 'left', grain: 0.45 } }, ...tail]));
      if (c.sound) audio.push(sfx('swell', t0, 0.5), sfx('shimmer', r2(t0 + 0.5), 0.6), sfx('riser', r2(land - 1.5), 0.6), sfx('impact', r2(land - 0.04), 0.85), sfx('sparkle', r2(land + 0.8), 0.5));
    } else if (sting === 'shatter') {
      const t0 = 0.45, fly = 1.25, land = r2(t0 + fly);
      const tail = finish(land);
      layers.push({ id: 'ring', type: 'shape', name: 'Shockwave', shape: 'ellipse', box: { x: 50, y: 50, w: r2(W * 0.9), ratio: 1 }, start: 0, fill: 'transparent', stroke: mix(accent, '#ffffff', 0.4), strokeWidth: 0.35, clips: [
        { id: 'ring-k', preset: 'keyframes', start: r2(land - 0.02), duration: 0.9, params: { frames: [{ t: 0, opacity: 0, scale: 0.2 }, { t: 0.06, opacity: 0.9, scale: 0.35 }, { t: 0.9, opacity: 0, scale: 1.6, ease: 'power2.out' }] } }] });
      layers.push(logo([
        { id: 'logo-shards', preset: 'shatter', start: t0, duration: fly, ease: 'power3.in', params: { direction: 'in', x: 50, y: 50 } },
        { id: 'logo-hit', preset: 'shake', start: land, duration: 0.3, params: { strength: 5 } }, ...tail]));
      if (c.sound) audio.push(sfx('riser', r2(t0 - 0.1), 0.55), sfx('whoosh', r2(land - 0.45), 0.7), sfx('impact', r2(land - 0.03), 1), sfx('sub-hit', r2(land - 0.02), 0.8), sfx('sparkle', r2(land + 0.8), 0.5));
    } else if (sting === 'glitch') {
      const t0 = 0.4, lock = r2(t0 + 1.5);
      const tail = finish(lock);
      layers.push(logo([
        { id: 'logo-glitch', preset: 'tr-glitch', start: t0, duration: 0.55, params: { direction: 'in', intensity: 90 } },
        { id: 'logo-vhs', preset: 'scanlines', start: t0, duration: r2(lock - t0 + 0.15), params: { bleed: 1.1, jitter: 0.8, tracking: true } },
        { id: 'logo-hiccup', preset: 'shake', start: r2(t0 + 0.95), duration: 0.22, params: { strength: 4 } },
        { id: 'logo-hiccup2', preset: 'pixelate', start: r2(t0 + 0.95), duration: 0.3, ease: 'steps(4)', params: { direction: 'in', size: 18 } }, ...tail]));
      if (c.sound) audio.push(sfx('glitch', r2(t0 - 0.02), 0.8), sfx('beep', r2(t0 + 0.5), 0.25), sfx('glitch', r2(t0 + 0.93), 0.6), sfx('impact', r2(lock - 0.03), 0.7), sfx('sparkle', r2(lock + 0.8), 0.5));
    } else {
      const t0 = 0.3, spread = 1, paint = 1.5, land = r2(t0 + spread + paint - 0.3);
      const tail = finish(land);
      const pool = (id: string, k: number, size: number, col: string, alpha: number, delay: number): Json => ({ id, type: 'shape', name: 'Ink', shape: 'ellipse', box: { x: 50 + k, y: 50 - k / 2, w: r2(W * size), ratio: 1.6 }, start: r2(t0 + delay),
        fill: `radial-gradient(closest-side, ${rgba(col, alpha)}, ${rgba(col, alpha * 0.85)} 70%, ${rgba(col, 0)})`, clips: [
          { id: `${id}-flow`, preset: 'liquid', start: r2(t0 + delay), duration: r2(end - t0 - delay), params: { speed: 1.3 } },
          { id: `${id}-k`, preset: 'keyframes', start: r2(t0 + delay), duration: r2(spread + 0.6), params: { frames: [{ t: 0, opacity: 0, scale: 0.05 }, { t: 0.25, opacity: 1, scale: 0.4, ease: 'power3.out' }, { t: r2(spread + 0.6), opacity: 0.55, scale: 1, ease: 'power2.out' }] } }] });
      const drops: Json[] = ([[-0.62, -0.5, 0.07], [0.7, -0.38, 0.05], [0.55, 0.62, 0.08], [-0.75, 0.42, 0.045], [0.08, -0.82, 0.04], [-0.2, 0.86, 0.06], [0.95, 0.1, 0.035]] as Array<[number, number, number]>).map(([dx, dy, sz], i) => ({
        id: `drop-${i + 1}`, type: 'shape', name: 'Ink drop', shape: 'ellipse', box: { x: r2(50 + dx * W * 0.62), y: r2(50 + dy * H * 1.25), w: r2(W * sz), ratio: 1 }, start: r2(t0 + 0.08 + i * 0.03),
        fill: rgba(i % 2 ? accent : mix(accent, '#ffffff', 0.2), 0.9), clips: [
          { id: `drop-${i + 1}-in`, preset: 'pop', start: r2(t0 + 0.08 + i * 0.03), duration: 0.35, ease: 'back.out(2)', params: { direction: 'in', from: 0 } },
          { id: `drop-${i + 1}-k`, preset: 'keyframes', start: r2(t0 + 0.6), duration: 1.6, params: { frames: [{ t: 0, opacity: 1 }, { t: 1.6, opacity: 0.35, ease: 'power1.out' }] } }] }));
      layers.splice(layers.length - 3, 0, pool('ink-a', 0, 1.25, mix(accent, c.background || '#0d181a', 0.45), 0.9, 0), pool('ink-b', 4, 0.8, accent, 0.55, 0.15), ...drops);
      layers.push(logo([{ id: 'logo-brush', preset: 'brush', start: r2(t0 + spread - 0.3), duration: paint, ease: 'power1.inOut', params: { direction: 'in', strokes: 3, from: 'left' } }, ...tail]));
      if (c.sound) audio.push(sfx('drop', t0, 0.7), sfx('swish', r2(t0 + spread - 0.25), 0.55), sfx('swish', r2(t0 + spread + 0.25), 0.45), sfx('swish', r2(t0 + spread + 0.75), 0.4), sfx('reveal', r2(land - 0.05), 0.6), sfx('sparkle', r2(land + 0.8), 0.5));
    }
  } else {
    const t0 = 0.2, land = 1.85, flat = r2(land + 0.55), sheenAt = r2(flat + 0.55);
    end = r2(sheenAt + 1 + c.hold);
    poster = r2(sheenAt + 1.05);
    layers.push(haze(land, land + 0.3), dust(land - 0.3, end - land + 0.3), flare(land));
    layers.push({ id: 'shadow', type: 'shape', name: 'Shadow', shape: 'ellipse', box: { x: 50, y: r2(50 + H * 0.62), w: r2(W * 0.9), h: r2(H * 0.22) }, start: 0,
      fill: 'radial-gradient(closest-side, rgba(0,0,0,0.55), transparent)', clips: [
        { id: 'shadow-k', preset: 'keyframes', start: t0, duration: r2(land - t0), params: { frames: [{ t: 0, opacity: 0, scale: 0.4 }, { t: r2(land - t0), opacity: 1, scale: 1, ease: 'power3.out' }] } }] });
    layers.push({ id: 'logo-3d', type: 'model', name: 'Logo in 3D', model: { kind: 'svg', src: c.media, depth: 0.22, bevel: 0.5 }, material: { color: c.color || '#eef6f3', finish: 'metal' }, light: 1.25, box: { x: 50, y: 50, w: r2(W * 1.25), h: r2(H * 1.6) }, start: 0, end: r2(flat + 0.5), alt: '', clips: [
      { id: 'turn-in', preset: 'tumble-in', start: t0, duration: r2(land - t0), ease: 'power2.out', params: { direction: 'in', turn: -160, tilt: 35, scale: 0.5 } },
      { id: 'turn-push', preset: 'camera-push', start: t0, duration: r2(land - t0 + 0.4), ease: 'power2.out', params: { direction: 'in', distance: 2 } },
      { id: 'turn-fadein', preset: 'fade', start: t0, duration: 0.6, params: { direction: 'in', y: 0 } },
      { id: 'turn-fadeout', preset: 'fade', start: flat, duration: 0.45, params: { direction: 'out', y: 0 } },
    ] });
    layers.push(logo([
      { id: 'logo-in', preset: 'fade', start: r2(flat - 0.05), duration: 0.45, params: { direction: 'in', y: 0 } },
      ...glints(sheenAt),
    ], r2(flat - 0.05)));
    if (c.sound) audio.push(sfx('whoosh', t0, 0.8), sfx('swell', t0, 0.45), sfx('sub-hit', r2(land - 0.05), 0.9), sfx('sparkle', r2(sheenAt + 0.05), 0.5));
  }
  // A slow push-in on everything but the backdrop: the camera drifting closer the whole time.
  const back = layers.filter((l) => l.id === 'bg');
  const camera = { id: 'camera', type: 'group', name: 'Camera', start: 0, layers: layers.filter((l) => l.id !== 'bg'), clips: [
    { id: 'camera-push', preset: 'keyframes', start: 0, duration: end, ease: 'none', params: { frames: [{ t: 0, scale: sting === '3d-turn' ? 0.97 : 0.9 }, { t: end, scale: 1.03, ease: 'power1.out' }] } }] };
  return {
    format: 'unysonplus-scene', version: 1, title: c.name, duration: end, mode: 'video',
    video: { formats: [c.fmt], fps: 30, platform: 'none', ...(c.transparent ? { transparent: true } : {}) },
    stage: { breakpoints: [{ id: c.fmt, label: c.fmt.replace('x', ':'), minWidth: 0, aspect: c.aspect }], background: bg },
    playback: { trigger: 'load', loop: false, posterTime: poster },
    layers: [...back, camera], ...(audio.length ? { audio } : {}),
  };
}
