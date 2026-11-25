import styles from '../reports.module.css';
import { ChartSurface, type ChartColumn, type DrillTarget } from './ChartSurface';

export interface Slice { key: string; label: string; count: number; color: string; hatched?: boolean; share: string; drill?: DrillTarget }

const point = (cx: number, cy: number, angle: number, r: number) => ({ x: cx + r * Math.sin(angle), y: cy - r * Math.cos(angle) });

/** A donut, slices clockwise from 12 o'clock in the field's natural order (general-reports.md 7). */
export function DonutChart({ labelledBy, summary, slices, total, centerLabel, onDrill, activeKey, size = 340 }: {
  labelledBy: string; summary: string; slices: Slice[]; total: number; centerLabel: string; onDrill: (t: DrillTarget) => void; activeKey?: string | null; /** Outer size in px: 340 on a report, about 160 in a gadget. */ size?: number;
}) {
  const SIZE = size;
  const CX = SIZE / 2;
  const CY = SIZE / 2;
  const R = SIZE * 0.44;
  const R_IN = R * 0.55;
  let acc = 0;
  const arcs = slices.map((s) => {
    const a0 = (acc / Math.max(1, total)) * Math.PI * 2;
    acc += s.count;
    const a1 = (acc / Math.max(1, total)) * Math.PI * 2;
    return { s, a0, a1 };
  });
  // The slice under a point: by angle clockwise from 12 o'clock, and only on the ring.
  const hit = (x: number, y: number): number | null => {
    const dx = x - CX;
    const dy = y - CY;
    const r = Math.hypot(dx, dy);
    if (r < R_IN || r > R) return null;
    const angle = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
    const i = arcs.findIndex((a) => angle >= a.a0 && angle < a.a1);
    return i < 0 ? arcs.length - 1 : i;
  };
  const columns: ChartColumn[] = arcs.map(({ s, a0, a1 }) => {
    const mid = (a0 + a1) / 2;
    const p = point(CX, CY, mid, (R + R_IN) / 2);
    return { key: s.key, title: s.label, x: p.x, rows: [{ name: s.label, color: s.color, value: `${s.count} (${s.share})`, y: p.y, x: p.x, drill: s.drill }] };
  });
  return (
    <ChartSurface labelledBy={labelledBy} summary={summary} width={SIZE} height={SIZE} columns={columns} onDrill={onDrill} crosshair={false} hitColumn={hit}>
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" style={{ fill: 'var(--color-chart-other)' }} /><line x1="0" y1="0" x2="0" y2="6" style={{ stroke: 'var(--color-surface-default)', strokeWidth: 2 }} /></pattern>
      </defs>
      {arcs.length === 1 ? (
        <path d={`M${CX},${CY - R} A${R},${R} 0 1 1 ${CX - 0.01},${CY - R} L${CX - 0.01},${CY - R_IN} A${R_IN},${R_IN} 0 1 0 ${CX},${CY - R_IN} Z`} style={{ fill: arcs[0].s.hatched ? 'url(#hatch)' : arcs[0].s.color }} />
      ) : arcs.map(({ s, a0, a1 }) => {
        const p0 = point(CX, CY, a0, R); const p1 = point(CX, CY, a1, R); const q1 = point(CX, CY, a1, R_IN); const q0 = point(CX, CY, a0, R_IN);
        const large = a1 - a0 > Math.PI ? 1 : 0;
        return <path key={s.key} d={`M${p0.x},${p0.y} A${R},${R} 0 ${large} 1 ${p1.x},${p1.y} L${q1.x},${q1.y} A${R_IN},${R_IN} 0 ${large} 0 ${q0.x},${q0.y} Z`} style={{ fill: s.hatched ? 'url(#hatch)' : s.color, stroke: 'var(--color-surface-default)', strokeWidth: 2, opacity: activeKey && activeKey !== s.key ? 0.55 : 1 }} />;
      })}
      <text x={CX} y={CY + 4} textAnchor="middle" className={styles.donutNumber} style={size < 240 ? { fontSize: 'var(--font-style-section-title-size)' } : undefined}>{total}</text>
      <text x={CX} y={CY + (size < 240 ? 18 : 24)} textAnchor="middle" className={styles.axisText}>{centerLabel}</text>
    </ChartSurface>
  );
}
