import type { PresetContext } from './presets/index';
import type { ImageLayer } from './types';
import { clamp01, drive, isOut, num, pick } from './presets/more';

/**
 * Logo reveal: a logo that animates itself instead of moving as one flat picture. From an SVG's own shapes it
 * draws the outline stroke by stroke and then fills it, or raises the letters one by one; any logo (a bitmap
 * too, or a text logo) can be wiped in, opened by a circle, or popped in and settled. The direction "out" plays
 * the same reveal backwards as an exit.
 *
 * A traced logo is often ONE path holding every letter; it is split into its pieces (a letter's holes stay with
 * the letter), so a stroke and a rising letter are each one letter, left to right.
 *
 * The same pieces make a Lottie file (logoLottie) with the same timing, so a logo animates the same way in a
 * video and on a website's preloader. Every frame is a function of the clip's progress, so seeking and
 * exporting draw the same picture.
 */

export type LogoStyle = 'draw' | 'trace' | 'letters' | 'wipe' | 'circle' | 'pop';
export const LOGO_STYLES: readonly LogoStyle[] = ['draw', 'trace', 'letters', 'wipe', 'circle', 'pop'];

type Pt = [number, number];
/** One closed or open run of cubic curves (lines and arcs are turned into cubics). */
interface Sub { start: Pt; segs: Array<[Pt, Pt, Pt]>; closed: boolean }
/** A piece of the logo: an outer shape with its holes, in the logo's own units. */
export interface LogoPart {
  subs: Sub[];
  d: string;
  fill: string | null;
  fillRule: 'nonzero' | 'evenodd';
  stroke: string | null;
  strokeWidth: number;
  opacity: number;
  box: { x: number; y: number; w: number; h: number };
}
export interface LogoData { view: { x: number; y: number; w: number; h: number }; parts: LogoPart[]; defs: string }

/* ------------------------------------------------------------------ path maths */

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const lineSeg = (a: Pt, b: Pt): [Pt, Pt, Pt] => [lerp(a, b, 1 / 3), lerp(a, b, 2 / 3), b];

