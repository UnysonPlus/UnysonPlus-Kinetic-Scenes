import type { LintIssue } from '@unysonplus/scene-player/lint';
import type { LayoutIssue } from '@unysonplus/scene-player/layout';

/**
 * Check scene: what could be better about the scene, with a one-click fix where there is a sure one.
 * The same checks run on everything the AI makes, so this list is also where refining an AI scene
 * starts. Check the layout measures the stage itself at the moment each part has landed.
 */
export function CheckPanel(props: {
  issues: LintIssue[];
  /** A line about the scene as a whole (its 3D weight), shown above the list. */
  note?: string | null;
  aiReady: boolean;
  onFix: (issue: LintIssue) => void;
  onFixAll: () => void;
  onShow: (issue: LintIssue) => void;
  onAskAi: () => void;
  layout: { running: boolean; issues: LayoutIssue[]; done: boolean; note?: string };
  onCheckLayout: () => void;
  onShowLayout: (issue: LayoutIssue) => void;
}) {
  const { issues } = props;
  // A promise the list below already reports (with its fix) is not said twice.
  const said = /must (be on screen by|stay up for|be gone by)/;
  const layout = { ...props.layout, issues: props.layout.issues.filter((i) => { const m = said.exec(i.message); return !m || !issues.some((o) => o.layerId === i.layerId && said.exec(o.message)?.[0] === m[0]); }) };
  const fixable = issues.filter((i) => i.fix).length;
  const total = issues.length + layout.issues.length;
  return (
    <div className="insp check">
      <div className="insp-head">
        <p className="insp-kicker">Check scene</p>
        <h2 className="insp-title-static">{total ? `${total} thing${total === 1 ? '' : 's'} to look at` : 'Nothing to fix'}</h2>
        <p className="insp-help">
          Timing, readability and layout rules from professional motion design: text stays up long enough to read, is big
          enough on every screen, stays on the stage, clips don't fight, and each sound effect sits on the move it goes with. A layer's timing promises (Inspector, Must be seen) are kept here too. Checked as you work.
        </p>
        {props.note && <p className="insp-help check-note">{props.note}</p>}
      </div>

      {total > 0 && (
        <div className="check-actions">
          {fixable > 1 && <button type="button" className="btn small" onClick={props.onFixAll}>Apply all {fixable} fixes</button>}
          <button type="button" className="btn small ai-btn" onClick={props.onAskAi} title={props.aiReady ? 'Ask the AI to fix these' : 'Opens AI assist (needs the AI Dev Kit)'}>
            <span aria-hidden="true">✦</span> Fix with AI
          </button>
        </div>
      )}

      <div className="check-layout">
        <div className="check-layout-head">
          <p className="insp-help">
            <strong>Layout.</strong> Measures the stage at the moment each part has landed: words on words, ticks far from
            their words, uneven or off-centre lists, words crowding a panel's edge. With the AI Dev Kit running it also
            looks at the picture: words too faint to read or hidden behind something, letters cut off by a mask, 3D or custom code that
            fails and draws nothing, stretches too heavy to play smoothly, every timing promise, fonts that did not load or lack a weight or a letter, and in a video a picture that stands still too long or beats that all look alike.
          </p>
          <button type="button" className="btn small" onClick={props.onCheckLayout} disabled={layout.running}>
            {layout.running ? 'Checking…' : layout.done ? 'Check again' : 'Check the layout'}
          </button>
        </div>
        {layout.note && <p className="insp-help check-note">{layout.note}</p>}
        {layout.done && !layout.issues.length && <p className="check-empty">The layout checks pass on this screen size.</p>}
        {layout.issues.length > 0 && (
          <ul className="check-list">
            {layout.issues.map((i) => (
              <li key={i.id} className={`check-item is-${i.severity}`}>
                <span className="check-dot" aria-label={i.severity === 'warn' ? 'Problem' : 'Suggestion'} />
                <div className="check-body">
                  <p>{i.message}</p>
                  <div className="check-row">
                    <button type="button" className="link-btn" onClick={() => props.onShowLayout(i)}>Show at {i.t} s</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ul className="check-list">
        {issues.map((i) => (
          <li key={i.id} className={`check-item is-${i.severity}`}>
            <span className="check-dot" aria-label={i.severity === 'warn' ? 'Problem' : 'Suggestion'} />
            <div className="check-body">
              <p>{i.message}</p>
              <div className="check-row">
                {i.layerId && <button type="button" className="link-btn" onClick={() => props.onShow(i)}>Show</button>}
                {i.fix && <button type="button" className="btn small" onClick={() => props.onFix(i)}>{i.fix.label}</button>}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {!total && !layout.done && <p className="check-empty">Every check passes. Run Check the layout, then play the scene once more on each screen size before you export.</p>}
    </div>
  );
}
