export default function Chips({ options, value, onChange }) {
  return (
    <div className="chips" role="group">
      {options.map((o) => (
        <button key={o.value} type="button" className={`chip ${value === o.value ? 'active' : ''}`} onClick={() => onChange(o.value)}>
          {o.label}{o.count != null && <span style={{ opacity: 0.7 }}>{o.count}</span>}
        </button>
      ))}
    </div>
  )
}
