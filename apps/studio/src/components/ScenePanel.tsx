import { useEffect, useRef, useState } from 'react';
import { validateScene } from '@unysonplus/scene-player/validate';
import type { Scene } from '@unysonplus/scene-player/types';
import { formatScene } from '../lib/format';
import { openedNote, problemsForAi, readSceneText } from '../lib/openScene';
import { kitify } from './KitLink';
import { CopyButton } from './CopyButton';

/**
 * The scene file as text. It follows the editor while you are not typing in it; a valid edit here
 * becomes an ordinary (undoable) change, and while the text is invalid the problems are listed and
 * the scene stays as it was. An outline, or a whole chat answer with a scene in it, works here too.
 */
export function ScenePanel(props: { scene: Scene; onCommit: (scene: Scene) => void }) {
  const [text, setText] = useState(() => formatScene(props.scene));
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [built, setBuilt] = useState('');
  const focused = useRef(false);
  const lastCommitted = useRef(props.scene);

  // Follow the editor when the scene changes elsewhere.
  useEffect(() => {
    if (focused.current || props.scene === lastCommitted.current) return;
    lastCommitted.current = props.scene;
    setText(formatScene(props.scene));
    setErrors([]);
    setWarnings(validateScene(props.scene).warnings);
  }, [props.scene]);

  useEffect(() => {
    setWarnings(validateScene(props.scene).warnings);
    // Only on mount; later warnings come from edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Validate typing after a short pause; commit when valid and actually different.
  useEffect(() => {
    if (!focused.current) return;
    const t = setTimeout(() => {
      const r = readSceneText(text);
      setErrors(r.ok ? [] : r.errors);
      setWarnings(r.ok ? r.warnings : []);
      if (!r.ok) return;
      if (JSON.stringify(r.scene) !== JSON.stringify(props.scene)) {
        lastCommitted.current = r.scene;
        props.onCommit(r.scene);
      }
      // An outline becomes the scene it describes, so show that scene: what is typed next is an edit of it.
      if (r.from === 'outline') { setText(formatScene(r.scene)); setBuilt(openedNote(r)); }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const state = errors.length ? 'error' : warnings.length ? 'warn' : 'ok';
  const layers = props.scene.layers.length;
  const clips = props.scene.layers.reduce((n, l) => n + l.clips.length, 0);

  return (
    <div className="scenefile">
      <p className="panel-help">The whole scene as JSON. Edit it directly, or paste over it: a scene file, an outline, or the whole answer of ChatGPT, Gemini or any other AI.</p>
      {built && !errors.length && <p className="panel-help" role="status">{built}</p>}
      <div className={`status status-${state}`} role="status">
        <span className="status-dot" aria-hidden="true" />
        {errors.length
          ? `${errors.length} ${errors.length === 1 ? 'problem' : 'problems'}: the scene keeps its last valid version`
          : `Valid scene: ${layers} layers, ${clips} clips, ${props.scene.duration} s`}
      </div>
      {(errors.length > 0 || warnings.length > 0) && (
        <ul className="issues">
          {errors.map((e) => <li key={`e${e}`} className="issue-error">{kitify(e)}</li>)}
          {warnings.map((w) => <li key={`w${w}`} className="issue-warn">{kitify(w)}</li>)}
        </ul>
      )}
      {errors.length > 0 && <CopyButton text={problemsForAi(errors)} label="Copy the problems for your AI" />}
      <label htmlFor="scene-json" className="sr-only">Scene file (JSON)</label>
      <textarea
        id="scene-json"
        className="code"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => { focused.current = true; }}
        onBlur={() => {
          focused.current = false;
          if (!errors.length) setText(formatScene(props.scene));
        }}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-invalid={errors.length > 0}
      />
    </div>
  );
}
