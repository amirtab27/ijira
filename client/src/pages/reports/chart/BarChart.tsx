import styles from '../reports.module.css';
import { ChartSurface, MIN_PLOT_WIDTH, useWidth, type ChartColumn, type DrillTarget } from './ChartSurface';
import { linear, niceMax, thinIndexes } from './scale';

export interface BarSeries {
  id: string;
  name: string;
  color: string;
  /** A null leaves the series out of that column: no bar, and no row in the tooltip or the spoken text. */
  values: Array<number | null>;
  format: (v: number) => string;
  drill?: (index: number) => DrillTarget | undefined;
  /** Print the value at the bar's tip. */
  tipLabel?: boolean;
  /** A shorter form of the value for the tip label. */
  tipFormat?: (v: number) => string;
  hatched?: boolean;
  /** A forecast: outlined with a dashed line and no fill. */
  dashed?: boolean;
}

/** Vertical or horizontal bars, grouped or stacked, at most 24 px thick (charts.md 4). */
export function BarChart({ labelledBy, summary, categories, series, stacked, horizontal, yTitle, tickFormat, height, labelWidth = 200, reference, marks, onDrill }: {
  labelledBy: string; summary: string; categories: Array<{ key: string; label: string; title: string }>; series: BarSeries[]; stacked?: boolean; horizontal?: boolean;
  yTitle: string; tickFormat: (v: number) => string; height?: number; labelWidth?: number; reference?: { value: number; label: string } | null; /** A tick per category in the horizontal chart, such as the original estimate. */ marks?: Array<number | null>; onDrill: (t: DrillTarget) => void;
}) {
  const [wrapRef, avail] = useWidth();
  const width = Math.max(avail, MIN_PLOT_WIDTH);
  const n = categories.length;
  const totals = categories.map((_, i) => (stacked ? series.reduce((a, s) => a + (s.values[i] ?? 0), 0) : Math.max(0, ...series.map((s) => s.values[i] ?? 0))));
  const { max, ticks } = niceMax(Math.max(0, ...totals, reference?.value ?? 0, ...(marks ?? []).map((m) => m ?? 0)));
  const th = 24;

  if (horizontal) {
    const rowH = 28;
    const top = 24;
    const left = labelWidth;
    const right = 56;
    const h = height ?? Math.max(240, top + n * rowH + 40);
    const plotW = width - left - right;
    const x = linear([0, max], [left, left + plotW]);
    const columns: ChartColumn[] = categories.map((c, i) => {
      const cy = top + i * rowH + rowH / 2;
      let acc = 0;
      const rows = series.flatMap((s) => { if (s.values[i] === null || s.values[i] === undefined) return []; const v = s.values[i] as number; const end = stacked ? acc + v : v; acc = end; return [{ name: s.name, color: s.color, value: s.format(v), y: cy, x: x(end), drill: v > 0 ? s.drill?.(i) : undefined }]; });
      return { key: c.key, title: c.title, x: x(totals[i]), rows };
    });
    return (
      <div ref={wrapRef} className={styles.plotScroll}>
        <ChartSurface labelledBy={labelledBy} summary={summary} width={width} height={h} columns={columns} onDrill={onDrill} crosshair={false} pick={stacked ? 'band' : 'nearest'}>
          {ticks.map((tk) => (
            <g key={tk}><line x1={x(tk)} x2={x(tk)} y1={top} y2={h - 40} className={styles.grid} /><text x={x(tk)} y={h - 22} textAnchor="middle" className={styles.axisText}>{tickFormat(tk)}</text></g>
          ))}
          <text x={left} y={12} className={styles.axisTitle}>{yTitle}</text>
          {categories.map((c, i) => {
            const cy = top + i * rowH + rowH / 2;
            let acc = 0;
            return (
              <g key={c.key}>
                <text x={left - 8} y={cy + 4} textAnchor="end" className={styles.axisText}>{c.label.length > 28 ? `${c.label.slice(0, 27)}…` : c.label}</text>
                {series.map((s) => {
                  const v = s.values[i] ?? 0;
                  const x0 = x(stacked ? acc : 0);
                  const x1 = x((stacked ? acc : 0) + v);
                  acc += v;
                  return v > 0 ? <rect key={s.id} x={x0} y={cy - th / 2} width={Math.max(0, x1 - x0 - (stacked ? 2 : 0))} height={th} rx={4} style={{ fill: s.color }} /> : null;
                })}
                {marks?.[i] !== null && marks?.[i] !== undefined && <line x1={x(marks[i] as number)} x2={x(marks[i] as number)} y1={cy - th / 2 - 3} y2={cy + th / 2 + 3} style={{ stroke: 'var(--color-text-primary)', strokeWidth: 2 }} />}
                <text x={x(Math.max(totals[i], marks?.[i] ?? 0)) + 8} y={cy + 4} className={styles.valueText}>{tickFormat(totals[i])}</text>
              </g>
            );
          })}
        </ChartSurface>
      </div>
    );
  }

  const left = 48;
  const right = 16;
  const top = 24;
  const h = height ?? 360;
  const plotW = width - left - right;
  const base = h - 40;
  const y = linear([0, max], [base, top]);
  const band = plotW / Math.max(1, n);
  const k = stacked ? 1 : series.length;
  const bw = Math.min(th, (band * 0.7) / k - 2);
  const labelIdx = thinIndexes(n, Math.max(2, Math.floor(plotW / 90)));
  const columns: ChartColumn[] = categories.map((c, i) => {
    const cx = left + band * i + band / 2;
    let acc = 0;
    return {
      key: c.key, title: c.title, x: cx,
      rows: series.flatMap((s) => { if (s.values[i] === null || s.values[i] === undefined) return []; const v = s.values[i] as number; const topv = stacked ? acc + v : v; acc = topv; return [{ name: s.name, color: s.color, value: s.format(v), y: y(topv), drill: v > 0 ? s.drill?.(i) : undefined }]; }),
    };
  });
  return (
    <div ref={wrapRef} className={styles.plotScroll}>
      <ChartSurface labelledBy={labelledBy} summary={summary} width={width} height={h} columns={columns} onDrill={onDrill} pick={stacked ? 'band' : 'nearest'}>
        {ticks.map((tk) => (
          <g key={tk}><line x1={left} x2={width - right} y1={y(tk)} y2={y(tk)} className={styles.grid} /><text x={left - 8} y={y(tk) + 4} textAnchor="end" className={styles.axisText}>{tickFormat(tk)}</text></g>
        ))}
        <text x={left} y={12} className={styles.axisTitle}>{yTitle}</text>
        <line x1={left} x2={width - right} y1={base} y2={base} className={styles.baseline} />
        {labelIdx.map((i) => <text key={categories[i].key} x={left + band * i + band / 2} y={base + 20} textAnchor="middle" className={styles.axisText}>{categories[i].label}</text>)}
        {categories.map((c, i) => {
          const cx = left + band * i + band / 2;
          let acc = 0;
          return (
            <g key={c.key}>
              {series.map((s, si) => {
                const v = s.values[i] ?? 0;
                if (v <= 0) { return null; }
                const x0 = stacked ? cx - bw / 2 : cx - (k * (bw + 2)) / 2 + si * (bw + 2);
                const yTop = y((stacked ? acc : 0) + v);
                const yBot = y(stacked ? acc : 0);
                acc += v;
                return (
                  <g key={s.id}>
                    <rect x={x0} y={yTop} width={bw} height={Math.max(0, yBot - yTop - (stacked ? 2 : 0))} rx={4} strokeDasharray={s.dashed ? '6 4' : undefined} style={s.dashed ? { fill: 'none', stroke: s.color, strokeWidth: 2 } : { fill: s.color }} />
                    {s.tipLabel && <text x={x0 + bw / 2} y={yTop - 6} textAnchor="middle" className={styles.valueText}>{(s.tipFormat ?? s.format)(v)}</text>}
                  </g>
                );
              })}
            </g>
          );
        })}
        {reference && (
          <g><line x1={left} x2={width - right} y1={y(reference.value)} y2={y(reference.value)} strokeDasharray="6 4" style={{ stroke: 'var(--color-chart-guideline)', strokeWidth: 2 }} /><text x={width - right} y={y(reference.value) - 6} textAnchor="end" className={styles.valueText}>{reference.label}</text></g>
        )}
      </ChartSurface>
    </div>
  );
}
