import { useState } from 'react';

/** Copies a text and says so; when the browser blocks it, says to copy it by hand. */
export function CopyButton(props: { text: string; label: string; primary?: boolean; onCopied?: () => void }) {
  const [state, setState] = useState<'' | 'done' | 'blocked'>('');
  return (
    <button type="button" className={`btn${props.primary ? ' primary' : ' small'}`} onClick={async () => {
      try { await navigator.clipboard.writeText(props.text); setState('done'); props.onCopied?.(); } catch { setState('blocked'); }
      setTimeout(() => setState(''), 2200);
    }}>{state === 'done' ? 'Copied' : state === 'blocked' ? 'Copying was blocked by the browser' : props.label}</button>
  );
}
