import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { officer } from '../../services/api';
import '../../styles/officer-report.css';

const NA = 'Unavailable';
const show = (v) => (v === undefined || v === null || v === '' || v === NA ? '—' : v);
const slug = (s) => String(s || 'none').toLowerCase().replace(/[^a-z]+/g, '-');

// Works whether the api helper returns the axios response, the JSON body or only its data.
function unwrap(res) {
  let x = res;
  for (let i = 0; i < 4 && x; i += 1) {
    if (x.metrics) return x;
    x = x.data;
  }
  return null;
}

function alertKind(a) {
  const t = (a.alert_type || '').toLowerCase();
  if (t.includes('breach') || t.includes('overdue')) return 'breached';
  if (t.includes('today')) return 'today';
  if (t.includes('upcoming')) return 'upcoming';
  return 'nodata';
}
const ALERT_LABEL = { breached: 'Overdue', today: 'Due today', upcoming: 'Upcoming', nodata: 'No SLA yet' };

function remaining(a) {
  const d = a.remaining_days;
  if (d === null || d === undefined) return '—';
  if (d < 0) return `Overdue by ${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'}`;
  if (d === 0) return 'Due today';
  return `${d} day${d === 1 ? '' : 's'} left`;
}

const Pill = ({ kind, children }) => <span className={`or-pill or-${kind}`}>{children}</span>;
const Stat = ({ label, value, tone = 'navy' }) => (
  <div className={`or-stat or-tone-${tone}`}><b>{value ?? 0}</b><span>{label}</span></div>
);

function Bars({ title, data = {}, naLabel }) {
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <section className="or-card">
      <h3>{title}</h3>
      {rows.length === 0 && <p className="or-muted">No data.</p>}
      {rows.map(([name, n]) => (
        <div className="or-bar" key={name}>
          <span className={name === NA ? 'or-muted' : ''}>{name === NA ? naLabel : name}</span>
          <div><i style={{ width: `${(n / max) * 100}%` }} /></div>
          <b>{n}</b>
        </div>
      ))}
    </section>
  );
}

