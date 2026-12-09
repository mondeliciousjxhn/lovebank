import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import ChartTooltip from './ChartTooltip';
import { compactPeso } from './chartUtils';

const axis = { stroke: 'var(--chart-axis)', fontSize: 11, tickLine: false, axisLine: false };

// One peso axis only. series: [{ key, name, color }]
// kind 'line' for change over time, 'bar' for side-by-side comparison per period.
export default function TrendChart({ data, xKey, xFormatter, tooltipLabel, series, kind = 'line', height = 240 }) {
  const common = (
    <>
      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
      <XAxis dataKey={xKey} tickFormatter={xFormatter} {...axis} interval="preserveStartEnd" minTickGap={8} />
      <YAxis tickFormatter={compactPeso} {...axis} width={52} />
      <Tooltip
        content={<ChartTooltip labelFormatter={tooltipLabel} />}
        cursor={kind === 'line' ? { stroke: 'var(--chart-axis)', strokeDasharray: '3 3' } : { fill: 'var(--chart-grid)', opacity: 0.5 }}
      />
    </>
  );
  // Values arrive as strings ('1234.50'); charts need numbers.
  const rows = data.map((r) => {
    const out = { ...r };
    series.forEach((s) => { out[s.key] = Number(r[s.key]); });
    return out;
  });
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {kind === 'line' ? (
          <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            {common}
            {series.map((s) => (
              <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2}
                dot={false} activeDot={{ r: 4, stroke: 'var(--chart-surface)', strokeWidth: 2 }} isAnimationActive={false} />
            ))}
          </LineChart>
        ) : (
          <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barGap={2} barCategoryGap="25%">
            {common}
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]}
                maxBarSize={22} isAnimationActive={false} />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
