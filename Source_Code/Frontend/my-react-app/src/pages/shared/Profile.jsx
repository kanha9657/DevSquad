import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Camera, Gift, KeyRound, Phone, Save, ShieldCheck, Wallet } from 'lucide-react'
import { auth } from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import Avatar from '../../components/ui/Avatar'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import { Badge, RoleBadge } from '../../components/ui/Badge'
import { formatDate, formatDateTime } from '../../utils/format'
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '../../utils/constants'
import { isIndianMobile } from '../../utils/validators'

export default function Profile() {
  useTitle('Profile & settings')
  const { user, setUser } = useAuth()
  const [username, setUsername] = useState(user.username)
  const [mobile, setMobile] = useState(user.mobileNumber || '')
  const [photo, setPhoto] = useState(null) // { file, url }
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)
  const photoRef = useRef(null)

  useEffect(() => { photoRef.current = photo }, [photo])
  useEffect(() => () => { if (photoRef.current) URL.revokeObjectURL(photoRef.current.url) }, [])

  const pick = (file) => {
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) return toast.error('Use a JPEG, PNG or WebP image.')
    if (file.size > MAX_IMAGE_BYTES) return toast.error('Image must be under 5 MB.')
    if (photo) URL.revokeObjectURL(photo.url)
    setPhoto({ file, url: URL.createObjectURL(file) })
  }

  const dirty = username.trim() !== user.username || mobile.trim() !== (user.mobileNumber || '') || !!photo

  const save = async (e) => {
    e.preventDefault()
    const errs = {}
    if (username.trim().length < 2) errs.username = 'Name must be 2–60 characters'
    if (mobile && !isIndianMobile(mobile)) errs.mobileNumber = 'Enter a valid Indian mobile number'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('username', username.trim())
      if (mobile.trim()) fd.append('mobileNumber', mobile.trim())
      if (photo) fd.append('profilePhoto', photo.file)
      const res = await auth.updateProfile(fd)
      setUser(res.user)
      setPhoto(null)
      toast.success('Profile updated')
    } catch (err) {
      setErrors(err.fieldErrors || {})
      toast.error(err.message)
    } finally { setBusy(false) }
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 980 }}>
      <PageHeader title="Profile & settings" subtitle="Manage your personal information and account security." />
      <div className="grid grid-main-wide">
        <Card>
          <CardHeader title="Personal information" />
          <form className="card-body stack" onSubmit={save} noValidate>
            <div className="row" style={{ gap: 18 }}>
              <div style={{ position: 'relative' }}>
                {photo ? <img src={photo.url} alt="New profile preview" className="avatar lg" /> : <Avatar user={user} size="lg" />}
                <button type="button" className="icon-btn" style={{ position: 'absolute', right: -6, bottom: -6, width: 30, height: 30, borderRadius: 999 }} onClick={() => fileRef.current?.click()} aria-label="Change photo"><Camera size={14} /></button>
                <input ref={fileRef} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
              </div>
              <div><div style={{ fontSize: 18, fontWeight: 700 }}>{user.username}</div><div className="muted small">{user.email}</div><div style={{ marginTop: 6 }}><RoleBadge role={user.role} /></div></div>
            </div>
            <div className="form-grid">
              <Input label="Full name" required value={username} onChange={(e) => setUsername(e.target.value)} error={errors.username} />
              <Input label="Mobile number" icon={Phone} value={mobile} onChange={(e) => setMobile(e.target.value)} error={errors.mobileNumber} placeholder="10-digit mobile" />
              <Input label="Email" value={user.email} disabled hint="Email cannot be changed." />
            </div>
            <div className="row"><Button type="submit" icon={Save} loading={busy} disabled={!dirty}>Save changes</Button></div>
          </form>
        </Card>

        <div className="stack-lg">
          <Card>
            <CardHeader title="Account" icon={ShieldCheck} />
            <dl className="card-body kv" style={{ gridTemplateColumns: '110px 1fr' }}>
              <dt>Status</dt><dd>{user.isBlocked ? <Badge tone="danger">Blocked</Badge> : <Badge tone="success">Active</Badge>}</dd>
              <dt>Email</dt><dd>{user.isVerified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Unverified</Badge>}</dd>
              <dt>Member since</dt><dd>{formatDate(user.createdAt)}</dd>
              <dt>Last seen</dt><dd>{formatDateTime(user.lastSeen)}</dd>
              {user.role === 'worker' && <><dt>Availability</dt><dd>{(user.workerStatus || '—').replaceAll('_', ' ')}</dd></>}
            </dl>
          </Card>
          {user.role === 'citizen' && (
            <Card pad className="row between"><div><div className="muted small">Reward points</div><div style={{ fontSize: 24, fontWeight: 800 }}>{user.rewardPoints ?? 0}</div></div><Link to="/citizen/rewards"><Button variant="secondary" icon={Gift}>Rewards</Button></Link></Card>
          )}
          {user.role === 'worker' && (
            <Card pad className="row between"><div><div className="muted small">Bank details & withdrawals</div><div className="small">Managed on the Withdrawals page</div></div><Link to="/worker/withdrawals"><Button variant="secondary" icon={Wallet}>Open</Button></Link></Card>
          )}
        </div>
      </div>

      <Card id="settings">
        <CardHeader title="Security" icon={KeyRound} />
        <div className="card-body stack">
          <Notice>The backend changes passwords through an emailed one-time code. Use the reset flow to set a new password; you will be signed out afterwards on all devices.</Notice>
          <div><Link to="/forgot-password"><Button variant="secondary" icon={KeyRound}>Reset password via email</Button></Link></div>
        </div>
      </Card>
    </div>
  )
}
