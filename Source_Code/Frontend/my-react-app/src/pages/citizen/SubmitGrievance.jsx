import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import toast from 'react-hot-toast'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, LocateFixed, Send } from 'lucide-react'
import { complaints } from '../../services/api'
import { clearDraft, loadDraft, newRequestId, saveDraft, submitSafely, userKey } from '../../services/outbox'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import Notice from '../../components/ui/Notice'
import { StatusBadge } from '../../components/ui/Badge'
import PageHeader from '../../components/ui/PageHeader'
import { Input, Select, Textarea } from '../../components/ui/Field'
import { ErrorState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import ImageDropzone from '../../components/forms/ImageDropzone'
import { revokeAll } from '../../utils/files'
import { LANGUAGES, MAX_IMAGES } from '../../utils/constants'
import { isIndianMobile } from '../../utils/validators'

const STEPS = ['Issue', 'Location', 'Evidence', 'Review']
const EMPTY = {
  categoryId: '', title: '', details: '', language: 'English',
  district: '', taluka: '', locality: '', address: '', latitude: '', longitude: '', mobileNumber: '',
}

export default function SubmitGrievance() {
  useTitle('Submit grievance')
  const { user } = useAuth()
  const cats = useQuery(() => complaints.categories(), [])
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [form, setForm] = useState({ ...EMPTY, mobileNumber: user.mobileNumber || '' })
  const [images, setImages] = useState([])
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState(null)
  const [done, setDone] = useState(null)
  const [locating, setLocating] = useState(false)
  const imagesRef = useRef(images)
  const requestIdRef = useRef(null)
  const loadedRef = useRef(false)
  // Separate from the chat assistant's draft.
  const draftKey = `${userKey(user)}:form`

  // Restore an unfinished form, then save every change (photos are added again by the citizen).
  useEffect(() => {
    loadDraft(draftKey).then((saved) => {
      if (saved?.form) {
        setForm(saved.form)
        toast('Your unfinished report was restored.')
      }
      loadedRef.current = true
    })
  }, [draftKey])
  useEffect(() => {
    if (loadedRef.current && !done && (form.title || form.details)) saveDraft(draftKey, { form })
  }, [draftKey, form, done])

  useEffect(() => { imagesRef.current = images }, [images])
  useEffect(() => () => revokeAll(imagesRef.current), [])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const categories = cats.data?.categories || []
  const category = categories.find((c) => c._id === form.categoryId)
  const description = `${form.title.trim()}\n\n${form.details.trim()}`

  const validate = (s) => {
    const e = {}
    if (s === 0) {
      if (!form.categoryId) e.categoryId = 'Choose the category that fits best'
      if (form.title.trim().length < 5) e.title = 'Give your grievance a short title (min 5 characters)'
      if (form.title.length > 120) e.title = 'Keep the title under 120 characters'
      if (form.details.trim().length < 10) e.details = 'Describe the issue in at least 10 characters'
      if (description.length > 2000) e.details = 'Title and description together must be under 2000 characters'
    }
    if (s === 1) {
      if (!form.district.trim()) e.district = 'District is required so we can route your complaint'
      if (!form.locality.trim()) e.locality = 'Locality helps officers find the spot'
      if (form.mobileNumber && !isIndianMobile(form.mobileNumber)) e.mobileNumber = 'Enter a valid Indian mobile number'
    }
    return e
  }

  const go = (n) => {
    if (n > step) {
      const e = validate(step)
      setErrors(e)
      if (Object.keys(e).length) return
    }
    setDir(n > step ? 1 : -1)
    setStep(n)
  }

  const locate = () => {
    if (!navigator.geolocation) return toast.error('Location is not supported by this browser.')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setForm((f) => ({ ...f, latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) }))
        setLocating(false)
        toast.success('Coordinates captured')
      },
      () => { setLocating(false); toast.error('Could not get your location. Please allow access or enter details manually.') },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const submit = async () => {
    const e = { ...validate(0), ...validate(1) }
    if (Object.keys(e).length) { setErrors(e); setStep(Object.keys(validate(0)).length ? 0 : 1); return }
    setBusy(true)
    setServerError(null)
    try {
      const fd = new FormData()
      fd.append('categoryId', form.categoryId)
      fd.append('description', description)
      fd.append('language', form.language)
      ;['district', 'taluka', 'locality', 'address', 'latitude', 'longitude', 'mobileNumber'].forEach((k) => {
        if (String(form[k]).trim()) fd.append(k, String(form[k]).trim())
      })
      requestIdRef.current ||= newRequestId()
      const result = await submitSafely(userKey(user), {
        id: requestIdRef.current,
        fields: [...fd.entries()],
        files: images.map((i) => i.file),
      })
      await clearDraft(draftKey)
      revokeAll(images)
      setImages([])
      if (result.queued) {
        toast('No connection. Saved on this device, not submitted yet. It will be sent automatically.', { duration: 10000 })
        reset()
        return
      }
      setDone(result.response)
    } catch (err) {
      setServerError(err)
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const reset = () => { requestIdRef.current = null; setForm({ ...EMPTY, mobileNumber: user.mobileNumber || '' }); setStep(0); setErrors({}); setDone(null); setServerError(null) }

  if (done) {
    return (
      <Card className="success-screen" style={{ maxWidth: 640, margin: '0 auto' }}>
        <motion.div className="success-ring" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}><CheckCircle2 size={44} /></motion.div>
        <h1>Grievance submitted</h1>
        <div className="row-sm" style={{ justifyContent: 'center', marginTop: 8 }}><span className="muted">Status</span><StatusBadge status={done.status || 'Submitted'} /></div>
        <p className="muted" style={{ marginTop: 6 }}>Your ticket ID is</p>
        <div className="ticket-box">
          <b className="mono">{done.ticketId}</b>
          <Button variant="secondary" size="sm" icon={Copy} onClick={() => { navigator.clipboard?.writeText(done.ticketId); toast.success('Ticket ID copied') }}>Copy</Button>
        </div>
        <p className="muted" style={{ maxWidth: 460, margin: '14px auto 24px' }}>
          Our AI agents are now analysing your complaint, after which an officer from the responsible department will review it. You will be notified at every step.
        </p>
        <div className="row-wrap" style={{ justifyContent: 'center' }}>
          <Link to={`/citizen/grievances/${done.id}`}><Button>View grievance</Button></Link>
          <Link to={`/citizen/track?ticket=${done.ticketId}`}><Button variant="secondary">Track status</Button></Link>
          <Button variant="ghost" onClick={reset}>Submit another</Button>
        </div>
      </Card>
    )
  }

  return (
    <div style={{ maxWidth: 780, margin: '0 auto' }}>
      <PageHeader title="Submit a grievance" subtitle="Tell us what happened. The more detail you give, the faster it can be resolved." />
      <div className="wizard-steps" aria-label="Progress">
        {STEPS.map((s, i) => (
          <div key={s} className={`wstep ${i === step ? 'active' : ''} ${i < step ? 'done' : ''}`} aria-current={i === step ? 'step' : undefined}>
            <span className="n">{i < step ? <Check size={15} /> : i + 1}</span>
            <span className="t">{s}</span>
            {i < STEPS.length - 1 && <span className="bar" />}
          </div>
        ))}
      </div>

      <Card pad style={{ overflow: 'hidden' }}>
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div key={step} initial={{ opacity: 0, x: dir * 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -28 }} transition={{ duration: 0.2 }}>
            {step === 0 && (
              <div className="stack">
                <h2>What is the issue?</h2>
                {cats.error ? <ErrorState error={cats.error} onRetry={cats.refetch} /> : cats.loading && !cats.data ? <Skeleton h={42} /> : (
                  <Select label="Category" required value={form.categoryId} onChange={set('categoryId')} error={errors.categoryId}
                    hint={category?.description || 'The responsible department is assigned automatically from the category.'}>
                    <option value="">Select a category…</option>
                    {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </Select>
                )}
                <Input label="Title" required placeholder="e.g. No water supply for 3 days in Vishnupuri" maxLength={120} value={form.title} onChange={set('title')} error={errors.title} />
                <Textarea label="Detailed description" required rows={6} placeholder="What happened, since when, how many people are affected, anything an officer should know…"
                  value={form.details} onChange={set('details')} error={errors.details} counter={`${description.length}/2000`} hint="You can write in English, Hindi or Marathi." />
                <Select label="Language of your description" value={form.language} onChange={set('language')}>
                  {LANGUAGES.map((l) => <option key={l}>{l}</option>)}
                </Select>
              </div>
            )}
            {step === 1 && (
              <div className="stack">
                <h2>Where is it happening?</h2>
                <div className="form-grid">
                  <Input label="District" required placeholder="e.g. Nanded" value={form.district} onChange={set('district')} error={errors.district} />
                  <Input label="Taluka" placeholder="e.g. Nanded" value={form.taluka} onChange={set('taluka')} />
                  <Input label="Locality" required placeholder="e.g. Vishnupuri" value={form.locality} onChange={set('locality')} error={errors.locality} />
                  <Input label="Contact mobile" inputMode="tel" placeholder="10-digit mobile" value={form.mobileNumber} onChange={set('mobileNumber')} error={errors.mobileNumber} hint="Optional — used if the officer needs to reach you." />
                  <Textarea className="span-2" label="Address / landmark" rows={2} placeholder="Street, landmark or nearby building" value={form.address} onChange={set('address')} />
                </div>
                <div className="row-wrap">
                  <Button variant="secondary" icon={LocateFixed} loading={locating} onClick={locate}>Use my current location</Button>
                  {form.latitude && <span className="small muted mono">{form.latitude}, {form.longitude}</span>}
                </div>
              </div>
            )}
            {step === 2 && (
              <div className="stack">
                <div><h2>Add photos</h2><p className="muted small" style={{ marginTop: 4 }}>Optional, but photos help officers verify and prioritise faster. Up to {MAX_IMAGES} images.</p></div>
                <ImageDropzone value={images} onChange={setImages} />
              </div>
            )}
            {step === 3 && (
              <div className="stack">
                <h2>Review &amp; submit</h2>
                {serverError && <Notice tone="danger" title="Could not submit">{serverError.message}{serverError.errors?.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{serverError.errors.map((x, i) => <li key={i}>{x.field}: {x.message}</li>)}</ul>}</Notice>}
                <dl className="kv">
                  <dt>Category</dt><dd>{category?.name}</dd>
                  <dt>Title</dt><dd>{form.title}</dd>
                  <dt>Description</dt><dd style={{ whiteSpace: 'pre-wrap', fontWeight: 450 }}>{form.details}</dd>
                  <dt>Language</dt><dd>{form.language}</dd>
                  <dt>Location</dt><dd>{[form.locality, form.taluka, form.district].filter(Boolean).join(', ')}{form.address && <div className="muted small" style={{ fontWeight: 450 }}>{form.address}</div>}</dd>
                  <dt>Contact</dt><dd>{form.mobileNumber || '—'}</dd>
                  <dt>Photos</dt><dd>{images.length ? <div className="previews" style={{ marginTop: 0 }}>{images.map((i) => <div key={i.id} className="preview"><img src={i.url} alt="" /></div>)}</div> : 'None attached'}</dd>
                </dl>
                <Notice tone="violet">After submission, AI agents analyse the complaint and an officer reviews it. AI only recommends — a human always decides.</Notice>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
        <div className="row between" style={{ marginTop: 28 }}>
          <Button variant="ghost" icon={ArrowLeft} onClick={() => go(step - 1)} disabled={step === 0 || busy}>Back</Button>
          {step < STEPS.length - 1
            ? <Button iconRight={ArrowRight} onClick={() => go(step + 1)}>Continue</Button>
            : <Button variant="teal" icon={Send} loading={busy} onClick={submit}>Submit grievance</Button>}
        </div>
      </Card>
    </div>
  )
}