/** An SVG arc as cubic curves (the endpoint parameterisation of the SVG spec, F.6.5). */
function arcToCubics(p0: Pt, rx: number, ry: number, rot: number, large: boolean, sweep: boolean, p1: Pt): Array<[Pt, Pt, Pt]> {
  if (!rx || !ry) return [lineSeg(p0, p1)];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const phi = (rot * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (p0[0] - p1[0]) / 2, dy = (p0[1] - p1[1]) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num2 = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  let k = Math.sqrt(Math.max(0, num2 / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
  if (large === sweep) k = -k;
  const cx1 = (k * rx * y1) / ry, cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (p0[0] + p1[0]) / 2, cy = sin * cx1 + cos * cy1 + (p0[1] + p1[1]) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const step = dt / n, a = (4 / 3) * Math.tan(step / 4);
  const at = (t: number): Pt => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const der = (t: number): Pt => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  const out: Array<[Pt, Pt, Pt]> = [];
  for (let i = 0; i < n; i++) {
    const ta = t1 + i * step, tb = ta + step;
    const pa = at(ta), pb = at(tb), da = der(ta), db = der(tb);
    out.push([[pa[0] + a * da[0], pa[1] + a * da[1]], [pb[0] - a * db[0], pb[1] - a * db[1]], i === n - 1 ? p1 : pb]);
  }
  return out;
}

/** Path data as absolute cubic runs (every command, relative or not). */
export function parsePathData(d: string): Sub[] {
  const toks = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const subs: Sub[] = [];
  let i = 0, cmd = '', cur: Pt = [0, 0], start: Pt = [0, 0], sub: Sub | null = null;
  let lastC: Pt | null = null, lastQ: Pt | null = null;
  const n = () => parseFloat(toks[i++]);
  const isNum = () => i < toks.length && !/^[a-zA-Z]$/.test(toks[i]);
  const begin = (p: Pt) => { sub = { start: p, segs: [], closed: false }; subs.push(sub); };
  const ensure = () => { if (!sub) begin(cur); };
  while (i < toks.length) {
    if (/^[a-zA-Z]$/.test(toks[i])) cmd = toks[i++];
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? cur[0] : 0, oy = rel ? cur[1] : 0;
    if (C === 'Z') {
      if (sub) { (sub as Sub).closed = true; cur = start; }
      sub = null; lastC = lastQ = null;
      continue;
    }
    if (!isNum()) { cmd = ''; continue; }
    if (C === 'M') {
      cur = [n() + ox, n() + oy]; start = cur; begin(cur);
      cmd = rel ? 'l' : 'L'; lastC = lastQ = null; continue;
    }
    ensure();
    const s = sub as unknown as Sub;
    if (C === 'L') { const p: Pt = [n() + ox, n() + oy]; s.segs.push(lineSeg(cur, p)); cur = p; lastC = lastQ = null; }
    else if (C === 'H') { const p: Pt = [n() + ox, cur[1]]; s.segs.push(lineSeg(cur, p)); cur = p; lastC = lastQ = null; }
    else if (C === 'V') { const p: Pt = [cur[0], n() + (rel ? cur[1] : 0)]; s.segs.push(lineSeg(cur, p)); cur = p; lastC = lastQ = null; }
    else if (C === 'C') { const a: Pt = [n() + ox, n() + oy], b: Pt = [n() + ox, n() + oy], p: Pt = [n() + ox, n() + oy]; s.segs.push([a, b, p]); cur = p; lastC = b; lastQ = null; }
    else if (C === 'S') {
      const a: Pt = lastC ? [2 * cur[0] - lastC[0], 2 * cur[1] - lastC[1]] : cur;
      const b: Pt = [n() + ox, n() + oy], p: Pt = [n() + ox, n() + oy]; s.segs.push([a, b, p]); cur = p; lastC = b; lastQ = null;
    } else if (C === 'Q' || C === 'T') {
      const q: Pt = C === 'Q' ? [n() + ox, n() + oy] : lastQ ? [2 * cur[0] - lastQ[0], 2 * cur[1] - lastQ[1]] : cur;
      const p: Pt = [n() + ox, n() + oy];
      s.segs.push([lerp(cur, q, 2 / 3), lerp(p, q, 2 / 3), p]); cur = p; lastQ = q; lastC = null;
    } else if (C === 'A') {
      const rx = n(), ry = n(), rot = n(), large = n() !== 0, sweep = n() !== 0, p: Pt = [n() + ox, n() + oy];
      s.segs.push(...arcToCubics(cur, rx, ry, rot, large, sweep, p)); cur = p; lastC = lastQ = null;
    } else { i++; }
  }
  return subs.filter((x) => x.segs.length);
}

const ellipseSub = (cx: number, cy: number, rx: number, ry: number): Sub => {
  const k = 0.5522847498;
  const p = (x: number, y: number): Pt => [cx + x, cy + y];
  return {
    start: p(rx, 0), closed: true, segs: [
      [p(rx, k * ry), p(k * rx, ry), p(0, ry)], [p(-k * rx, ry), p(-rx, k * ry), p(-rx, 0)],
      [p(-rx, -k * ry), p(-k * rx, -ry), p(0, -ry)], [p(k * rx, -ry), p(rx, -k * ry), p(rx, 0)],
    ],
  };
};

function rectSub(x: number, y: number, w: number, h: number, rx: number, ry: number): Sub {
  rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
  if (!rx || !ry) {
    const a: Pt = [x, y], b: Pt = [x + w, y], c: Pt = [x + w, y + h], d: Pt = [x, y + h];
    return { start: a, closed: true, segs: [lineSeg(a, b), lineSeg(b, c), lineSeg(c, d), lineSeg(d, a)] };
  }
  const d = `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`;
  return parsePathData(d)[0];
}

/** A shape element's runs, in its own coordinates. */
function shapeSubs(el: Element): Sub[] {
  const f = (a: string) => parseFloat(el.getAttribute(a) || '0') || 0;
  switch (el.localName) {
    case 'path': return parsePathData(el.getAttribute('d') || '');
    case 'circle': return [ellipseSub(f('cx'), f('cy'), f('r'), f('r'))];
    case 'ellipse': return [ellipseSub(f('cx'), f('cy'), f('rx'), f('ry'))];
    case 'rect': {
      const rx = el.hasAttribute('rx') ? f('rx') : f('ry'), ry = el.hasAttribute('ry') ? f('ry') : rx;
      return f('width') && f('height') ? [rectSub(f('x'), f('y'), f('width'), f('height'), rx, ry)] : [];
    }
    case 'line': return parsePathData(`M${f('x1')},${f('y1')}L${f('x2')},${f('y2')}`);
    case 'polyline': case 'polygon': {
      const pts = (el.getAttribute('points') || '').trim();
      return pts ? parsePathData(`M${pts}${el.localName === 'polygon' ? 'Z' : ''}`) : [];
    }
  }
  return [];
}

type M6 = [number, number, number, number, number, number];
const apply = (m: M6, p: Pt): Pt => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
const mapSub = (m: M6, s: Sub): Sub => ({ start: apply(m, s.start), closed: s.closed, segs: s.segs.map((g) => [apply(m, g[0]), apply(m, g[1]), apply(m, g[2])] as [Pt, Pt, Pt]) });

function subBox(s: Sub) {
  let x0 = s.start[0], y0 = s.start[1], x1 = x0, y1 = y0;
  for (const g of s.segs) for (const p of g) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const r2 = (v: number) => Math.round(v * 100) / 100;
export const subsToD = (subs: Sub[]) => subs.map((s) => `M${r2(s.start[0])},${r2(s.start[1])}${s.segs.map((g) => `C${g.map((p) => `${r2(p[0])},${r2(p[1])}`).join(' ')}`).join('')}${s.closed ? 'Z' : ''}`).join('');

/* ------------------------------------------------------------------ reading a logo */

const SKIP = 'defs, clipPath, mask, symbol, pattern, marker, title, desc, metadata, style, script, foreignObject';

/**
 * Reads an SVG logo into pieces. It is put in the page out of sight for a moment, so its styles and transforms
 * are read the way the browser draws them (nothing of the original markup stays in the page).
 */
export function readLogo(svgText: string, doc: Document): LogoData | null {
  const parsed = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const src = parsed.documentElement;
  if (!src || src.localName !== 'svg' || parsed.querySelector('parsererror')) return null;
  src.querySelectorAll('script, foreignObject').forEach((n) => n.remove());
  for (const n of Array.from(src.querySelectorAll('*'))) for (const a of Array.from(n.attributes)) if (/^on/i.test(a.name)) n.removeAttribute(a.name);
  const vb = (src.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  const w0 = parseFloat(src.getAttribute('width') || '') || 0, h0 = parseFloat(src.getAttribute('height') || '') || 0;
  const view = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0 ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] } : { x: 0, y: 0, w: w0 || 100, h: h0 || 100 };
  const host = doc.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:200px;height:200px;opacity:0;pointer-events:none;contain:strict';
  const svg = doc.importNode(src, true) as unknown as SVGSVGElement;
  svg.setAttribute('width', '200'); svg.setAttribute('height', '200');
  host.appendChild(svg);
  (doc.body || doc.documentElement).appendChild(host);
  try {
    const rootM = svg.getScreenCTM()?.inverse();
    // The root's own viewBox mapping is what the inverse screen matrix undoes, so a point lands in viewBox units.
    const shapes = Array.from(svg.querySelectorAll<SVGGraphicsElement>('path, circle, ellipse, rect, line, polyline, polygon')).filter((el) => !el.closest(SKIP));
    const raw: Array<{ subs: Sub[]; fill: string | null; fillRule: 'nonzero' | 'evenodd'; stroke: string | null; strokeWidth: number; opacity: number; scale: number }> = [];
    for (const el of shapes) {
      const cs = doc.defaultView!.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const sm = el.getScreenCTM();
      const m = rootM && sm ? rootM.multiply(sm) : null;
      const mm: M6 = m ? [m.a, m.b, m.c, m.d, m.e, m.f] : [1, 0, 0, 1, 0, 0];
      const subs = shapeSubs(el).map((s) => mapSub(mm, s));
      if (!subs.length) continue;
      const paint = (v: string) => (!v || v === 'none' ? null : v.startsWith('url(') ? v.replace(/^url\(["']?([^"')]*)["']?\)$/, 'url($1)') : v);
      const fill = paint(cs.fill);
      let op = 1;
      for (let n: Element | null = el; n && n !== svg; n = n.parentElement) op *= parseFloat(doc.defaultView!.getComputedStyle(n).opacity || '1');
      raw.push({
        subs, fill, fillRule: cs.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
        stroke: paint(cs.stroke), strokeWidth: parseFloat(cs.strokeWidth) || 0, opacity: op * (parseFloat(cs.fillOpacity) || 1),
        scale: Math.sqrt(Math.abs(mm[0] * mm[3] - mm[1] * mm[2])) || 1,
      });
    }
    // Pieces: each run that is not inside another run of its own shape starts a piece; the runs inside it (a
    // letter's holes) join it.
    const parts: LogoPart[] = [];
    for (const r of raw) {
      const boxes = r.subs.map(subBox);
      const area = (b: { w: number; h: number }) => b.w * b.h;
      const owner = boxes.map((b, i) => {
        let best = -1;
        boxes.forEach((o, j) => {
          if (j === i || area(o) <= area(b)) return;
          if (o.x <= b.x + 0.01 && o.y <= b.y + 0.01 && o.x + o.w >= b.x + b.w - 0.01 && o.y + o.h >= b.y + b.h - 0.01 && (best < 0 || area(o) < area(boxes[best]))) best = j;
        });
        return best;
      });
      // A run inside a run inside a run (a dot in a letter's hole) is its own piece again.
      const top = (i: number) => owner[i] < 0 || owner[owner[i]] >= 0;
      const groups = new Map<number, number[]>();
      boxes.forEach((_, i) => { if (top(i)) groups.set(i, [i]); });
      boxes.forEach((_, i) => { if (!top(i)) groups.get(owner[i])?.push(i); });
      for (const ids of groups.values()) {
        const subs = ids.map((i) => r.subs[i]);
        const b = boxes[ids[0]];
        parts.push({ subs, d: subsToD(subs), fill: r.fill, fillRule: r.fillRule, stroke: r.stroke, strokeWidth: r.strokeWidth * r.scale, opacity: r.opacity, box: b });
      }
    }
    // Gradients the fills point at (only gradients: nothing that can run code).
    const defs = Array.from(svg.querySelectorAll('linearGradient, radialGradient')).map((g) => new XMLSerializer().serializeToString(g)).join('');
    if (!parts.length) return null;
    return { view, parts, defs };
  } finally {
    host.remove();
  }
}

/** The pieces left to right (then top to bottom), the order strokes are drawn and letters rise in. */
export const readingOrder = (parts: LogoPart[]) => parts.map((p, i) => ({ p, i })).sort((a, b) => (Math.abs(a.p.box.x - b.p.box.x) > 0.5 ? a.p.box.x - b.p.box.x : a.p.box.y - b.p.box.y)).map((x) => x.i);

/** A drawn outline no thicker than a small part of its piece, so the small letters of a tagline stay outlines. */
export const pieceStroke = (sw: number, part: LogoPart) => Math.max(0.3, Math.min(sw, 0.07 * Math.min(part.box.w, part.box.h) + 0.03 * Math.max(part.box.w, part.box.h)));

/* ------------------------------------------------------------------ the timing (shared by the player and Lottie) */

export interface LogoTiming {
  style: LogoStyle;
  /** Draw: the part of the clip spent drawing the outline (the rest fills it in). */
  drawPart: number;
  /** 0 to 1: how much of the drawing (or rising) time is spread between the first piece and the last. */
  stagger: number;
}

/** When piece `rank` of `count` starts and how long it takes, as fractions of the clip. */
export function pieceWindow(t: LogoTiming, rank: number, count: number): [number, number] {
  const span = t.style === 'draw' || t.style === 'trace' ? t.drawPart : 1;
  const spread = span * clamp01(t.stagger);
  const each = Math.max(0.02, span - spread);
  return [count > 1 ? (spread * rank) / (count - 1) : 0, each];
}
/** Draw: when the fill starts and how long it takes. */
export const fillWindow = (t: LogoTiming): [number, number] => { const a = t.drawPart * 0.85; return [a, Math.max(0.05, 1 - a)]; };

/* ------------------------------------------------------------------ the player side */

const cache = new Map<string, Promise<string | null>>();
/** Logo files being read; a renderer waits for them (whenReady) so no frame is drawn before the outline exists. */
export const pendingLogos = new Set<Promise<unknown>>();

const looksSvg = (src: string) => /^data:image\/svg\+xml/i.test(src) || /\.svgz?(?:[?#]|$)/i.test(src) || /^blob:/i.test(src);

function svgTextOf(src: string, base: string): Promise<string | null> {
  if (!looksSvg(src)) return Promise.resolve(null);
  let p = cache.get(src);
  if (!p) {
    p = (async () => {
      const m = /^data:image\/svg\+xml(;base64)?,(.*)$/is.exec(src);
      if (m) return m[1] ? atob(m[2]) : decodeURIComponent(m[2]);
      const res = await fetch(new URL(src, base).href);
      if (!res.ok) return null;
      const blob = await res.blob();
      if (blob.size > 3e6) return null;
      const text = await blob.text();
      return /<svg[\s>]/i.test(text.slice(0, 4000)) ? text : null;
    })().catch(() => null);
    cache.set(src, p);
  }
  return p;
}

const SVGNS = 'http://www.w3.org/2000/svg';

export function logoRevealBuild(ctx: PresetContext) {
  const p = ctx.params;
  const out = isOut(p);
  let style = pick(p, 'style', LOGO_STYLES, 'draw');
  const timing: LogoTiming = { style, drawPart: Math.max(0.2, Math.min(0.95, num(p, 'draw', 0.7))), stagger: clamp01(num(p, 'stagger', 0.55)) };
  const from = pick(p, 'from', ['left', 'right', 'top', 'bottom'] as const, 'left');
  const strokeColor = typeof p.stroke === 'string' && p.stroke ? (p.stroke as string) : '';
  const widthPct = Math.max(0.05, Math.min(3, num(p, 'width', 0.45)));
  const rise = Math.max(0, Math.min(150, num(p, 'rise', 35))) / 100;
  const el = ctx.el;
  const doc = el.ownerDocument;
  const media = el.querySelector<HTMLImageElement>(':scope > img');
  const isText = ctx.layer.type === 'text';
  const linear = (t: number) => t;
  const e = (() => { const f = ctx.gsap.parseEase(typeof ctx.ease === 'string' ? ctx.ease : 'none') as ((t: number) => number) | undefined; return typeof ctx.ease === 'function' ? ctx.ease : typeof f === 'function' ? f : linear; })();
  const backOut = (t: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; };

  // The pieces need the SVG: a text layer rises by letter instead; a bitmap falls back to a wipe or a pop.
  let data: LogoData | null = null;
  let overlay: SVGSVGElement | null = null;
  let paths: SVGPathElement[] = [];
  let lens: number[] = [];
  let ranks: number[] = [];
  let last = -1;
  const needsShapes = () => (style === 'draw' || style === 'trace' || style === 'letters') && !isText;
  if (isText && (style === 'draw' || style === 'trace')) style = 'letters';
  // Trace: the colour of the light that runs round the outline (default the logo's own colour, else white).
  let beams: Array<{ burn: SVGPathElement; tail: SVGPathElement; mid: SVGPathElement; head: SVGPathElement; flash: SVGPathElement }> = [];

  const clearWhole = () => {
    el.style.clipPath = ''; el.style.maskImage = ''; el.style.removeProperty('-webkit-mask-image');
    el.style.scale = ''; el.style.opacity = '';
  };
  const showMedia = (on: boolean) => { if (media) media.style.opacity = on ? '' : '0'; };

  const buildOverlay = (d: LogoData) => {
    const key = `upw-logo-${ctx.clip.id}`;
    el.querySelector(`:scope > svg[data-upw-own="${key}"]`)?.remove();
    const svg = doc.createElementNS(SVGNS, 'svg') as SVGSVGElement;
    svg.dataset.upwOwn = key;
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', `${d.view.x} ${d.view.y} ${d.view.w} ${d.view.h}`);
    const fit = (ctx.layer as ImageLayer).fit === 'cover' ? 'slice' : 'meet';
    svg.setAttribute('preserveAspectRatio', `xMidYMid ${fit}`);
    svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none';
    if (d.defs) { const defs = doc.createElementNS(SVGNS, 'defs'); defs.innerHTML = d.defs; svg.appendChild(defs); }
    const sw = (d.view.w * widthPct) / 100;
    paths = d.parts.map((part) => {
      const path = doc.createElementNS(SVGNS, 'path') as SVGPathElement;
      path.setAttribute('d', part.d);
      path.setAttribute('fill-rule', part.fillRule);
      path.setAttribute('fill', part.fill ?? 'none');
      const ink = strokeColor || part.stroke || (part.fill && !part.fill.startsWith('url(') ? part.fill : '#ffffff');
      path.setAttribute('stroke', style === 'draw' ? ink : style === 'trace' ? 'none' : part.stroke ?? 'none');
      path.setAttribute('stroke-width', String(style === 'draw' && !part.stroke ? pieceStroke(sw, part) : part.strokeWidth || sw));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      path.style.transformBox = 'fill-box';
      path.style.transformOrigin = '50% 100%';
      svg.appendChild(path);
      return path;
    });
    if (style === 'trace') {
      // The light: a faint burnt line left behind, a long dim tail, a brighter middle and a white-hot head, all
      // softened by one glow; and a flash of each piece when the fill lands.
      const fid = `${key}-glow`;
      const defs = doc.createElementNS(SVGNS, 'defs');
      const blur = (d.view.w * 0.007).toFixed(3);
      defs.innerHTML = `<filter id="${fid}" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${blur}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
      svg.appendChild(defs);
      const burnG = doc.createElementNS(SVGNS, 'g');
      const glowG = doc.createElementNS(SVGNS, 'g');
      glowG.setAttribute('filter', `url(#${fid})`);
      svg.appendChild(burnG); svg.appendChild(glowG);
      const line = (part: LogoPart, colour: string, w: number, parent: Element) => {
        const pa = doc.createElementNS(SVGNS, 'path') as SVGPathElement;
        pa.setAttribute('d', part.d); pa.setAttribute('fill', 'none'); pa.setAttribute('stroke', colour);
        pa.setAttribute('stroke-width', String(w)); pa.setAttribute('stroke-linecap', 'round'); pa.setAttribute('stroke-linejoin', 'round');
        parent.appendChild(pa); return pa;
      };
      beams = d.parts.map((part) => {
        const light = strokeColor || (part.fill && !part.fill.startsWith('url(') ? part.fill : '#ffffff');
        const w = pieceStroke(sw, part);
        const flash = doc.createElementNS(SVGNS, 'path') as SVGPathElement;
        flash.setAttribute('d', part.d); flash.setAttribute('fill-rule', part.fillRule); flash.setAttribute('fill', '#ffffff');
        return { burn: line(part, light, w * 0.55, burnG), tail: line(part, light, w * 1.7, glowG), mid: line(part, light, w * 1.5, glowG), head: line(part, '#ffffff', w * 1.6, glowG), flash: glowG.appendChild(flash) as SVGPathElement };
      });
    }
    el.appendChild(svg);
    lens = paths.map((pa) => { try { return pa.getTotalLength() || 1; } catch { return 1; } });
    ranks = [];
    readingOrder(d.parts).forEach((idx, rank) => { ranks[idx] = rank; });
    overlay = svg;
  };

  const render = (x: number) => {
    last = x;
    if (needsShapes() && !overlay) {
      // Still reading the file: show nothing before the reveal starts drawing, rather than the whole logo.
      showMedia(x >= 1);
      return;
    }
    if (style === 'draw' || style === 'trace' || style === 'letters') {
      if (isText) {
        const chars = ctx.chars.length ? ctx.chars : [el];
        chars.forEach((c, i) => {
          const [s, len] = pieceWindow(timing, i, chars.length);
          const k = e(clamp01((x - s) / len));
          c.style.opacity = String(clamp01(k * 1.6));
          c.style.translate = k >= 1 ? '' : `0 ${((1 - k) * rise * 100).toFixed(2)}%`;
        });
        return;
      }
      const done = x >= 1;
      showMedia(done);
      overlay!.style.display = done ? 'none' : '';
      if (done) return;
      const n = paths.length;
      const [fs, fl] = fillWindow(timing);
      const fk = e(clamp01((x - fs) / fl));
      paths.forEach((pa, i) => {
        const part = data!.parts[i];
        const [s, len] = pieceWindow(timing, ranks[i], n);
        const k = e(clamp01((x - s) / len));
        if (style === 'trace') {
          // The head runs once round the piece at an even pace (the eased clip already shapes the whole).
          const L = lens[i], b = beams[i];
          const kl = clamp01((x - s) / len);
          const pos = kl * L;
          const on = kl > 0 && kl < 1 ? Math.min(1, kl / 0.04, (1 - kl) / 0.12) : 0;
          const dash = (pa: SVGPathElement, part: number, op: number) => {
            const seg = Math.min(pos, L * part);
            pa.style.strokeDasharray = `${seg.toFixed(3)} ${(L * 2).toFixed(3)}`;
            pa.style.strokeDashoffset = String((seg - pos).toFixed(3));
            pa.style.opacity = String((op * on).toFixed(3));
          };
          const fp = clamp01((x - fs) / fl);
          dash(b.tail, 0.45, 0.35); dash(b.mid, 0.18, 0.9); dash(b.head, 0.04, 1);
          b.burn.style.strokeDasharray = `${L} ${L}`;
          b.burn.style.strokeDashoffset = String(L * (1 - kl));
          b.burn.style.opacity = String((kl > 0 ? 0.5 : 0) * (1 - clamp01(fp / 0.3)));
          // The flash: the piece burns white for a moment as the fill lands, then cools to its own colour.
          const flashK = fp <= 0 ? 0 : Math.exp(-(((fp - 0.12) / 0.16) ** 2));
          b.flash.style.opacity = String((flashK * 0.95).toFixed(3));
          // The fill lands under the flash, so the logo is whole before the flash cools (no dim moment after it).
          pa.style.fillOpacity = String(part.opacity * clamp01(fp / 0.22));
        } else if (style === 'draw') {
          const L = lens[i];
          pa.style.strokeDasharray = `${L} ${L}`;
          pa.style.strokeDashoffset = String(L * (1 - k));
          pa.style.strokeOpacity = String(k <= 0 ? 0 : part.stroke ? 1 : 1 - fk);
          pa.style.fillOpacity = String(part.opacity * fk);
        } else {
          pa.style.opacity = String(clamp01(k * 1.6) * part.opacity);
          pa.style.translate = `0 ${((1 - k) * rise * data!.view.h).toFixed(2)}px`;
        }
      });
      return;
    }
    if (overlay) overlay.style.display = 'none';
    showMedia(true);
    const k = e(x);
    if (style === 'wipe') {
      const soft = 12;
      const at = -soft + k * (100 + soft);
      const dir = { left: 'to right', right: 'to left', top: 'to bottom', bottom: 'to top' }[from];
      const v = x >= 1 ? '' : `linear-gradient(${dir}, #000 ${at.toFixed(2)}%, transparent ${(at + soft).toFixed(2)}%)`;
      el.style.maskImage = v; el.style.setProperty('-webkit-mask-image', v);
    } else if (style === 'circle') {
      el.style.clipPath = x >= 1 ? '' : `circle(${(k * 72).toFixed(2)}% at 50% 50%)`;
    } else {
      el.style.scale = x >= 1 ? '' : String(0.6 + 0.4 * backOut(k));
      el.style.opacity = x >= 1 ? '' : String(clamp01(k * 2.5));
    }
  };

  drive(ctx, (t) => render(out ? 1 - t : t), { ease: false });

  if (needsShapes() && media) {
    const src = (ctx.layer as ImageLayer).src || media.currentSrc || media.src;
    const job = svgTextOf(src, doc.baseURI).then((text) => {
      data = text ? readLogo(text, doc) : null;
      if (data) buildOverlay(data);
      else { style = style === 'draw' || style === 'trace' ? 'wipe' : 'pop'; clearWhole(); }
      if (last >= 0) render(last);
    });
    pendingLogos.add(job);
    job.finally(() => pendingLogos.delete(job));
  }
}

/* ------------------------------------------------------------------ Lottie */

export interface LogoLottieOptions {
  style?: LogoStyle;
  direction?: 'in' | 'out';
  /** Seconds the reveal takes. */
  seconds?: number;
  /** Seconds the finished logo stays before the file ends (a preloader can loop or hold the last frame). */
  hold?: number;
  fps?: number;
  /** The longer side of the file in px. */
  size?: number;
  /** Room round the logo, as a part of the longer side (pop and rising letters need some). */
  pad?: number;
  drawPart?: number;
  stagger?: number;
  /** Outline colour while drawing (default: the logo's own colour). */
  stroke?: string;
  /** Outline width, % of the logo's width. */
  width?: number;
  /** Letters: how far each rises, % of the logo's height. */
  rise?: number;
  from?: 'left' | 'right' | 'top' | 'bottom';
  /** A cubic-bezier for the reveal's curve (default an ease-out). */
  bezier?: [number, number, number, number];
  name?: string;
}

const hexRgb = (c: string | null): [number, number, number] => {
  if (!c) return [1, 1, 1];
  let m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) c = '#' + m[1].split('').map((x) => x + x).join('');
  m = /^#([0-9a-f]{6})/i.exec(c);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16) / 255) as [number, number, number];
  const r = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c);
  if (r) return [Number(r[1]) / 255, Number(r[2]) / 255, Number(r[3]) / 255];
  return [1, 1, 1];
};

/**
 * The logo reveal as a Lottie file (bodymovin JSON), for a website preloader or any Lottie player. Same pieces
 * and same timing as the player's Logo reveal. Gradient fills come out as their first colour.
 */
export function logoLottie(svgText: string, opts: LogoLottieOptions = {}, doc: Document = document): Record<string, unknown> {
  const data = readLogo(svgText, doc);
  if (!data) throw new Error('This file is not an SVG logo with shapes in it.');
  const style = opts.style && LOGO_STYLES.includes(opts.style) ? opts.style : 'draw';
  const fps = Math.max(12, Math.min(60, opts.fps ?? 30));
  const seconds = Math.max(0.3, opts.seconds ?? 2.2);
  const hold = Math.max(0, opts.hold ?? 0.6);
  const size = Math.max(64, opts.size ?? 800);
  const pad = Math.max(0, Math.min(0.4, opts.pad ?? (style === 'pop' || style === 'letters' ? 0.12 : 0.06)));
  const timing: LogoTiming = { style, drawPart: Math.max(0.2, Math.min(0.95, opts.drawPart ?? 0.7)), stagger: clamp01(opts.stagger ?? 0.55) };
  const { view } = data;
  const inner = size * (1 - 2 * pad);
  const k = inner / Math.max(view.w, view.h);
  const W = Math.round(view.w * k + size * 2 * pad), H = Math.round(view.h * k + size * 2 * pad);
  const ox = (W - view.w * k) / 2 - view.x * k, oy = (H - view.h * k) / 2 - view.y * k;
  const tp = (p: Pt): Pt => [r2(p[0] * k + ox), r2(p[1] * k + oy)];
  const T = Math.round(seconds * fps), OP = T + Math.round(hold * fps);
  const out = opts.direction === 'out';
  const bz = opts.bezier ?? (style === 'pop' ? [0.34, 1.4, 0.64, 1] : [0.22, 0.61, 0.36, 1]);
  const lin = [0, 0, 1, 1] as const;

  /** An animated value from [fraction of the reveal, value] stops, each move with the reveal's curve. */
  const anim = (stops: Array<[number, number[]]>, curve: readonly number[] = bz) => {
    let st = stops.map(([f, v]) => [Math.round(clamp01(f) * T), v] as [number, number[]]);
    let c = curve;
    if (out) { st = st.map(([t, v]) => [T - t, v] as [number, number[]]).reverse(); c = [1 - curve[2], 1 - curve[3], 1 - curve[0], 1 - curve[1]]; }
    const dedup: Array<[number, number[]]> = [];
    for (const s of st) { if (dedup.length && dedup[dedup.length - 1][0] === s[0]) dedup[dedup.length - 1] = s; else dedup.push(s); }
    if (dedup.length < 2 || dedup.every((s) => s[1].join() === dedup[0][1].join())) return { a: 0, k: dedup[0][1].length === 1 ? dedup[0][1][0] : dedup[0][1] };
    return {
      a: 1, k: dedup.map(([t, v], i) => (i < dedup.length - 1
        ? { t, s: v, o: { x: [c[0]], y: [c[1]] }, i: { x: [c[2]], y: [c[3]] } }
        : { t, s: v })),
    };
  };
  const still = (v: unknown) => ({ a: 0, k: v });
  const shapeOf = (s: Sub) => {
    const v: Pt[] = [tp(s.start)], ii: Pt[] = [[0, 0]], oo: Pt[] = [];
    s.segs.forEach((g, n) => {
      const a = v[v.length - 1];
      oo[v.length - 1] = [r2(tp(g[0])[0] - a[0]), r2(tp(g[0])[1] - a[1])];
      const end = tp(g[2]);
      const lastAndClosing = s.closed && n === s.segs.length - 1 && Math.hypot(end[0] - v[0][0], end[1] - v[0][1]) < 0.01;
      const b = lastAndClosing ? v[0] : end;
      const inn: Pt = [r2(tp(g[1])[0] - b[0]), r2(tp(g[1])[1] - b[1])];
      if (lastAndClosing) ii[0] = inn; else { v.push(end); ii.push(inn); }
    });
    while (oo.length < v.length) oo.push([0, 0]);
    return { i: ii, o: oo, v, c: s.closed };
  };
  const tr = () => ({ ty: 'tr', p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100), sk: still(0), sa: still(0) });
  const ranks: number[] = [];
  readingOrder(data.parts).forEach((idx, rank) => { ranks[idx] = rank; });
  const n = data.parts.length;
  const sw = (view.w * Math.max(0.05, Math.min(3, opts.width ?? 0.45)) * k) / 100;
  const rise = ((opts.rise ?? 35) / 100) * view.h * k;
  const [fs, fl] = fillWindow(timing);
  const cx = W / 2, cy = H / 2;

  const masks = (() => {
    if (style !== 'wipe' && style !== 'circle') return undefined;
    const rect = (x0: number, y0: number, x1: number, y1: number) => ({ i: [[0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0]], v: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], c: true });
    const circ = (r: number) => { const q = 0.5522847498 * r; return { v: [[cx + r, cy], [cx, cy + r], [cx - r, cy], [cx, cy - r]], i: [[0, -q], [q, 0], [0, q], [-q, 0]], o: [[0, q], [-q, 0], [0, -q], [q, 0]], c: true }; };
    let a, b;
    if (style === 'circle') { const R = Math.hypot(W, H) / 2; a = circ(0.5); b = circ(R); }
    else {
      a = { left: rect(0, 0, 0.5, H), right: rect(W - 0.5, 0, W, H), top: rect(0, 0, W, 0.5), bottom: rect(0, H - 0.5, W, H) }[opts.from ?? 'left'];
      b = rect(0, 0, W, H);
    }
    const pt = anim([[0, [0]], [1, [1]]]) as { a: number; k: unknown };
    // The mask path is a shape value: keyframes hold shapes, not numbers.
    const kf = (pt.k as Array<{ t: number; s: number[]; o?: unknown; i?: unknown }>).map((f) => ({ ...f, s: [f.s[0] ? b : a] }));
    return [{ inv: false, mode: 'a', nm: 'Reveal', pt: { a: 1, k: kf }, o: still(100), x: still(0) }];
  })();

  const layers = data.parts.map((part, idx) => {
    const rank = ranks[idx];
    const [s, len] = pieceWindow(timing, rank, n);
    const color = [...hexRgb(part.fill && !part.fill.startsWith('url(') ? part.fill : /stop-color="([^"]+)"/.exec(data.defs)?.[1] ?? '#ffffff'), 1];
    const ink = [...hexRgb(opts.stroke || part.stroke || (part.fill && !part.fill.startsWith('url(') ? part.fill : '#ffffff')), 1];
    const shapes = part.subs.map((sub, j) => ({ ty: 'sh', nm: `Path ${j + 1}`, ks: still(shapeOf(sub)) }));
    const items: unknown[] = [];
    const fillOp = r2(part.opacity * 100);
    if (style === 'draw' || style === 'trace') {
      // Trace in Lottie: the light is a short run of the outline chasing round it (no glow: Lottie players differ).
      const trace = style === 'trace';
      items.push({
        ty: 'gr', nm: 'Outline', it: [
          ...shapes,
          { ty: 'tm', nm: 'Draw', s: trace ? anim([[0, [0]], [s + len * 0.18, [0]], [s + len, [100]]], lin) : still(0), e: anim([[0, [0]], [s, [0]], [s + len, [100]]], trace ? lin : bz), o: still(0), m: 1 },
          { ty: 'st', nm: 'Stroke', c: still(ink), o: trace ? anim([[0, [0]], [s, [0]], [s + 0.001, [100]], [s + len * 0.999, [100]], [s + len, [0]]], lin) : part.stroke ? anim([[0, [0]], [s, [0]], [s + 0.001, [100]]], lin) : anim([[0, [0]], [s, [0]], [s + 0.001, [100]], [fs, [100]], [fs + fl, [0]]]), w: still(r2(part.stroke ? part.strokeWidth * k : pieceStroke(sw / k, part) * k)), lc: 2, lj: 2, ml: 4 },
          tr(),
        ],
      });
      items.push({ ty: 'gr', nm: 'Fill', it: [...shapes, { ty: 'fl', nm: 'Fill', c: still(color), o: anim([[0, [0]], [fs, [0]], [fs + fl, [fillOp]]]), r: part.fillRule === 'evenodd' ? 2 : 1 }, tr()] });
    } else {
      const paint: unknown[] = [];
      if (part.fill) paint.push({ ty: 'fl', nm: 'Fill', c: still(color), o: still(fillOp), r: part.fillRule === 'evenodd' ? 2 : 1 });
      if (part.stroke) paint.push({ ty: 'st', nm: 'Stroke', c: still(ink), o: still(100), w: still(r2(part.strokeWidth * k)), lc: 2, lj: 2, ml: 4 });
      items.push({ ty: 'gr', nm: 'Shape', it: [...shapes, ...paint, tr()] });
    }
    let ks: Record<string, unknown> = { o: still(100), r: still(0), p: still([0, 0, 0]), a: still([0, 0, 0]), s: still([100, 100, 100]) };
    if (style === 'letters') {
      const t1 = s + len * 0.6;
      ks = { ...ks, o: anim([[0, [0]], [s, [0]], [Math.min(1, t1), [100]]]), p: anim([[0, [0, rise, 0]], [s, [0, rise, 0]], [s + len, [0, 0, 0]]]) };
    } else if (style === 'pop') {
      ks = { ...ks, a: still([cx, cy, 0]), p: still([cx, cy, 0]), s: anim([[0, [60, 60, 100]], [1, [100, 100, 100]]]), o: anim([[0, [0]], [0.4, [100]]], lin) };
    }
    return { ddd: 0, ind: idx + 1, ty: 4, nm: `Piece ${rank + 1}`, sr: 1, ks, ao: 0, ...(masks ? { hasMask: true, masksProperties: masks } : {}), shapes: items, ip: 0, op: OP, st: 0, bm: 0 };
  });
  return { v: '5.7.4', fr: fps, ip: 0, op: OP, w: W, h: H, nm: opts.name || 'Logo reveal', ddd: 0, assets: [], layers, markers: [] };
}
