import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Camera, CheckCheck, ExternalLink, FileText, Image as ImageIcon, MapPin, MoreVertical, Paperclip, RotateCcw, Send,
} from 'lucide-react'
import { complaints } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useClickOutside } from '../../hooks/useClickOutside'
import { useTitle } from '../../hooks/useTitle'
import AgentLogo from '../../components/chat/AgentLogo'
import { filterImages, revokeAll, toPreview } from '../../utils/files'
import { firstName, mapsLink } from '../../utils/format'
import { MAX_IMAGES } from '../../utils/constants'
import '../../styles/chat.css'

const DELAY = import.meta.env.MODE === 'test' ? 0 : 650
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const hhmm = () => new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()
let counter = 0
const nid = () => `m${(counter += 1)}`

const LANGS = [{ label: 'English', value: 'lang:English' }, { label: 'हिन्दी', value: 'lang:Hindi' }, { label: 'मराठी', value: 'lang:Marathi' }]

function Ticks() { return <CheckCheck size={15} className="wa-ticks" aria-label="Delivered" /> }

function Bubble({ m }) {
  const mine = m.from === 'user'
  return (
    <div className={`wa-row ${mine ? 'me' : 'bot'}`}>
      <div className={`wa-bubble ${mine ? 'me' : 'bot'} ${m.type !== 'text' ? 'rich' : ''}`}>
        {m.type === 'text' && <span className="wa-text">{m.text}</span>}
        {m.type === 'image' && <img src={m.url} alt="Photo you shared" className="wa-img" />}
        {m.type === 'location' && (
          <a className="wa-loc" href={mapsLink({ latitude: m.lat, longitude: m.lng })} target="_blank" rel="noreferrer noopener">
            <span className="wa-map"><MapPin size={30} /></span>
            <span><b>Current location</b><small>{Number(m.lat).toFixed(5)}, {Number(m.lng).toFixed(5)}</small></span>
            <ExternalLink size={14} />
          </a>
        )}
        {m.type === 'summary' && (
          <div className="wa-card">
            <b><FileText size={15} /> Grievance summary</b>
            <dl>
              <dt>Category</dt><dd>{m.s.category}</dd>
              <dt>Problem</dt><dd>{m.s.description}</dd>
              <dt>Language</dt><dd>{m.s.language}</dd>
              <dt>Place</dt><dd>{m.s.place}</dd>
              <dt>Location pin</dt><dd>{m.s.pin ? 'Shared' : 'Not shared'}</dd>
              <dt>Photos</dt><dd>{m.s.photos}</dd>
            </dl>
          </div>
        )}
        {m.type === 'ticket' && (
          <div className="wa-card ok">
            <b>✅ Grievance submitted</b>
            <div className="wa-ticket">{m.ticketId}</div>
            <div className="wa-actions">
              <Link to={`/citizen/grievances/${m.id2}`}>View grievance</Link>
              <Link to={`/citizen/track?ticket=${m.ticketId}`}>Track status</Link>
            </div>
          </div>
        )}
        <span className="wa-meta">{m.time}{mine && <Ticks />}</span>
      </div>
    </div>
  )
}

