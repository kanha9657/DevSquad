import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { KeyRound, Mail, Send } from 'lucide-react'
import AuthShell from '../../components/common/AuthShell'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { Input } from '../../components/ui/Field'
import OtpInput from '../../components/forms/OtpInput'
import PasswordInput from '../../components/forms/PasswordInput'
import PasswordStrength from '../../components/forms/PasswordStrength'
import { auth } from '../../services/api'
import { useTitle } from '../../hooks/useTitle'
import { isEmail, isStrongPassword } from '../../utils/validators'

export default function ForgotPassword() {
  useTitle('Reset password')
  const navigate = useNavigate()
  const [step, setStep] = useState('email')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (fn) => {
    setBusy(true)
    setError(null)
    try { await fn() } catch (err) { setError(err) } finally { setBusy(false) }
  }

  const sendCode = (e) => {
    e.preventDefault()
    if (!isEmail(email)) return setError({ message: 'Enter a valid email address.' })
    return run(async () => {
      const r = await auth.forgotPassword(email.trim())
      setInfo(r.message)
      setStep('otp')
    })
  }
  const verify = (e) => {
    e.preventDefault()
    if (otp.length !== 6) return setError({ message: 'Enter the 6-digit code.' })
    return run(async () => {
      const r = await auth.verifyOtp({ email: email.trim(), otp, purpose: 'reset' })
      setResetToken(r.resetToken)
      setStep('password')
    })
  }
  const reset = (e) => {
    e.preventDefault()
    if (!isStrongPassword(password)) return setError({ message: 'Password must be 8–72 characters with a letter and a digit.' })
    return run(async () => {
      await auth.resetPassword({ resetToken, newPassword: password })
      toast.success('Password updated. Please sign in.')
      navigate('/login', { replace: true })
    })
  }

  return (
    <AuthShell>
      <h1>Reset your password</h1>
      <p className="sub">
        {step === 'email' && 'Enter your account email and we will send a one-time code.'}
        {step === 'otp' && 'Enter the 6-digit code we emailed you.'}
        {step === 'password' && 'Choose a new password.'}
      </p>
      <div className="stack">
        {error && <Notice tone="danger">{error.message}</Notice>}
        {step === 'otp' && info && <Notice tone="success">{info}</Notice>}
        {step === 'email' && (
          <form className="stack" onSubmit={sendCode} noValidate>
            <Input label="Email" icon={Mail} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <Button type="submit" size="lg" block loading={busy} icon={Send}>Send code</Button>
          </form>
        )}
        {step === 'otp' && (
          <form className="stack" onSubmit={verify} noValidate>
            <OtpInput value={otp} onChange={setOtp} disabled={busy} />
            <Button type="submit" size="lg" block loading={busy} icon={KeyRound}>Verify code</Button>
          </form>
        )}
        {step === 'password' && (
          <form className="stack" onSubmit={reset} noValidate>
            <div>
              <PasswordInput label="New password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <PasswordStrength value={password} />
            </div>
            <Button type="submit" size="lg" block loading={busy}>Update password</Button>
          </form>
        )}
      </div>
      <p className="auth-foot"><Link to="/login" className="strong">Back to sign in</Link></p>
    </AuthShell>
  )
}
