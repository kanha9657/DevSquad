import { useCallback, useEffect, useState } from 'react'
import { tasks as api } from '../../services/api'

export default function DepartmentTasks({ complaintId }) {
  const [data, setData] = useState({ tasks: [], departments: [] })
  const [msg, setMsg] = useState('')
  const [form, setForm] = useState({ title: '', departmentId: '', deadline: '', dep: '' })
  const [edit, setEdit] = useState({})
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api.list(complaintId).then(setData).catch((e) => setMsg(e.message)), [complaintId])
  useEffect(() => { load() }, [load])

  const run = async (request) => {
    setBusy(true)
    try {
      const r = await request()
      setMsg(r?.message || 'Saved')
      setEdit({})
      await load()
      return true
    } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }
  const act = (t, action) => run(() => api.act(t._id, { action, ...edit[t._id] }))
  const change = (id, key, value) => setEdit((s) => ({ ...s, [id]: { ...s[id], [key]: value } }))
  const create = async () => {
    const ok = await run(() => api.create({
      complaintId, title: form.title, departmentId: form.departmentId,
      deadline: form.deadline && new Date(form.deadline).toISOString(), dependsOn: form.dep ? [form.dep] : [],
    }))
    if (ok) setForm({ title: '', departmentId: '', deadline: '', dep: '' })
  }
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  const label = (t) => t.status === 'Open' ? (t.ready ? 'Ready' : 'Blocked') : t.status.replace('_', ' ')
  const options = data.departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)
  const row = { display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12, alignItems: 'center' }
  const field = { flex: '1 1 180px', minWidth: 0, height: 40, padding: '0 12px', border: '1px solid var(--border)', borderRadius: 10, font: 'inherit', background: 'transparent', color: 'inherit' }
  const tone = { Ready: '#2563eb', Blocked: '#dc2626', Escalated: '#dc2626', Completed: '#16a34a', 'In Progress': '#d97706' }
  const box = { border: '1px solid var(--border)', borderRadius: 12, padding: 14, marginTop: 12 }

  return (
    <section className="card" style={{ padding: 16, marginTop: 16 }}>
      <h3>Department Coordination</h3>
      {msg && <p role="status" className="small strong">{msg}</p>}
      {complaintId && (
        <div style={{ ...box, borderStyle: 'dashed' }}>
          <b>Add a new task</b>
          <div style={row}>
          <input style={field} aria-label="Task title" placeholder="New task title" value={form.title} onChange={set('title')} />
          <select style={field} aria-label="Department" value={form.departmentId} onChange={set('departmentId')}><option value="">Department…</option>{options}</select>
          <input style={field} aria-label="Deadline" type="datetime-local" value={form.deadline} onChange={set('deadline')} />
          <select style={field} aria-label="Waits for" value={form.dep} onChange={set('dep')}>
            <option value="">Can start now</option>{data.tasks.map((t) => <option key={t._id} value={t._id}>After: {t.title}</option>)}
          </select>
          <button className="btn btn-secondary" onClick={create} disabled={busy}>Add task</button>
          </div>
        </div>
      )}
      {!data.tasks.length && <p className="small muted">No linked tasks yet.</p>}
      {data.tasks.map((t) => (
        <div key={t._id} style={{ ...box, borderLeft: `4px solid ${tone[label(t)] || 'var(--border)'}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <b>{t.title}</b>
            <span className="small strong" style={{ color: tone[label(t)], border: '1px solid currentColor', borderRadius: 20, padding: '2px 10px', whiteSpace: 'nowrap' }}>{label(t)}</span>
          </div>
          <div className="small muted">
            {!complaintId && `${t.complaintId?.ticketId} · `}{t.departmentId?.name} · Owner: {t.owner?.username || 'Unassigned'} · Due {new Date(t.deadline).toLocaleString()}
          </div>
          {t.dependsOn.map((d) => <div key={d._id} className="small">Depends on: {d.title} ({d.status.replace('_', ' ')})</div>)}
          {t.status === 'Escalated' && <div className="small strong">Loop detected. Senior officer responsible: {t.escalatedTo?.username || 'Not available'}</div>}
          {t.transfers.map((h) => (
            <div key={h._id} className="small muted">{h.from?.name} → {h.to?.name}{h.blocked && ' (stopped)'} · {h.by?.username}: {h.reason}</div>
          ))}
          {t.canAct && t.status !== 'Completed' && (
            <div style={row}>
              {t.status === 'Open' && <button className="btn btn-secondary" disabled={!t.ready} onClick={() => act(t, 'start')}>Start</button>}
              {t.status !== 'Escalated' && <button className="btn btn-secondary" disabled={!t.ready} onClick={() => act(t, 'complete')}>Complete</button>}
              <input style={field} aria-label="Note" placeholder="Progress note or transfer reason" value={edit[t._id]?.note || ''} onChange={(e) => change(t._id, 'note', e.target.value)} />
              {t.status !== 'Escalated' && <button className="btn btn-secondary" disabled={busy} onClick={() => act(t, 'progress')}>Add progress</button>}
              <select style={field} aria-label="Transfer to" value={edit[t._id]?.departmentId || ''} onChange={(e) => change(t._id, 'departmentId', e.target.value)}>
                <option value="">Transfer to…</option>{options}
              </select>
              <button className="btn btn-secondary" disabled={busy} onClick={() => act(t, 'transfer')}>Transfer</button>
            </div>
          )}
        </div>
      ))}
    </section>
  )
}