import { useMemo, useState } from 'react';
import type { Clip, Layer, Scene } from '@unysonplus/scene-player/types';
import { logoLottie, type LogoStyle } from '@unysonplus/scene-player';
import { DownloadIcon } from './icons';
import { getFootage } from '../lib/footage';

/** Image layers with a Logo reveal clip (inside groups too). */
export function logoReveals(scene: Scene): Array<{ layer: Layer & { type: 'image' }; clip: Clip }> {
  const out: Array<{ layer: Layer & { type: 'image' }; clip: Clip }> = [];
  const walk = (ls: Layer[]) => ls.forEach((l) => {
    if (l.type === 'group') walk(l.layers);
    else if (l.type === 'image') for (const c of l.clips) if (c.preset === 'logo-reveal') out.push({ layer: l, clip: c });
  });
  walk(scene.layers);
  return out;
}

async function svgText(src: string): Promise<string> {
  const m = /^data:image\/svg\+xml(;base64)?,(.*)$/is.exec(src);
  if (m) return m[1] ? atob(m[2]) : decodeURIComponent(m[2]);
  let t: string;
  if (src.startsWith('local:')) {
    // A file kept in this browser or in a workspace project.
    const blob = await getFootage(src);
    if (!blob) throw new Error('The logo file did not load. Is the AI Dev Kit running?');
    t = await blob.text();
  } else {
    const r = await fetch(src);
    if (!r.ok) throw new Error(`The logo file did not load (${r.status}).`);
    t = await r.text();
  }
  if (!/<svg[\s>]/i.test(t.slice(0, 4000))) throw new Error('This logo is a bitmap (PNG or JPG). A Lottie file needs the logo as an SVG; a video works for any logo.');
  return t;
}

function save(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Export → Logo animation: a scene's Logo reveal as a Lottie file, the same reveal a website's preloader (or any
 * Lottie player) plays. The transparent video of it comes from the Video tab (see-through WebM).
 */
export function LogoSection(props: { scene: Scene; fileName: string; onDone: (note: string) => void }) {
  const list = useMemo(() => logoReveals(props.scene), [props.scene]);
  const [pick, setPick] = useState(0);
  const [hold, setHold] = useState(0.6);
  const [size, setSize] = useState(800);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const item = list[Math.min(pick, list.length - 1)];

  const download = async () => {
    if (!item) return;
    setBusy(true); setError(null);
    try {
      const text = await svgText(item.layer.src);
      const p = { ...(item.clip.params ?? {}) } as Record<string, unknown>;
      const json = logoLottie(text, {
        style: (p.style as LogoStyle) ?? 'draw', direction: p.direction === 'out' ? 'out' : 'in', seconds: item.clip.duration, hold, size,
        drawPart: typeof p.draw === 'number' ? p.draw : undefined, stagger: typeof p.stagger === 'number' ? p.stagger : undefined,
        stroke: typeof p.stroke === 'string' && p.stroke ? p.stroke : undefined, width: typeof p.width === 'number' ? p.width : undefined,
        rise: typeof p.rise === 'number' ? p.rise : undefined, from: p.from as 'left' | undefined, name: item.layer.name || 'Logo reveal',
      });
      const out = JSON.stringify(json);
      save(out, `${props.fileName}-logo.json`);
      props.onDone(`Saved ${props.fileName}-logo.json (${Math.max(1, Math.round(out.length / 1024))} KB), a Lottie file of the logo reveal. A website preloader, or any Lottie player, plays it.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="export-opt">
      <h3>Logo animation</h3>
      {!item ? (
        <p>Give a logo a <b>Logo reveal</b> clip first (select the logo, then Add clip › Reveal and exit › Logo reveal, or Styles and brand kit › Logo end card). This tab then saves that reveal for a website.</p>
      ) : (
        <>
          <p>The logo reveal as a <b>Lottie file</b> (.json): a website's preloader, or any Lottie player, plays the same animation. It needs the logo as an SVG.</p>
          <div className="video-opts">
          {list.length > 1 && (
            <label className="field">
              <span>Reveal</span>
              <select value={pick} onChange={(e) => setPick(Number(e.target.value))}>
                {list.map((x, i) => <option key={x.clip.id} value={i}>{x.layer.name || x.layer.id}: {String(x.clip.params?.style ?? 'draw')}, {x.clip.duration} s</option>)}
              </select>
            </label>
          )}
          <label className="field">
            <span>Hold the finished logo for (seconds)</span>
            <input type="number" min={0} max={5} step={0.1} value={hold} onChange={(e) => setHold(Number(e.target.value) || 0)} />
          </label>
          <label className="field">
            <span>Size of the longer side (px)</span>
            <input type="number" min={64} max={4000} step={50} value={size} onChange={(e) => setSize(Number(e.target.value) || 800)} />
          </label>
          </div>
          <div className="export-row">
            <button type="button" className="btn primary" onClick={download} disabled={busy}><DownloadIcon /> {busy ? 'Making it…' : 'Download Lottie file'}</button>
          </div>
          <p className="export-meta">For a see-through video of it instead (WebM with transparency, or an MP4 on a colour), use the Video tab with "See-through background" on.</p>
        </>
      )}
      {error && <p className="export-error" role="alert">{error}</p>}
    </section>
  );
}
