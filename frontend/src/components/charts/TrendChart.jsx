import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import ChartTooltip from './ChartTooltip';
import { compactPeso } from './chartUtils';

const axis = { stroke: 'var(--chart-axis)', fontSize: 11, tickLine: false, axisLine: false };

// One peso axis only. series: [{ key, name, color }]
// kind 'line' for change over time, 'bar' for side-by-side comparison per period.
// stacked (bars only): parts of one total per period, with a 2px gap between parts.
export default function TrendChart({ data, xKey, xFormatter, tooltipLabel, series, kind = 'line', height = 240, stacked = false }) {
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
          <AreaChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <defs>
              {series.map((s) => (
                <linearGradient key={s.key} id={`fill-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={s.color} stopOpacity={0.28} />
                  <stop offset="1" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            {common}
            {series.map((s) => (
              <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.5}
                fill={`url(#fill-${s.key})`} dot={false}
                activeDot={{ r: 5, stroke: 'var(--chart-surface)', strokeWidth: 2 }} isAnimationActive={false} />
            ))}
          </AreaChart>
        ) : (
          <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barGap={2} barCategoryGap="25%">
            {common}
            {series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} isAnimationActive={false}
                {...(stacked
                  ? { stackId: 'total', stroke: 'var(--chart-surface)', strokeWidth: 2, maxBarSize: 28, radius: i === series.length - 1 ? [4, 4, 0, 0] : 0 }
                  : { radius: [4, 4, 0, 0], maxBarSize: 22 })} />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
