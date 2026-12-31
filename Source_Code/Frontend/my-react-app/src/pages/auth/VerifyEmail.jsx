import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { MailCheck } from 'lucide-react'
import AuthShell from '../../components/common/AuthShell'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { Input } from '../../components/ui/Field'
import OtpInput from '../../components/forms/OtpInput'
import { auth } from '../../services/api'
import { useTitle } from '../../hooks/useTitle'
import { isEmail } from '../../utils/validators'

export default function VerifyEmail() {
  useTitle('Verify email')
  const { state } = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState(state?.email || '')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!isEmail(email)) return setError({ message: 'Enter the email you registered with.' })
    if (otp.length !== 6) return setError({ message: 'Enter the 6-digit code.' })
    setBusy(true)
    setError(null)
    try {
      await auth.verifyOtp({ email: email.trim(), otp, purpose: 'verify' })
      toast.success('Email verified. You can now sign in.')
      navigate('/login', { replace: true })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
      <h1>Verify your email</h1>
      <p className="sub">We sent a 6-digit code to your inbox. It expires in 10 minutes.</p>
      <form className="stack" onSubmit={submit} noValidate>
        {error && <Notice tone="danger">{error.message}</Notice>}
        {!state?.email && <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />}
        <OtpInput value={otp} onChange={setOtp} disabled={busy} />
        <Button type="submit" size="lg" block loading={busy} icon={MailCheck}>Verify email</Button>
      </form>
      <p className="tiny muted center" style={{ marginTop: 14 }}>The backend has no “resend code” endpoint yet — if the code expired, contact support.</p>
      <p className="auth-foot"><Link to="/login" className="strong">Back to sign in</Link></p>
    </AuthShell>
  )
}
