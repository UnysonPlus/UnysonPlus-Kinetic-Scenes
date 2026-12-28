import { useEffect, useMemo, useRef, useState } from 'react';
import { mount, type ScenePlayer } from '@unysonplus/scene-player';
import type { Scene } from '@unysonplus/scene-player/types';
import { REVEALS, STINGS, cannotMake, logoScene, readLogo, svgRatio, type LogoAspect, type LogoChoice, type LogoFile } from '../lib/logoAnimation';

const DOC = 'https://docs.unysonplus.com/kinetic-scenes/logo-reveal';
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const same = (a: LogoChoice, b: LogoChoice) => a.kind === b.kind && a.id === b.id;

/** The preview: the scene as it will be made, looping, without sound. */
function LivePreview({ scene, aspect }: { scene: Scene; aspect: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!ref.current) return;
    let player: ScenePlayer | null = null;
    setFailed('');
    try {
      const looped = { ...scene, playback: { ...scene.playback, loop: !calm(), repeatDelay: 0.6 }, stage: { ...scene.stage, heightMode: 'ratio' as const } };
      player = mount(ref.current, looped, { editor: true, autoplay: false, audio: false });
      if (calm()) player.seek(scene.playback.posterTime ?? scene.duration);
      else { player.seek(0); player.play(); }
    } catch (e) { setFailed((e as Error).message); }
    return () => { player?.destroy(); };
  }, [scene]);
  return (
    <div className={`logo-anim-preview${scene.stage.background === 'transparent' ? ' see-through' : ''}`} style={aspect === '16:9' ? undefined : { aspectRatio: aspect.replace(':', ' / '), width: 'auto', height: aspect === '9:16' ? 330 : 300 }}>
      <div ref={ref} className="logo-anim-stage" aria-hidden="true" />
      {failed && <p className="export-warn" role="alert">The preview could not play: {failed}</p>}
    </div>
  );
}

/**
 * Tools › Make a logo animation: upload a logo, pick a sting or a reveal, choose the colours, and get a new scene
 * built round it. Everything in it is ordinary layers and clips, so it can be changed afterwards, and Undo takes it back.
 */
