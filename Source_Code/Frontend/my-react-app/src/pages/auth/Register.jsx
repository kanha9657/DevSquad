import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Mail, Phone, UserPlus, UserRound } from 'lucide-react'
import AuthShell from '../../components/common/AuthShell'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { Input } from '../../components/ui/Field'
import PasswordInput from '../../components/forms/PasswordInput'
import PasswordStrength from '../../components/forms/PasswordStrength'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import { ROLE_HOME } from '../../utils/constants'
import { isEmail, isIndianMobile, isStrongPassword } from '../../utils/validators'

export default function Register() {
  useTitle('Create account')
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ username: '', email: '', mobileNumber: '', password: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (form.username.trim().length < 2) errs.username = 'Enter your full name (2–60 characters)'
    if (!isEmail(form.email)) errs.email = 'Enter a valid email address'
    if (form.mobileNumber && !isIndianMobile(form.mobileNumber)) errs.mobileNumber = 'Enter a valid Indian mobile number'
    if (!isStrongPassword(form.password)) errs.password = 'Password does not meet the requirements'
    if (form.confirm !== form.password) errs.confirm = 'Passwords do not match'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    setServerError(null)
    try {
      const res = await register({
        username: form.username.trim(), email: form.email.trim(), password: form.password,
        mobileNumber: form.mobileNumber.trim() || undefined,
      })
      if (res.verified) {
        toast.success('Account created. Welcome to Sahayak AI!')
        navigate(ROLE_HOME.citizen, { replace: true })
      } else {
        toast.success('Account created. Check your email for the OTP.')
        navigate('/verify-email', { state: { email: form.email.trim() }, replace: true })
      }
    } catch (err) {
      setServerError(err)
      setErrors((x) => ({ ...x, ...err.fieldErrors }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
      <h1>Create your citizen account</h1>
      <p className="sub">Register once to submit and track your grievances.</p>
      <form className="stack" onSubmit={submit} noValidate>
        {serverError && <Notice tone="danger">{serverError.message}</Notice>}
        <Input label="Full name" required icon={UserRound} autoComplete="name" placeholder="e.g. Asha Patil" value={form.username} onChange={set('username')} error={errors.username} />
        <Input label="Email" required icon={Mail} type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={set('email')} error={errors.email} />
        <Input label="Mobile number" icon={Phone} inputMode="tel" autoComplete="tel" placeholder="10-digit mobile (optional)" value={form.mobileNumber} onChange={set('mobileNumber')} error={errors.mobileNumber} />
        <div>
          <PasswordInput label="Password" autoComplete="new-password" placeholder="Create a password" value={form.password} onChange={set('password')} error={errors.password} />
          <PasswordStrength value={form.password} />
        </div>
        <PasswordInput label="Confirm password" autoComplete="new-password" placeholder="Re-enter your password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
        <Button type="submit" size="lg" block loading={busy} icon={UserPlus}>Create account</Button>
      </form>
      <p className="auth-foot">Already registered? <Link to="/login" className="strong">Sign in</Link></p>
    </AuthShell>
  )
}
