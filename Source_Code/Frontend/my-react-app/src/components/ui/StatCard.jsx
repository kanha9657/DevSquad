import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Skeleton } from './Skeleton'
import AnimatedNumber from './AnimatedNumber'

export default function StatCard({ icon: Icon, label, value, hint, tone = '', loading, to, format }) {
  const body = (
    <>
      <div className={`stat-icon ${tone}`}><Icon size={21} /></div>
      <div style={{ minWidth: 0 }}>
        <div className="stat-label">{label}</div>
        {loading ? <Skeleton h={28} w={70} style={{ marginTop: 6 }} /> : (
          <div className="stat-value">{typeof value === 'number' ? <AnimatedNumber value={value} format={format} /> : (value ?? '—')}</div>
        )}
        {hint && !loading && <div className="stat-hint">{hint}</div>}
      </div>
    </>
  )
  const cls = `card stat ${to ? 'card-hover card-link' : ''}`
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      {to ? <Link to={to} className={cls} style={{ color: 'inherit' }}>{body}</Link> : <div className={cls}>{body}</div>}
    </motion.div>
  )
}
