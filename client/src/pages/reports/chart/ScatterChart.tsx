import styles from '../reports.module.css';
import { ChartSurface, MIN_PLOT_WIDTH, useWidth, type ChartColumn, type DrillTarget } from './ChartSurface';
import { linear, niceMax } from './scale';

export interface Dot { key: string; t: number; y: number; title: string; value: string; drill: DrillTarget }

/** A dot per resolved work item over time (control chart). The average is dashed; an optional rolling line and band sit behind the dots. */
export function ScatterChart({ labelledBy, summary, dots, from, to, yTitle, tickFormat, average, averageLabel, rolling, band, xLabel, height = 360, onDrill }: {
  labelledBy: string; summary: string; dots: Dot[]; from: number; to: number; yTitle: string; tickFormat: (v: number) => string; average?: number | null; averageLabel?: string;
  rolling?: Array<{ t: number; y: number }>; band?: Array<{ t: number; lo: number; hi: number }> | null; xLabel: (t: number) => string; height?: number; onDrill: (t: DrillTarget) => void;
}) {
  const [wrapRef, avail] = useWidth();
  const width = Math.max(avail, MIN_PLOT_WIDTH);
  const left = 48;
  const right = 120;
  const top = 24;
  const base = height - 40;
  const plotW = width - left - right;
  const yMax = Math.max(0, ...dots.map((d) => d.y), average ?? 0, ...(band ?? []).map((b) => b.hi));
  const { max, ticks } = niceMax(yMax);
  const y = linear([0, max], [base, top]);
  const x = linear([from, to === from ? from + 1 : to], [left, left + plotW]);
  const columns: ChartColumn[] = [...dots].sort((a, b) => a.t - b.t || a.key.localeCompare(b.key)).map((d) => ({
    key: d.key, title: d.title, x: x(d.t), rows: [{ name: d.key, color: 'var(--color-chart-single)', value: d.value, y: y(d.y), drill: d.drill }],
  }));
  return (
    <div ref={wrapRef} className={styles.plotScroll}>
      <ChartSurface labelledBy={labelledBy} summary={summary} width={width} height={height} columns={columns} onDrill={onDrill} crosshair={false}>
        {ticks.map((tk) => (
          <g key={tk}><line x1={left} x2={width - right} y1={y(tk)} y2={y(tk)} className={styles.grid} /><text x={left - 8} y={y(tk) + 4} textAnchor="end" className={styles.axisText}>{tickFormat(tk)}</text></g>
        ))}
        <text x={left} y={12} className={styles.axisTitle}>{yTitle}</text>
        <line x1={left} x2={width - right} y1={base} y2={base} className={styles.baseline} />
        {[0, 1, 2, 3, 4].map((i) => { const tv = from + ((to - from) * i) / 4; return <text key={i} x={x(tv)} y={base + 20} textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'} className={styles.axisText}>{xLabel(tv)}</text>; })}
        {band && band.length > 1 && <polygon points={[...band.map((b) => `${x(b.t)},${y(b.hi)}`), ...[...band].reverse().map((b) => `${x(b.t)},${y(b.lo)}`)].join(' ')} style={{ fill: 'var(--color-chart-band)', opacity: 0.1 }} />}
        {average !== null && average !== undefined && (
          <g><line x1={left} x2={width - right} y1={y(average)} y2={y(average)} strokeDasharray="6 4" style={{ stroke: 'var(--color-chart-guideline)', strokeWidth: 2 }} /><text x={width - right + 8} y={y(average) + 4} className={styles.valueText}>{averageLabel}</text></g>
        )}
        {rolling && rolling.length > 1 && <polyline points={rolling.map((r) => `${x(r.t)},${y(r.y)}`).join(' ')} fill="none" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: 'var(--color-chart-series-2)', strokeWidth: 2 }} />}
        {dots.map((d) => <circle key={d.key} cx={x(d.t)} cy={y(d.y)} r={4} style={{ fill: 'var(--color-chart-single)', stroke: 'var(--color-surface-default)', strokeWidth: 2 }} />)}
      </ChartSurface>
    </div>
  );
}
