import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

/** Single-series bar chart. Each datum may carry its own `color`. */
export default function BarCard({ data, xKey = 'name', yKey = 'value', color = '#2563eb', height = 240, layout = 'horizontal', valueFormatter }) {
  const vertical = layout === 'vertical'
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={layout} margin={{ top: 8, right: 8, left: vertical ? 8 : -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={vertical} horizontal={!vertical} />
          {vertical ? (
            <>
              <XAxis type="number" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
              <YAxis type="category" dataKey={xKey} width={110} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
            </>
          ) : (
            <>
              <XAxis dataKey={xKey} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
            </>
          )}
          <Tooltip cursor={{ fill: 'rgba(37,99,235,0.06)' }} formatter={valueFormatter ? (v) => valueFormatter(v) : undefined} contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 13 }} />
          <Bar dataKey={yKey} radius={vertical ? [0, 6, 6, 0] : [6, 6, 0, 0]} maxBarSize={38} animationDuration={700}>
            {data.map((d, i) => <Cell key={i} fill={d.color || color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
