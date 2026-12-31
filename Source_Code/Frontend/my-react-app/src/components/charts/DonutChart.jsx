import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { formatNumber } from '../../utils/format'

export default function DonutChart({ data, centerValue, centerLabel = 'Total', height = 220 }) {
  const clean = data.filter((d) => d.value > 0)
  const total = data.reduce((t, d) => t + d.value, 0)
  return (
    <div>
      <div className="donut-wrap" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={clean.length ? clean : [{ name: 'No data', value: 1, color: '#e8edf4' }]}
              dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={clean.length > 1 ? 3 : 0}
              stroke="none" animationDuration={700} cornerRadius={5}
            >
              {(clean.length ? clean : [{ color: '#e8edf4' }]).map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            {clean.length > 0 && <Tooltip formatter={(v, n) => [formatNumber(v), n]} contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 13 }} />}
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <b>{formatNumber(centerValue ?? total)}</b>
          <span>{centerLabel}</span>
        </div>
      </div>
      <div className="legend">
        {data.map((d) => <span key={d.name}><i style={{ background: d.color }} />{d.name} · {formatNumber(d.value)}</span>)}
      </div>
    </div>
  )
}