export default function SubmitChat() {
  useTitle('Sahayak AI assistant')
  const { user } = useAuth()
  const cats = useQuery(() => complaints.categories(), [])
  const categories = useMemo(() => cats.data?.categories || [], [cats.data])

  const [messages, setMessages] = useState([])
  const [chips, setChips] = useState([])
  const [typing, setTyping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [menu, setMenu] = useState(false)
  const [header, setHeader] = useState(false)

  const step = useRef('init')
  const data = useRef({})
  const imgs = useRef([])
  const started = useRef(false)
  const bodyRef = useRef(null)
  const galleryRef = useRef(null)
  const cameraRef = useRef(null)
  const attachRef = useRef(null)
  const headRef = useRef(null)
  useClickOutside(attachRef, () => setMenu(false), menu)
  useClickOutside(headRef, () => setHeader(false), header)

  useEffect(() => {
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, typing, chips])
  useEffect(() => () => revokeAll(imgs.current), [])

  const push = (m) => setMessages((ms) => [...ms, { id: nid(), time: hhmm(), type: 'text', ...m }])
  const say = async (items, next = []) => {
    setChips([])
    for (const it of [].concat(items)) {
      setTyping(true)
      await sleep(DELAY)
      setTyping(false)
      push(typeof it === 'string' ? { from: 'bot', text: it } : { from: 'bot', ...it })
    }
    setChips(next)
  }

  // ---------- conversation steps ----------
  const askCategory = async () => {
    step.current = 'category'
    if (!categories.length) {
      await say(['No complaint categories are set up yet. Please ask your administrator to create them.'])
      return
    }
    await say([`Namaste ${firstName(user.username)}! 👋 I’m Sahayak AI.`, 'I’ll help you file a grievance in a few quick messages. What is your problem about?'],
      categories.map((c) => ({ label: c.name, value: `cat:${c._id}` })))
  }
  const askDescription = () => { step.current = 'description'; return say(['Please describe the problem. Tell me what happened, since when, and how many people are affected.']) }
  const askLanguage = () => { step.current = 'language'; return say(['Thanks. Which language did you write in?'], LANGS) }
  const askPhotos = () => {
    step.current = 'photos'
    return say(['Now please share a photo of the problem 📷', 'Tap the 📎 button and choose Photos or Camera. Photos help officers act faster (up to 3).'], [{ label: 'Skip photos', value: 'photos:done' }])
  }
  const askLocation = () => {
    step.current = 'location'
    return say(['Now share the location of the problem 📍', 'Tap the 📎 button → Location, or use the button below.'],
      [{ label: '📍 Share my location', value: 'loc:share' }, { label: '✍️ Type address instead', value: 'loc:type' }])
  }
  const askDistrict = () => { step.current = 'district'; return say(['Which district is it in? (for example: Nanded)']) }
  const askLocality = () => { step.current = 'locality'; return say(['And the locality or area name? (for example: Vishnupuri)']) }
  const askLandmark = () => { step.current = 'landmark'; return say(['Any street or landmark nearby? This is optional.'], [{ label: 'Skip', value: 'skip' }]) }
  const askConfirm = () => {
    step.current = 'confirm'
    const d = data.current
    const s = {
      category: d.categoryName, description: d.description, language: d.language,
      place: [d.landmark, d.locality, d.district].filter(Boolean).join(', '), pin: d.lat != null, photos: imgs.current.length ? `${imgs.current.length} attached` : 'None',
    }
    return say(['Almost done! Please check your grievance:', { type: 'summary', s }],
      [{ label: '✅ Submit grievance', value: 'confirm:submit' }, { label: '✏️ Start over', value: 'confirm:restart' }])
  }

  const restart = async () => {
    revokeAll(imgs.current)
    imgs.current = []
    data.current = {}
    setMessages([])
    setChips([])
    await askCategory()
  }

  const submit = async () => {
    if (busy) return
    setBusy(true)
    setChips([])
    setTyping(true)
    try {
      const d = data.current
      const fd = new FormData()
      fd.append('categoryId', d.categoryId)
      fd.append('description', d.description)
      fd.append('language', d.language)
      ;[['district', d.district], ['locality', d.locality], ['address', d.landmark], ['latitude', d.lat], ['longitude', d.lng], ['mobileNumber', user.mobileNumber]].forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim()) fd.append(k, String(v).trim())
      })
      imgs.current.forEach((i) => fd.append('images', i.file))
      const res = await complaints.create(fd)
      setTyping(false)
      push({ from: 'bot', type: 'ticket', ticketId: res.ticketId, id2: res.id })
      step.current = 'done'
      await say(['We’ve sent it to the responsible department. AI agents are preparing it for the officer, and you’ll get a notification at every step 🔔'], [{ label: '➕ File another grievance', value: 'again' }])
    } catch (e) {
      setTyping(false)
      await say([`Sorry, I couldn’t submit it: ${e.message}`], [{ label: '🔁 Try again', value: 'confirm:submit' }, { label: '✏️ Start over', value: 'confirm:restart' }])
    } finally {
      setBusy(false)
    }
  }

  // ---------- routing of answers (typed text or tapped chips) ----------
  const route = async (v) => {
    const t = v.trim().toLowerCase()
    const s = step.current
    if (v === 'again' || v === 'confirm:restart') return restart()
    if (s === 'category') {
      const id = v.startsWith('cat:') ? v.slice(4) : categories.find((c) => t.length > 1 && (c.name.toLowerCase().includes(t) || t.includes(c.name.toLowerCase())))?._id
      const cat = categories.find((c) => c._id === id)
      if (!cat) return say(['I couldn’t find that category. Please choose one of these 👇'], categories.map((c) => ({ label: c.name, value: `cat:${c._id}` })))
      data.current.categoryId = cat._id
      data.current.categoryName = cat.name
      await say([`Got it — ${cat.name}.`])
      return askDescription()
    }
    if (s === 'description') {
      if (v.trim().length < 10) return say(['Could you tell me a little more? Please write at least 10 characters.'])
      if (v.trim().length > 1900) return say(['That’s a bit long. Please shorten it to under 1900 characters.'])
      data.current.description = v.trim()
      return askLanguage()
    }
    if (s === 'language') {
      const lang = v.startsWith('lang:') ? v.slice(5) : /hin|हि/.test(t) ? 'Hindi' : /mar|मर/.test(t) ? 'Marathi' : /eng/.test(t) ? 'English' : null
      if (!lang) return say(['Please pick a language 👇'], LANGS)
      data.current.language = lang
      return askPhotos()
    }
    if (s === 'photos') {
      if (v === 'photos:done' || /^(done|skip|no|next)/.test(t)) return askLocation()
      if (v === 'photos:more') { galleryRef.current?.click(); return undefined }
      return say(['Tap the 📎 button to add a photo, or choose Skip.'], [{ label: 'Skip photos', value: 'photos:done' }])
    }
    if (s === 'location') {
      if (v === 'loc:share') return shareLocation()
      if (v === 'loc:type' || /type|address|manual/.test(t)) return askDistrict()
      return say(['Please share your location, or choose to type the address 👇'], [{ label: '📍 Share my location', value: 'loc:share' }, { label: '✍️ Type address instead', value: 'loc:type' }])
    }
    if (s === 'district') {
      if (v.trim().length < 2) return say(['Please type the district name.'])
      data.current.district = v.trim()
      return askLocality()
    }
    if (s === 'locality') {
      if (v.trim().length < 2) return say(['Please type the locality or area name.'])
      data.current.locality = v.trim()
      return askLandmark()
    }
    if (s === 'landmark') {
      if (v !== 'skip' && !/^skip$/i.test(t)) data.current.landmark = v.trim().slice(0, 200)
      return askConfirm()
    }
    if (s === 'confirm') {
      if (v === 'confirm:submit' || /^(yes|submit|ok|okay|confirm)/.test(t)) return submit()
      return say(['Tap Submit to send your grievance, or Start over to change it.'], [{ label: '✅ Submit grievance', value: 'confirm:submit' }, { label: '✏️ Start over', value: 'confirm:restart' }])
    }
    if (s === 'done') return say(['Your grievance is already submitted. Want to file another one?'], [{ label: '➕ File another grievance', value: 'again' }])
    return undefined
  }

  const sendText = async (e) => {
    e.preventDefault()
    const text = input.trim()
    if (!text || typing || busy) return
    setInput('')
    push({ from: 'user', text })
    await route(text)
  }
  const tapChip = async (c) => {
    if (typing || busy) return
    setChips([])
    if (c.value === 'photos:more') { galleryRef.current?.click(); return }
    push({ from: 'user', text: c.label })
    await route(c.value)
  }

  // ---------- attachments ----------
  const addFiles = async (fileList) => {
    setMenu(false)
    const { accepted, errors } = filterImages(Array.from(fileList || []), MAX_IMAGES - imgs.current.length)
    if (errors.length) await say([errors[0]])
    if (!accepted.length) return
    const items = accepted.map(toPreview)
    imgs.current = [...imgs.current, ...items]
    items.forEach((i) => push({ from: 'user', type: 'image', url: i.url }))
    const n = imgs.current.length
    if (step.current === 'photos') {
      await say([`📷 Photo added (${n}/${MAX_IMAGES}).`], n < MAX_IMAGES ? [{ label: 'Add another', value: 'photos:more' }, { label: 'Done', value: 'photos:done' }] : [{ label: 'Done', value: 'photos:done' }])
    } else {
      await say([`📷 Photo saved (${n}/${MAX_IMAGES}).`], chips)
    }
  }
  const shareLocation = async () => {
    setMenu(false)
    if (!navigator.geolocation) return say(['This browser can’t share location. Please type the address instead.'], [{ label: '✍️ Type address instead', value: 'loc:type' }])
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (p) => {
          data.current.lat = p.coords.latitude.toFixed(6)
          data.current.lng = p.coords.longitude.toFixed(6)
          push({ from: 'user', type: 'location', lat: data.current.lat, lng: data.current.lng })
          if (step.current === 'location') { await say(['📍 Location received, thank you!']); await askDistrict() } else await say(['📍 Location saved.'], chips)
          resolve()
        },
        async () => {
          await say(['I couldn’t get your location. Please allow location access in the browser, or type the address.'], [{ label: '🔁 Try again', value: 'loc:share' }, { label: '✍️ Type address instead', value: 'loc:type' }])
          resolve()
        },
        { enableHighAccuracy: true, timeout: 10000 },
      )
    })
  }

  // greet once the categories have loaded (guard is set inside the timer so React StrictMode re-runs are safe)
  useEffect(() => {
    if (!cats.data) return undefined
    const t = setTimeout(() => { if (started.current) return; started.current = true; askCategory() }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats.data])

  const locked = typing || busy
  return (
    <div className="wa">
      <div className="wa-head">
        <AgentLogo size={44} />
        <div className="grow">
          <h1 className="wa-title">Sahayak AI</h1>
          <small>{typing ? 'typing…' : 'Grievance assistant · online'}</small>
        </div>
        <div className="menu-wrap" ref={headRef}>
          <button className="wa-icon" onClick={() => setHeader((o) => !o)} aria-label="Chat options" aria-expanded={header}><MoreVertical size={20} /></button>
          {header && (
            <div className="menu" style={{ minWidth: 200 }}>
              <button className="menu-item" onClick={() => { setHeader(false); restart() }}><RotateCcw size={16} /> Start over</button>
              <Link className="menu-item" to="/citizen/submit-form" style={{ color: 'inherit' }}><FileText size={16} /> Use classic form</Link>
            </div>
          )}
        </div>
      </div>

      <div className="wa-body" ref={bodyRef}>
        <div className="wa-day">Today</div>
        <div className="wa-secure">🔒 You are chatting with a guided assistant, not a person. It collects your details; officers review every grievance.</div>
        {cats.error && <div className="wa-secure err">Could not load categories: {cats.error.message}</div>}
        {messages.map((m) => <Bubble key={m.id} m={m} />)}
        {typing && <div className="wa-row bot"><div className="wa-bubble bot wa-typing" aria-label="Sahayak AI is typing"><i /><i /><i /></div></div>}
        {chips.length > 0 && !locked && (
          <div className="wa-chips">{chips.map((c) => <button key={c.value} onClick={() => tapChip(c)}>{c.label}</button>)}</div>
        )}
      </div>

      <form className="wa-input" onSubmit={sendText}>
        <div className="menu-wrap" ref={attachRef}>
          <button type="button" className="wa-icon dark" onClick={() => setMenu((o) => !o)} aria-label="Attach" aria-expanded={menu}><Paperclip size={22} /></button>
          {menu && (
            <div className="wa-attach">
              <button type="button" onClick={() => galleryRef.current?.click()}><span style={{ background: '#7c3aed' }}><ImageIcon size={20} /></span>Photos</button>
              <button type="button" onClick={() => cameraRef.current?.click()}><span style={{ background: '#dc2626' }}><Camera size={20} /></span>Camera</button>
              <button type="button" onClick={shareLocation}><span style={{ background: '#16a34a' }}><MapPin size={20} /></span>Location</button>
            </div>
          )}
        </div>
        <input className="wa-field" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type a message" aria-label="Type a message" autoComplete="off" />
        <button type="submit" className="wa-send" disabled={!input.trim() || locked} aria-label="Send"><Send size={20} /></button>
        <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-testid="gallery-input" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
      </form>
    </div>
  )
}
