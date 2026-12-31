import { useState } from 'react'
import { Eye, EyeOff, Lock } from 'lucide-react'
import { Input } from '../ui/Field'

export default function PasswordInput({ label = 'Password', ...props }) {
  const [show, setShow] = useState(false)
  return (
    <Input
      label={label} icon={Lock} type={show ? 'text' : 'password'}
      trailing={(
        <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      )}
      {...props}
    />
  )
}
