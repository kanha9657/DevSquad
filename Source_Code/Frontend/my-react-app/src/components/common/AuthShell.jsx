import { Link } from 'react-router-dom'
import { BrainCircuit, FilePenLine, UserCheck } from 'lucide-react'

const STEPS = [
  { icon: FilePenLine, title: 'Citizens file a grievance', text: 'Describe the issue, pin the location and attach photos in minutes.' },
  { icon: BrainCircuit, title: 'AI agents triage it', text: 'Category, priority, duplicates and SLA risk are analysed for the officer.' },
  { icon: UserCheck, title: 'Humans decide & resolve', text: 'Officers approve, workers fix on site, and everything is audited.' },
]

export default function AuthShell({ children }) {
  return (
    <div className="auth">
      <section className="auth-hero" aria-hidden="false">
        <Link to="/" className="row" style={{ gap: 12 }} aria-label="Sahayak AI home">
          <div className="brand-mark"><img src="/logo-icon.png" alt="" /></div>
          <div className="brand-name" style={{ fontSize: 19 }}>Sahayak AI</div>
        </Link>
        <div>
          <h2>Faster, fairer grievance redressal — powered by agentic AI.</h2>
          <p className="lead">One transparent platform connecting citizens, officers, field workers and administrators.</p>
          <div className="hero-steps">
            {STEPS.map((s) => (
              <div className="hero-step" key={s.title}>
                <div className="ic"><s.icon size={19} /></div>
                <div><b>{s.title}</b><span>{s.text}</span></div>
              </div>
            ))}
          </div>
        </div>
        <p className="small" style={{ color: '#8fa6c8' }}>AI recommends. Officers decide. Every action is logged.</p>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <Link to="/" className="auth-logo"></Link>
          {children}
        </div>
      </section>
    </div>
  )
}
