
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUp, Camera, ExternalLink, FileText, Image as ImageIcon,
  MapPin, Mic, MoreHorizontal, Plus, RotateCcw, Square,
  Volume2, X, AlertCircle, CheckCircle2
} from 'lucide-react'

import { complaints } from '../../services/api'
import { clearDraft, loadDraft, newRequestId, saveDraft, submitSafely, userKey } from '../../services/outbox'
import { useAuth } from '../../hooks/useAuth'
import { useClickOutside } from '../../hooks/useClickOutside'
import { useTitle } from '../../hooks/useTitle'
import AgentLogo from '../../components/chat/AgentLogo'
import { filterImages, revokeAll, toPreview } from '../../utils/files'
import { mapsLink } from '../../utils/format'
import { MAX_IMAGES } from '../../utils/constants'
import '../../styles/chat.css'

const DELAY = import.meta.env.MODE === 'test' ? 0 : 650
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let counter = 0
const nid = () => `m${++counter}`

const VOICE_LANGS = [
  { label: 'Auto', value: 'auto' },
  { label: 'EN', value: 'en-IN' },
  { label: 'हिं', value: 'hi-IN' },
  { label: 'मरा', value: 'mr-IN' },
]

function speak(text) {
  if (!window.speechSynthesis) return

  window.speechSynthesis.cancel()

  const utterance = new SpeechSynthesisUtterance(
    text.replace(/\p{Extended_Pictographic}/gu, '')
  )

  utterance.lang = /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN'
  window.speechSynthesis.speak(utterance)
}

