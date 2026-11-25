/** Clean axis steps (charts.md 4: four to six gridlines). */
export function niceMax(max: number): { max: number; step: number; ticks: number[] } {
  if (!Number.isFinite(max) || max <= 0) return { max: 4, step: 1, ticks: [0, 1, 2, 3, 4] };
  const rough = max / 5;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const f = rough / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { max: top, step, ticks };
}

export const linear = (domain: [number, number], range: [number, number]) => (v: number) => {
  const span = domain[1] - domain[0] || 1;
  return range[0] + ((v - domain[0]) / span) * (range[1] - range[0]);
};

/** Keeps the first and last label and thins the rest so labels never rotate or overlap (charts.md 4). */
export function thinIndexes(count: number, fit: number): number[] {
  if (count <= 0) return [];
  if (count <= fit) return Array.from({ length: count }, (_, i) => i);
  const stride = Math.ceil((count - 1) / (fit - 1));
  const out: number[] = [];
  for (let i = 0; i < count - 1; i += stride) out.push(i);
  if (out[out.length - 1] !== count - 1) {
    if (count - 1 - out[out.length - 1] < stride) out.pop();
    out.push(count - 1);
  }
  return out;
}
