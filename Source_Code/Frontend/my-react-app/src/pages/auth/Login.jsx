import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { LogIn, Mail } from 'lucide-react'
import AuthShell from '../../components/common/AuthShell'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { Input } from '../../components/ui/Field'
import PasswordInput from '../../components/forms/PasswordInput'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import { ROLE_HOME } from '../../utils/constants'
import { isEmail } from '../../utils/validators'

const SHARED = ['/notifications', '/profile', '/solutions']

export default function Login() {
  useTitle('Sign in')
  const { login } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()
  const [form, setForm] = useState({ email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!isEmail(form.email)) errs.email = 'Enter a valid email address'
    if (!form.password) errs.password = 'Password is required'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    setServerError(null)
    try {
      const user = await login(form.email.trim(), form.password)
      const from = state?.from
      const ok = from && (from.startsWith(`/${user.role}`) || SHARED.some((p) => from.startsWith(p)))
      toast.success(`Welcome back, ${user.username.split(' ')[0]}!`)
      navigate(ok ? from : ROLE_HOME[user.role], { replace: true })
    } catch (err) {
      setServerError(err)
    } finally {
      setBusy(false)
    }
  }

  const unverified = serverError?.status === 403 && /not verified/i.test(serverError.message)

  return (
    <AuthShell>
      <h1>Welcome back</h1>
      <p className="sub">Sign in with your registered email to continue.</p>
      <form className="stack" onSubmit={submit} noValidate>
        {serverError && (
          <Notice tone="danger">
            {serverError.message}
            {unverified && <> <Link to="/verify-email" state={{ email: form.email }} className="strong">Verify your email</Link></>}
          </Notice>
        )}
        <Input label="Email" icon={Mail} type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={set('email')} error={errors.email} />
        <PasswordInput autoComplete="current-password" placeholder="Enter your password" value={form.password} onChange={set('password')} error={errors.password} />
        <div className="right"><Link to="/forgot-password" className="small strong">Forgot password?</Link></div>
        <Button type="submit" size="lg" block loading={busy} icon={LogIn}>Sign in</Button>
      </form>
      <p className="auth-foot">New citizen? <Link to="/register" className="strong">Create an account</Link></p>
      <p className="tiny muted center" style={{ marginTop: 14 }}>Officer, worker and admin accounts are created by an administrator.</p>
    </AuthShell>
  )
}
