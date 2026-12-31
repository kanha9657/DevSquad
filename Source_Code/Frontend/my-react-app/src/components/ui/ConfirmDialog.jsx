import Modal from './Modal'
import Button from './Button'

export default function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', tone = 'primary', loading, onConfirm, onClose }) {
  return (
    <Modal
      open={open} onClose={onClose} title={title} busy={loading}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button variant={tone} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </>
      )}
    >
      <p className="muted" style={{ paddingBottom: 8 }}>{message}</p>
    </Modal>
  )
}
