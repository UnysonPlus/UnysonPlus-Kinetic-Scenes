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
 * A scene is mounted when it comes within about one screen of the window (one that is hidden, such as a block hidden on
 * phones, not before it is shown); until then its place on the page is kept. The promise holds the scenes mounted at once.
 * Pictures and footage load when the scene comes within about one screen of the window; add
 * data-upw-load="page" to load them with the page instead.
 * A scene that fails to load or validate is reported in the console and left empty; it never stops
 * the rest of the page.
 */
export async function autoMount(root: ParentNode = document): Promise<ScenePlayer[]> {
  const hosts = Array.from(root.querySelectorAll<HTMLElement>('[data-upw-scene]:not([data-upw-mounted])'));
  const players: ScenePlayer[] = [];
  for (const host of hosts) {
    host.dataset.upwMounted = '';
    const inline = host.querySelector<HTMLScriptElement>('script[type="application/json"]');
    let scene: Scene | null = null;
    const start = async () => {
      try {
        scene ??= inline
          ? JSON.parse(inline.textContent || '{}')
          : await fetch(host.dataset.upwSrc || '').then((r) => {
              if (!r.ok) throw new Error(`Couldn't load the scene file (HTTP ${r.status}).`);
              return r.json();
            });
        // Custom code clips run only when the page that placed the scene says so.
        // Pictures and footage load as the scene comes near the screen, unless the host asks for them with the page.
        return mount(host, scene, { allowCode: host.hasAttribute('data-upw-allow-code'), lazy: host.dataset.upwLoad !== 'page' });
      } catch (err) {
        console.error('[Unyson+ scene]', err);
        return null;
      }
    };
    let wait = host.dataset.upwLoad !== 'page' && 'IntersectionObserver' in window;
    if (wait && inline) {
      try {
        scene = JSON.parse(inline.textContent || '{}') as Scene;
        // A scroll-linked scene is part of the page's scrolling; one that plays with the page starts with it.
        wait = scene.playback?.trigger === 'view';
        if (wait) holdPlace(host, scene);
      } catch { wait = false; }
    }
    if (!wait || nearScreen(host)) {
      const p = await start();
      if (p) players.push(p);
      continue;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) go();
    }, { rootMargin: '100% 0px 100% 0px' });
    const go = () => { io.disconnect(); host.removeEventListener('focusin', go); void start(); };
    io.observe(host);
    // Reached with the keyboard first (the transcript's links).
    host.addEventListener('focusin', go);
  }
  return players;
}

/** Shown, and on the screen right now. */
function nearScreen(host: HTMLElement) {
  if (!host.getClientRects().length) return false;
  const r = host.getBoundingClientRect();
  return r.top < window.innerHeight && r.bottom >= 0;
}

/** An empty stage of the scene's size until it is mounted, so the page doesn't move when it is. */
function holdPlace(host: HTMLElement, scene: Scene) {
  if (!scene.stage?.breakpoints?.length) return;
  injectStyles(document);
  const st = scene.stage;
  const width = host.getBoundingClientRect().width || window.innerWidth;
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
