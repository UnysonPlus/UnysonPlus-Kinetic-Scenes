import { loadLottie, lottieData, lottieFrame } from './lottieLayer';
import { loadPaint } from './paintLayer';
import { gsap } from 'gsap';
import type { Box, Breakpoint, Clip, LottieLayer, ModelLayer, Scene, TextStyle } from './types';
import { validateScene } from './validate';
import { applyLayout, buildText, createLayer, createStage, flatRefs, layoutTree, measureGroup, releaseMedia, resolveLayer, type LayerRefs } from './dom';
import { groupDuration } from './groups';
import { injectFonts, injectStyles } from './styles';
import { presets, presetRand, type Timeline } from './presets';
import { seedFrom } from './random';
import { NAMED_EASES, resolveEase } from './eases';
import { linkToScroll, type ScrollLink } from './scroll';
import { BLEED_3D, load3d, type State3D } from './model3d';
import { SceneAudio } from './audio';
import { hasSound, soundTrack } from './sfx';
import { TRANSCRIPT_CLASS, transcriptHtml } from './transcript';
import { buildCamera, cameraTransform, isRest, CAMERA_REST, type CameraState } from './camera';
import { defaultEaseFor } from './presets/catalog';
import { drawDiagram, drawFlow, drawPath } from './vector';
import { drawCode } from './code';
import { drawCaptions } from './captions';
import { drawCursor } from './cursor';
import { drawMascot } from './mascot';
import { expandRepeats } from './repeat';
import { applyWordPins } from './words';
import { presetMeta } from './presets/catalog';
import { pendingLogos } from './logo';

// The measured eases, usable by name in any clip (and in custom code clips).
NAMED_EASES.forEach((e) => gsap.registerEase(e.id, e.fn));

export interface MountOptions {
  /** Start playback according to the scene's trigger. Defaults to true. */
  autoplay?: boolean;
  /** Editor preview: ignore the reduced-motion setting so the author can still watch the animation. */
  editor?: boolean;
  /**
   * The Studio's own stage: show a loading ring while the scene's pictures and footage arrive after it opens. Only for a
   * person watching: a render or a still also mounts in editor mode, and must never capture the ring in a frame.
   */
  openingRing?: boolean;
  /** Show the safe-area guide. */
  safeArea?: boolean;
  /** Force a breakpoint instead of choosing one from the stage width. */
  breakpoint?: string | null;
  /** Let custom code clips run. Off by default: only pages that trust the scene's author turn it on. */
  allowCode?: boolean;
  /**
   * Presenting: in a click-to-advance scene, clicks and keys move through the slides even in editor
   * mode, and the keys work page-wide (the Studio's full screen). Without it, the keys work while the
   * scene has focus, so they never take over the page's own scrolling.
   */
  present?: boolean;
  /** Play the scene's sound (default true). The Studio's preview passes false and plays it itself. */
  audio?: boolean;
  /** Start with sound on (only after a user gesture, such as the click that opened full screen). */
  soundOn?: boolean;
  /** Show the scene's camera moves (default true). An editor turns it off to edit the flat layout. */
  camera?: boolean;
  /**
   * Show reference footage (video layers marked reference). Defaults to on in an editor and off elsewhere,
   * so a graphics-only export leaves it out; a full composite turns it on.
   */
  reference?: boolean;
  /**
   * Load the scene's pictures and footage only when it comes near the screen (about one screen away), not when the
   * page opens. The stage, its size and the transcript are there from the start, so nothing on the page moves.
   * autoMount() turns it on unless the host says data-upw-load="page"; whenReady() loads everything at once.
   */
  lazy?: boolean;
}

export type PlayerEvent = 'update' | 'play' | 'pause' | 'complete' | 'breakpoint' | 'rebuild' | 'buffering';

export interface LayerLayout {
  box: Box;
  style?: TextStyle;
  text?: string;
  hidden: boolean;
}

export interface ScenePlayer {
  /**
   * A 3D layer's state (its turn, scale, move and camera orbit, tilt and dolly) at each of the given scene times, read
   * from the timeline itself; the playhead goes back where it was. For drawing the camera's path. Empty for other layers.
   */
  model3dPath(id: string, times: number[]): State3D[];
  readonly scene: Scene;
  readonly root: HTMLElement;
  readonly duration: number;
  readonly time: number;
  readonly playing: boolean;
  /**
   * While play waits for the pictures, footage and sounds of the next few seconds (or for footage that stalled):
   * how much of them has loaded, 0 to 1. Null when not waiting. `playing` is false meanwhile; the 'buffering'
   * event fires when it starts, moves and ends, and playback starts by itself once everything is there.
   */
  readonly buffering: number | null;
  readonly breakpoint: string | null;
  play(): void;
  pause(): void;
  /** Jump to a moment, in seconds. Pauses playback. */
  seek(seconds: number): void;
  /** Click-to-advance: plays on to the next marker (or the end). */
  next(): void;
  /** Click-to-advance: goes back to the previous marker. */
  prev(): void;
  /** Click-to-advance: stopped at a marker, waiting for the next click. */
  readonly waiting: boolean;
  /** Shows or hides the camera's moves (editors edit the flat layout with it off). */
  setCamera(on: boolean): void;
  /**
   * Resolves once everything the scene shows has arrived: fonts, images (decoded), images used as
   * backgrounds, and every 3D model. A renderer waits for this before its first frame, so no frame is
   * blank or in a fallback font. Never rejects; `missing` lists what was still not there at the time limit.
   */
  whenReady(limitMs?: number): Promise<{ missing: string[] }>;
  /**
   * Resolves once every footage frame for the current time is on screen (a seek moves video asynchronously).
   * A frame-by-frame renderer awaits it after each seek.
   */
  settle(limitMs?: number): Promise<void>;
  /** True when the camera is on and currently moves the view away from the flat layout. */
  readonly cameraActive: boolean;
  /** Swap in a changed scene, keeping the playhead (and playback) where it was. Throws if invalid. */
  update(scene: unknown): void;
  /**
   * Shows 3D layers' path-traced stills (their `still` picture) instead of the live 3D, or the live 3D again. For the
   * still frame: the cover image a renderer takes. Resolves once the pictures are loaded. Reduced motion uses them too.
   */
  showStills(on: boolean): Promise<void>;
  /** A 3D layer's 3D state now (its turn, scale, position, camera orbit, tilt and distance, lid), or null. */
  modelState(layerId: string): State3D | null;
  setSafeArea(show: boolean): void;
  setBreakpoint(id: string | null): void;
  /** The canvas element: layer positions are percentages of its size. */
  canvas(): HTMLElement;
  /** A layer's positioned box element. */
  layerElement(id: string): HTMLElement | null;
  /**
   * The element a layer's position is a percentage of: the canvas (the scene's frame), or, for a layer
   * pinned to the stage (or inside a pinned group), the pin space that covers the whole stage.
   */
  space(id: string): HTMLElement;
  /** A layer's layout at the current breakpoint, overrides included. */
  layout(id: string): LayerLayout | null;
  /** Shows a layer with a temporary box (while dragging), without changing the scene. Null restores it. */
  previewLayer(id: string, box: Partial<Box> | null): void;
  on(event: PlayerEvent, fn: () => void): () => void;
  destroy(): void;
}

const prefersReducedMotion = (win: Window) => win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function pickBreakpoint(bps: Breakpoint[], width: number, ratio = 0): Breakpoint {
  // Sorted widest first by the validator (a layout by shape before the plain one of the same width).
  return bps.find((bp) => width >= bp.minWidth && (bp.minRatio === undefined || ratio >= bp.minRatio))
    ?? bps.find((bp) => width >= bp.minWidth && bp.minRatio === undefined)
    ?? bps[bps.length - 1];
}

/**
 * Keeps a footage element at the timeline's moment: the file's time is the layer's offset plus the time since
 * the layer started, times its speed. Playing, the video plays along (corrected when it drifts); paused or
 * scrubbing, it is set to the exact frame.
 */
function syncFootage(v: HTMLVideoElement, layer: { start?: number; offset?: number; rate?: number; clips?: Array<{ preset: string; start: number; duration: number }> }, localTime: number, playing: boolean) {
  const rate = layer.rate ?? 1;
  // Freeze frame clips hold the picture while they run; the file then plays on from the frame it stopped on.
  let frozen = 0, holding = false;
  for (const c of layer.clips ?? []) {
    if (c.preset !== 'freeze-frame' || localTime <= c.start) continue;
    frozen += Math.min(localTime - c.start, c.duration);
    if (localTime < c.start + c.duration) holding = true;
  }
  const want = (layer.offset ?? 0) + Math.max(0, localTime - (layer.start ?? 0) - frozen) * rate;
  playing = playing && !holding;
  const len = Number.isFinite(v.duration) ? v.duration : Infinity;
  const inRange = localTime >= (layer.start ?? 0) && want < len;
  if (playing && inRange) {
    if (v.playbackRate !== rate) v.playbackRate = rate;
    if (Math.abs(v.currentTime - want) > 0.2) v.currentTime = want;
    if (v.paused) v.play().catch(() => { /* not allowed yet: stays on the frame */ });
  } else {
    if (!v.paused) v.pause();
    const target = Math.min(want, Number.isFinite(len) ? Math.max(0, len - 0.04) : want);
    if (Math.abs(v.currentTime - target) > 0.004) v.currentTime = target;
  }
}