export function LogoAnimationDialog(props: { open: boolean; brandAccent?: string; brandLogo?: string | null; onClose: () => void; onScene: (scene: Scene, note: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState<LogoFile | null>(null);
  const [sample, setSample] = useState<LogoFile | null>(null);
  const [choice, setChoice] = useState<LogoChoice>({ kind: 'sting', id: 'trace' });
  const [accent, setAccent] = useState(props.brandAccent && /^#[0-9a-f]{6}$/i.test(props.brandAccent) ? props.brandAccent : '#2ad38b');
  const [metal, setMetal] = useState('#e9f3f0');
  const [bgKind, setBgKind] = useState<'dark' | 'colour' | 'transparent'>('dark');
  const [bgColour, setBgColour] = useState('#ffffff');
  const [aspect, setAspect] = useState<LogoAspect>('16:9');
  const [sound, setSound] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) { d.showModal(); setError(''); }
    if (!props.open && d.open) d.close();
  }, [props.open]);

  // Until a logo is uploaded, the preview shows a sample one.
  useEffect(() => {
    if (!props.open || sample) return;
    fetch(`${import.meta.env.BASE_URL}logo-sample.svg`).then((r) => r.text()).then((svg) => {
      setSample({ src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, svg, ratio: svgRatio(svg), name: 'Sample' });
    }).catch(() => { /* The preview waits for an upload. */ });
  }, [props.open, sample]);

  const take = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const l = await readLogo(file);
      setLogo(l);
      // A picture logo can't make a sting: move to the reveal it can make.
      if (!l.svg && cannotMake(l, choice)) setChoice({ kind: 'reveal', id: 'wipe' });
    } catch (e) { setError((e as Error).message); }
  };

  const shown = logo ?? sample;
  const background = bgKind === 'transparent' ? 'transparent' : bgKind === 'colour' ? bgColour : '#0d181a';
  const blocked = cannotMake(logo, choice);
  const scene = useMemo(() => (shown && !cannotMake(shown, choice) ? logoScene(shown, { choice, accent, metal, background, aspect, sound }) : null),
    [shown, choice, accent, metal, background, aspect, sound]);
  const make = () => {
    if (!logo || !scene || blocked) return;
    const what = choice.kind === 'sting' ? `${STINGS.find((s) => s.id === choice.id)?.name} sting` : `${REVEALS.find((s) => s.id === choice.id)?.name} reveal`;
    props.onScene(scene, `A ${scene.duration.toFixed(1)}-second ${what} of your logo. Every part is an ordinary layer you can change; Export › Video makes the video${background === 'transparent' ? ' (see-through: WebM)' : ''}. Undo brings back the scene you had.`);
  };

  const tile = (c: LogoChoice, name: string, text: string) => {
    const off = cannotMake(logo, c);
    return (
      <li key={`${c.kind}-${c.id}`}>
        <button type="button" className={`tpl-card logo-anim-tile${same(c, choice) ? ' selected' : ''}`} aria-pressed={same(c, choice)} disabled={!!off} title={off ?? text} onClick={() => setChoice(c)}>
          <strong>{name}</strong>
          <span className="tpl-desc">{text}</span>
        </button>
      </li>
    );
  };

  return (
    <dialog ref={ref} className="export addons logo-anim" aria-labelledby="logo-anim-title" onClose={props.onClose}
      onClick={(e) => { if (e.target === ref.current) props.onClose(); }}>
      <div className="export-inner">
        <header className="export-head">
          <h2 id="logo-anim-title">Make a logo animation</h2>
          <button type="button" className="icon-link" aria-label="Close" onClick={props.onClose}>×</button>
        </header>
        <p className="addons-intro">
          Upload your logo and pick how it comes in. A <b>sting</b> is a whole logo intro built round your logo, with light, a camera
          move and sound. A <b>reveal</b> is the logo alone, on a plain background. <a href={DOC} target="_blank" rel="noreferrer">How it works</a>
        </p>

        <div className="logo-anim-top">
          <div className="logo-anim-left">
            {scene ? <LivePreview scene={scene} aspect={aspect} /> : <div className="logo-anim-preview"><p className="logo-anim-empty">{blocked ?? 'Loading the preview…'}</p></div>}
          </div>
          <div className="logo-anim-side">
            <button type="button" className="btn small primary" onClick={() => fileRef.current?.click()}>{logo ? 'Choose another logo…' : 'Upload your logo…'}</button>
            <input ref={fileRef} type="file" hidden accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; take(f); }} />
            <p className="logo-anim-note">
              {logo ? <>Your logo: <b>{logo.name}</b>{logo.svg ? ' (SVG)' : ' (a picture: Wipe, Circle and Pop only)'}</> : <>The preview shows a sample logo until you upload yours. An <b>SVG</b> gets every sting and reveal; a PNG or JPG gets Wipe, Circle and Pop.</>}
            </p>
            <div className="start-pair">
              <label>Accent colour
                <input type="color" value={accent} title="The colour of the light, the flare and the glow" onChange={(e) => setAccent(e.target.value)} />
              </label>
              {choice.kind === 'sting' && choice.id === '3d-turn'
                ? <label>Metal colour<input type="color" value={metal} onChange={(e) => setMetal(e.target.value)} /></label>
                : bgKind === 'colour' ? <label>Background colour<input type="color" value={bgColour} onChange={(e) => setBgColour(e.target.value)} /></label> : <span />}
            </div>
            <div className="start-pair">
              <label>Background
                <select value={bgKind} onChange={(e) => setBgKind(e.target.value as typeof bgKind)}>
                  <option value="dark">Dark, with a pool of light</option>
                  <option value="colour">A colour</option>
                  <option value="transparent">See-through (for a website)</option>
                </select>
              </label>
              <label>Shape
                <select value={aspect} onChange={(e) => setAspect(e.target.value as LogoAspect)}>
                  <option value="16:9">Wide 16:9</option><option value="9:16">Vertical 9:16</option><option value="1:1">Square 1:1</option>
                </select>
              </label>
            </div>
            {choice.kind === 'sting' && choice.id === '3d-turn' && bgKind === 'colour' && <label className="field">Background colour<input type="color" value={bgColour} onChange={(e) => setBgColour(e.target.value)} /></label>}
            {choice.kind === 'sting' && <label className="start-again"><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Add its sounds</label>}
            <button type="button" className="btn primary logo-anim-make" disabled={!logo || !scene || !!blocked} onClick={make}>
              {logo ? 'Make it' : 'Upload your logo first'}
            </button>
          </div>
        </div>

        <h3 className="logo-anim-h">Stings</h3>
        <ul className="tpl-list logo-anim-list">{STINGS.map((s) => tile({ kind: 'sting', id: s.id }, s.name, s.text))}</ul>
        <h3 className="logo-anim-h">Reveals</h3>
        <ul className="tpl-list logo-anim-list">{REVEALS.map((s) => tile({ kind: 'reveal', id: s.id }, s.name, s.text))}</ul>
        {error && <p className="export-warn" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}
