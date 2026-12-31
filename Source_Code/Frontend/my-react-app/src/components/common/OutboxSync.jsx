import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Button from '../ui/Button'
import Notice from '../ui/Notice'
import { OUTBOX_EVENT, flushPending, listPending, removePending, userKey } from '../../services/outbox'

/** Retries saved submissions when the connection returns, and shows what is still waiting. */
export default function OutboxSync({ user }) {
  const userId = userKey(user)
  const [items, setItems] = useState([])

  const refresh = useCallback(() => listPending(userId).then(setItems), [userId])

  const retry = useCallback(async () => {
    if (navigator.onLine === false) return refresh()
    const sent = await flushPending(userId)
    sent.forEach((s) => toast.success(`Saved complaint sent. Ticket ${s.ticketId}`, { duration: 15000 }))
    return refresh()
  }, [userId, refresh])

  useEffect(() => {
    retry()
    const timer = setInterval(retry, 30000)
    window.addEventListener('online', retry)
    window.addEventListener(OUTBOX_EVENT, refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', retry)
      window.removeEventListener(OUTBOX_EVENT, refresh)
    }
  }, [retry, refresh])

  if (!items.length) return null
  const failed = items.filter((i) => i.error)

  return (
    <Notice tone="warning" title={`${items.length} complaint(s) not sent yet`}>
      Saved on this device. They will be sent when the connection returns.
      {failed.map((i) => (
        <div key={i.id} className="small" style={{ marginTop: 6 }}>
          Could not send: {i.error} <button type="button" onClick={() => removePending(i.id)}>Discard</button>
        </div>
      ))}
      <div style={{ marginTop: 8 }}><Button variant="secondary" size="sm" onClick={retry}>Retry now</Button></div>
    </Notice>
  )
}
