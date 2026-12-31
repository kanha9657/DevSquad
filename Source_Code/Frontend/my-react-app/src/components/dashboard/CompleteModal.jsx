import { useState } from 'react'
import toast from 'react-hot-toast'
import { CheckCheck } from 'lucide-react'
import { worker } from '../../services/api'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Notice from '../ui/Notice'
import { Textarea } from '../ui/Field'
import ImageDropzone from '../forms/ImageDropzone'
import { revokeAll } from '../../utils/files'

/** Submit work completion: the backend requires one `workImage` photo. */
export default function CompleteModal({ task, onClose, onDone }) {
  const [images, setImages] = useState([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const close = () => {
    if (busy) return
    revokeAll(images)
    setImages([])
    setNote('')
    setErr('')
    onClose()
  }
  const submit = async () => {
    setBusy(true)
    setErr('')
    try {
      const fd = new FormData()
      fd.append('workImage', images[0].file)
      if (note.trim()) fd.append('note', note.trim())
      await worker.complete(task._id, fd)
      toast.success('Marked as completed — awaiting officer verification')
      revokeAll(images)
      setImages([])
      setNote('')
      onClose()
      onDone?.()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal open={!!task} onClose={close} busy={busy} title="Submit completed work" subtitle={task?.ticketId}
      footer={<><Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button><Button variant="teal" icon={CheckCheck} loading={busy} disabled={!images.length} onClick={submit}>Submit for verification</Button></>}>
      <div className="stack">
        {err && <Notice tone="danger">{err}</Notice>}
        <Notice>A photo of the finished work is required. An officer will verify it before the complaint is resolved and your payout is credited.</Notice>
        <ImageDropzone value={images} onChange={setImages} max={1} label="Drop the completion photo here, or click to browse" />
        <Textarea label="Note (optional)" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the officer should know about the work done" />
      </div>
    </Modal>
  )
}
