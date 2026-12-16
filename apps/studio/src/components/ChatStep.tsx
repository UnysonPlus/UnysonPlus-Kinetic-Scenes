import { useMemo, useState } from 'react';
import { chatPrompt } from '../lib/chatPrompt';
import { pictureFile, problemsForAi, readSceneText, withPictures, type Opened } from '../lib/openScene';
import { START_FORMATS, START_LENGTHS, type StartFormat } from '../lib/start';
import { CopyButton } from './CopyButton';

/** The formats an outline can be written for (a web animation needs more than an outline). */
const FORMATS = START_FORMATS.filter((f) => f.video);
const CHATS = [{ label: 'ChatGPT', href: 'https://chatgpt.com/' }, { label: 'Gemini', href: 'https://gemini.google.com/' }, { label: 'Claude', href: 'https://claude.ai/' }];

/**
 * The start box's step for people with a chat AI and nothing installed: a request to copy into it, and a place to
 * paste what it answers. The request holds everything the AI needs, so it works in an AI that cannot open links.
 */
export function ChatStep(props: {
  about: string;
  onAbout: (v: string) => void;
  format: StartFormat;
  onFormat: (id: string) => void;
  seconds: number;
  onSeconds: (s: number) => void;
  onBack: () => void;
  onAnswer: (r: Opened) => void;
}) {
  const [answer, setAnswer] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [pictureError, setPictureError] = useState('');
  const wanted = useMemo(() => { const r = answer.trim() ? readSceneText(answer) : null; return r?.ok ? r.missing : []; }, [answer]);
  /** One file goes to the picture it was chosen for; several at once find their places by name. */
  const addPictures = async (name: string, files: File[]) => {
    setPictureError('');
    const base = (s: string) => (s.split(/[\\/]/).pop() || s).toLowerCase();
    for (const file of files) {
      const to = files.length === 1 ? name : wanted.find((w) => base(w) === base(file.name));
      if (!to) continue;
      try { const src = await pictureFile(file); setPictures((p) => ({ ...p, [to]: src })); } catch { setPictureError(`${file.name} is not a picture this browser can open.`); }
    }
  };
  const format = FORMATS.find((f) => f.id === props.format.id) ?? FORMATS[0];
  const prompt = chatPrompt({ about: props.about, format: format.video!.formats[0], seconds: props.seconds });
  const open = (text = answer) => {
    const r = readSceneText(text);
    if (r.ok) { setAnswer(''); setErrors([]); setPictures({}); props.onAnswer(withPictures(r, pictures)); } else setErrors(r.errors);
  };
  return (
    <div className="start-form chat-step">
      <section aria-labelledby="chat-ask">
        <h3 id="chat-ask">1. Ask your AI</h3>
        <label htmlFor="chat-about">What is the video about?</label>
        <textarea id="chat-about" className="notes-text" rows={3} value={props.about} onChange={(e) => props.onAbout(e.target.value)}
          placeholder="A coffee shop that roasts its own beans. Name: Roast Lane. Open 7 to 5, @roastlane" />
        <p className="start-note">Give it the real facts: names, prices, opening hours. It is told not to make any up.</p>
        <div className="start-pair">
          <label>Format
            <select value={format.id} onChange={(e) => props.onFormat(e.target.value)}>
              {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}: {f.hint}</option>)}
            </select>
          </label>
          <label>Length
            <select value={props.seconds} onChange={(e) => props.onSeconds(Number(e.target.value))}>
              <option value={0}>Let the AI choose</option>
              {START_LENGTHS.map((s) => <option key={s} value={s}>{s} seconds</option>)}
            </select>
          </label>
        </div>
        <div className="chat-row">
          <CopyButton text={prompt} label="Copy the request" primary />
          <span className="start-note">then paste it into {CHATS.map((c, i) => <span key={c.label}>{i ? (i === CHATS.length - 1 ? ' or ' : ', ') : ''}<a href={c.href} target="_blank" rel="noopener noreferrer">{c.label}</a></span>)}. Any chat AI works, on its own plan.</span>
        </div>
      </section>
      <section aria-labelledby="chat-answer-h">
        <h3 id="chat-answer-h">2. Paste its answer</h3>
        <label htmlFor="chat-answer" className="sr-only">The AI's answer</label>
        <textarea id="chat-answer" className="notes-text" rows={6} value={answer} spellCheck={false} placeholder="The whole answer, or just its block of JSON"
          onChange={(e) => { setAnswer(e.target.value); setErrors([]); }} aria-invalid={errors.length > 0} aria-describedby={errors.length ? 'chat-errors' : undefined} />
        {errors.length > 0 && (
          <div id="chat-errors" className="chat-errors" role="alert">
            <p>That answer has {errors.length === 1 ? 'a problem' : `${errors.length} problems`}. Copy this back to your AI and paste its new answer:</p>
            <ul className="issues">{errors.slice(0, 6).map((e) => <li key={e} className="issue-error">{e}</li>)}{errors.length > 6 && <li>and {errors.length - 6} more</li>}</ul>
            <CopyButton text={problemsForAi(errors)} label="Copy the problems for your AI" />
          </div>
        )}
      </section>
      {wanted.length > 0 && (
        <section aria-labelledby="chat-pictures">
          <h3 id="chat-pictures">3. Add your pictures</h3>
          <p className="start-note">The AI left a place for {wanted.length === 1 ? 'this picture' : 'these pictures'}. Any you skip show a stand-in.</p>
          <ul className="chat-pictures">
            {wanted.map((name) => (
              <li key={name}>
                {pictures[name] ? <img src={pictures[name]} alt="" /> : <span className="chat-no-picture" aria-hidden="true" />}
                <span>{name}</span>
                <label className="btn small file-btn">{pictures[name] ? 'Change' : 'Choose'}<span className="sr-only"> the picture for {name}</span>
                  <input type="file" accept="image/*" multiple onChange={(e) => { void addPictures(name, [...(e.target.files ?? [])]); e.target.value = ''; }} />
                </label>
              </li>
            ))}
          </ul>
          {pictureError && <p className="issue-error" role="alert">{pictureError}</p>}
        </section>
      )}
      <p className="start-note">This makes videos from words, colours and your own pictures. For voice-overs, stock footage and the AI checking its own work, use an agent with the free AI Dev Kit.</p>
      <div className="start-actions">
        <button type="button" className="btn" onClick={props.onBack}>Back</button>
        <button type="button" className="btn primary" disabled={!answer.trim()} onClick={() => open()}>Open it</button>
      </div>
    </div>
  );
}