/** Numbers each mounted scene, so styles a scene adds stay inside it. */
let sceneCount = 0;

function validated(input: unknown): Scene {
  // Repeat layers play as the groups they expand into.
  let expanded = input;
  try { if (input && typeof input === 'object' && Array.isArray((input as Scene).layers)) expanded = expandRepeats(input as Scene); } catch { expanded = input; }
  const result = validateScene(expanded);
  if (!result.ok) throw new Error(`This scene can't be played:\n- ${result.errors.join('\n- ')}`);
  // Layers and clips pinned to a voice's words play on those words, whatever times the file says.
  try { return applyWordPins(result.scene).scene; } catch { return result.scene; }
}

/**
 * Mounts a scene into a host element and returns its player.
 * Throws if the scene is not valid; the message lists every problem.
 */
export function mount(host: HTMLElement, input: unknown, options: MountOptions = {}): ScenePlayer {
  let scene = validated(input);
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;
  // Pictures and footage wait until the scene comes near the screen (options.lazy; see releaseHeld).
  let holding = !!options.lazy && 'IntersectionObserver' in win;
  // Once near the screen, media load part by part: the parts that play in the next LOOKAHEAD seconds first, then
  // each part as the playhead comes within LOOKAHEAD of it (playing, seeking or scrolling), so a long scene doesn't
  // fetch every picture and video up front. A part is a top-level layer (an act, usually) and everything inside it.
  const LOOKAHEAD = 10;
  let stepping = false;
  let lastLook = -1;
  let lastStep = -1;
  function releaseAround(t: number) {
    if (!stepping) return;
    let left = 0;
    for (const r of layers) {
      const held = Array.from(r.outer.querySelectorAll<HTMLImageElement | HTMLVideoElement>('img[data-upw-src], video[data-upw-src]'));
      if (!held.length) continue;
      const from = r.layer.start ?? 0, to = r.layer.end ?? scene.duration;
      if (from <= t + LOOKAHEAD && to >= t - 0.5) {
        for (const m of held) {
          const src = m.dataset.upwSrc!;
          delete m.dataset.upwSrc;
          if (m instanceof HTMLVideoElement) m.preload = 'auto';
          m.src = src;
        }
      } else left += held.length;
    }
    if (!left) stepping = false;
  }
  function releaseHeld(all = false) {
    if (!holding && !(all && stepping)) return;
    holding = false;
    nearWatch?.disconnect();
    if (all) { stepping = false; releaseMedia(root); return; }
    stepping = true;
    releaseAround(tl ? tl.time() : 0);
  }

  injectStyles(doc);

  // A transcript the page already has (written by the server, for search engines) is kept as it is.
  const served = Array.from(host.children).find((c) => c.classList.contains(TRANSCRIPT_CLASS)) as HTMLElement | undefined;

  const root = doc.createElement('div');
  root.className = 'upw-scene';
  const sid = String(++sceneCount);
  root.dataset.upwSid = sid;
  if (options.safeArea) root.dataset.safe = '';
  // Editing: links on the stage stay inert, so a click selects the layer instead of leaving the page.
  if (options.editor && !options.present) root.dataset.editor = '';
  if (!(options.reference ?? !!options.editor)) root.dataset.noref = '';
  host.textContent = '';
  host.appendChild(root);
  if (served) host.appendChild(served);

  /**
   * The scene's words for search engines and screen readers: the served transcript, or one written here.
   * The animated stage is hidden from screen readers, which read the transcript instead.
   */
  function syncTranscript() {
    const decorative = !!scene.transcript?.decorative;
    if (!served) {
      host.querySelector(`:scope > .${TRANSCRIPT_CLASS}[data-upw-generated]`)?.remove();
      const html = transcriptHtml(scene);
      if (html) {
        const box = doc.createElement('div');
        box.innerHTML = html;
        const el = box.firstElementChild as HTMLElement;
        el.dataset.upwGenerated = '';
        host.appendChild(el);
      }
    }
    if (decorative) { root.removeAttribute('role'); root.removeAttribute('aria-label'); }
    else { root.setAttribute('role', 'group'); root.setAttribute('aria-label', scene.title || 'Animation'); }
  }

  // A transcript link with keyboard focus rings its layer on the stage (the link itself is invisible).
  const linkTarget = (e: Event) => (e.target as HTMLElement | null)?.closest?.('a[data-upw-link]') as HTMLElement | null;
  const onFocusIn = (e: FocusEvent) => {
    const a = linkTarget(e);
    const el = a && root.querySelector<HTMLElement>(`.upw-layer[data-layer="${CSS.escape(a.dataset.upwLink ?? '')}"]`);
    if (el) el.dataset.focus = '';
  };
  const onFocusOut = (e: FocusEvent) => { if (linkTarget(e)) root.querySelectorAll<HTMLElement>('.upw-layer[data-focus]').forEach((el) => delete el.dataset.focus); };
  host.addEventListener('focusin', onFocusIn);
  host.addEventListener('focusout', onFocusOut);
  // Hotspots: a link with a jump plays the scene from that moment instead of leaving the page. Works for the
  // click area on the stage and for its copy in the transcript (keyboard and screen readers).
  const onJump = (e: MouseEvent) => {
    const a = (e.target as HTMLElement | null)?.closest?.('a[data-upw-jump]') as HTMLElement | null;
    if (!a || !host.contains(a)) return;
    const j = a.dataset.upwJump ?? '';
    const marker = scene.markers?.find((m) => m.id === j);
    const t = marker ? marker.t : Number(j);
    if (!Number.isFinite(t)) return;
    e.preventDefault();
    player.seek(Math.max(0, Math.min(scene.duration, t)));
    player.play();
  };
  host.addEventListener('click', onJump);
  // A window of a new shape may want a layout by shape (an ultrawide one).
  const onWinResize = () => { if (scene.stage.breakpoints.some((b) => b.minRatio !== undefined)) setBreakpointFromWidth(root.getBoundingClientRect().width || win.innerWidth); };
  win.addEventListener('resize', onWinResize);

  // Events
  const listeners = new Map<PlayerEvent, Set<() => void>>();
  const emit = (e: PlayerEvent) => listeners.get(e)?.forEach((fn) => fn());

  let canvasEl!: HTMLElement;
  let pinsEl!: HTMLElement;
  /** Keeps the pin space over the whole stage (the canvas is centred in it, and may be smaller or larger). */
  function fitPins() {
    if (!pinsEl || !stageEl || !canvasEl) return;
    const sw = stageEl.clientWidth, sh = stageEl.clientHeight, cw = canvasEl.offsetWidth, ch = canvasEl.offsetHeight;
    Object.assign(pinsEl.style, { left: `${(cw - sw) / 2}px`, top: `${(ch - sh) / 2}px`, width: `${sw}px`, height: `${sh}px` });
  }
  // The pin space follows the stage and the canvas whatever changes their size (the window, a layout
  // switch, the height mode), so it is re-fitted whenever either is resized.
  const pinWatch = new ResizeObserver(() => relayoutPins());
  /** Re-fits the pin space, and re-measures pinned groups (their frames are % of the stage). */
  function relayoutPins() {
    fitPins();
    const pinned = layers.filter((r) => r.pinned);
    if (pinned.length) relayout(pinned);
    runLate();
  }
  /** Drawn after every update, once every preset has drawn: lines, flow lines, diagrams, Follow path. */
  let lateDraw: Array<() => void> = [];
  let lateFns: Array<() => void> = [];
  function runLate() {
    // Lines and flows first, then whatever is placed by them (Follow path).
    for (const fn of [...lateDraw, ...lateFns]) {
      try { fn(); } catch (e) { console.warn('[Unyson+ scene]', e); }
    }
  }
  let camEl: HTMLElement | null = null;
  let cameraOn = options.camera !== false;
  let hasCamera = false;
  const cam: CameraState = { ...CAMERA_REST };
  /** Draws the camera's current state (or the flat layout when it is off). */
  function applyCamera() {
    if (!camEl) return;
    const on = cameraOn && hasCamera && !isRest(cam);
    camEl.style.transform = on ? cameraTransform(cam) : '';
    // Parallax: layers with a depth move (and grow) more or less than the scene as the camera pans and zooms.
    for (const r of flatRefs(layers)) {
      const d = r.layer.depth;
      if (!d || r.pinned) continue;
      if (!on) { r.outer.style.translate = ''; r.outer.style.scale = ''; continue; }
      r.outer.style.translate = `${(-cam.x * d).toFixed(3)}cqw ${(-cam.y * d).toFixed(3)}cqh`;
      r.outer.style.scale = (1 + (cam.zoom - 1) * d).toFixed(4);
    }
    if (on && (cam.tiltX || cam.tiltY)) canvasEl.style.perspective = `${Math.round((canvasEl.clientWidth || 1000) * 1.6)}px`;
    else canvasEl.style.perspective = '';
  }
  let stageEl!: HTMLElement;
  let scrollLink: ScrollLink | null = null;
  let layers: LayerRefs[] = [];
  let forced: string | null = options.breakpoint ?? null;
  let current: Breakpoint | null = null;
  let tl: Timeline | null = null;
  let wantPlaying = false;
  /** Set once fonts are ready; nothing plays on its own before that. */
  let armed = false;
  let destroyed = false;

  const reduced = !options.editor && prefersReducedMotion(win);

  // ---- sound ----
  const hasAudio = () => options.audio !== false && scene.playback.trigger !== 'scroll' && hasSound(scene);
  // The scene's sounds are worked out when the sound is first turned on, not when the scene is built: placing a
  // hit on its loudest moment means making that sound, and a visitor who never taps the button never needs it.
  let clipsDue = false;
  const readyClips = () => { if (sound && clipsDue) { clipsDue = false; sound.setClips(soundTrack(scene), scene.duration); } };
  let sound: SceneAudio | null = null;
  let soundBtn: HTMLButtonElement | null = null;
  /** Keeps the sound in step with the timeline: playing from its time, or stopped. */
  function syncAudio() {
    if (!sound) return;
    if (tl && !tl.paused() && !reduced) sound.play(tl.time());
    else sound.stop();
  }
  // Loading before playing. Play used to start the clock at once, so footage that had not arrived stayed blank (or
  // stuck on its first frame) while the rest of the scene and the voice ran on without it. Now play first looks at
  // what the next few seconds show and say; if any of it is still loading, the clock waits (a ring shows how much
  // has arrived) and then starts by itself. Footage that stalls while playing holds the clock the same way.
  const AHEAD = 4;
  /** Files that did not arrive within the wait: not waited for again. */
  const gaveUp = new Set<unknown>();
  let buffer: { progress: number; stop: (go: boolean) => void } | null = null;
  let bufferEl: HTMLElement | null = null;

  /** The pictures, footage and sounds the scene shows or plays between t and t + AHEAD. */
  function mediaAround(t: number, ahead = AHEAD) {
    const els: Array<HTMLVideoElement | HTMLImageElement> = [];
    // A layer inside a group keeps its times in the group's own time (0 = the group's start), so the walk adds the
    // group's start and keeps within its end; read as scene times they made every later act look due now.
    const walk = (refs: LayerRefs[], base: number, limit: number) => {
      for (const r of refs) {
        const from = base + (r.layer.start ?? 0);
        const to = Math.min(limit, r.layer.end !== undefined ? base + r.layer.end : limit);
        if (from > t + ahead || to < t) continue;
        if (r.children) { walk(r.children, from, to); continue; }
        if (r.media) els.push(r.media);
        else if (r.layer.type === 'image') r.outer.querySelectorAll('img').forEach((img) => els.push(img));
      }
    };
    walk(layers, 0, scene.duration);
    // Sound counts only once it is on: a visitor who has not turned it on neither waits for it nor downloads it.
    // Only sounds that START in the next seconds are waited for (the voice line the sound button jumps back to, the
    // music at the top); one already running, such as a long music bed when sound is turned on mid-scene, joins as
    // soon as it has arrived instead of holding the picture until the whole file is in.
    const sounds = sound?.on
      ? (scene.audio ?? []).filter((c) => c.start <= t + ahead && c.start >= t - 0.25).map((c) => c.src)
      : [];
    return { els, sounds: [...new Set(sounds)] };
  }

  /** How far a picture or video has loaded, 0 to 1 (1 = enough to play on from where it is now). */
  function mediaProgress(m: HTMLVideoElement | HTMLImageElement): number {
    if (m.dataset.upwSrc || pendingSrc(m)) return 0;
    if (m instanceof HTMLImageElement) return m.complete ? 1 : 0;
    if (m.error || (!m.currentSrc && !m.getAttribute('src'))) return 1;
    if (m.readyState >= 3) return 1;
    // The seconds already loaded from the current point, against the seconds the next part needs.
    const need = Number.isFinite(m.duration) ? Math.min(AHEAD, Math.max(0.1, m.duration - m.currentTime)) : AHEAD;
    for (let i = 0; i < m.buffered.length; i++) {
      if (m.buffered.start(i) <= m.currentTime + 0.05 && m.buffered.end(i) > m.currentTime) {
        return Math.min(0.95, (m.buffered.end(i) - m.currentTime) / need);
      }
    }
    return m.readyState >= 1 ? 0.05 : 0;
  }

  /**
   * A file the page is still fetching before it can show it: in the Studio a project's pictures and footage start with a
   * placeholder address (local:ws:…) while their files come from the AI Dev Kit, then switch to the real file. A picture
   * with an address the browser cannot load counts as "complete" and footage as "failed", so the loaders took them as
   * ready and the scene played over blank pictures.
   */
  function pendingSrc(m: HTMLVideoElement | HTMLImageElement) {
    return /^local:/i.test(m.getAttribute('src') || '');
  }

  /** The loading ring: a progress circle with the percentage, over a dimmed stage. */
  function makeRing() {
    const el = doc.createElement('div');
    el.className = 'upw-buffer';
    el.setAttribute('role', 'progressbar');
    el.setAttribute('aria-label', 'Loading the scene');
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', '100');
    el.innerHTML = '<i></i><span><b>0%</b><small>Loading</small></span>';
    return el;
  }
  function paintRing(el: HTMLElement, p: number) {
    const pct = Math.round(p * 100);
    el.style.setProperty('--p', String(p));
    const label = el.querySelector('b');
    if (label) label.textContent = `${pct}%`;
    el.setAttribute('aria-valuenow', String(pct));
  }

  /*
   * Opening a project in the Studio: its pictures and footage take a moment to arrive, while the words show at once, so
   * the stage looked finished and a Play pressed then played over blank pictures. In the editor the ring shows from the
   * start until every picture and video of the scene is in (30 s at most); it steps aside while Play's own loader is up
   * or the scene plays. (A live web page loads part by part instead, and shows the ring only when Play waits.)
   */
  let openEl: HTMLElement | null = null;
  let openTimer = 0;
  let openSince = 0;
  let openBest = 0; // the ring only counts up (a refresh briefly re-checks files already in)
  function watchOpening() {
    if (!options.editor || !options.openingRing) return;
    // Each file that arrives refreshes the stage and starts this again: a watch still running keeps its ring and its
    // start time, so the ring stays up instead of blinking off at every file.
    if (!openTimer) { openSince = Date.now(); openBest = 0; }
    win.clearInterval(openTimer);
    const started = openSince;
    const ready = (m: HTMLImageElement | HTMLVideoElement) => !pendingSrc(m) && (m instanceof HTMLImageElement ? m.complete
      : !!m.error || m.readyState >= 2 || (!m.currentSrc && !m.getAttribute('src')));
    const tick = () => {
      if (destroyed) { win.clearInterval(openTimer); openTimer = 0; return; }
      const media = Array.from(root.querySelectorAll<HTMLImageElement | HTMLVideoElement>('img, video'));
      const done = media.filter(ready).length;
      if (!media.length || done === media.length || Date.now() - started > 30000) {
        win.clearInterval(openTimer);
        openTimer = 0;
        openEl?.remove();
        openEl = null;
        return;
      }
      const busy = !!buffer || (!!tl && !tl.paused());
      if (busy) { openEl?.remove(); return; }
      if (Date.now() - started < 250) return; // a quick load never flashes the ring
      if (!openEl) openEl = makeRing();
      if (!openEl.isConnected) root.appendChild(openEl);
      openBest = Math.max(openBest, done / media.length);
      paintRing(openEl, openBest);
    };
    tick();
    openTimer = win.setInterval(tick, 200);
  }

  function paintBuffer() {
    if (!buffer || !bufferEl) return;
    const pct = Math.round(buffer.progress * 100);
    bufferEl.style.setProperty('--p', String(buffer.progress));
    const label = bufferEl.querySelector('b');
    if (label) label.textContent = `${pct}%`;
    bufferEl.setAttribute('aria-valuenow', String(pct));
  }

  /**
   * Holds the clock until what the next seconds need has loaded, then plays. Returns false when everything is
   * already there (the caller plays now), true when it is waiting.
   */
  function waitForMedia(): boolean {
    if (!tl) return false;
    const { els, sounds } = mediaAround(tl.time());
    // Files held back until the scene comes near the screen are needed now.
    for (const m of els) {
      const src = m.dataset.upwSrc;
      if (!src) continue;
      delete m.dataset.upwSrc;
      if (m instanceof HTMLVideoElement) m.preload = 'auto';
      m.src = src;
    }
    const measure = () => {
      const parts = els.filter((m) => !gaveUp.has(m)).map(mediaProgress).concat(sounds.filter((s) => !gaveUp.has(s)).map((s) => (sound?.loaded(s) ? 1 : 0)));
      return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 1;
    };
    if (measure() >= 1) return false;

    const events = ['loadeddata', 'canplay', 'canplaythrough', 'progress', 'error', 'load', 'seeked'];
    const check = () => {
      if (!buffer) return;
      const p = measure();
      if (p >= 1) { buffer.stop(true); return; }
      buffer.progress = Math.max(buffer.progress, p);
      paintBuffer();
      emit('buffering');
    };
    els.forEach((m) => events.forEach((e) => m.addEventListener(e, check)));
    const poll = win.setInterval(check, 250); // sounds, and browsers that skip an event
    // A quick load never shows the ring (no flash): it appears after a moment.
    const show = win.setTimeout(() => {
      if (!buffer) return;
      if (!bufferEl) bufferEl = makeRing();
      openEl?.remove();
      root.appendChild(bufferEl);
      root.dataset.buffering = '';
      paintBuffer();
    }, 300);
    // Never wait for ever: a file that will not load must not stop the scene.
    const giveUp = win.setTimeout(() => {
      // What has not arrived by now is skipped from then on (a broken address must not hold the scene every time).
      els.forEach((m) => { if (mediaProgress(m) < 1) gaveUp.add(m); });
      sounds.forEach((s) => { if (!sound?.loaded(s)) gaveUp.add(s); });
      buffer?.stop(true);
    }, 20000);
    buffer = {
      progress: measure(),
      stop: (go) => {
        els.forEach((m) => events.forEach((e) => m.removeEventListener(e, check)));
        win.clearInterval(poll);
        win.clearTimeout(show);
        win.clearTimeout(giveUp);
        buffer = null;
        delete root.dataset.buffering;
        bufferEl?.remove();
        emit('buffering');
        if (go && wantPlaying && tl && !destroyed) {
          tl.play();
          syncAudio();
          emit('play');
          emit('update');
        }
      },
    };
    emit('buffering');
    return true;
  }
  function stopWaiting() { buffer?.stop(false); }

  /** Footage that runs out of loaded video while playing holds the whole scene until it can go on. */
  function watchStall(v: HTMLVideoElement, layer: { start?: number; end?: number }, localNow: () => number) {
    const el = v as HTMLVideoElement & { upwStall?: boolean };
    if (el.upwStall) return;
    el.upwStall = true;
    let timer = 0;
    v.addEventListener('waiting', () => {
      win.clearTimeout(timer);
      // A short hiccup (a correction seek) is not worth stopping for.
      timer = win.setTimeout(() => {
        if (!tl || tl.paused() || buffer || destroyed || v.readyState >= 3 || !v.isConnected) return;
        // The layer's times are in its group's own time (the scene's, at the top level).
        const now = localNow();
        if (now < (layer.start ?? 0) || now > (layer.end ?? Infinity)) return;
        tl.pause();
        sound?.stop();
        if (!waitForMedia()) { tl.play(); syncAudio(); }
      }, 350);
    });
  }
  function setupSound() {
    if (!hasAudio()) {
      sound?.dispose();
      sound = null;
      soundBtn?.remove();
      soundBtn = null;
      return;
    }
    if (!sound) sound = new SceneAudio(win);
    clipsDue = true;
    if (sound.on) readyClips();
    if (!soundBtn) {
      soundBtn = doc.createElement('button');
      soundBtn.type = 'button';
      soundBtn.className = 'upw-sound';
      soundBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!sound) return;
        if (sound.on) sound.disable();
        else {
          // The sound is turned on at once (browsers allow it only straight from the tap); where to play from is
          // worked out meanwhile (a voice clip's length may come from its decoded file).
          const at = tl ? tl.time() : 0;
          readyClips();
          Promise.all([sound.enable(), soundJump(at)]).then(([, to]) => (to === null ? syncAudio() : jumpTo(to)), syncAudio);
        }
        paintSound();
      });
    }
    // Shown while the mouse moves over the scene (playback.soundButton "hover"), then faded out.
    if (scene.playback.soundButton === 'hover' && !options.editor) {
      root.dataset.soundUi = 'hover';
      if (!hoverWired) {
        hoverWired = true;
        const wake = () => { root.dataset.pointer = ''; win.clearTimeout(hoverTimer); hoverTimer = win.setTimeout(() => { delete root.dataset.pointer; }, 2600); };
        root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') wake(); });
        root.addEventListener('pointerleave', () => { win.clearTimeout(hoverTimer); hoverTimer = win.setTimeout(() => { delete root.dataset.pointer; }, 600); });
        wake(); // shown for the first seconds, so visitors know there is sound
      }
    } else delete root.dataset.soundUi;
    root.appendChild(soundBtn);
    paintSound();
  }
  let hoverWired = false;
  let hoverTimer = 0;
  /** Where to play from when the sound is turned on (playback.onSound), or null to keep playing. */
  async function soundJump(t: number): Promise<number | null> {
    if (!tl || options.editor || !sound) return null;
    const mode = scene.playback.onSound ?? 'continue';
    if (mode === 'continue') return null;
    const within = scene.playback.onSoundWithin ?? 15;
    if (mode === 'start' || (mode === 'auto' && t < within)) return t > 0.5 ? 0 : null;
    // The voice line being spoken (or just ended): a short voice clip is one line, so from its start; in a long
    // voice-over, from the start of the sentence being said (after the last word ending in . ! or ?).
    for (const c of scene.audio ?? []) {
      if (c.role !== 'voice') continue;
      const off = c.offset ?? 0;
      const words = (c.words ?? []).filter((w) => w.t >= off && (c.duration === undefined || w.t - off <= c.duration));
      const file = c.duration === undefined && !words.length ? await sound.durationOf(c.src).catch(() => null) : null;
      // A file that can't be read (another site's, without permission): the line runs to the next voice clip.
      const next = Math.min(scene.duration, ...(scene.audio ?? []).filter((o) => o.role === 'voice' && o.start > c.start).map((o) => o.start));
      const end = c.duration !== undefined ? c.start + c.duration : words.length ? c.start + words[words.length - 1].t + words[words.length - 1].d - off
        : file ? c.start + Math.max(0, file - off) : Math.min(next - 0.5, c.start + 20);
      if (t < c.start || t > end + 0.5) continue;
      let from = c.start + (words.length ? words[0].t - off : 0);
      if (end - c.start > 20 && words.length) {
        for (let i = 1; i < words.length; i++) {
          const at = c.start + words[i].t - off;
          if (at > t) break;
          if (/[.!?]["'”)]*$/.test(words[i - 1].w)) from = at;
        }
      }
      return t - from > 0.3 ? Math.max(0, from - 0.3) : null;
    }
    return null;
  }
  /** A quick fade out, the jump, and a fade back in. */
  function jumpTo(to: number) {
    const fade = (a: number, b: number, ms: number) => root.animate?.([{ opacity: a }, { opacity: b }], { duration: ms, easing: 'ease-out', fill: 'forwards' })?.finished ?? Promise.resolve();
    fade(1, 0, 160).then(() => {
      player.seek(to);
      player.play();
      return fade(0, 1, 260);
    }).then(() => root.getAnimations?.().forEach((a) => a.cancel()), () => { root.style.opacity = ''; });
  }
  function paintSound() {
    if (!soundBtn || !sound) return;
    const on = sound.on;
    soundBtn.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
    soundBtn.title = on ? 'Sound on' : 'Tap for sound';
    soundBtn.dataset.on = on ? '1' : '0';
    soundBtn.innerHTML = on
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Tap for sound</span>';
  }

  // ---- click-to-advance ----
  const clickMode = () => scene.playback.advance === 'click' && scene.playback.trigger !== 'scroll';
  const markerTimes = () => [...new Set((scene.markers ?? []).map((m) => m.t))].sort((a, b) => a - b);
  let waiting = false;
  function setWaiting(on: boolean) {
    waiting = on;
    if (on) {
      root.dataset.waiting = '';
      wantPlaying = false;
      sound?.stop();
      emit('pause');
    } else delete root.dataset.waiting;
  }
  /** Where the next slide ends: the next marker after now, or the end. */
  const nextStop = (now: number) => markerTimes().find((m) => m > now + 1e-3) ?? scene.duration;

  /** Draws every 3D layer in its current state. */
  function render3d() {
    for (const r of flatRefs(layers)) if (r.model?.runtime) r.model.runtime.render(r.model.state);
  }

  function dispose3d() {
    for (const r of flatRefs(layers)) {
      r.model?.runtime?.dispose();
      if (r.model) r.model.runtime = undefined;
    }
  }

  /** Starts every Lottie layer (loading scene-lottie.js the first time); each then shows its frame on every update. */
  function startLottie() {
    const refs = flatRefs(layers).filter((r) => r.lottie);
    if (!refs.length) return;
    loadLottie(win).then((m) => Promise.all(refs.map(async (r) => {
      if (destroyed || !r.lottie || r.lottie.anim || !r.outer.isConnected) return;
      const layer = r.layer as LottieLayer;
      try {
        const data = await lottieData(layer.src);
        r.lottie.fps = Number((data as { fr?: number }).fr) || 30;
        r.lottie.anim = m.create(r.inner, data, { colours: layer.colours, texts: layer.texts });
        await r.lottie.anim.ready;
        emit('update');
      } catch (e) { if (r.lottie) r.lottie.failed = true; console.warn('[Unyson+ scene] Lottie animation unavailable:', e); }
    }))).catch((e) => console.warn('[Unyson+ scene] Lottie is unavailable:', e));
  }
  function disposeLottie() {
    for (const r of flatRefs(layers)) { r.lottie?.anim?.dispose(); if (r.lottie) r.lottie.anim = undefined; }
  }

  /** Pictures standing in for 3D layers (their path-traced stills), while stills are on. */
  const stillImgs: HTMLImageElement[] = [];
  let stillsOn = false;
  function clearStills() { stillImgs.splice(0).forEach((img) => img.remove()); }

  /** Starts the 3D runtime for this scene's 3D layers (loading scene-3d.js the first time). */
  function start3d() {
    clearStills();
    // A layer with a path-traced still shows it instead of the live 3D for the still frame (stills on, or no motion).
    const useStill = (r: { layer: unknown }) => (stillsOn || reduced) && !!(r.layer as ModelLayer).still;
    for (const r of flatRefs(layers).filter((x) => x.model && useStill(x))) {
      const img = doc.createElement('img');
      img.src = (r.layer as ModelLayer).still!;
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      img.className = 'upw-3d-still';
      Object.assign(img.style, { position: 'absolute', left: `${-BLEED_3D * 100}%`, top: `${-BLEED_3D * 100}%`, width: `${(1 + 2 * BLEED_3D) * 100}%`, height: `${(1 + 2 * BLEED_3D) * 100}%`, pointerEvents: 'none', display: 'block' });
      r.inner.appendChild(img);
      stillImgs.push(img);
    }
    const models = flatRefs(layers).filter((r) => r.model && !useStill(r));
    if (!models.length) return;
    load3d(win).then((m) => {
      for (const r of models) {
        if (destroyed || !r.model || r.model.runtime || !r.outer.isConnected) continue;
        r.model.runtime = m.create(r.inner, r.layer as ModelLayer);
        r.model.runtime.render(r.model.state);
        r.model.runtime.ready.then(() => emit('update'));
      }
    }).catch((e) => console.warn('[Unyson+ scene] 3D is unavailable:', e));
  }

  /** Builds the stage and layer elements for the current scene. */
  function setupDom() {
    dispose3d();
    disposeLottie();
    root.textContent = '';
    root.dataset.mode = scene.stage.heightMode;
    root.dataset.fit = scene.stage.fit ?? 'cover';
    root.style.setProperty('--upw-offset', `${scene.stage.heightOffset ?? 0}px`);
    syncTranscript();
    injectFonts(doc, scene.stage.fonts);

    const { stage, canvas, cam: camNode, pins } = createStage(doc, scene);
    pinsEl = pins;
    pinWatch.disconnect();
    pinWatch.observe(stage);
    pinWatch.observe(canvas);
    camEl = camNode;
    // The words are in the transcript; the animated copies would only be read twice (or mid-scramble).
    stage.setAttribute('aria-hidden', 'true');
    canvasEl = canvas;
    stageEl = stage;
    if (soundBtn) soundBtn = null; // the old button went with the old stage
    root.appendChild(stage);
    layers = scene.layers.map((layer, i) => {
      const refs = createLayer(doc, layer, i + 1, false, holding || stepping);
      // Pinned layers go in the pin space: placed against the stage, not moved by the camera.
      (refs.pinned ? pins : camNode).appendChild(refs.outer);
      return refs;
    });
    start3d();
    startLottie();
    setupSound();
    // A hover's custom CSS, only where the page allows custom code (its author is trusted), scoped to its layer.
    if (options.allowCode) {
      const rules: string[] = [];
      for (const r of flatRefs(layers)) {
        const css = r.layer.hover?.css;
        if (css && !/[<]|@import|url\(\s*['"]?javascript:/i.test(css)) rules.push(`[data-upw-sid="${sid}"] .upw-layer[data-layer="${CSS.escape(r.layer.id)}"]:hover{${css}}`);
      }
      if (rules.length) {
        const st = doc.createElement('style');
        st.textContent = `@media (hover:hover){${rules.join('')}}`;
        root.appendChild(st);
      }
    }
  }

  /** A clip's ease as a function (for layers that draw themselves from their clips). */
  const easeFnOf = (clip: Clip): ((t: number) => number) => {
    const meta = presetMeta[clip.preset];
    const e = resolveEase(clip.ease ?? (meta ? defaultEaseFor(meta, clip.params) : 'none'));
    if (typeof e === 'function') return e;
    const f = gsap.parseEase(e) as ((t: number) => number) | undefined;
    return typeof f === 'function' ? f : (t: number) => t;
  };

  /** Loop the last part: where the repeats start, or null to loop everything (or not at all). */
  const loopFrom = (): number | null => {
    const lf = scene.playback.loopFrom;
    if (!scene.playback.loop || clickMode() || scene.playback.trigger === 'scroll' || lf === undefined) return null;
    return lf > 1e-3 && lf < scene.duration - 0.05 ? lf : null;
  };
  let loopCall: gsap.core.Tween | null = null;
  const cancelLoop = () => { loopCall?.kill(); loopCall = null; };

  /*
   * A page's scene builds its parts (the top-level groups: the acts) as the playhead reaches them, not all at once.
   * Building one means making its words, measuring it and preparing its clips; a four-minute scene of 19 acts did all
   * of that the moment the page opened, which froze a phone for seconds before anything showed. Until its moment a
   * part is in the page but skipped by the browser (content-visibility). Only with options.lazy: an editor and a
   * renderer build everything.
   */
  interface LazyPart { refs: LayerRefs; from: number; to: number; inner: Timeline; needs: LazyPart[] }
  let lazyParts: LazyPart[] = [];
  const PART_AHEAD = 2.5;
  const partsByStep = !!options.lazy && !options.editor;
  const isLazyPart = (r: LayerRefs) => partsByStep && !r.built && !!r.children && layers.includes(r);
  const quoted = (v: unknown) => new Set(JSON.stringify(v ?? null).match(/"[^"\\]+"/g) ?? []);

  /** Parts that name a layer of another part (a cursor's target, a shape to become) need that one built too. */
  function linkParts() {
    if (!lazyParts.length) return;
    const owner = new Map<string, LazyPart>();
    for (const p of lazyParts) for (const r of flatRefs([p.refs])) owner.set(`"${r.layer.id}"`, p);
    const needs = (v: unknown, self?: LazyPart) => {
      const out = new Set<LazyPart>();
      quoted(v).forEach((q) => { const p = owner.get(q); if (p && p !== self) out.add(p); });
      return [...out];
    };
    for (const p of lazyParts) p.needs = needs(p.refs.layer, p);
    for (const p of needs(scene.camera)) buildPart(p);
    // What is built from the start (other layers, the camera, the parts' own clips) has to find its layers ready.
    for (const r of layers) {
      const part = lazyParts.find((p) => p.refs === r);
      for (const p of needs(part ? part.refs.layer.clips : r.layer, part)) buildPart(p);
    }
  }

  function buildPart(p: LazyPart) {
    if (p.refs.built) return;
    p.refs.built = true;
    lazyParts = lazyParts.filter((x) => x !== p);
    for (const n of p.needs) buildPart(n);
    const kids = p.refs.children ?? [];
    p.refs.outer.style.contentVisibility = '';
    for (const r of flatRefs(kids)) {
      if (r.layer.type !== 'text') continue;
      const { text, style } = resolveLayer(r.layer, current?.id ?? null);
      buildText(doc, r, text ?? '', style?.accent);
    }
    layoutTree([p.refs], current?.id ?? null);
    addLayers(p.inner, kids, groupDuration(p.refs.layer as Extract<Scene["layers"][number], { type: "group" }>), p);
    // The playhead is already inside it (a jump, or the first part): draw this moment (with its events: some presets draw from them).
    const now = tl ? tl.time() : 0;
    if (now > p.from) p.inner.render(Math.min(now, p.to) - p.from, false, true);
  }

  /** Builds the parts on screen at t, and at most one that is about to be. */
  function buildPartsAt(t: number) {
    if (lazyParts.length) {
      for (const p of lazyParts.slice()) if (p.from <= t + 1e-3 && p.to >= t - 1e-3) buildPart(p);
      const next = lazyParts.find((p) => p.from > t && p.from <= t + PART_AHEAD);
      if (next) buildPart(next);
    }
    if (!partsByStep) return;
    for (const r of layers) {
      if (!r.children) continue;
      const on = (r.layer.start ?? 0) <= t + 0.3 && (r.layer.end ?? Infinity) >= t - 0.1;
      const cv = on ? '' : 'hidden';
      if (r.outer.style.contentVisibility !== cv) r.outer.style.contentVisibility = cv;
    }
  }
  /** Lays the built layers out again. A part the browser is skipping cannot be measured, so those are shown meanwhile. */
  function relayout(list: LayerRefs[] = layers) {
    const skipped = layers.filter((r) => r.built && r.outer.style.contentVisibility);
    for (const r of skipped) r.outer.style.contentVisibility = '';
    layoutTree(list, current?.id ?? null, isLazyPart);
    for (const r of skipped) r.outer.style.contentVisibility = 'hidden';
  }
  function buildAllParts() {
    for (const p of lazyParts.slice()) buildPart(p);
  }

  function buildTimeline(): Timeline {
    const t = gsap.timeline({
      paused: true,
      onUpdate: () => {
        if (partsByStep) buildPartsAt(t.time());
        render3d();
        applyCamera();
        runLate();
        // Media of the parts coming up (checked every quarter second of the timeline, or on a jump).
        if (stepping) { const now = t.time(); if (Math.abs(now - lastStep) >= 0.25) { lastStep = now; releaseAround(now); } }
        // While playing, what shows in the next second must be there: a picture or footage still loading (a slow
        // connection, a file further into the scene) holds the scene with the ring instead of showing up blank.
        if (!buffer && wantPlaying && !t.paused()) {
          const now = t.time();
          if (Math.abs(now - lastLook) >= 0.5) {
            lastLook = now;
            const { els, sounds } = mediaAround(now, 1);
            const late = els.some((m) => !gaveUp.has(m) && mediaProgress(m) < 1) || sounds.some((x) => !gaveUp.has(x) && !sound?.loaded(x));
            if (late) {
              t.pause();
              sound?.stop();
              if (!waitForMedia()) { t.play(); syncAudio(); }
            }
          }
        }
        emit('update');
      },
      onRepeat: () => syncAudio(),
      onComplete: () => {
        const lf = loopFrom();
        if (lf !== null && t === tl && wantPlaying) {
          // Back to the start of the last part, after the pause between loops.
          const again = () => { loopCall = null; if (destroyed || t !== tl || !wantPlaying) return; t.play(lf); syncAudio(); emit('update'); };
          const delay = scene.playback.repeatDelay ?? 0;
          if (delay > 0) { sound?.stop(); loopCall = gsap.delayedCall(delay, again); } else again();
          return;
        }
        sound?.stop();
        if (clickMode()) { tl?.pause(); setWaiting(true); }
        wantPlaying = false;
        emit('complete');
        emit('pause');
      },
    });
    // Make the timeline exactly as long as the scene, even if the last clip ends early.
    t.set({}, {}, scene.duration);
    lateFns = [];
    lateDraw = [];
    lazyParts = [];

    addLayers(t, layers, scene.duration);
    hasCamera = buildCamera(t, scene, cam);
    applyCamera();
    // A scroll-linked scene follows the page, so it never loops on its own.
    if (clickMode()) {
      // A presentation: stop at every marker and wait. It never repeats on its own; the click after the
      // last slide starts it over when the scene loops.
      for (const m of markerTimes()) if (m > 1e-3 && m < scene.duration - 1e-3) t.addPause(m, () => setWaiting(true));
    } else if (scene.playback.loop && scene.playback.trigger !== 'scroll' && loopFrom() === null) t.repeat(-1).repeatDelay(scene.playback.repeatDelay ?? 0);
    return t;
  }

  /**
   * Adds a list of layers to a timeline whose length is `length`. A group gets its own nested
   * timeline at its start time, so its contents run on the group's clock.
   */
  function addLayers(t: Timeline, list: LayerRefs[], length: number, part?: { from: number; to: number }) {
    for (const refs of list) {
      const { layer, outer } = refs;
      const start = layer.start ?? 0;
      const end = layer.end ?? length;
      // What draws itself (code, diagrams, captions, a mascot) draws only while it is on screen: redrawing the
      // hidden ones of every other act was most of what a long scene cost a phone. An editor draws them all.
      const inPart = () => !part || !tl || options.editor || (tl.time() >= part.from - 0.2 && tl.time() <= part.to + 0.2);
      const shown = () => inPart() && (options.editor || (t.time() >= start - 0.2 && t.time() <= end + 0.2));
      const onShow = (fn: () => void, when = shown) => () => { if (when()) fn(); };
      // Layer in/out points. The starting state is set outside the timeline: a zero-length step at
      // time 0 would be undone when scrubbing back to the very start.
      outer.style.visibility = start > 0 ? 'hidden' : 'inherit';
      if (start > 0) t.set(outer, { visibility: 'inherit' }, start);
      if (end < length) t.set(outer, { visibility: 'hidden' }, end);

      const clips = [...layer.clips].sort((a, b) => a.start - b.start);
      clips.forEach((clip, idx) => {
        const preset = presets[clip.preset];
        if (!preset.appliesTo.includes(layer.type)) return;
        preset.build({
          tl: t,
          layer,
          clip,
          el: refs.inner,
          words: refs.words,
          chars: refs.chars,
          at: clip.start,
          duration: clip.duration,
          ease: resolveEase(clip.ease ?? defaultEaseFor(preset, clip.params)),
          params: { ...preset.defaults, ...(clip.params ?? {}) },
          first: idx === 0,
          rand: presetRand(seedFrom(`${layer.id}/${clip.id}`)),
          gsap,
          allowCode: !!options.allowCode,
          model: refs.model?.state,
          late: (fn) => { lateFns.push(fn); },
          now: () => t.time(),
          sceneAudio: scene.audio ?? [],
          sceneNow: () => (tl ? tl.time() : t.time()),
        });
      });
      // Lines, flow lines and diagrams draw from where things are, after every preset has drawn.
      const inner = refs.inner;
      if (layer.type === 'path') lateDraw.push(onShow(() => drawPath(inner, layer), inPart));
      else if (layer.type === 'flow') lateDraw.push(onShow(() => drawFlow(inner, layer, t.time()), inPart));
      else if (layer.type === 'diagram') lateDraw.push(onShow(() => drawDiagram(inner, layer, t.time() - (layer.start ?? 0))));
      else if (layer.type === 'code') lateDraw.push(onShow(() => drawCode(inner, layer, t.time(), easeFnOf)));
      else if (layer.type === 'video' && refs.media instanceof HTMLVideoElement) {
        const v = refs.media;
        lateFns.push(() => syncFootage(v, layer, t.time(), !!tl && !tl.paused()));
        watchStall(v, layer, () => t.time());
      }
      // The cursor goes last: it measures the layers it points at after they have drawn this frame.
      else if (layer.type === 'cursor') lateFns.push(() => drawCursor(inner, layer, t.time(), easeFnOf));
      // Animated 3D models: the animation at this moment of the layer's own clock, every update.
      else if (layer.type === 'model' && refs.model) {
        const mr = refs.model, from = layer.start ?? 0;
        lateFns.push(() => { mr.runtime?.time?.(t.time() - from, !!tl && !tl.paused()); });
      }
      // Lottie: the exact frame for this moment, every update (it never plays by itself).
      else if (layer.type === 'lottie' && refs.lottie) {
        const lr = refs.lottie;
        lateFns.push(() => { if (lr.anim) lr.anim.show(lottieFrame(layer, t.time(), lr.anim.frames(), lr.fps)); });
      }
      // Captions follow the voice-over, which runs on the scene's own clock.
      else if (layer.type === 'captions') lateDraw.push(onShow(() => drawCaptions(inner, layer, scene.audio, tl ? tl.time() : 0)));
      // A mascot talks on the voice-over and picks its pose from its Pose clips: drawn from the scene's own clock.
      else if (layer.type === 'mascot') lateDraw.push(onShow(() => drawMascot(inner, layer, scene.audio, tl ? tl.time() : 0)));

      if (layer.type === 'group' && refs.children) {
        const dur = groupDuration(layer);
        const inner = gsap.timeline();
        inner.set({}, {}, dur);
        t.add(inner, start);
        const top = list === layers;
        const span = part ?? (top ? { from: start, to: end } : undefined);
        if (top && isLazyPart(refs)) lazyParts.push({ refs, from: start, to: end, inner, needs: [] });
        else addLayers(inner, refs.children, dur, span);
      }
    }
  }

  /** (Re)builds text and the timeline, then puts the playhead back where it was. */
  function rebuild(time: number, play: boolean) {
    cancelLoop();
    if (tl) {
      tl.kill();
      tl = null;
      // Clear what the old timeline wrote so the new one starts from clean elements.
      for (const r of flatRefs(layers)) {
        const holders = r.words.map((w) => w.parentElement).filter(Boolean);
        gsap.set([r.inner, ...r.words, ...r.chars, ...holders], { clearProps: 'all' });
      }
    }
    for (const r of layers) r.built = false;
    for (const r of builtRefs()) {
      if (r.layer.type === 'text') {
        const { text, style } = resolveLayer(r.layer, current?.id ?? null);
        buildText(doc, r, text ?? '', style?.accent);
      }
    }
    fitPins();
    if (partsByStep) for (const r of layers) if (r.children) r.outer.style.contentVisibility = 'hidden';
    layoutTree(layers, current?.id ?? null, isLazyPart);
    tl = buildTimeline();
    linkParts();
    buildPartsAt(Math.min(time, scene.duration));
    tl.time(Math.min(time, scene.duration), false);
    runLate();
    if (play) tl.play();
    syncAudio();
    emit('rebuild');
  }

  /** The layers that are built so far: everything, or (on a page) without the parts whose moment has not come. */
  function builtRefs() {
    return flatRefs(layers.filter((r) => !isLazyPart(r))).concat(layers.filter(isLazyPart));
  }

  function chooseBreakpoint(width: number) {
    const bps = scene.stage.breakpoints;
    // The stage's shape, where it has a free one (filling the window, or capped to it).
    const mode = scene.stage.heightMode;
    const tall = (win.innerHeight || 0) - (scene.stage.heightOffset ?? 0);
    const ratio = mode !== 'ratio' && tall > 0 ? width / tall : 0;
    return forced ? bps.find((b) => b.id === forced) ?? pickBreakpoint(bps, width, ratio) : pickBreakpoint(bps, width, ratio);
  }

  function applyBreakpoint(next: Breakpoint) {
    current = next;
    root.dataset.bp = next.id;
    root.style.setProperty('--upw-ar', `${next.aspect[0]} / ${next.aspect[1]}`);
    root.style.setProperty('--upw-arn', String(next.aspect[0] / next.aspect[1]));
  }

  function setBreakpointFromWidth(width: number) {
    const next = chooseBreakpoint(width);
    if (current?.id === next.id) return;
    applyBreakpoint(next);
    // A breakpoint that changes a layer's words needs new character elements, so the timeline is
    // rebuilt. Anything else is layout only and the running timeline carries on untouched.
    const textChanged = builtRefs().some((r) => r.layer.type === 'text' && resolveLayer(r.layer, next.id).text !== r.builtText);
    if (!tl || textChanged) rebuild(tl ? tl.time() : 0, tl ? !tl.paused() : false);
    else relayout();
    emit('breakpoint');
  }

  setupDom();
  applyBreakpoint(chooseBreakpoint(root.getBoundingClientRect().width || win.innerWidth));
  rebuild(0, false);
  watchOpening();

  const resizeObserver = new ResizeObserver((entries) => {
    const w = entries[0]?.contentRect.width;
    if (w) setBreakpointFromWidth(w);
    relayoutPins();
    scrollLink?.refresh();
  });
  resizeObserver.observe(root);

  // Held-back media: released when the scene is within about one screen of the window.
  const nearWatch = holding
    ? new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) releaseHeld(); }, { rootMargin: '100% 0px 100% 0px' })
    : null;
  nearWatch?.observe(root);

  // Pause looping scenes while they are off screen; play "view" scenes when they arrive.
  let inView = false;
  const io = new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting);
    if (!tl || reduced) return;
    if (inView && wantPlaying && armed && tl.paused() && !buffer) { if (!waitForMedia()) { tl.play(); syncAudio(); } } else if (!inView && !tl.paused() && scene.playback.loop) { tl.pause(); syncAudio(); }
  }, { threshold: 0.2 });
  io.observe(root);

  const refsOf = (id: string) => flatRefs(layers).find((r) => r.layer.id === id) ?? null;

  const player: ScenePlayer = {
    get scene() { return scene; },
    root,
    get duration() { return scene.duration; },
    get time() { return tl ? tl.time() : 0; },
    async showStills(on: boolean) {
      if (stillsOn === on) return;
      stillsOn = on;
      dispose3d();
      start3d();
      emit('update');
      await Promise.all(stillImgs.map((img) => (img.complete ? Promise.resolve() : new Promise<void>((done) => { img.onload = () => done(); img.onerror = () => done(); }))));
      await new Promise((r) => win.requestAnimationFrame(() => r(null)));
    },
    modelState(layerId: string) {
      const r = flatRefs(layers).find((x) => x.layer.id === layerId);
      if (!r?.model) return null;
      // Only the state's own fields (GSAP keeps its bookkeeping on the object it tweens).
      const s = r.model.state;
      return { rx: s.rx, ry: s.ry, rz: s.rz, s: s.s, px: s.px, py: s.py, orbit: s.orbit, tilt: s.tilt, dolly: s.dolly, open: s.open };
    },
    model3dPath(id: string, times: number[]) {
      const r = refsOf(id);
      if (!r?.model || !tl) return [];
      const back = tl.time(), was = !tl.paused();
      tl.pause();
      // Only the numbers: the state also carries the animation library's own bookkeeping, which can't be sent on.
      const K = ['rx', 'ry', 'rz', 's', 'px', 'py', 'orbit', 'tilt', 'dolly'] as const;
      const out = times.map((t) => { tl!.seek(Math.max(0, Math.min(scene.duration, t)), false); const st = r.model!.state; return Object.fromEntries(K.map((k) => [k, Number(st[k]) || 0])) as unknown as State3D; });
      tl.seek(back, false);
      if (was) tl.play();
      render3d();
      return out;
    },
    get playing() { return !!tl && !tl.paused(); },
    get buffering() { return buffer ? buffer.progress : null; },
    get waiting() { return waiting; },
    setCamera(on: boolean) { cameraOn = on; applyCamera(); },
    async whenReady(limitMs = 20000) {
      // Whoever waits for the scene to be ready wants all of it now (a renderer, a screenshot).
      releaseHeld(true);
      buildAllParts();
      const missing: string[] = [];
      const until = <T,>(p: Promise<T>, ms: number, what: string) => new Promise<void>((done) => {
        const timer = setTimeout(() => { missing.push(what); done(); }, ms);
        // A failure is reported too (a broken address), not only a time-out.
        p.then(() => { clearTimeout(timer); done(); }, () => { clearTimeout(timer); missing.push(`${what} (failed to load)`); done(); });
      });
      // Fonts: capped, and the families still loading are reported.
      await until(doc.fonts.ready, Math.min(limitMs, 5000), 'fonts');
      if (missing.includes('fonts')) {
        const loading = new Set<string>();
        doc.fonts.forEach((f) => { if (f.status === 'loading') loading.add(f.family.replace(/["']/g, '')); });
        missing.splice(missing.indexOf('fonts'), 1, ...[...loading].map((f) => `font ${f}`));
      }
      // Logo reveals reading their SVG's shapes (else the first frames would show no outline).
      if (pendingLogos.size) await until(Promise.all([...pendingLogos]), limitMs, 'logo shapes');
      // Images: loaded, then decoded (decoding one still loading can hang, so wait for the load first).
      const imgs = Array.from(root.querySelectorAll('img'));
      await Promise.all(imgs.map((img) => until(
        (img.complete ? Promise.resolve() : new Promise((r) => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); }))
          .then(() => (img.naturalWidth ? img.decode() : Promise.reject(new Error('no image')))),
        limitMs, `image ${img.currentSrc || img.src}`.slice(0, 120))));
      // Images used as backgrounds (a shape filled with a picture).
      const urls = new Set<string>();
      root.querySelectorAll<HTMLElement>('[style*="url("]').forEach((el) => {
        for (const m of el.style.backgroundImage.matchAll(/url\((['"]?)(.*?)\)/g)) if (m[2]) urls.add(m[2]);
      });
      await Promise.all([...urls].map((u) => {
        const im = new Image();
        im.src = u;
        return until(im.decode(), limitMs, `background ${u}`.slice(0, 120));
      }));
      // Footage: enough of every video to show its first frame.
      const vids = Array.from(root.querySelectorAll('video'));
      await Promise.all(vids.map((v) => until(
        v.readyState >= 2 ? Promise.resolve() : new Promise((ok, bad) => { v.addEventListener('loadeddata', ok, { once: true }); v.addEventListener('error', bad, { once: true }); }),
        limitMs, `video ${v.currentSrc || v.src}`.slice(0, 120))));
      // 3D: the engine, then every model.
      const models = flatRefs(layers).filter((r) => r.model);
      if (models.length) {
        await until(load3d(win).then(() => undefined), limitMs, '3D engine');
        const runtimes = await new Promise<Array<{ ready: Promise<void> }>>((done) => {
          const started = Date.now();
          const check = () => {
            const rs = models.map((r) => r.model!.runtime).filter(Boolean) as Array<{ ready: Promise<void> }>;
            if (rs.length === models.length || Date.now() - started > limitMs) done(rs);
            else setTimeout(check, 50);
          };
          check();
        });
        if (runtimes.length < models.length) missing.push(`${models.length - runtimes.length} 3D layer(s)`);
        await Promise.all(runtimes.map((r) => until(r.ready, limitMs, '3D model')));
        render3d();
      }
      // Lottie: the runtime, then every animation.
      const lots = flatRefs(layers).filter((r) => r.lottie);
      if (lots.length) {
        await until(loadLottie(win).then(() => undefined), limitMs, 'Lottie engine').catch(() => undefined);
        const started = Date.now();
        while (lots.some((r) => !r.lottie!.anim && !r.lottie!.failed) && Date.now() - started < limitMs) await new Promise((ok) => setTimeout(ok, 50));
        const done = lots.filter((r) => r.lottie!.anim);
        if (done.length < lots.length) missing.push(`${lots.length - done.length} Lottie animation(s)`);
        await Promise.all(done.map((r) => until(r.lottie!.anim!.ready, limitMs, 'Lottie animation')));
        emit('update');
      }
      // Painted: the paint engine (each painting repaints itself as soon as it has loaded).
      if (flatRefs(layers).some((r) => r.layer.clips.some((c) => c.preset === 'painted'))) {
        await until(loadPaint(win).then(() => new Promise<void>((ok) => win.requestAnimationFrame(() => ok()))), limitMs, 'paint engine');
        emit('update');
      }
      return { missing };
    },
    async settle(limitMs = 4000) {
      const vids = Array.from(root.querySelectorAll('video'));
      await Promise.all(vids.map((v) => new Promise<void>((done) => {
        if (!v.seeking && v.readyState >= 2) return done();
        const timer = setTimeout(done, limitMs);
        const ok = () => { if (!v.seeking && v.readyState >= 2) { clearTimeout(timer); v.removeEventListener('seeked', ok); v.removeEventListener('canplay', ok); done(); } };
        v.addEventListener('seeked', ok);
        v.addEventListener('canplay', ok);
      })));
      // Effects that draw the footage into a canvas (copies, shatter) draw again now the frame is there.
      if (vids.length) runLate();
      // One more frame so the decoded picture is painted.
      await new Promise((r) => win.requestAnimationFrame(() => r(undefined)));
    },
    get cameraActive() { return cameraOn && hasCamera && !isRest(cam); },
    next() {
      if (!tl || !clickMode()) return;
      const now = tl.time();
      const atEnd = now >= scene.duration - 1e-3;
      if (atEnd && !scene.playback.loop) return;
      setWaiting(false);
      if (atEnd) tl.time(0, false);
      if (reduced) {
        // No motion: jump straight to the next slide's finished state.
        const stop = atEnd ? (markerTimes().find((m) => m > 1e-3) ?? scene.duration) : nextStop(now);
        tl.time(stop, false);
        setWaiting(true);
        emit('update');
        return;
      }
      wantPlaying = true;
      tl.play();
      syncAudio();
      emit('play');
    },
    prev() {
      if (!tl || !clickMode()) return;
      const now = tl.time();
      const before = markerTimes().filter((m) => m < now - 0.05);
      // Back to the end of the slide before this one (the start, before the first marker).
      const target = before[before.length - 1] ?? 0;
      tl.pause();
      tl.time(target, false);
      sound?.stop();
      setWaiting(true);
      emit('update');
    },
    get breakpoint() { return current?.id ?? null; },
    play() {
      if (!tl) return;
      wantPlaying = true;
      // At the end (a scene that stops there, or one that loops its last part): start over.
      if (tl.time() >= scene.duration - 1e-3) tl.time(0);
      // Pictures, footage or sounds of the next seconds still loading: start once they are in (waitForMedia).
      if (buffer || waitForMedia()) return;
      tl.play();
      syncAudio();
      emit('play');
    },
    pause() {
      if (!tl) return;
      stopWaiting();
      cancelLoop();
      wantPlaying = false;
      tl.pause();
      sound?.stop();
      root.querySelectorAll('video').forEach((v) => v.pause());
      emit('pause');
    },
    seek(seconds) {
      if (!tl) return;
      stopWaiting();
      cancelLoop();
      wantPlaying = false;
      tl.pause();
      tl.time(Math.max(0, Math.min(scene.duration, seconds)), false);
      sound?.stop();
      emit('pause');
      emit('update');
    },
    update(next) {
      const nextScene = validated(next);
      const time = tl ? tl.time() : 0;
      const play = tl ? !tl.paused() : false;
      cancelLoop();
      if (tl) {
        tl.kill();
        tl = null;
      }
      scene = nextScene;
      setupDom();
      applyBreakpoint(chooseBreakpoint(root.getBoundingClientRect().width || win.innerWidth));
      rebuild(time, play);
      watchOpening();
      scrollLink?.refresh();
      emit('breakpoint');
      emit('update');
    },
    setSafeArea(show) {
      if (show) root.dataset.safe = '';
      else delete root.dataset.safe;
    },
    setBreakpoint(id) {
      forced = id;
      current = null;
      setBreakpointFromWidth(root.getBoundingClientRect().width);
    },
    canvas: () => canvasEl,
    layerElement: (id) => refsOf(id)?.outer ?? null,
    space: (id) => (refsOf(id)?.pinned ? pinsEl : canvasEl),
    layout(id) {
      const r = refsOf(id);
      if (!r) return null;
      const resolved = resolveLayer(r.layer, current?.id ?? null);
      // A group's box is its measured frame.
      if (r.frame) return { ...resolved, box: { x: r.frame.l, y: r.frame.t, w: r.frame.w, h: r.frame.h, anchor: 'top-left' } };
      return resolved;
    },
    previewLayer(id, box) {
      const r = refsOf(id);
      if (!r) return;
      const bp = current?.id ?? null;
      if (r.children) {
        // A group moves as a whole: shift its frame (its contents ride along), or re-fit it.
        if (!box) measureGroup(r, bp);
        else {
          if (typeof box.x === 'number') r.outer.style.left = `${box.x}%`;
          if (typeof box.y === 'number') r.outer.style.top = `${box.y}%`;
        }
        return;
      }
      if (!box) {
        applyLayout(r, bp);
        return;
      }
      // Lay the layer out as if this breakpoint's override carried the temporary box.
      const key = bp ?? '__preview';
      const base = resolveLayer(r.layer, bp).box;
      const overrides = { ...(r.layer.overrides ?? {}), [key]: { ...(r.layer.overrides?.[key] ?? {}), box: { ...base, ...box } } };
      applyLayout({ ...r, layer: { ...r.layer, overrides } }, key);
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopWaiting();
      cancelLoop();
      tl?.kill();
      host.removeEventListener('focusin', onFocusIn);
      host.removeEventListener('click', onJump);
      win.removeEventListener('resize', onWinResize);
      host.removeEventListener('focusout', onFocusOut);
      scrollLink?.destroy();
      dispose3d();
      disposeLottie();
      sound?.dispose();
      root.removeEventListener('click', onClick);
      win.removeEventListener('keydown', onKey as EventListener);
      root.removeEventListener('keydown', onKey as EventListener);
      resizeObserver.disconnect();
      pinWatch.disconnect();
      io.disconnect();
      nearWatch?.disconnect();
      listeners.clear();
      root.remove();
    },
  };

  // Click-to-advance input: clicks and taps on the scene, and the keys (on the focused scene, or
  // page-wide when presenting). The scene element is focusable and says how to move on.
  const isNext = (k: string) => k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter';
  const isPrev = (k: string) => k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace';
  const onKey = (e: KeyboardEvent) => {
    if (!clickMode() || destroyed) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (isNext(e.key)) { e.preventDefault(); player.next(); } else if (isPrev(e.key)) { e.preventDefault(); player.prev(); }
  };
  const onClick = (e: MouseEvent) => {
    if (!clickMode() || (e.target as HTMLElement).closest?.('a, button')) return;
    player.next();
  };
  const interactive = !options.editor || !!options.present;
  if (interactive) {
    root.addEventListener('click', onClick);
    (options.present ? win : root).addEventListener('keydown', onKey as EventListener);
    const marks = () => {
      if (clickMode()) {
        root.tabIndex = 0;
        root.setAttribute('aria-roledescription', 'presentation');
        root.title = 'Click, or press the right arrow, to continue';
      } else {
        root.removeAttribute('tabindex');
        root.removeAttribute('aria-roledescription');
        root.removeAttribute('title');
      }
    };
    marks();
    listeners.set('rebuild', new Set([...(listeners.get('rebuild') ?? []), marks]));
  }

  // (setupSound ran inside setupDom; TypeScript cannot see that from here.)
  const startSound = sound as SceneAudio | null;
  if (options.soundOn && startSound) { readyClips(); startSound.enable().then(syncAudio); paintSound(); }

  // Start
  const ready = waitForFonts(doc, scene).then(() => {
    armed = true;
    // Text may have changed size now that its fonts are in, so groups re-fit their frames.
    if (builtRefs().some((r) => r.children)) relayout();
  });
  if (reduced && clickMode()) {
    // A presentation without motion: show the first slide's finished state; clicks jump slide to slide.
    ready.then(() => { if (!tl) return; tl.time(markerTimes().find((m) => m > 1e-3) ?? scene.duration, false); setWaiting(true); });
  } else if (reduced) {
    ready.then(() => tl?.time(scene.playback.posterTime ?? scene.duration, false));
  } else if (options.autoplay !== false) {
    const trigger = scene.playback.trigger;
    if (trigger === 'load') {
      ready.then(() => !destroyed && player.play());
    } else if (trigger === 'scroll') {
      // The page's scroll position is the playhead.
      ready.then(() => {
        if (destroyed) return;
        scrollLink = linkToScroll({
          win, root, stage: () => stageEl, settings: scene.playback.scroll, offset: scene.stage.heightOffset ?? 0,
          setProgress: (p) => { if (tl) tl.progress(p, false); },
        });
      });
    } else if (trigger === 'view') {
      // Arm the observer: the first time it reports the scene on screen, play.
      wantPlaying = true;
      ready.then(() => {
        if (!destroyed && inView && tl?.paused()) player.play();
      });
    }
  }

  return player;
}

/**
 * Waits for the scene's fonts (at most 2.5 s), so text never animates in a fallback font. A font's
 * stylesheet has to arrive before the browser knows the face exists, so that is awaited first.
 */
function waitForFonts(doc: Document, scene: Scene): Promise<void> {
  const fonts = scene.stage.fonts ?? [];
  if (!fonts.length || !doc.fonts) return Promise.resolve();
  const links = Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .filter((l) => fonts.some((f) => f.href && l.href === f.href));
  const sheets = links.map((l) => (l.sheet ? Promise.resolve() : new Promise<void>((r) => {
    l.addEventListener('load', () => r(), { once: true });
    l.addEventListener('error', () => r(), { once: true });
  })));
  const loaded = Promise.all(sheets)
    .then(() => Promise.all(fonts.map((f) => doc.fonts.load(`700 1em "${f.family}"`).catch(() => undefined))));
  const timeout = new Promise((r) => setTimeout(r, 2500));
  return Promise.race([loaded, timeout]).then(() => undefined);
}