function ComplaintTable({ rows }) {
  const [limit, setLimit] = useState(15);
  if (!rows.length) return <p className="or-empty">No complaints to show.</p>;
  return (
    <>
      <div className="or-scroll">
        <table className="or-table">
          <thead>
            <tr><th>Ticket</th><th>Complaint</th><th>Category</th><th>Department</th><th>Priority</th><th>Status</th><th>Officer</th><th>SLA deadline</th><th>Date</th></tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((c) => (
              <tr key={c.complaint_id}>
                <td><b>{c.complaint_id}</b></td>
                <td className="or-desc" title={c.description}>{show(c.description)}</td>
                <td>{show(c.category)}</td>
                <td>{show(c.department)}</td>
                <td><Pill kind={slug(c.priority)}>{show(c.priority)}</Pill></td>
                <td><Pill kind={slug(c.status)}>{String(c.status || '').replace(/_/g, ' ')}</Pill></td>
                <td>{show(c.assigned_officer)}</td>
                <td>{show(c.sla_deadline)}</td>
                <td>{show(c.submission_date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <button className="or-btn or-ghost" onClick={() => setLimit(limit + 15)}>
          Show more ({rows.length - limit} left)
        </button>
      )}
    </>
  );
}

function SlaSection({ alerts }) {
  const [kind, setKind] = useState('all');
  const counts = useMemo(() => {
    const c = { all: alerts.length, breached: 0, today: 0, upcoming: 0, nodata: 0 };
    alerts.forEach((a) => { c[alertKind(a)] += 1; });
    return c;
  }, [alerts]);
  const rows = alerts.filter((a) => kind === 'all' || alertKind(a) === kind);
  return (
    <>
      <div className="or-chips">
        {['all', 'breached', 'today', 'upcoming', 'nodata'].map((k) => (
          <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
            {k === 'all' ? 'All' : ALERT_LABEL[k]} <b>{counts[k]}</b>
          </button>
        ))}
      </div>
      {rows.length === 0 ? <p className="or-empty">No alerts in this group.</p> : (
        <div className="or-scroll">
          <table className="or-table">
            <thead><tr><th>Ticket</th><th>Alert</th><th>Time left</th><th>Deadline</th><th>Category</th><th>Department</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.complaint_id}>
                  <td><b>{a.complaint_id}</b></td>
                  <td><Pill kind={alertKind(a)}>{ALERT_LABEL[alertKind(a)]}</Pill></td>
                  <td>{remaining(a)}</td>
                  <td>{show(a.sla_deadline)}</td>
                  <td>{show(a.category)}</td>
                  <td>{show(a.department)}</td>
                  <td><Pill kind={slug(a.status)}>{String(a.status || '').replace(/_/g, ' ')}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function AllComplaints({ complaints }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const statuses = [...new Set(complaints.map((c) => c.status))];
  const rows = complaints.filter((c) => {
    const text = `${c.complaint_id} ${c.description} ${c.category} ${c.department}`.toLowerCase();
    return (!q || text.includes(q.toLowerCase())) && (!status || c.status === status) && (!priority || c.priority === priority);
  });
  return (
    <>
      <div className="or-filters">
        <input placeholder="Search ticket, text, department…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {statuses.map((s) => <option key={s} value={s}>{String(s).replace(/_/g, ' ')}</option>)}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">All priorities</option>
          {['Critical', 'High', 'Medium', 'Low'].map((p) => <option key={p}>{p}</option>)}
        </select>
        <span className="or-muted">{rows.length} of {complaints.length}</span>
      </div>
      <ComplaintTable key={`${q}|${status}|${priority}`} rows={rows} />
    </>
  );
}

// ---------- Written report (markdown) shown as a designed document ----------
const STATUS_RE = /^(pending_review|approved|rejected|assigned|in_progress|completed|resolved|disputed|reopened)$/;
function cellKind(text) {
  const t = text.trim();
  const l = t.toLowerCase();
  if (['critical', 'high', 'medium', 'low'].includes(l)) return l;
  if (STATUS_RE.test(l)) return slug(t);
  if (l.includes('overdue') || l.includes('breached')) return 'breached';
  if (l.includes('deadline today')) return 'today';
  if (l.includes('upcoming')) return 'upcoming';
  return null;
}
function textOf(children) {
  const arr = Array.isArray(children) ? children : [children];
  return arr.length && arr.every((c) => typeof c === 'string') ? arr.join('') : null;
}
const mdComponents = {
  h1: () => null, // the title is drawn in the document header
  h2: ({ children }) => <h3 className="or-doc-h2">{children}</h3>,
  h3: ({ children }) => <h4 className="or-doc-h3">{children}</h4>,
  table: ({ children }) => (
    <div className="or-scroll or-doc-table"><table className="or-table">{children}</table></div>
  ),
  td: ({ children }) => {
    const t = textOf(children);
    const kind = t && cellKind(t);
    if (t === 'Unavailable') return <td><span className="or-muted">—</span></td>;
    return <td>{kind ? <Pill kind={kind}>{t.replace(/_/g, ' ')}</Pill> : children}</td>;
  },
  blockquote: ({ children }) => <aside className="or-note">{children}</aside>,
};

export function ReportDoc({ markdown, date }) {
  const docRef = useRef(null);
  if (!markdown) return <p className="or-empty">No written report returned.</p>;

  // Opens the browser print dialog with a clean copy of the report. Choose "Save as PDF" there.
  const download = () => {
    const node = docRef.current?.cloneNode(true);
    if (!node) return;
    node.querySelectorAll('.or-btn').forEach((b) => b.remove());
    const styles = [...document.head.querySelectorAll('link[rel="stylesheet"], style')].map((n) => n.outerHTML).join('');
    const name = `Officer-Report-${String(date || 'today').replace(/[^A-Za-z0-9]+/g, '-')}`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title>${styles}`
      + '<style>@page{size:A4;margin:12mm}body{margin:0;background:#fff}'
      + '*{-webkit-print-color-adjust:exact;print-color-adjust:exact}'
      + '.or-doc{box-shadow:none;border:0;border-radius:0}.or-doc-h2,.or-table tr{break-inside:avoid}'
      + '.or-scroll{overflow:visible}.or-desc{display:block}</style></head>'
      + `<body><div class="or-page">${node.outerHTML}</div></body></html>`;
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    frame.onload = () => {
      setTimeout(() => {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      }, 300);
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 120000);
  };

  return (
    <article className="or-doc" ref={docRef}>
      <header className="or-doc-head">
        <div><small>AI generated</small><h2>Officer Assistant Report</h2><p>{date}</p></div>
        <button className="or-btn or-light" onClick={download}>Download PDF</button>
      </header>
      <div className="or-doc-body">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>{markdown}</ReactMarkdown>
      </div>
    </article>
  );
}

export default function OfficerReport() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const started = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (typeof officer.report !== 'function') {
        throw new Error('officer.report() is missing in src/services/api.js');
      }
      const data = unwrap(await officer.report());
      if (!data) throw new Error('Unexpected response from the report API');
      setReport(data);
    } catch (e) {
      setError(e?.response?.data?.message || e.message || 'Could not load the report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (started.current) return; // avoids a second AI call in React StrictMode
    started.current = true;
    load();
  }, [load]);

  const m = report?.metrics || {};
  const ov = m.overview || {};
  const today = m.todays_review || {};
  const alerts = m.sla_alerts || [];
  const complaints = m.complaints || [];
  const tabs = [
    ['overview', 'Overview'],
    ['today', `Today (${today.total_received_today ?? 0})`],
    ['sla', `SLA alerts (${alerts.length})`],
    ['complaints', `All complaints (${complaints.length})`],
    ['markdown', 'Written report'],
  ];

  return (
    <div className="or-page">
      <header className="or-head">
        <div>
          <h1>Daily Report</h1>
          <p>
            {report ? `${report.report_date} · ${m.timezone || ''} · generated in ${report.elapsed_seconds}s` : 'AI generated summary of your complaints'}
          </p>
        </div>
        <button className="or-btn" onClick={load} disabled={loading}>{loading ? 'Generating…' : 'Refresh report'}</button>
      </header>

      {loading && !report && (
        <div className="or-loading"><span className="or-spin" />Generating today’s report. This takes about 5 to 10 seconds.</div>
      )}
      {error && (
        <div className="or-error" role="alert">{error} <button className="or-btn or-ghost" onClick={load}>Try again</button></div>
      )}

      {report && (
        <>
          <nav className="or-tabs" aria-label="Report sections">
            {tabs.map(([id, label]) => (
              <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
            ))}
          </nav>

          {tab === 'overview' && (
            <>
              <div className="or-stats">
                <Stat label="Total received" value={ov.total_received} />
                <Stat label="Pending" value={ov.pending} tone="amber" />
                <Stat label="In progress" value={ov.in_progress} tone="blue" />
                <Stat label="Resolved" value={ov.resolved} tone="green" />
                <Stat
                  label="AI Agent handled"
                  value={
                    ov.ai_auto_handled ??
                    complaints.filter(
                      (c) =>
                        c.ai_auto_handled ||
                        c.auto_approval_executed ||
                        c.aiAssessment?.autoApproval?.executed ||
                        c.requires_human_review === false
                    ).length
                  }
                  tone="blue"
                />
                <Stat label="High priority" value={ov.high_priority} tone="red" />
              </div>
              <div className="or-grid">
                <Bars title="By department" data={ov.department_distribution} naLabel="Not assigned yet" />
                <Bars title="By locality" data={ov.locality_distribution} naLabel="No location given" />
              </div>
            </>
          )}

          {tab === 'today' && (
            <>
              <div className="or-stats">
                <Stat label="Received today" value={today.total_received_today} />
                <Stat label="Pending review" value={(today.pending_review_today || []).length} tone="amber" />
                <Stat label="Awaiting action" value={(today.awaiting_action_today || []).length} tone="red" />
                <Stat label="Resolved today" value={today.resolved_today_count} tone="green" />
              </div>
              <h2 className="or-h2">Received today</h2>
              <ComplaintTable rows={today.complaints_received_today || []} />
              {(today.complaints_resolved_today || []).length > 0 && (
                <>
                  <h2 className="or-h2">Resolved today</h2>
                  <ComplaintTable rows={today.complaints_resolved_today} />
                </>
              )}
            </>
          )}

          {tab === 'sla' && <SlaSection alerts={alerts} />}
          {tab === 'complaints' && <AllComplaints complaints={complaints} />}
          {tab === 'markdown' && <ReportDoc markdown={report.report_markdown} date={report.report_date} />}
        </>
      )}
    </div>
  );
}