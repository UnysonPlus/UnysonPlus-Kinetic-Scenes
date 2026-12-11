import { mount, pickBreakpoint, type ScenePlayer } from './player';
import { injectStyles } from './styles';
import type { Scene } from './types';

/**
 * Mounts every scene on the page that has not been mounted yet:
 *
 *   <div data-upw-scene>
 *     <script type="application/json">{ ...scene file... }</script>
 *   </div>
 *
 * or <div data-upw-scene data-upw-src="scene.json"></div> to load the scene file from an address.
 * Add data-upw-allow-code to let the scene's custom code clips run (only for scenes you trust).
 * A scene is mounted after the page's next frame, once it is within about one screen of the window (one that is hidden, such as a block hidden on
 * phones, not before it is shown); until then its place on the page is kept. The promise holds the scenes mounted at once.
 * Pictures and footage load when the scene comes within about one screen of the window; add
 * data-upw-load="page" to load them with the page instead.
 * A scene that fails to load or validate is reported in the console and left empty; it never stops
 * the rest of the page.
 */
export async function autoMount(root: ParentNode = document): Promise<ScenePlayer[]> {
  const hosts = Array.from(root.querySelectorAll<HTMLElement>('[data-upw-scene]:not([data-upw-mounted])'));
  const players: ScenePlayer[] = [];
  interface Job { host: HTMLElement; scene: Scene | null; wait: boolean; hold: boolean; start: () => Promise<ScenePlayer | null> }
  const jobs: Job[] = hosts.map((host) => {
    host.dataset.upwMounted = '';
    const inline = host.querySelector<HTMLScriptElement>('script[type="application/json"]');
    const job: Job = {
      host, scene: null, wait: host.dataset.upwLoad !== 'page' && 'IntersectionObserver' in window, hold: false,
      start: async () => {
        try {
          job.scene ??= inline
            ? JSON.parse(inline.textContent || '{}')
            : await fetch(host.dataset.upwSrc || '').then((r) => {
                if (!r.ok) throw new Error(`Couldn't load the scene file (HTTP ${r.status}).`);
                return r.json();
              });
          // Custom code clips run only when the page that placed the scene says so.
          // Pictures and footage load as the scene comes near the screen, unless the host asks for them with the page.
          return mount(host, job.scene, { allowCode: host.hasAttribute('data-upw-allow-code'), lazy: host.dataset.upwLoad !== 'page' });
        } catch (err) {
          console.error('[Unyson+ scene]', err);
          return null;
        }
      },
    };
    if (job.wait && inline) {
      try {
        job.scene = JSON.parse(inline.textContent || '{}') as Scene;
        // A scroll-linked scene is part of the page's scrolling; one that plays with the page starts with it.
        job.wait = job.scene.playback?.trigger === 'view';
        job.hold = job.wait;
      } catch { job.wait = false; }
    }
    return job;
  });

  /*
   * Measure every scene first, then write: a page of eight scenes that measured and wrote one after the other made the
   * browser lay the whole page out eight times before anything played.
   */
  const holds = jobs.filter((j) => j.hold && j.scene);
  if (holds.length) {
    const widths = holds.map((j) => j.host.getBoundingClientRect().width || window.innerWidth);
    holds.forEach((j, i) => holdPlace(j.host, j.scene as Scene, widths[i]));
  }

  // Scenes that start with the page, in the order they are on it.
  for (const j of jobs) {
    if (j.wait) continue;
    const p = await j.start();
    if (p) players.push(p);
  }

  const waiting = jobs.filter((j) => j.wait);
  if (!waiting.length) return players;
  // Let the page draw before a scene on the first screen is built: building one keeps the browser busy, and run
  // straight from the script it held back the page's first picture.
  await painted();
  const near = waiting.map((j) => nearScreen(j.host));
  let first = true;
  for (let i = 0; i < waiting.length; i++) {
    const j = waiting[i];
    if (near[i]) {
      // One scene per turn of the browser, so two on the first screen are not one long freeze.
      if (!first) await painted();
      first = false;
      const p = await j.start();
      if (p) players.push(p);
      continue;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) go();
    }, { rootMargin: '100% 0px 100% 0px' });
    const go = () => { io.disconnect(); j.host.removeEventListener('focusin', go); void j.start(); };
    io.observe(j.host);
    // Reached with the keyboard first (the transcript's links).
    j.host.addEventListener('focusin', go);
  }
  return players;
}

/** After the browser has drawn its next frame (at once in a tab that is not showing: it draws none). */
function painted(): Promise<void> {
  return new Promise((done) => {
    if (document.visibilityState === 'hidden' || typeof requestAnimationFrame !== 'function') { done(); return; }
    let over = false;
    const end = () => { if (!over) { over = true; done(); } };
    requestAnimationFrame(() => setTimeout(end, 0));
    setTimeout(end, 250);
  });
}

/** Shown, and on the screen right now. */
function nearScreen(host: HTMLElement) {
  if (!host.getClientRects().length) return false;
  const r = host.getBoundingClientRect();
  return r.top < window.innerHeight && r.bottom >= 0;
}

/** An empty stage of the scene's size until it is mounted, so the page doesn't move when it is. */
function holdPlace(host: HTMLElement, scene: Scene, width: number) {
  if (!scene.stage?.breakpoints?.length) return;
  injectStyles(document);
  const st = scene.stage;
  const tall = window.innerHeight - (st.heightOffset ?? 0);
  const bps = [...st.breakpoints].sort((a, b) => b.minWidth - a.minWidth || (b.minRatio ?? 0) - (a.minRatio ?? 0));
  const bp = pickBreakpoint(bps, width, st.heightMode !== 'ratio' && tall > 0 ? width / tall : 0);
  // The server may have kept a place already; it guesses the layout from the window, not from the block's width.
  const kept = host.querySelector<HTMLElement>(':scope > .upw-scene');
  const box = kept ?? document.createElement('div');
  box.className = 'upw-scene';
  box.dataset.mode = st.heightMode ?? 'ratio-capped';
  box.style.setProperty('--upw-ar', `${bp.aspect[0]} / ${bp.aspect[1]}`);
  box.style.setProperty('--upw-offset', `${st.heightOffset ?? 0}px`);
  if (kept) return;
  const stage = document.createElement('div');
  stage.className = 'upw-stage';
  box.appendChild(stage);
  host.prepend(box);
}
