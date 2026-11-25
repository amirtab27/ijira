import { useMemo } from 'react';
import { t } from '../../../i18n';
import styles from '../reports.module.css';
import { ChartSurface, MIN_PLOT_WIDTH, useWidth, type ChartColumn, type ChartRow, type DrillTarget } from './ChartSurface';
import { linear, niceMax, thinIndexes } from './scale';

export interface XYSeries {
  id: string;
  name: string;
  /** A CSS colour: always a token variable. */
  color: string;
  values: Array<number | null>;
  dashed?: boolean;
  step?: boolean;
  marker?: 'circle' | 'square' | 'none';
  /** Value as shown in the tooltip, the table and the live region. */
  format: (v: number) => string;
  drill?: (index: number) => DrillTarget | undefined;
  endLabel?: string;
}
export interface XYMarker { xIndex: number; type: 'added' | 'removed' | 'estimate'; label: string; name: string; drill?: DrillTarget }

const M = { left: 48, right: 16, top: 24, bottom: 40 };

/** Lines, step lines and stacked areas over an x axis of days or periods (charts.md 4). */
export function XYChart({ labelledBy, summary, xs, series, stacked, yTitle, tickFormat, height, today, markers, onDrill, active, onActive, endLabelSpace = 0, referenceX, minWidth = MIN_PLOT_WIDTH }: {
  labelledBy: string; summary: string;
  xs: Array<{ key: string; label: string; title: string; nonWorking?: boolean }>;
  series: XYSeries[]; stacked?: boolean; yTitle: string; tickFormat: (v: number) => string; height: number; today?: number | null;
  markers?: XYMarker[]; onDrill: (t: DrillTarget) => void; active?: number | null; onActive?: (c: number | null) => void; endLabelSpace?: number;
  referenceX?: { index: number; label: string } | null; /** A gadget is narrower than a report page. */ minWidth?: number;
}) {
  const [wrapRef, avail] = useWidth();
  const width = Math.max(avail, minWidth);
  const left = M.left;
  const right = M.right + endLabelSpace;
  const plotW = width - left - right;
  const plotH = height - M.top - M.bottom;
  const n = xs.length;
  const xAt = (i: number) => (n <= 1 ? left + plotW / 2 : left + (i / (n - 1)) * plotW);
  const cum = useMemo(() => {
    if (!stacked) return null;
    const acc: number[] = Array.from({ length: n }, () => 0);
    return series.map((s) => s.values.map((v, i) => { acc[i] += v ?? 0; return acc[i]; }));
  }, [series, stacked, n]);
  const top = stacked ? Math.max(0, ...(cum?.[cum.length - 1] ?? [0])) : Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  const { max, ticks } = niceMax(top);
  const y = linear([0, max], [top0(height), M.top]);
  function top0(h: number) { return h - M.bottom; }
  const base = height - M.bottom;
  const colW = n > 1 ? plotW / (n - 1) : plotW;
  const labelIdx = thinIndexes(n, Math.max(2, Math.floor(plotW / 72)));

  const pathFor = (values: Array<number | null>, s: XYSeries, offsets?: number[]) => {
    let d = '';
    let prev: { x: number; y: number } | null = null;
    values.forEach((v, i) => {
      if (v === null) { prev = null; return; }
      const px = xAt(i);
      const py = y(v + (offsets ? offsets[i] ?? 0 : 0));
      if (!prev) d += `M${px},${py}`;
      else d += s.step ? `L${px},${prev.y}L${px},${py}` : `L${px},${py}`;
      prev = { x: px, y: py };
    });
    return d;
  };

  const columns: ChartColumn[] = xs.map((x, i) => {
    const rows: ChartRow[] = [];
    series.forEach((s, si) => {
      const v = s.values[i];
      if (v === null || v === undefined) return;
      rows.push({ name: s.name, color: s.color, dashed: s.dashed, value: s.format(v), y: y(stacked ? cum?.[si]?.[i] ?? v : v), drill: s.drill?.(i) });
    });
    (markers ?? []).filter((m) => m.xIndex === i).forEach((m) => rows.push({ name: m.name, color: 'var(--color-chart-scope)', value: m.label, y: base - 8, drill: m.drill }));
    return { key: x.key, title: x.title + (x.nonWorking ? ` (${t('reports.nonWorkingDay')})` : ''), x: xAt(i), rows };
  }).filter((c) => c.rows.length > 0);

  return (
    <div ref={wrapRef} className={styles.plotScroll}>
      <ChartSurface labelledBy={labelledBy} summary={summary} width={width} height={height} columns={columns} onDrill={onDrill} active={active} onActive={onActive} pick={stacked ? 'band' : 'nearest'}>
        {xs.map((x, i) => (x.nonWorking ? <rect key={`nw${x.key}`} x={xAt(i) - colW / 2} y={M.top} width={colW} height={plotH} style={{ fill: 'var(--color-chart-non-working)' }} /> : null))}
        {ticks.map((tk) => (
          <g key={`t${tk}`}>
            <line x1={left} x2={width - right} y1={y(tk)} y2={y(tk)} className={styles.grid} />
            <text x={left - 8} y={y(tk) + 4} textAnchor="end" className={styles.axisText}>{tickFormat(tk)}</text>
          </g>
        ))}
        <text x={left} y={12} className={styles.axisTitle}>{yTitle}</text>
        <line x1={left} x2={width - right} y1={base} y2={base} className={styles.baseline} />
        {labelIdx.map((i) => <text key={`x${xs[i].key}`} x={xAt(i)} y={base + 20} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className={styles.axisText}>{xs[i].label}</text>)}
        {today !== null && today !== undefined && today >= 0 && (
          <g><line x1={xAt(today)} x2={xAt(today)} y1={M.top} y2={base} className={styles.hairline} /><text x={xAt(today)} y={M.top - 6} textAnchor="middle" className={styles.axisText}>{t('reports.today')}</text></g>
        )}
        {referenceX && (
          <g><line x1={xAt(referenceX.index)} x2={xAt(referenceX.index)} y1={M.top} y2={base} className={styles.hairline} /><text x={xAt(referenceX.index)} y={M.top - 6} textAnchor="middle" className={styles.axisText}>{referenceX.label}</text></g>
        )}
        {stacked && cum && series.map((s, si) => {
          const upper = s.values.map((_, i) => `${xAt(i)},${y(cum[si][i])}`);
          const lower = s.values.map((_, i) => `${xAt(i)},${y(si === 0 ? 0 : cum[si - 1][i])}`).reverse();
          return (
            <g key={s.id}>
              <polygon points={[...upper, ...lower].join(' ')} style={{ fill: s.color, stroke: 'var(--color-surface-default)', strokeWidth: 2 }} />
              <polyline points={upper.join(' ')} fill="none" style={{ stroke: s.color, strokeWidth: 2 }} />
            </g>
          );
        })}
        {!stacked && series.map((s) => {
          const d = pathFor(s.values, s);
          const last = (() => { for (let i = s.values.length - 1; i >= 0; i -= 1) if (s.values[i] !== null) return i; return -1; })();
          const showAll = s.marker && s.marker !== 'none' && n <= 14;
          return (
            <g key={s.id}>
              <path d={d} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={s.dashed ? '6 4' : undefined} style={{ stroke: s.color, strokeWidth: 2 }} />
              {(showAll ? s.values.map((_, i) => i) : last >= 0 ? [last] : []).map((i) => (s.values[i] === null ? null : s.marker === 'square'
                ? <rect key={`m${s.id}${i}`} x={xAt(i) - 4} y={y(s.values[i] as number) - 4} width={8} height={8} style={{ fill: s.color, stroke: 'var(--color-surface-default)', strokeWidth: 2 }} />
                : <circle key={`m${s.id}${i}`} cx={xAt(i)} cy={y(s.values[i] as number)} r={4} style={{ fill: s.color, stroke: 'var(--color-surface-default)', strokeWidth: 2 }} />))}
              {s.endLabel && last >= 0 && <text x={xAt(last) + 10} y={y(s.values[last] as number) + 4} className={styles.valueText}>{s.endLabel}</text>}
            </g>
          );
        })}
        {(markers ?? []).map((m) => {
          // Added and removed on one day sit side by side, with their labels one above the other (DEF-024).
          const same = (markers ?? []).filter((o) => o.xIndex === m.xIndex);
          const k = same.indexOf(m);
          const cx = xAt(m.xIndex) + (same.length > 1 ? (k === 0 ? -9 : 9) : 0);
          const cy = base - 8;
          const shape = m.type === 'added' ? `${cx},${cy - 6} ${cx + 6},${cy + 5} ${cx - 6},${cy + 5}` : m.type === 'removed' ? `${cx - 6},${cy - 5} ${cx + 6},${cy - 5} ${cx},${cy + 6}` : `${cx},${cy - 6} ${cx + 6},${cy} ${cx},${cy + 6} ${cx - 6},${cy}`;
          return (
            <g key={`${m.type}${m.xIndex}`}>
              <polygon points={shape} style={{ fill: 'var(--color-chart-scope)' }} />
              <text x={cx} y={cy - 12 - (same.length > 1 ? k * 14 : 0)} textAnchor="middle" className={styles.valueText}>{m.label}</text>
            </g>
          );
        })}
      </ChartSurface>
    </div>
  );
}