function Bubble({ message }) {
  const mine = message.from === 'user'

  return (
    <div className={`wa-row ${mine ? 'me' : 'bot'}`}>
      {!mine && <AgentLogo size={28} />}

      <div className={`wa-bubble ${mine ? 'me' : 'bot'} ${message.type !== 'text' ? 'rich' : ''}`}>
        {message.type === 'text' && (
          <span className="wa-text">{message.text}</span>
        )}

        {!mine && message.type === 'text' && (
          <button
            type="button"
            className="wa-speak"
            onClick={() => speak(message.text)}
            aria-label="Read aloud"
            title="Read aloud"
          >
            <Volume2 size={15} />
          </button>
        )}

        {message.type === 'image' && (
          <img src={message.url} alt="Photo you shared" className="wa-img" />
        )}

        {message.type === 'location' && (
          <a
            className="wa-loc"
            href={mapsLink({
              latitude: message.lat,
              longitude: message.lng,
            })}
            target="_blank"
            rel="noreferrer noopener"
          >
            <span className="wa-map"><MapPin size={30} /></span>
            <span>
              <b>Location shared</b>
              <small>
                {Number(message.lat).toFixed(5)}, {Number(message.lng).toFixed(5)}
              </small>
            </span>
            <ExternalLink size={14} />
          </a>
        )}

        {message.type === 'draft' && (
          <div className="wa-card" data-testid="complaint-draft">
            <b><FileText size={15} /> Complaint draft</b>

            <dl>
              <dt>To</dt>
              <dd>{message.draft.category || 'Selected category'}</dd>

              <dt>From</dt>
              <dd>{message.draft.from}</dd>

              <dt>Date</dt>
              <dd>{message.draft.date}</dd>

              <dt>Problem</dt>
              <dd style={{ whiteSpace: 'pre-line' }}>{message.draft.description}</dd>

              <dt>Location</dt>
              <dd>
                <div>{message.draft.location}</div>
                {message.draft.coordinates && (
                  <small style={{ color: '#64748b', display: 'block', marginTop: 2 }}>
                    GPS: {message.draft.coordinates}
                  </small>
                )}
                {message.draft.mapUrl && (
                  <a
                    href={message.draft.mapUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{ display: 'inline-block', marginTop: 4 }}
                  >
                    Open in Maps
                  </a>
                )}
                {message.draft.mapEmbedUrl && (
                  <iframe
                    title="Complaint location map"
                    src={message.draft.mapEmbedUrl}
                    style={{
                      width: '100%',
                      height: 160,
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      marginTop: 8,
                    }}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                )}
              </dd>

              <dt>Photos</dt>
              <dd>{message.draft.photos}</dd>
            </dl>
          </div>
        )}

        {message.type === 'ticket' && (
          <div className="wa-card ok">
            <b>✅ Grievance submitted</b>
            <div className="wa-ticket">{message.ticketId}</div>

            <div className="wa-actions">
              <Link to={`/citizen/grievances/${message.grievanceId}`}>
                View grievance
              </Link>

              <Link to={`/citizen/track?ticket=${message.ticketId}`}>
                Track status
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function SubmitChat() {
  useTitle('Sahayak AI assistant')

  const { user } = useAuth()

  const [messages, setMessages] = useState([])
  const [chips, setChips] = useState([])
  const [typing, setTyping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [menu, setMenu] = useState(false)
  const [header, setHeader] = useState(false)
  const [listening, setListening] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [voiceLang, setVoiceLang] = useState('auto')

  // Validation and category selection
  const [validationOpen, setValidationOpen] = useState(false)
  const [validationMessage, setValidationMessage] = useState('')
  const [validationError, setValidationError] = useState(false)
  const [categories, setCategories] = useState([])
  const [selectedCategory, setSelectedCategory] = useState(null)
  const [loadingCategories, setLoadingCategories] = useState(false)

  const userId = userKey(user)
  const requestIdRef = useRef(null)
  const categoryRef = useRef(null)
  const savedRef = useRef(null)

  const recRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const audioChunksRef = useRef([])
  const audioInputRef = useRef(null)
  const descriptionRef = useRef('')
  const editingRef = useRef(false)
  const locationRef = useRef(null)
  const imagesRef = useRef([])
  const startedRef = useRef(false)
  const bodyRef = useRef(null)
  const galleryRef = useRef(null)
  const cameraRef = useRef(null)
  const attachRef = useRef(null)
  const headRef = useRef(null)

  useClickOutside(attachRef, () => setMenu(false), menu)
  useClickOutside(headRef, () => setHeader(false), header)

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
  }, [messages, typing, chips])

  useEffect(() => {
    return () => revokeAll(imagesRef.current)
  }, [])

  const push = (message) => {
    setMessages((current) => [
      ...current,
      { id: nid(), type: 'text', ...message },
    ])
  }

  const say = async (items, nextChips = []) => {
    setChips([])

    for (const item of [].concat(items)) {
      setTyping(true)
      await sleep(DELAY)
      setTyping(false)

      push(
        typeof item === 'string'
          ? { from: 'bot', text: item }
          : { from: 'bot', ...item }
      )
    }

    setChips(nextChips)
  }

  // Keeps the unfinished report on this device so it can be resumed later.
  const persist = () => {
    if (!descriptionRef.current) return
    saveDraft(userId, {
      description: descriptionRef.current,
      location: locationRef.current,
      files: imagesRef.current.map((image) => image.file),
      category: categoryRef.current,
      requestId: requestIdRef.current,
    })
  }

  const startChat = async () => {
    const saved = await loadDraft(userId)
    if (!saved?.description) return askProblem()

    savedRef.current = saved
    await say(
      [`You have an unfinished report: "${saved.description.slice(0, 140)}". It has not been submitted.`],
      [
        { label: 'Resume report', value: 'draft:resume' },
        { label: 'Delete and start new', value: 'confirm:restart' },
      ]
    )
  }

  const resume = async () => {
    const saved = savedRef.current
    if (!saved) return askProblem()

    descriptionRef.current = saved.description
    locationRef.current = saved.location || null
    requestIdRef.current = saved.requestId || null
    categoryRef.current = saved.category || null
    setSelectedCategory(saved.category || null)
    imagesRef.current = (saved.files || []).map(toPreview)
    imagesRef.current.forEach((item) => push({ from: 'user', type: 'image', url: item.url }))

    await say(
      [`Your report is restored${imagesRef.current.length ? ' with its photos' : ''}${saved.location ? ' and location' : ''}. You can add photos with the + button.`],
      [
        ...(saved.location ? [] : [{ label: '📍 Share GPS location', value: 'location:share' }]),
        { label: '📝 Validate complaint', value: 'draft:make' },
      ]
    )
  }

  const askProblem = async () => {
    await say([
      `Namaste ${user?.username || 'there'}! 👋 I’m Sahayak AI.`,
      'Please tell me what problem you are facing and where it is happening. You can write naturally in English, Hindi or Marathi.',
    ])
  }

  const askPhotos = async (isCritical = false) => {
    await say(
      isCritical
        ? [
            'This looks like a critical or visible site issue. Attaching at least one photo is mandatory before creating your draft. 📷',
            'Tap the + button below to choose Photos or Camera.',
          ]
        : [
            'Would you like to share a photo of the problem? 📷',
            'Tap the + button to choose Photos or Camera. You can also skip this step.',
          ],
      isCritical
        ? [{ label: '📷 Add photo', value: 'photos:more' }]
        : [{ label: 'Skip photos', value: 'photos:done' }]
    )
  }

  const askLocation = async () => {
    await say(
      [
        'Next, please share your current GPS location so the officer can find the exact area. 📍',
        'You can also skip this step.',
      ],
      [
        { label: '📍 Share GPS location', value: 'location:share' },
        { label: 'Skip location', value: 'location:skip' },
      ]
    )
  }

  const askDraft = async () => {
    await say(
      ['I have everything I need. Tap below to validate and prepare your complaint. 📝'],
      [{ label: '📝 Validate complaint', value: 'draft:make' }]
    )
  }

  // Fetch actual active categories from MongoDB
  const loadCategories = async () => {
    setLoadingCategories(true)

    try {
      const response = await complaints.categories()

      const items = response?.categories || []

      setCategories(items)
      return items
    } catch (error) {
      console.error('Category loading failed:', error)
      await say(['I could not load complaint categories. Please try again.'])
      return []
    } finally {
      setLoadingCategories(false)
    }
  }

  // Ask backend to validate description before creating a ticket
  
const CIVIC_KEYWORDS = [
  // English civic issues
  'water', 'pipe', 'pipeline', 'leak', 'leakage', 'drain', 'drainage', 'sewer', 'sewage',
  'gutter', 'overflow', 'flood', 'waterlog', 'electricity', 'electric', 'power', 'cutoff',
  'outage', 'blackout', 'voltage', 'transformer', 'meter', 'wire', 'pole', 'street', 'streetlight',
  'light', 'lamp', 'dark', 'road', 'pothole', 'crack', 'footpath', 'pavement', 'bridge', 'highway',
  'traffic', 'signal', 'parking', 'garbage', 'trash', 'waste', 'dustbin', 'dump', 'litter',
  'clean', 'cleaning', 'sanitation', 'dirty', 'smell', 'stink', 'toilet', 'washroom', 'mosquito',
  'dengue', 'malaria', 'stray', 'dog', 'animal', 'cattle', 'tree', 'branch', 'park', 'encroach',
  'illegal', 'construction', 'noise', 'loudspeaker', 'pollution', 'smoke', 'dust', 'fire',
  'hospital', 'clinic', 'school', 'ration', 'bus', 'transport', 'safety', 'danger', 'broken',
  'damaged', 'blocked', 'jam', 'repair', 'supply', 'bill', 'billing', 'bribe', 'corruption',
  'harassment', 'theft', 'complaint', 'issue', 'problem', 'municipality', 'corporation', 'ward',
  // Hinglish / Hindi / Marathi transliterated keywords
  'paani', 'pani', 'nal', 'bijli', 'light', 'batti', 'khamba', 'taar', 'sadak', 'rasta',
  'khadda', 'gaddha', 'nali', 'naali', 'gatar', 'kachra', 'gandagi', 'safai', 'badbu',
  'machhar', 'kutta', 'ped', 'shor', 'dhuan', 'bhrashtachar', 'rishwat', 'toota', 'tuta',
  'band', 'gaya', 'gayi', 'nahi', 'nahin', 'problem', 'vij', 'veej', 'khatara',
]

const KEYBOARD_MASH_RE = /(asdf|qwert|zxcvb|hjkl|uiop|jklm|mnop|dfgh|cvbn|fghj|ghjk)/i

const checkComplaintTextQuality = (raw) => {
  const text = String(raw || '').trim()
  if (text.length < 10) {
    return { ok: false, message: 'Please describe your civic problem in at least 10 characters.' }
  }

  const normalized = text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const words = normalized.split(' ').filter(Boolean)
  const uniqueWords = new Set(words)
  const compact = normalized.replace(/\s/g, '')

  // Reject single-word / repeated characters / repeated words / mostly symbols or digits
  if (words.length < 2) {
    return { ok: false, message: 'Please describe your civic problem in a complete phrase (at least 2 words).' }
  }
  if (/^(.{1,4})\1{2,}$/.test(compact) || /(.)\1{4,}/.test(compact)) {
    return { ok: false, message: 'Your complaint contains repeated gibberish. Please describe the actual civic problem.' }
  }
  if (words.length >= 3 && uniqueWords.size === 1) {
    return { ok: false, message: 'Please enter a meaningful complaint description instead of repeating the same word.' }
  }

  const allLetters = (normalized.match(/\p{L}/gu) || []).length
  const digits = (normalized.match(/\d/g) || []).length
  if (allLetters < 5 || digits > allLetters) {
    return { ok: false, message: 'Please describe the civic issue in words rather than numbers or symbols.' }
  }

  // Detect Devanagari (Hindi / Marathi) text
  const hasDevanagari = /[\u0900-\u097F]/.test(text)
  if (hasDevanagari) {
    return { ok: true, isCivic: uniqueWords.size >= 2 }
  }

  // Keyboard mash / vowel-starved gibberish check for Latin text
  const latinLetters = (normalized.match(/[a-z]/g) || []).length
  const vowels = (normalized.match(/[aeiou]/g) || []).length
  const longConsonantRun = /[bcdfghjklmnpqrstvwxyz]{6,}/i.test(normalized)
  if (
    KEYBOARD_MASH_RE.test(compact) ||
    (latinLetters >= 8 && vowels / latinLetters < 0.15) ||
    (latinLetters >= 10 && vowels / latinLetters > 0.85) ||
    longConsonantRun
  ) {
    return { ok: false, message: 'That does not look like a valid complaint. Please describe the actual civic problem clearly.' }
  }

  // Check if at least one civic problem keyword is present
  const isCivic = words.some((w) => CIVIC_KEYWORDS.includes(w)) ||
    CIVIC_KEYWORDS.some((kw) => kw.length >= 5 && normalized.includes(kw))

  return { ok: true, isCivic }
}

const CRITICAL_OR_VISUAL_PHOTO_PATTERNS = [
  // Road / infrastructure / physical damage (EN / HI / MR)
  /\b(pothole|potholes|crack|cracks|cracked|collapse|collapsed|broken|break|damage|damaged|caved|sinkhole|debris|footpath|bridge|wall|manhole|uncovered|open\s+manhole|open\s+pit|barricade|accident|hazard|danger|dangerous|unsafe|emergency|critical|stuck|blocked)\b/i,
  /\b(khadda|khaddha|khadde|gaddha|gaddhe|gadde|toota|tooti|tuta|tuti|toot|tut|fut|futa|futi|phut|phuta|phuti|foot|foota|footi|gira|giri|gir|dhans|dhansa|kharab|khula|khuli|khatra|khatarnak|toot\s*gaya|toot\s*gayi|gir\s*gaya|gir\s*gayi|sadak\s+kharab|road\s+kharab|rasta\s+kharab)\b/i,
  /(खड्डा|खड्डे|गड्ढा|गड्ढे|टूट|टूटा|टूटी|तूट|तुटला|तुटली|तुटलेला|खराब|फुट|फुटला|फुटली|पडला|पडली|गिर|उघडा|उघडी|धोका|खतरा|मॅनहोल|मैनहोल)/,
  // Electrical / fire hazards
  /\b(live\s*wire|hanging\s*wire|wire|wires|cable|pole|transformer|spark|sparking|short\s*circuit|fire|burning|smoke|blast|shock|current|electrocution)\b/i,
  /\b(taar|tar|khamba|khamb|aag|dhuan|dhoor|jala|jal|current\s+lag)\b/i,
  /(तार|खांब|खंभा|आग|धूर|धुआं|शॉर्ट|स्पार्क|ट्रान्सफॉर्मर|ट्रांसफार्मर|करंट|धक्का)/,
  // Leakage / burst / overflow / sewage / flooding / drainage block
  /\b(leak|leakage|leaking|leaks|burst|overflow|overflowing|flood|flooding|waterlog|waterlogging|sewage|sewer|gutter|drain|drainage|blocked\s*drain|open\s*drain|choke|choked|stagnant|dirty\s*water)\b/i,
  /\b(gatar|nali|naali|naala|nala|bah|beh|behta|bhar|bhara|bhari|ubal|chok|choch|ganda\s*pani|ganda\s*paani|jalbharav|paani\s+beh|pani\s+beh|paani\s+bhar|pani\s+bhar)\b/i,
  /(लीक|गळती|ओवरफ्लो|तुंब|तुंबले|तुंबली|गटार|नाली|नाला|ड्रेनेज|पाणी\s*भर|पानी\s*भर|पाणी\s*वाहत|सांडपाणी|गंदा\s*पानी)/,
  // Garbage / sanitation / fallen tree / encroachment / dead animal
  /\b(garbage|trash|waste|dump|dumping|litter|pile|heap|dirty|filth|smell|stink|stinking|dead\s*animal|carcass|fallen\s*tree|tree\s*fell|branch|encroach|encroachment|illegal\s*construction|mosquito|mosquitoes)\b/i,
  /\b(kachra|kachara|gandagi|dher|badbu|ped|jhad|mara|dead|atikraman|sadak\s+par\s+kachra|kachra\s+pada)\b/i,
  /(कचरा|कचड़ा|गंदगी|घाण|ढिग|ढेग|दुर्गंध|दुर्गंधी|बदबू|झाड|पेड़|अतिक्रमण|मेलेल|मृत)/,
]

const NON_VISUAL_SERVICE_PATTERNS = [
  /\b(no\s+water|water\s+(not|isn'?t)\s+(coming|supplied|available)|water\s+supply\s+stopped|no\s+electricity|no\s+power|power\s+cut|outage|blackout|billing|wrong\s+bill|high\s+bill|bill\s+issue|bribe|corruption|harassment|noise|loudspeaker|salary|pension|delay|late|not\s+received|not\s+coming|stopped)\b/i,
  /\b(paani|pani|nal)\s+(nahi|nahin|band|nahi\s+aa|nahin\s+aa|yet\s+nahi)\b/i,
  /\b(bijli|light|vij|veej|batti)\s+(nahi|nahin|gayi|gaya|geli|band)\b/i,
  /(पाणी\s*(येत\s*नाही|नाही|बंद)|पानी\s*(नहीं|बंद)|वीज\s*(नाही|गेली|बंद)|बिजली\s*(नहीं|गई|बंद)|लाच|रिश्वत|भ्रष्टाचार|बिल|आवाज|लाऊडस्पीकर)/,
]

const requiresPhotoForComplaint = (rawDescription, matchedCategory) => {
  const text = String(rawDescription || '').trim()
  const hasCriticalVisual = CRITICAL_OR_VISUAL_PHOTO_PATTERNS.some((re) => re.test(text))
  if (hasCriticalVisual) return true

  const isNonVisualService = NON_VISUAL_SERVICE_PATTERNS.some((re) => re.test(text))
  if (isNonVisualService) return false

  const priority = String(matchedCategory?.default_priority || '').trim().toLowerCase()
  if (priority === 'critical' || priority === 'high') return true

  return false
}

const validateDescription = async () => {
  const originalDescription = descriptionRef.current.trim()
  const localCheck = checkComplaintTextQuality(originalDescription)

  if (!localCheck.ok) {
    setValidationMessage(localCheck.message)
    setValidationError(true)
    setValidationOpen(true)
    return false
  }

  try {
    setTyping(true)

    const response = await complaints.validate({
      description: originalDescription,
    })

    // Supports both Axios response and unwrapped API response.
    const result = response?.data?.data ?? response?.data ?? response

    setTyping(false)

    // 1. Explicit invalid input from backend -> always block
    if (result?.isValid === false) {
      setValidationMessage(
        result?.message ||
        'Your complaint description is not valid. Please enter a genuine civic problem.'
      )
      setValidationError(true)
      setValidationOpen(true)
      return false
    }

    // 2. Successful AI category identification -> valid!
    if (
      result?.isValid === true &&
      result?.categoryStatus === 'matched' &&
      result?.matchedCategory?._id
    ) {
      setSelectedCategory(result.matchedCategory)
      categoryRef.current = result.matchedCategory
      persist()
      setValidationOpen(false)
      return { valid: true, matchedCategory: result.matchedCategory }
    }

    // 3. Backend returned no_match or needs_review (e.g., AI unreachable or no category match):
    //    allow genuine civic complaints to continue, block random non-civic text.
    if (
      result?.isValid === true &&
      (result?.categoryStatus === 'no_match' ||
        result?.categoryStatus === 'needs_review')
    ) {
      if (localCheck.isCivic) {
        setSelectedCategory(null)
        setValidationOpen(false)
        return { valid: true, matchedCategory: null }
      }
      setValidationMessage(
        'This does not look like a civic complaint. Please describe an issue such as water, electricity, road, drainage, garbage, or streetlight.'
      )
      setValidationError(true)
      setValidationOpen(true)
      return false
    }

    setValidationMessage(
      result?.message || 'Unable to identify your complaint. Please try again.'
    )
    setValidationError(true)
    setValidationOpen(true)
    return false

  } catch (error) {
    setTyping(false)

    if (error?.status === 0) {
      await say(
        ['There is no connection. Your report is saved on this device. Try again when you are back online.'],
        [{ label: '🔁 Try again', value: 'draft:make' }]
      )
      return false
    }

    setValidationMessage(
      error?.response?.data?.message ||
      error?.message ||
      'Unable to validate your complaint. Please try again.'
    )

    setValidationError(true)
    setValidationOpen(true)
    return false
  }
}


const validateAndProceed = async () => {
  setChips([])

  const validation = await validateDescription()
  if (!validation || validation === false) return

  const matchedCat =
    typeof validation === 'object' ? validation.matchedCategory : selectedCategory

  // Ask complaint_formatter_agent (via /complaints/draft -> /format) to format
  // the complaint AND decide photo_required in a single call.
  const originalDescription = descriptionRef.current.trim()
  const location = locationRef.current
  let preFetchedDraft = null

  setTyping(true)
  try {
    const response = await complaints.draft({
      description: originalDescription,
      ...(location && {
        latitude: location.latitude,
        longitude: location.longitude,
      }),
    })
    preFetchedDraft = response?.data?.data ?? response?.data ?? response
  } catch (error) {
    console.warn('Draft formatting unavailable:', error)
  } finally {
    setTyping(false)
  }

  const aiPhotoDecision =
    typeof preFetchedDraft?.photo_required === 'boolean'
      ? preFetchedDraft.photo_required
      : null

  const photoNeeded =
    aiPhotoDecision !== null
      ? aiPhotoDecision
      : requiresPhotoForComplaint(descriptionRef.current, matchedCat)

  if (photoNeeded && imagesRef.current.length === 0) {
    await say([
      preFetchedDraft?.photo_reason
        ? `Your complaint looks valid. (${preFetchedDraft.photo_reason})`
        : 'Your complaint looks valid.',
    ])
    await askPhotos(true)
    return
  }

  if (!photoNeeded && imagesRef.current.length === 0) {
    await say([
      'Your complaint looks valid. A photo is not needed for this type of issue—preparing your draft now. 📝',
    ])
  }

  await makeDraft(true, matchedCat, preFetchedDraft)
}

const makeDraft = async (
  skipValidation = false,
  preValidatedCategory = null,
  preFetchedDraft = null
) => {
  setChips([])

  let matchedCat = preValidatedCategory || categoryRef.current || selectedCategory

  if (!skipValidation) {
    const validation = await validateDescription()
    if (!validation || validation === false) return
    matchedCat =
      typeof validation === 'object' ? validation.matchedCategory : selectedCategory
  }

  const originalDescription = descriptionRef.current.trim()
  let formattedText = originalDescription
  let resolvedAddress = null

  const location = locationRef.current

  if (preFetchedDraft) {
    if (preFetchedDraft?.formattedDescription) {
      formattedText = preFetchedDraft.formattedDescription
    }
    if (preFetchedDraft?.address) {
      resolvedAddress = preFetchedDraft.address
    }
  } else {
    setTyping(true)
    try {
      const response = await complaints.draft({
        description: originalDescription,
        ...(location && {
          latitude: location.latitude,
          longitude: location.longitude,
        }),
      })

      const result = response?.data?.data ?? response?.data ?? response

      if (result?.formattedDescription) {
        formattedText = result.formattedDescription
      }
      if (result?.address) {
        resolvedAddress = result.address
      }
    } catch (error) {
      console.warn('Draft formatting unavailable:', error)
    }
  }

  // Fallback reverse-geocode in browser so full address displays immediately
  // even if the deployed backend doesn't return `address` yet.
  if (!resolvedAddress && location?.latitude != null && location?.longitude != null) {
    try {
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${location.latitude}&lon=${location.longitude}`
      )
      if (geoRes.ok) {
        const geoData = await geoRes.json()
        resolvedAddress = geoData?.display_name || null
      }
    } catch (geoErr) {
      console.warn('Browser reverse geocode unavailable:', geoErr)
    }
  }

  setTyping(false)

  const hasCoords = location?.latitude != null && location?.longitude != null
  const lat = hasCoords ? Number(location.latitude) : null
  const lng = hasCoords ? Number(location.longitude) : null
  const coordsText = hasCoords ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : null

  // If the AI service returned raw text verbatim, present a crisp structured draft
  // so the user still gets a proper formal grievance preview.
  if (formattedText.trim().toLowerCase() === originalDescription.toLowerCase()) {
    const locLine = resolvedAddress
      ? `Location: ${resolvedAddress}${coordsText ? ` (GPS: ${coordsText})` : ''}.`
      : coordsText
        ? `Location: GPS ${coordsText}.`
        : 'Location: Not shared.'
    formattedText = [
      `Issue Reported: ${originalDescription}`,
      locLine,
      'Request: Kindly inspect the reported issue and take timely corrective action.',
    ].join('\n')
  }

  const delta = 0.004
  const mapEmbedUrl = hasCoords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${(lng - delta).toFixed(5)},${(lat - delta).toFixed(5)},${(lng + delta).toFixed(5)},${(lat + delta).toFixed(5)}&layer=mapnik&marker=${lat.toFixed(5)},${lng.toFixed(5)}`
    : null

  const draft = {
    from: [user?.username, user?.mobileNumber].filter(Boolean).join(' · ') || 'Citizen',
    date: new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }),
    description: formattedText,
    category: matchedCat?.name || selectedCategory?.name || 'AI identified category',
    location: resolvedAddress || (coordsText ? `GPS ${coordsText}` : 'Not shared'),
    coordinates: resolvedAddress && coordsText ? coordsText : null,
    mapUrl: hasCoords
      ? mapsLink({
          latitude: lat,
          longitude: lng,
        })
      : null,
    mapEmbedUrl,
    photos: imagesRef.current.length
      ? `${imagesRef.current.length} attached`
      : 'None',
  }

    await say(
      [
        'Your complaint has passed validation. Please review the draft carefully. 👇',
        { type: 'draft', draft },
      ],
      [
        { label: '✅ Submit grievance', value: 'confirm:submit' },
        { label: '✏️ Edit description', value: 'draft:edit' },
        { label: '🔄 Start over', value: 'confirm:restart' },
      ]
    )
  }

  const restart = async () => {
    revokeAll(imagesRef.current)
    imagesRef.current = []

    descriptionRef.current = ''
    editingRef.current = false
    locationRef.current = null
    requestIdRef.current = null
    categoryRef.current = null
    savedRef.current = null
    await clearDraft(userId)

    setMessages([])
    setChips([])
    setInput('')
    setSelectedCategory(null)
    setCategories([])
    setValidationOpen(false)

    await askProblem()
  }

  const submit = async () => {
    if (busy) return

    if (!descriptionRef.current.trim()) {
      await say(['Please describe the problem before submitting.'])
      return
    }

    if (
      requiresPhotoForComplaint(
        descriptionRef.current,
        categoryRef.current || selectedCategory
      ) &&
      imagesRef.current.length === 0
    ) {
      await askPhotos(true)
      return
    }

    setBusy(true)
    setChips([])
    setTyping(true)

    try {
      // Already validated reports skip this, so they can be queued while offline.
      // The server validates every submission again.
      const isValid = selectedCategory?._id ? true : await validateDescription()

      if (!isValid) return

      const formData = new FormData()

      // Always submit original citizen description, not AI rewritten text.
      formData.append('description', descriptionRef.current.trim())

      if (selectedCategory?._id) {
        formData.append('categoryId', selectedCategory._id)
      }

      if (locationRef.current) {
        formData.append('latitude', String(locationRef.current.latitude))
        formData.append('longitude', String(locationRef.current.longitude))
      }

      if (user?.mobileNumber) {
        formData.append('mobileNumber', String(user.mobileNumber))
      }

      // One id per report: every retry uses it, so only one ticket is created.
      requestIdRef.current ||= newRequestId()
      persist()

      const result = await submitSafely(userId, {
        id: requestIdRef.current,
        fields: [...formData.entries()],
        files: imagesRef.current.map((image) => image.file),
      })

      setTyping(false)
      await clearDraft(userId)

      if (result.queued) {
        await say(
          ['No connection right now. Your complaint is saved on this device and is NOT submitted yet. It will be sent automatically when you reconnect, and you will then get one ticket number.'],
          [{ label: '➕ File another grievance', value: 'again' }]
        )
        return
      }

      const { response } = result

      push({
        from: 'bot',
        type: 'ticket',
        ticketId: response.ticketId,
        grievanceId: response.id,
      })

      await say(
        [
          'Your grievance has been submitted successfully. Officers will review your complaint and notify you about its progress. 🔔',
        ],
        [{ label: '➕ File another grievance', value: 'again' }]
      )
    } catch (error) {
      setTyping(false)

      await say(
        [`Sorry, I couldn’t submit your grievance: ${error.message}`],
        [
          { label: '🔁 Try again', value: 'confirm:submit' },
          { label: '✏️ Start over', value: 'confirm:restart' },
        ]
      )
    } finally {
      setBusy(false)
      setTyping(false)
    }
  }

  // Citizen selects a category and the description is validated again.
  const chooseCategory = async (category) => {
    setSelectedCategory(category)
    categoryRef.current = category
    persist()
    setValidationOpen(false)

    await say(
      [`You selected "${category.name}". An officer will review your complaint.`],
      [{ label: '📝 Continue to draft', value: 'draft:make' }]
    )
  }

  const releaseMediaStream = () => {
    const stream = mediaStreamRef.current
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop()
        } catch {
          // Ignore track stop errors
        }
      })
    }
    mediaStreamRef.current = null
  }

  const sendAudioToWhisper = async (audioFile) => {
    if (!audioFile) return
    if (audioFile.size > 5 * 1024 * 1024) {
      say(['Audio file is larger than 5 MB. Please upload a shorter recording.'])
      return
    }

    setTranscribing(true)
    setTyping(true)
    try {
      const result = await complaints.transcribe(audioFile, voiceLang)
      const transcribed = String(result?.text || '').trim()
      if (!transcribed) {
        say(['No clear speech was detected in the audio. Please try again.'])
        return
      }
      setInput((prev) => [prev.trim(), transcribed].filter(Boolean).join(' '))
      if (result?.language) {
        say([`Transcribed (${result.language}). Review the text in the box and tap Send.`])
      }
    } catch (error) {
      const msg = error?.response?.data?.message || error?.message || ''
      if (error?.response?.status === 404 || /route not found/i.test(msg)) {
        say([
          'The intake transcription endpoint (POST /api/v1/complaints/transcribe) is not live on the hosted backend yet. Redeploy the latest backend & ai-service to Render (or run them locally).',
        ])
      } else {
        say([
          msg ||
            'Audio transcription failed. Please check that the AI service is running.',
        ])
      }
    } finally {
      setTranscribing(false)
      setTyping(false)
    }
  }

  const handleAudioFilePicked = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    setMenu(false)
    if (!file) return
    await sendAudioToWhisper(file)
  }

  const stopMic = () => {
    // 1. Stop MediaRecorder (Whisper flow) if active
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        // Ignore if already stopped
      }
    } else {
      releaseMediaStream()
    }
    mediaRecorderRef.current = null

    // 2. Also abort legacy SpeechRecognition if ever active
    const recognition = recRef.current
    if (recognition) {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      try {
        recognition.stop()
      } catch {
        // Ignore
      }
      try {
        recognition.abort()
      } catch {
        // Ignore
      }
    }
    recRef.current = null
    setListening(false)
  }

  const toggleMic = async () => {
    if (transcribing) return

    if (listening || mediaRecorderRef.current || recRef.current) {
      stopMic()
      return
    }

    window.speechSynthesis?.cancel()

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      say([
        'Audio recording is not supported in this browser. Use the + button → Audio to upload a file, or type your message.',
      ])
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      audioChunksRef.current = []

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : ''

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data)
        }
      }

      recorder.onstop = async () => {
        const chunks = audioChunksRef.current
        audioChunksRef.current = []
        const type = recorder.mimeType || 'audio/webm'
        releaseMediaStream()
        setListening(false)
        mediaRecorderRef.current = null

        if (!chunks.length) return
        const ext = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm'
        const blob = new Blob(chunks, { type })
        const audioFile = new File([blob], `complaint.${ext}`, { type })
        await sendAudioToWhisper(audioFile)
      }

      recorder.onerror = () => {
        stopMic()
        say(['Microphone recording failed. Please try again or upload an audio file.'])
      }

      mediaRecorderRef.current = recorder
      recorder.start()
      setListening(true)
    } catch {
      releaseMediaStream()
      setListening(false)
      mediaRecorderRef.current = null
      say(['Please allow microphone access in your browser, or upload an audio file using the + button.'])
    }
  }

  useEffect(() => {
    return () => {
      const recorder = mediaRecorderRef.current
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.ondataavailable = null
          recorder.onstop = null
          recorder.stop()
        } catch {
          // Ignore
        }
      }
      releaseMediaStream()
      recRef.current?.abort()
      window.speechSynthesis?.cancel()
    }
  }, [])

  const route = async (value) => {
    const text = value.trim()

    if (value === 'again' || value === 'confirm:restart') {
      return restart()
    }

    if (value === 'draft:resume') {
      return resume()
    }

    if (value === 'photos:done') {
      const photoNeeded = requiresPhotoForComplaint(
        descriptionRef.current,
        categoryRef.current || selectedCategory
      )
      if (photoNeeded && imagesRef.current.length === 0) {
        return askPhotos(true)
      }
      return makeDraft(true, categoryRef.current || selectedCategory)
    }

    if (value === 'location:share') {
      return shareLocation()
    }

    if (value === 'location:skip') {
      return validateAndProceed()
    }

    if (value === 'draft:make') {
      return validateAndProceed()
    }

    if (value === 'draft:edit') {
      editingRef.current = true
      categoryRef.current = null
      setSelectedCategory(null)

      return say([
        'Sure. Please type or speak the corrected description of the actual civic problem.',
      ])
    }

    if (value === 'confirm:submit') {
      return submit()
    }

    if (value.startsWith('photos:')) return

    if (editingRef.current) {
      if (text.length < 10) {
        await say([
          'Please write at least 10 characters describing the actual problem.',
        ])
        return
      }

      descriptionRef.current = text
      editingRef.current = false
      requestIdRef.current = null
      categoryRef.current = null
      setSelectedCategory(null)
      persist()

      return validateAndProceed()
    }

    if (descriptionRef.current && messages.length > 0) {
      await say([
        'Your grievance details have already been collected. Please use the options shown above.',
      ])
      return
    }

    if (text.length < 10) {
      await say([
        'Please provide at least 10 characters describing your problem.',
      ])
      return
    }

    descriptionRef.current = text
    persist()

    await say([
      'Thank you. I have saved your complaint description.',
    ])

    await askLocation()
  }

  const sendText = async (event) => {
    event.preventDefault()

    const text = input.trim()

    if (!text || typing || busy) return

    stopMic()
    setInput('')

    push({ from: 'user', text })

    await route(text)
  }

  const tapChip = async (chip) => {
    if (typing || busy) return

    stopMic()

    if (chip.value === 'photos:more') {
      galleryRef.current?.click()
      return
    }

    setChips([])

    push({ from: 'user', text: chip.label })

    await route(chip.value)
  }

  const addFiles = async (fileList) => {
    setMenu(false)

    const { accepted, errors } = filterImages(
      Array.from(fileList || []),
      MAX_IMAGES - imagesRef.current.length
    )

    if (errors.length) {
      const photoNeeded = requiresPhotoForComplaint(
        descriptionRef.current,
        categoryRef.current || selectedCategory
      )
      await say(
        [errors[0]],
        imagesRef.current.length > 0
          ? [
              ...(imagesRef.current.length < MAX_IMAGES
                ? [{ label: 'Add another', value: 'photos:more' }]
                : []),
              { label: 'Done', value: 'photos:done' },
            ]
          : photoNeeded
            ? [{ label: '📷 Add photo', value: 'photos:more' }]
            : [{ label: 'Skip photos', value: 'photos:done' }]
      )
    }
    if (!accepted.length) return

    const items = accepted.map(toPreview)
    imagesRef.current = [...imagesRef.current, ...items]
    persist()

    items.forEach((item) => {
      push({ from: 'user', type: 'image', url: item.url })
    })

    const count = imagesRef.current.length

    await say(
      [`📷 Photo added (${count}/${MAX_IMAGES}).`],
      count < MAX_IMAGES
        ? [
            { label: 'Add another', value: 'photos:more' },
            { label: 'Done', value: 'photos:done' },
          ]
        : [{ label: 'Done', value: 'photos:done' }]
    )
  }

  const shareLocation = async () => {
    setMenu(false)

    if (!navigator.geolocation) {
      await say(
        ['This browser cannot share GPS location. You can skip this step.'],
        [{ label: 'Skip location', value: 'location:skip' }]
      )
      return
    }

    setTyping(true)

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords

        locationRef.current = {
          latitude: Number(latitude.toFixed(6)),
          longitude: Number(longitude.toFixed(6)),
        }
        persist()

        setTyping(false)

        push({
          from: 'user',
          type: 'location',
          lat: locationRef.current.latitude,
          lng: locationRef.current.longitude,
        })

        const accuracyText =
          accuracy > 1000
            ? ` (approx. ±${(accuracy / 1000).toFixed(1)} km)`
            : ` (±${Math.round(accuracy)} m)`

        await say([`📍 GPS location received${accuracyText}. Validating your complaint now…`])
        await validateAndProceed()
      },
      async () => {
        setTyping(false)

        await say(
          ['I couldn’t get your GPS location. Please allow location access or skip this step.'],
          [
            { label: '🔁 Try again', value: 'location:share' },
            { label: 'Skip location', value: 'location:skip' },
          ]
        )
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  }

  useEffect(() => {
    if (startedRef.current) return

    startedRef.current = true
    startChat()
  }, [])

  const locked = typing || busy

  return (
    <div className="wa">
      <div className="wa-head">
        <h1 className="wa-title">Sahayak AI</h1>

        <div className="menu-wrap" ref={headRef}>
          <button
            type="button"
            className="wa-icon"
            onClick={() => setHeader((open) => !open)}
            aria-label="Chat options"
            aria-expanded={header}
          >
            <MoreHorizontal size={20} />
          </button>

          {header && (
            <div className="menu" style={{ minWidth: 200 }}>
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setHeader(false)
                  restart()
                }}
              >
                <RotateCcw size={16} /> Start over
              </button>

              <Link
                className="menu-item"
                to="/citizen/submit-form"
                style={{ color: 'inherit' }}
              >
                <FileText size={16} /> Use classic form
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className="wa-body" ref={bodyRef}>
        {messages.map((message) => (
          <Bubble key={message.id} message={message} />
        ))}

        {typing && (
          <div className="wa-row bot">
            <AgentLogo size={28} />
            <div className="wa-bubble bot wa-typing" aria-label="Sahayak AI is typing">
              <i /><i /><i />
            </div>
          </div>
        )}

        {chips.length > 0 && !locked && (
          <div className="wa-chips">
            {chips.map((chip) => (
              <button
                key={chip.value}
                type="button"
                onClick={() => tapChip(chip)}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <form className="wa-input" onSubmit={sendText}>
        <div className="menu-wrap" ref={attachRef}>
          <button
            type="button"
            className="wa-icon dark"
            onClick={() => setMenu((open) => !open)}
            aria-label="Attach"
            aria-expanded={menu}
          >
            <Plus size={22} />
          </button>

          {menu && (
            <div className="wa-attach">
              <button type="button" onClick={() => galleryRef.current?.click()}>
                <span><ImageIcon size={20} /></span>
                Photos
              </button>

              <button type="button" onClick={() => cameraRef.current?.click()}>
                <span><Camera size={20} /></span>
                Camera
              </button>

              <button type="button" onClick={shareLocation}>
                <span><MapPin size={20} /></span>
                Location
              </button>

              <button type="button" onClick={() => audioInputRef.current?.click()}>
                <span><Mic size={20} /></span>
                Audio
              </button>
            </div>
          )}
        </div>

        <input
          className="wa-field"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={
            transcribing
              ? 'Transcribing audio…'
              : listening
                ? 'Recording… tap ■ to stop'
                : 'Describe your problem'
          }
          aria-label="Describe your problem"
          autoComplete="off"
        />

        <select
          className="wa-lang"
          value={voiceLang}
          onChange={(event) => setVoiceLang(event.target.value)}
          disabled={listening || transcribing}
          aria-label="Voice typing language"
        >
          {VOICE_LANGS.map((language) => (
            <option key={language.value} value={language.value}>
              {language.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          className={`wa-icon ${listening ? 'live' : ''}`}
          onClick={toggleMic}
          disabled={transcribing}
          aria-label={
            transcribing
              ? 'Transcribing audio'
              : listening
                ? 'Stop recording and transcribe'
                : 'Record audio complaint'
          }
          aria-pressed={listening}
        >
          {listening ? <Square size={16} /> : <Mic size={20} />}
        </button>

        <button
          type="submit"
          className="wa-send"
          disabled={!input.trim() || locked || transcribing}
          aria-label="Send"
        >
          <ArrowUp size={20} />
        </button>

        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*"
          hidden
          data-testid="audio-input"
          onChange={handleAudioFilePicked}
        />

        <input
          ref={galleryRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          data-testid="gallery-input"
          onChange={(event) => {
            addFiles(event.target.files)
            event.target.value = ''
          }}
        />

        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => {
            addFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </form>

      <p className="wa-note">
        You are chatting with an AI assistant. Officers review every grievance.
      </p>

      {/* Validation and category selection popup */}
      {validationOpen && (
        <div
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setValidationOpen(false)
            }
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="validation-title"
            style={{
              width: '100%',
              maxWidth: 440,
              maxHeight: '85vh',
              overflowY: 'auto',
              background: 'var(--card, #fff)',
              color: 'var(--text, #222)',
              borderRadius: 16,
              padding: 22,
              boxShadow: '0 15px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}>
              <h2 id="validation-title" style={{ margin: 0, fontSize: 20 }}>
                {validationError ? 'Invalid complaint' : 'Select a category'}
              </h2>

              <button
                type="button"
                onClick={() => setValidationOpen(false)}
                aria-label="Close popup"
                style={{
                  border: 0,
                  background: 'transparent',
                  cursor: 'pointer',
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
              margin: '16px 0',
            }}>
              {validationError
                ? <AlertCircle color="#dc2626" size={22} />
                : <CheckCircle2 color="#d97706" size={22} />
              }

              <p style={{ margin: 0, lineHeight: 1.5 }}>
                {validationMessage}
              </p>
            </div>

            {!validationError && (
              <>
                <p style={{ fontWeight: 600, marginBottom: 12 }}>
                  Choose the category related to your actual problem:
                </p>

                {loadingCategories ? (
                  <p>Loading categories...</p>
                ) : (
                  <div style={{
                    display: 'grid',
                    gap: 9,
                  }}>
                    {categories.map((category) => (
                      <button
                        type="button"
                        key={category._id}
                        disabled={busy || typing}
                        onClick={() => chooseCategory(category)}
                        style={{
                          textAlign: 'left',
                          padding: 12,
                          borderRadius: 9,
                          border: selectedCategory?._id === category._id
                            ? '2px solid #d97706'
                            : '1px solid #ddd',
                          background: 'transparent',
                          cursor: 'pointer',
                          color: 'inherit',
                        }}
                      >
                        <strong>{category.name}</strong>

                        {category.description && (
                          <small style={{
                            display: 'block',
                            marginTop: 4,
                            opacity: 0.7,
                          }}>
                            {category.description}
                          </small>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {validationError && (
              <button
                type="button"
                onClick={() => setValidationOpen(false)}
                style={{
                  width: '100%',
                  padding: 12,
                  border: 0,
                  borderRadius: 9,
                  background: '#d97706',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Edit my complaint
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )

}

