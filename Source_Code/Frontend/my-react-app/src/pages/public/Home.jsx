import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight, BadgeCheck, BrainCircuit, Camera, Check, ChevronDown, Copy, FilePenLine, Gift, HardHat, Languages,
  Menu, Minus, Radar, ScrollText, UserCheck, UserCog, UserRound, X,
} from 'lucide-react'
import { useTitle } from '../../hooks/useTitle'
import '../../styles/home.css'

const NAV = [
  { href: '#features', label: 'Features' },
  { href: '#journey', label: 'How it works' },
  { href: '#ai', label: 'AI agents' },
  { href: '#roles', label: 'Who it is for' },
  { href: '#faq', label: 'FAQ' },
]

const FEATURES = [
  { icon: FilePenLine, title: 'Submit in minutes', text: 'A guided four-step form with location, photos and your language — English, Hindi or Marathi.' },
  { icon: BrainCircuit, title: 'AI triage for officers', text: 'Agents suggest category, priority, department and SLA risk, with an honest confidence score.' },
  { icon: Copy, title: 'Duplicate detection', text: 'Similar reports are grouped into one incident so officers see the bigger picture, not ten tickets.' },
  { icon: Radar, title: 'Live tracking', text: 'Follow every status change on a clear timeline and get real-time notifications.' },
  { icon: Camera, title: 'Proof of work', text: 'Field workers upload a completion photo and officers verify it before a case is resolved.' },
  { icon: ScrollText, title: 'Audit & privacy', text: 'Every action is logged, and sensitive complaints can hide the citizen’s identity from staff.' },
]

const JOURNEY = [
  ['Submitted', 'The citizen files a complaint with details, location and photos.'],
  ['AI triage', 'Agents analyse it and prepare a recommendation for the officer.'],
  ['Officer review', 'A human reads the complaint and the AI’s reasoning.'],
  ['Approved', 'The officer confirms priority, payout and a deadline.'],
  ['Assigned', 'The right field worker from the department is assigned.'],
  ['In progress', 'The worker starts the job and the citizen is notified.'],
  ['Work done', 'A completion photo is submitted for verification.'],
  ['Resolved', 'The officer verifies it, and the citizen can rate the result.'],
]

const AGENTS = [
  ['Intake', 'Understands the complaint and flags sensitive cases.'],
  ['Triage', 'Suggests category, urgency and the responsible department.'],
  ['Duplicate check', 'Compares with recent similar complaints.'],
  ['Guidance', 'Notes procedures and gaps in the information.'],
  ['SLA review', 'Estimates deadline risk from real resolution history.'],
]

const ROLES = [
  { icon: UserRound, name: 'Citizens', text: 'Report problems and follow them to resolution.', points: ['Submit with photos and location', 'Track every step live', 'Rate results and earn reward points'], cta: 'Create an account', to: '/register' },
  { icon: UserCog, name: 'Officers', text: 'Review, decide and keep the department on schedule.', points: ['AI assessment beside every complaint', 'Approve, reject, assign, resolve', 'SLA and incident overview'], cta: 'Officer login', to: '/login' },
  { icon: HardHat, name: 'Field workers', text: 'Clear tasks, simple workflow, transparent pay.', points: ['Assigned tasks with directions', 'Start work and upload proof', 'Earnings and withdrawals'], cta: 'Worker login', to: '/login' },
  { icon: BadgeCheck, name: 'Administrators', text: 'One control center for the whole system.', points: ['Users, departments, categories', 'Audit logs and withdrawals', 'System-wide analytics'], cta: 'Admin login', to: '/login' },
]

const COMPARE = [
  ['Live status tracking', 'yes', 'no', 'partial'],
  ['AI-assisted triage', 'yes', 'no', 'no'],
  ['Duplicate grouping into incidents', 'yes', 'no', 'no'],
  ['Photo proof of completed work', 'yes', 'no', 'partial'],
  ['Full audit trail', 'yes', 'no', 'partial'],
  ['Hindi & Marathi support', 'yes', 'partial', 'partial'],
]

const FAQ = [
  ['Who can register?', 'Citizens can register themselves. Officer, worker and admin accounts are created by an administrator.'],
  ['Does the AI make the decision?', 'No. The AI only recommends. Officers approve, reject, assign and resolve every complaint, and each action is logged.'],
  ['What if the AI service is unavailable?', 'Your complaint is never lost. It is marked as needing manual review and still reaches an officer.'],
  ['Which languages can I use?', 'You can write your complaint in English, Hindi or Marathi.'],
  ['Can I attach photos?', 'Yes — up to three JPEG, PNG or WebP images of up to 5 MB each.'],
  ['Is my identity protected?', 'For sensitive categories the system hides the citizen’s identity and contact details from staff, and access is audit-logged.'],
]

const fade = { initial: { opacity: 0, y: 22 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } }

