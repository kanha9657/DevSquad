import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ImagePlus, X } from 'lucide-react'
import { MAX_IMAGES } from '../../utils/constants'
import { filterImages, revokeAll, toPreview } from '../../utils/files'

/**
 * Drag & drop image picker. `value` is an array of { id, file, url }.
 * The parent owns the list and must call revokeAll() when it is finished with it.
 */
export default function ImageDropzone({ value, onChange, max = MAX_IMAGES, label = 'Drag & drop images here, or click to browse' }) {
  const inputRef = useRef(null)
  const [drag, setDrag] = useState(false)
  const [errors, setErrors] = useState([])
  const full = value.length >= max

  const add = (fileList) => {
    const { accepted, errors: errs } = filterImages(Array.from(fileList || []), max - value.length)
    setErrors(errs)
    if (accepted.length) onChange([...value, ...accepted.map(toPreview)])
  }
  const remove = (id) => {
    const t = value.find((v) => v.id === id)
    if (t) revokeAll([t])
    onChange(value.filter((v) => v.id !== id))
  }

  return (
    <div>
      <div
        className={`dropzone ${drag ? 'drag' : ''} ${full ? 'disabled' : ''}`}
        role="button" tabIndex={full ? -1 : 0} aria-disabled={full}
        onClick={() => !full && inputRef.current?.click()}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !full) { e.preventDefault(); inputRef.current?.click() } }}
        onDragOver={(e) => { e.preventDefault(); if (!full) setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!full) add(e.dataTransfer.files) }}
      >
        <div className="ic"><ImagePlus size={24} /></div>
        <div className="strong">{full ? `Maximum of ${max} images reached` : label}</div>
        <div className="small muted" style={{ marginTop: 4 }}>JPEG, PNG or WebP · up to 5 MB each · {value.length}/{max} added</div>
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple={max > 1} hidden
          onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      </div>
      {errors.length > 0 && <div className="field-error" role="alert" style={{ marginTop: 8, flexDirection: 'column', alignItems: 'flex-start' }}>{errors.map((e) => <span key={e}>{e}</span>)}</div>}
      {value.length > 0 && (
        <div className="previews">
          <AnimatePresence>
            {value.map((v) => (
              <motion.div key={v.id} className="preview" layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                <img src={v.url} alt={v.file.name} />
                <button type="button" onClick={() => remove(v.id)} aria-label={`Remove ${v.file.name}`}><X size={14} /></button>
                <div className="cap">{v.file.name}</div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}
