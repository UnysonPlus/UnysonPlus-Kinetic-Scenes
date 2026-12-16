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
  const [fileName, setFileName] = useState('');
  const [dropping, setDropping] = useState(false);
  const finish = (r: Opened, own: Record<string, string>) => {
    setAnswer(''); setErrors([]); setPictures({}); setFileName('');
    props.onAnswer(withPictures(r, own));
  };
  /** Reads picture files for the names the answer uses: one file goes to `name`, several find their places by name. */
  const readPictures = async (names: string[], files: File[], name?: string) => {
    const base = (s: string) => (s.split(/[\\/]/).pop() || s).toLowerCase();
    const own: Record<string, string> = {};
    for (const file of files) {
      const to = names.find((n) => base(n) === base(file.name) && files.length > 1) ?? (files.length === 1 ? name ?? names.find((n) => base(n) === base(file.name)) ?? (names.length === 1 ? names[0] : undefined) : undefined);
      if (!to) { setPictureError(`${file.name} does not match a picture in this video. Use the Choose button beside the one it is for.`); continue; }
      try { own[to] = await pictureFile(file); } catch { setPictureError(`${file.name} is not a picture this browser can open.`); }
    }
    return own;
  };
  const addPictures = async (name: string, files: File[]) => {
    setPictureError('');
    const own = await readPictures(wanted, files, name);
    setPictures((p) => ({ ...p, ...own }));
  };
  /** The AI's file, uploaded or dropped here, alone or with the pictures it uses. It opens at once when nothing is missing. */
  const addFiles = async (files: File[]) => {
    setPictureError('');
    const photos = files.filter((f) => f.type.startsWith('image/'));
    const doc = files.find((f) => !photos.includes(f));
    if (!doc && !answer.trim()) { if (photos.length) setPictureError('That is a picture. Add the AI’s .json file first, then the pictures it uses.'); return; }
    if (doc && doc.size > 30_000_000) { setPictureError(`${doc.name} is too big to be a scene. Choose the .json file the AI made.`); return; }
    const text = doc ? await doc.text() : answer;
    if (doc) { setAnswer(text); setFileName(doc.name); setPictures({}); setErrors([]); }
    const r = readSceneText(text);
    if (!r.ok) { setErrors(r.errors); return; }
    const own = { ...(doc ? {} : pictures), ...(await readPictures(r.missing, photos)) };
    setPictures(own);
    if (doc && r.missing.every((n) => own[n])) finish(r, own);
  };
  const format = FORMATS.find((f) => f.id === props.format.id) ?? FORMATS[0];
  const prompt = chatPrompt({ about: props.about, format: format.video!.formats[0], seconds: props.seconds });
  const open = (text = answer) => {
    const r = readSceneText(text);
    if (r.ok) finish(r, pictures); else setErrors(r.errors);
  };
  return (
    <div className={`start-form chat-step${dropping ? ' dropping' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDropping(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setDropping(false); void addFiles([...e.dataTransfer.files]); } }}>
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
        <h3 id="chat-answer-h">2. Add its answer</h3>
        <div className="chat-row">
          <label className="btn file-btn">Upload its .json file
            <input type="file" accept=".json,.txt,.md,application/json,text/plain" onChange={(e) => { void addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
          </label>
          <span className="start-note" aria-live="polite">{fileName ? `Added ${fileName}.` : 'or drop the file here, when your AI gives you one.'}</span>
        </div>
        <label htmlFor="chat-answer">Or paste its whole answer</label>
        <textarea id="chat-answer" className="notes-text" rows={6} value={answer} spellCheck={false} placeholder="The whole answer, or just its block of JSON"
          onChange={(e) => { setAnswer(e.target.value); setErrors([]); setFileName(''); }} aria-invalid={errors.length > 0} aria-describedby={errors.length ? 'chat-errors' : undefined} />
        {errors.length > 0 && (
          <div id="chat-errors" className="chat-errors" role="alert">
            <p>That answer has {errors.length === 1 ? 'a problem' : `${errors.length} problems`}. Copy this back to your AI, then add its new answer:</p>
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
        </section>
      )}
      {pictureError && <p className="issue-error" role="alert">{pictureError}</p>}
      <p className="start-note">This makes videos from words, colours and your own pictures. For voice-overs, stock footage and the AI checking its own work, use an agent with the free AI Dev Kit.</p>
      <div className="start-actions">
        <button type="button" className="btn" onClick={props.onBack}>Back</button>
        <button type="button" className="btn primary" disabled={!answer.trim()} onClick={() => open()}>Open it</button>
      </div>
    </div>
  );
}