function Cell({ v }) {
  if (v === 'yes') return <span className="hm-yes"><Check size={16} /> Yes</span>
  if (v === 'partial') return <span className="hm-part"><Minus size={16} /> Limited</span>
  return <span className="hm-no"><X size={16} /> No</span>
}

export default function Home() {
  useTitle('')
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [faq, setFaq] = useState(0)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className="hm" id="top">
      <header className={`hm-nav ${scrolled ? 'scrolled' : ''}`}>
        <div className="hm-wrap hm-nav-in">
          <a href="#top" className="hm-brand"><span className="brand-mark"><img src="/logo-icon.png" alt="" /></span>Sahayak AI</a>
          <nav className="hm-links" aria-label="Main">{NAV.map((n) => <a key={n.href} href={n.href}>{n.label}</a>)}</nav>
          <div className="hm-nav-cta">
            <Link to="/login" className="hm-login">Log in</Link>
            <Link to="/register" className="btn btn-teal btn-sm">Submit a grievance</Link>
            <button className="hm-burger" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}>{open ? <X size={22} /> : <Menu size={22} />}</button>
          </div>
        </div>
        {open && (
          <div className="hm-drawer">
            {NAV.map((n) => <a key={n.href} href={n.href} onClick={() => setOpen(false)}>{n.label}</a>)}
            <Link to="/login">Log in</Link>
            <Link to="/register" className="btn btn-teal">Submit a grievance</Link>
          </div>
        )}
      </header>

      <section className="hm-hero">
        <div className="hm-wrap hm-hero-in">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <span className="hm-eyebrow"><BrainCircuit size={14} /> AI-powered grievance redressal</span>
            <h1>Every complaint heard, triaged and resolved — with accountability.</h1>
            <p className="hm-lead">Sahayak AI lets citizens report civic problems, helps AI agents prepare each case for the officer, and tracks field work until it is fixed.</p>
            <div className="hm-actions">
              <Link to="/register" className="btn btn-teal btn-lg">Submit a grievance <ArrowRight size={18} /></Link>
              <a href="#journey" className="btn btn-lg hm-ghost">See how it works</a>
            </div>
            <div className="hm-steps" aria-label="Lifecycle">
              {['Submit', 'Analyse', 'Review', 'Assign', 'Resolve', 'Rate'].map((s, i) => <span key={s}>{i > 0 && <i>·</i>}{s}</span>)}
            </div>
            <p className="hm-note">AI recommends. Officers decide. Every action is logged.</p>
          </motion.div>

          <motion.div className="hm-visual" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.15 }} aria-hidden>
            <div className="hm-card hm-card-a">
              <div className="row between"><span className="hm-code">SGS-2026-0042</span><span className="hm-pill warn">Awaiting review</span></div>
              <b>No water supply for 3 days</b>
              <div className="hm-mini-steps"><i className="on" /><i className="on" /><i className="cur" /><i /><i /><i /></div>
              <small>Vishnupuri · Water Supply</small>
            </div>
            <div className="hm-card hm-card-b">
              <div className="hm-ai-head"><BrainCircuit size={15} /> AI assessment</div>
              <p>Residents report an outage affecting a locality for three days.</p>
              <div className="hm-conf"><span style={{ width: '82%' }} /></div>
              <div className="row between"><small>Confidence 82%</small><span className="hm-pill high">High priority</span></div>
            </div>
            <span className="hm-sample">Sample data</span>
          </motion.div>
        </div>
      </section>

      <section className="hm-strip">
        <div className="hm-wrap hm-strip-in">
          {[['3', 'languages'], ['5', 'AI agents'], ['8', 'tracked stages'], ['4', 'user roles']].map(([n, l]) => <div key={l}><b>{n}</b><span>{l}</span></div>)}
        </div>
      </section>

      <section className="hm-sec" id="features">
        <div className="hm-wrap">
          <motion.div {...fade} className="hm-head"><span>Product</span><h2>One platform from first report to final fix.</h2><p>Everything citizens, officers, workers and administrators need, in a single connected system.</p></motion.div>
          <div className="hm-grid3">
            {FEATURES.map((f, i) => (
              <motion.div key={f.title} {...fade} transition={{ ...fade.transition, delay: i * 0.05 }} className="hm-feature">
                <div className="hm-ic"><f.icon size={22} /></div><h3>{f.title}</h3><p>{f.text}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <section className="hm-sec hm-alt" id="journey">
        <div className="hm-wrap">
          <motion.div {...fade} className="hm-head"><span>Grievance journey</span><h2>Follow a complaint through eight clear stages.</h2><p>Citizens always know where their complaint stands, and officers always know what needs a decision.</p></motion.div>
          <ol className="hm-journey">
            {JOURNEY.map(([t, d], i) => (
              <motion.li key={t} {...fade} transition={{ ...fade.transition, delay: i * 0.04 }}>
                <span className="hm-num">{String(i + 1).padStart(2, '0')}</span>
                <div><h3>{t}</h3><p>{d}</p></div>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      <section className="hm-sec hm-dark" id="ai">
        <div className="hm-wrap hm-two">
          <motion.div {...fade}>
            <span className="hm-eyebrow light"><BrainCircuit size={14} /> Agentic AI</span>
            <h2>Five agents prepare the case. A human makes the call.</h2>
            <p className="hm-lead">Each complaint is analysed in parallel by specialised agents. Officers see the summary, the reasoning and the confidence — never a black-box decision.</p>
            <ul className="hm-checks">
              <li><Check size={18} /> Confidence is shown exactly as reported</li>
              <li><Check size={18} /> Sensitive categories always need human review</li>
              <li><Check size={18} /> If AI is down, the complaint goes to manual review</li>
              <li><Check size={18} /> AI never approves, rejects or assigns anything</li>
            </ul>
          </motion.div>
          <motion.div {...fade} className="hm-agents">
            {AGENTS.map(([n, d], i) => (
              <div key={n} className="hm-agent"><span>{i + 1}</span><div><b>{n}</b><small>{d}</small></div></div>
            ))}
            <div className="hm-agent final"><UserCheck size={20} /><div><b>Officer decision</b><small>Approve, reject, assign, resolve</small></div></div>
          </motion.div>
        </div>
      </section>

      <section className="hm-sec" id="why">
        <div className="hm-wrap">
          <motion.div {...fade} className="hm-head"><span>Why Sahayak AI</span><h2>More than a complaint form.</h2></motion.div>
          <motion.div {...fade} className="hm-table-wrap">
            <table className="hm-table">
              <thead><tr><th>Capability</th><th className="us">Sahayak AI</th><th>Paper &amp; email</th><th>Basic web forms</th></tr></thead>
              <tbody>{COMPARE.map(([k, a, b, c]) => <tr key={k}><td>{k}</td><td className="us"><Cell v={a} /></td><td><Cell v={b} /></td><td><Cell v={c} /></td></tr>)}</tbody>
            </table>
          </motion.div>
        </div>
      </section>

      <section className="hm-sec hm-alt" id="roles">
        <div className="hm-wrap">
          <motion.div {...fade} className="hm-head"><span>Who it is for</span><h2>A dedicated workspace for every role.</h2><p>Free for citizens. Staff accounts are created by your administrator.</p></motion.div>
          <div className="hm-grid4">
            {ROLES.map((r, i) => (
              <motion.div key={r.name} {...fade} transition={{ ...fade.transition, delay: i * 0.05 }} className="hm-role">
                <div className="hm-ic"><r.icon size={22} /></div><h3>{r.name}</h3><p>{r.text}</p>
                <ul>{r.points.map((p) => <li key={p}><Check size={15} />{p}</li>)}</ul>
                <Link to={r.to} className={`btn ${i === 0 ? '' : 'btn-secondary'} btn-block`}>{r.cta}</Link>
              </motion.div>
            ))}
          </div>
          <p className="hm-rewards"><Gift size={16} /> Citizens earn reward points for rating resolved grievances and can exchange them for coupons.</p>
        </div>
      </section>

      <section className="hm-sec" id="faq">
        <div className="hm-wrap hm-narrow">
          <motion.div {...fade} className="hm-head"><span>FAQ</span><h2>Questions before you start?</h2></motion.div>
          <div className="hm-faq">
            {FAQ.map(([q, a], i) => (
              <div key={q} className={`hm-q ${faq === i ? 'open' : ''}`}>
                <button onClick={() => setFaq(faq === i ? -1 : i)} aria-expanded={faq === i}>{q}<ChevronDown size={18} /></button>
                {faq === i && <p>{a}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="hm-cta">
        <div className="hm-wrap">
          <Languages size={28} />
          <h2>Ready to get your problem heard?</h2>
          <p>Report it in English, Hindi or Marathi and follow it until it is fixed.</p>
          <Link to="/register" className="btn btn-teal btn-lg">Submit a grievance <ArrowRight size={18} /></Link>
          <small>Free for citizens · Takes about two minutes</small>
        </div>
      </section>

      <footer className="hm-foot">
        <div className="hm-wrap hm-foot-in">
          <div><a href="#top" className="hm-brand light"><span className="brand-mark"><img src="/logo-icon.png" alt="" /></span>Sahayak AI</a><p>Agentic AI powered grievance redressal for citizens, officers, field workers and administrators.</p></div>
          <div><h4>Product</h4><a href="#features">Features</a><a href="#journey">How it works</a><a href="#ai">AI agents</a><a href="#faq">FAQ</a></div>
          <div><h4>Account</h4><Link to="/login">Log in</Link><Link to="/register">Create account</Link><Link to="/forgot-password">Forgot password</Link></div>
        </div>
        <div className="hm-wrap hm-copy">© 2026 Sahayak AI · AI recommends, officers decide.</div>
      </footer>
    </div>
  )
}
