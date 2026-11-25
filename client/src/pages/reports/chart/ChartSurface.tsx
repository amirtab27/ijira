import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { t } from '../../../i18n';
import styles from '../reports.module.css';

/** What a mark opens (charts.md 5): a list of work items, by key or by query. */
export interface DrillTarget {
  title: string;
  /** Item keys, possibly cut at 500 by the API. */
  keys?: string[];
  query?: string | null;
  count: number;
  /** The statistic for the header ("12 story points, 8 work items"), already formatted. */
  detail?: string;
  /** One work item: opens its side panel instead of a list (control chart). */
  single?: string;
  /** The keys come from a request made when the mark is opened (cumulative flow bands). Needs `loadKey` to cache by. */
  load?: () => Promise<{ keys: string[]; count: number; truncated?: boolean }>;
  loadKey?: string;
}

export interface ChartRow {
  name: string;
  color: string;
  dashed?: boolean;
  value: string;
  y: number;
  /** Where the focus ring sits when the mark isn't on the column's x (horizontal bars). */
  x?: number;
  drill?: DrillTarget;
}
export interface ChartColumn {
  key: string;
  /** First line of the tooltip and start of the live sentence. */
  title: string;
  x: number;
  rows: ChartRow[];
}

/** Width of the container, kept up to date. */
export function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setWidth(Math.max(320, Math.floor(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

export const MIN_PLOT_WIDTH = 560;

/**
 * One keyboard control around a plot (charts.md 6.1): Left and Right walk the x positions, Up and Down the series
 * at that x, Home and End the ends, Enter or Space drills, Esc hides the tooltip. The marks are aria-hidden;
 * a live region speaks each move and the data table carries the numbers.
 */
export function ChartSurface({ labelledBy, summary, width, height, columns, onDrill, children, active, onActive, crosshair = true, pick = 'nearest', hitColumn }: {
  labelledBy: string; summary: string; width: number; height: number; columns: ChartColumn[]; onDrill: (target: DrillTarget) => void; children: ReactNode; crosshair?: boolean;
  /** The focused column, shared with the data table's row highlight. */
  active?: number | null; onActive?: (column: number | null) => void;
  /** Which mark of a column the pointer means: the nearest one, or the band it is inside (stacked areas and bars). */
  pick?: 'nearest' | 'band';
  /** Maps a point (in the plot's own coordinates) to a column, for shapes where x alone does not decide (a donut). */
  hitColumn?: (x: number, y: number) => number | null;
}) {
  const [pos, setPos] = useState<{ col: number; row: number } | null>(null);
  const [tooltipOn, setTooltipOn] = useState(true);
  const summaryId = useId();
  const liveId = useId();
  const col = pos ? columns[pos.col] : undefined;
  const row = col ? col.rows[Math.min(pos?.row ?? 0, col.rows.length - 1)] : undefined;
  useEffect(() => { onActive?.(pos ? pos.col : null); }, [pos, onActive]);
  useEffect(() => { if (active !== undefined && active !== null && active !== pos?.col) setPos({ col: active, row: 0 }); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const sentence = col ? `${col.title}. ${col.rows.map((r) => `${r.name} ${r.value}`).join('. ')}.` : '';
  const move = (dc: number, dr: number) => {
    if (columns.length === 0) return;
    setTooltipOn(true);
    setPos((p) => {
      if (!p) return { col: dc < 0 ? columns.length - 1 : 0, row: 0 };
      const nc = Math.min(columns.length - 1, Math.max(0, p.col + dc));
      const rows = columns[nc].rows.length;
      return { col: nc, row: Math.min(rows - 1, Math.max(0, p.row + dr)) };
    });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowRight': e.preventDefault(); move(1, 0); break;
      case 'ArrowLeft': e.preventDefault(); move(-1, 0); break;
      case 'ArrowDown': e.preventDefault(); move(0, 1); break;
      case 'ArrowUp': e.preventDefault(); move(0, -1); break;
      case 'Home': e.preventDefault(); setTooltipOn(true); setPos({ col: 0, row: 0 }); break;
      case 'End': e.preventDefault(); setTooltipOn(true); setPos({ col: columns.length - 1, row: 0 }); break;
      case 'Enter': case ' ': if (row?.drill) { e.preventDefault(); onDrill(row.drill); } break;
      case 'Escape': if (tooltipOn && pos) { e.stopPropagation(); setTooltipOn(false); } break;
      default:
    }
  };
  const nearest = (clientX: number, rect: DOMRect): number => {
    const x = clientX - rect.left;
    let best = 0;
    let bd = Infinity;
    columns.forEach((c, i) => { const d = Math.abs(c.x - x); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  /** The mark under the pointer: in a stacked chart the band it is inside, otherwise the nearest tip (DEF-028). */
  const rowAt = (colIndex: number, clientX: number, clientY: number, rect: DOMRect): number => {
    const rows = columns[colIndex].rows;
    if (rows.length <= 1) return 0;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    if (pick === 'band') {
      // Rows run bottom to top (or left to right). The band holding the pointer is the one whose far edge is the first beyond it.
      if (rows.every((r) => r.x !== undefined)) { const i = rows.findIndex((r) => (r.x as number) >= px); return i < 0 ? rows.length - 1 : i; }
      let best = -1;
      rows.forEach((r, i) => { if (r.y <= py && (best < 0 || r.y > rows[best].y)) best = i; });
      if (best >= 0) return best;
      return rows.reduce((top, r, i) => (r.y < rows[top].y ? i : top), 0);
    }
    return rows.reduce((b, r, i) => (Math.abs(r.y - py) < Math.abs(rows[b].y - py) ? i : b), 0);
  };
  const locate = (e: { clientX: number; clientY: number; currentTarget: HTMLDivElement }): { col: number; row: number } | null => {
    const rect = e.currentTarget.getBoundingClientRect();
    const col = hitColumn ? hitColumn(e.clientX - rect.left, e.clientY - rect.top) : nearest(e.clientX, rect);
    if (col === null || col < 0 || col >= columns.length) return null;
    return { col, row: rowAt(col, e.clientX, e.clientY, rect) };
  };
  return (
    <div
      className={styles.surface} style={{ width, height }} role="group" tabIndex={0} aria-roledescription={t('reports.chartRole')} aria-labelledby={labelledBy} aria-describedby={summaryId}
      onKeyDown={onKeyDown}
      onPointerMove={(e) => { if (columns.length) { setTooltipOn(true); setPos(locate(e)); } }}
      onPointerLeave={() => setPos(null)}
      onClick={(e) => { const at = columns.length ? locate(e) : null; const drill = at ? columns[at.col].rows[at.row]?.drill : undefined; if (drill) onDrill(drill); }}
    >
      <span id={summaryId} className="sr-only">{summary}</span>
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        {children}
        {col && crosshair && <line x1={col.x} x2={col.x} y1={0} y2={height - 40} className={styles.crosshair} />}
        {col && row && <circle cx={row.x ?? col.x} cy={row.y} r={6} className={styles.focusRing} />}
      </svg>
      {col && tooltipOn && (
        <div className={styles.tooltip} style={{ left: Math.min(width - 292, Math.max(8, col.x + 12)), top: 8 }} aria-hidden="true">
          <div className={styles.tooltipTitle}>{col.title}</div>
          {col.rows.map((r, i) => (
            <div key={`${r.name}${i}`} className={styles.tooltipRow}>
              <span className={r.dashed ? styles.sampleDashed : styles.sample} style={{ background: r.dashed ? undefined : r.color, borderColor: r.color }} />
              <span>{r.name}</span><span className={styles.tooltipValue}>{r.value}</span>
            </div>
          ))}
        </div>
      )}
      <div id={liveId} className="sr-only" aria-live="polite">{sentence}</div>
    </div>
  );
}
