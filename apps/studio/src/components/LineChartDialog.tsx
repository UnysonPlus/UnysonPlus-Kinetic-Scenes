import { useEffect, useMemo, useRef, useState } from 'react';
import type { Scene } from '@unysonplus/scene-player/types';
import { CHART_DEFAULTS, addLineChart, autoSeconds, parseChartData } from '../lib/lineChart';
import { kitify } from './KitLink';

const SAMPLE = 'Jan 12\nFeb 18\nMar 15\nApr 22\nMay 30\nJun 28\nJul 35\nAug 41\nSep 39\nOct 48\nNov 55\nDec 63';

/**
 * Tools › Line chart from numbers: paste numbers, get a chart that draws itself, with a dot riding the tip, each value
 * popping up as the line reaches it, and the view following the tip when there are more points than fit. Everything is
 * ordinary layers and clips, so it stays editable and Undo takes it back.
 */
export function LineChartDialog(props: { open: boolean; scene: Scene; at: number; onClose: () => void; onScene: (scene: Scene, note: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState(SAMPLE);
  const [title, setTitle] = useState('');
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [color, setColor] = useState(CHART_DEFAULTS.color);
  const [chosen, setSeconds] = useState(0); // 0 = suits the number of points
  const [across, setAcross] = useState(CHART_DEFAULTS.window);
  const [fromZero, setFromZero] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) { d.showModal(); setError(''); }
    if (!props.open && d.open) d.close();
  }, [props.open]);

  const points = useMemo(() => parseChartData(data), [data]);
  const seconds = chosen || autoSeconds(Math.max(2, points.length));
  const go = () => {
    setError('');
    try {
      const r = addLineChart(props.scene, { points, title: title.trim() || undefined, prefix, suffix, color, seconds, window: across, fromZero, at: props.at });
      const follows = r.chart.follows ? ', and the view follows the line as it draws' : '';
      props.onScene(r.scene, `A line chart of ${points.length} points draws from ${props.at} s for ${seconds} s${follows}. It is ordinary layers and clips: Undo takes it back.`);
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <dialog ref={ref} className="export addons" aria-labelledby="chart-title" onClose={props.onClose}
      onClick={(e) => { if (e.target === ref.current) props.onClose(); }}>
      <div className="export-inner">
        <header className="export-head">
          <h2 id="chart-title">Line chart from numbers</h2>
          <button type="button" className="icon-link" aria-label="Close" onClick={props.onClose}>×</button>
        </header>
        <p className="addons-intro">
          Paste your numbers, one a line: a label, then the value (a spreadsheet's two columns work too). The line draws itself
          from the playhead, a dot rides its tip and each value pops up as the line reaches it.
        </p>
        <label className="field">Numbers ({points.length} read)
          <textarea rows={7} value={data} onChange={(e) => setData(e.target.value)} spellCheck={false} />
        </label>
        <div className="start-pair">
          <label>Title
            <input type="text" value={title} placeholder="Monthly sales" onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>Line colour
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </label>
        </div>
        <div className="start-pair">
          <label>Before each value
            <input type="text" value={prefix} placeholder="$" onChange={(e) => setPrefix(e.target.value)} />
          </label>
          <label>After each value
            <input type="text" value={suffix} placeholder="k, %" onChange={(e) => setSuffix(e.target.value)} />
          </label>
        </div>
        <div className="start-pair">
          <label>Drawing time ({seconds} s{chosen ? '' : ', suits the points'})
            <input type="range" min={1} max={20} step={0.5} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} />
          </label>
          <label>Points across ({across >= points.length ? 'all' : across})
            <input type="range" min={3} max={Math.max(3, Math.min(20, points.length))} step={1} value={Math.min(across, Math.max(3, points.length))} onChange={(e) => setAcross(Number(e.target.value))} />
          </label>
        </div>
        <label className="start-again"><input type="checkbox" checked={fromZero} onChange={(e) => setFromZero(e.target.checked)} /> Start the values at zero</label>
        {error && <p className="export-warn" role="alert">{kitify(error)}</p>}
        <div className="export-row">
          <button type="button" className="btn small primary" disabled={points.length < 2} onClick={go}>Add the chart</button>
        </div>
      </div>
    </dialog>
  );
}
