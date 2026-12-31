import { useState } from 'react'
import toast from 'react-hot-toast'
import { Check, Copy, Sparkles, Ticket } from 'lucide-react'
import { coupons } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import PageHeader from '../../components/ui/PageHeader'
import Notice from '../../components/ui/Notice'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { Badge } from '../../components/ui/Badge'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonCard } from '../../components/ui/Skeleton'
import AnimatedNumber from '../../components/ui/AnimatedNumber'
import { formatDate } from '../../utils/format'
import { COUPON_OPTIONS, COUPON_POINTS_PER_PERCENT, REWARD_POINTS_PER_RATING } from '../../utils/constants'

const couponState = (c) => (c.isUsed ? 'used' : new Date(c.expiresAt) < new Date() ? 'expired' : 'active')

export default function Rewards() {
  useTitle('Rewards & coupons')
  const { refresh } = useAuth()
  const { data, loading, error, refetch } = useQuery(() => coupons.list(), [])
  const [confirm, setConfirm] = useState(null) // { type, value }
  const [busy, setBusy] = useState(false)
  const points = data?.rewardPoints ?? 0

  const act = async () => {
    setBusy(true)
    try {
      if (confirm.type === 'create') {
        const r = await coupons.create(confirm.value)
        toast.success(`Coupon ${r.coupon.code} created`)
      } else {
        await coupons.redeem(confirm.value)
        toast.success('Coupon redeemed')
      }
      setConfirm(null)
      refetch()
      refresh().catch(() => {})
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  if (error) return <ErrorState error={error} onRetry={refetch} />

  return (
    <div className="stack-lg">
      <PageHeader title="Rewards & coupons" subtitle="Earn points for giving feedback on resolved grievances, then exchange them for coupons." />
      <div className="grid grid-main-wide">
        <div className="balance-card">
          <div className="small" style={{ color: '#b9cbe6' }}>Available reward points</div>
          <div className="amt">{loading && !data ? '—' : <AnimatedNumber value={points} />}</div>
          <div className="small" style={{ color: '#b9cbe6' }}>Rate a resolved grievance to earn +{REWARD_POINTS_PER_RATING} points.</div>
        </div>
        <Notice tone="violet" title="How it works">Each coupon costs <b>{COUPON_POINTS_PER_PERCENT} points per 1% discount</b> and stays valid for a limited time after creation. Redeeming marks it as used.</Notice>
      </div>

      <Card>
        <CardHeader title="Get a coupon" icon={Sparkles} subtitle="Spend points to create a new coupon." />
        <div className="card-body grid grid-4">
          {COUPON_OPTIONS.map((pct) => {
            const cost = pct * COUPON_POINTS_PER_PERCENT
            return (
              <div key={pct} className="card card-pad stack-sm center card-hover">
                <div style={{ fontSize: 30, fontWeight: 800, color: 'var(--navy)' }}>{pct}%</div>
                <div className="small muted">{cost} points</div>
                <Button size="sm" variant={points >= cost ? 'primary' : 'secondary'} disabled={points < cost} onClick={() => setConfirm({ type: 'create', value: pct, cost })}>{points >= cost ? 'Get coupon' : 'Not enough points'}</Button>
              </div>
            )
          })}
        </div>
      </Card>

      <div>
        <h2 style={{ marginBottom: 12 }}>My coupons</h2>
        {loading && !data ? <SkeletonCard lines={3} /> : data?.coupons?.length ? (
          <div className="grid grid-2">
            {data.coupons.map((c) => {
              const st = couponState(c)
              return (
                <div key={c._id} className={`coupon ${st !== 'active' ? st : ''}`}>
                  <div className="pct">{c.discountPercent}%<small>OFF</small></div>
                  <div className="body stack-sm">
                    <div className="row between"><span className="code-pill">{c.code}</span><Badge tone={st === 'active' ? 'success' : 'neutral'}>{st === 'active' ? 'Active' : st === 'used' ? 'Redeemed' : 'Expired'}</Badge></div>
                    <div className="small muted">{st === 'active' ? `Valid until ${formatDate(c.expiresAt)}` : st === 'used' ? 'Already redeemed' : `Expired ${formatDate(c.expiresAt)}`}</div>
                    <div className="row-sm">
                      <Button size="sm" variant="secondary" icon={Copy} onClick={() => { navigator.clipboard?.writeText(c.code); toast.success('Code copied') }}>Copy</Button>
                      {st === 'active' && <Button size="sm" icon={Check} onClick={() => setConfirm({ type: 'redeem', value: c.code })}>Redeem</Button>}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : <Card><EmptyState icon={Ticket} title="No coupons yet">Create your first coupon with your reward points above.</EmptyState></Card>}
      </div>
      <Notice>Coupon values and validity are set by the backend. Where a coupon can be used depends on the partner programme your administration announces.</Notice>

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} loading={busy} onConfirm={act}
        title={confirm?.type === 'create' ? 'Create coupon?' : 'Redeem coupon?'}
        confirmLabel={confirm?.type === 'create' ? 'Create coupon' : 'Redeem now'}
        message={confirm?.type === 'create' ? `This spends ${confirm.cost} reward points to create a ${confirm.value}% coupon.` : `Redeeming ${confirm?.value} marks it as used and it cannot be undone.`} />
    </div>
  )
}
