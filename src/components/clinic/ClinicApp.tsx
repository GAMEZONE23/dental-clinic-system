'use client'
import Image from 'next/image'
import { useState, useEffect, useCallback, type FormEvent } from 'react'
import AuthPage, { type AuthView } from './AuthPage'
import { Badge, Tooth, ToothArt, IconBox, SectionTitle, Modal } from './UI'
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  Clock3,
  FileText,
  Heart,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserRound,
  Users,
  X,
  AlertTriangle,
} from 'lucide-react'
import './clinic.css'
type Person = {
  id: string
  name: string
  email: string
  phone?: string
  affiliation: string
  identifier: string
  role: 'patient' | 'staff' | 'admin'
}
type Service = { id: string; name: string; duration: number }
type Slot = { id: string; service: Service | string; startsAt: string }
type Intake = { id: string; concern: string; pain: number; symptoms?: string; reviewFlag?: boolean }
type Appointment = {
  id: string
  ticket: string
  patient: Person | string
  slot: Slot | string
  intake?: Intake | string
  status: string
  priority: string
  reason?: string
}
type Ticket = { id: string; ticket: string; status: string; arrivedAt: string }
type RecordItem = {
  id: string
  title: string
  summary: string
  instructions?: string
  visitedAt: string
}
type AssistantChat = {
  id: string
  patientName: string
  createdAt: string
  lastMessageAt: string
  expiresAt: string
  messages: {
    id: string
    role: 'user' | 'assistant'
    content: string
    createdAt: string
  }[]
}
type ClinicData = {
  user: Person | null
  services: Service[]
  slots: Slot[]
  appointments: Appointment[]
  queue: Ticket[]
  records: RecordItem[]
  intakes: Intake[]
  audit: { id: string; event: string; reason?: string; createdAt: string }[]
  updatedAt: string
}
const fmt = (value: string, full = false) =>
  new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    ...(full
      ? {
          month: 'long' as const,
          day: 'numeric' as const,
          year: 'numeric' as const,
          hour: 'numeric' as const,
          minute: '2-digit' as const,
        }
      : {
          month: 'short' as const,
          day: 'numeric' as const,
          hour: 'numeric' as const,
          minute: '2-digit' as const,
        }),
  }).format(new Date(value))
function serviceOf(a: Appointment) {
  return typeof a.slot === 'object' && typeof a.slot.service === 'object'
    ? a.slot.service.name
    : 'Dental visit'
}
function timeOf(a: Appointment) {
  return typeof a.slot === 'object' ? fmt(a.slot.startsAt, true) : 'Contact clinic'
}
const patientNav = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'appointments', label: 'My appointments', icon: CalendarDays },
  { id: 'queue', label: 'Live queue', icon: Users },
  { id: 'records', label: 'Health records', icon: ClipboardList },
  { id: 'assistant', label: 'Clinic assistant', icon: Sparkles },
]
const staffNav = [
  { id: 'overview', label: 'Care dashboard', icon: LayoutDashboard },
  { id: 'appointments', label: 'Appointments & queue', icon: CalendarDays },
  { id: 'assistant-chats', label: 'Assistant chat monitor', icon: Sparkles },
]
const adminNav = [
  { id: 'overview', label: 'Admin dashboard', icon: LayoutDashboard },
  { id: 'staff-accounts', label: 'Staff accounts', icon: Users },
  { id: 'availability', label: 'Availability', icon: CalendarDays },
  { id: 'audit', label: 'Review activity', icon: ShieldCheck },
]
export default function ClinicApp() {
  const [auth, setAuth] = useState<AuthView | null>(null)
  const [data, setData] = useState<ClinicData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState('overview')
  const [mobile, setMobile] = useState(false)
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [service, setService] = useState('')
  const [selectedSlot, setSelectedSlot] = useState('')
  const [review, setReview] = useState<Appointment | null>(null)
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('Routine')
  const [reason, setReason] = useState('')
  const [search, setSearch] = useState('')
  const [record, setRecord] = useState<RecordItem | null>(null)
  const [cancel, setCancel] = useState<Appointment | null>(null)
  const [help, setHelp] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [phone, setPhone] = useState('')
  const [staffName, setStaffName] = useState('')
  const [staffEmail, setStaffEmail] = useState('')
  const [staffIdentifier, setStaffIdentifier] = useState('')
  const [staffPassword, setStaffPassword] = useState('')
  const [slotDate, setSlotDate] = useState('')
  const [messages, setMessages] = useState<{ from: string; text: string }[]>([
    {
      from: 'bot',
      text: 'Hello! I can share general dental information and answer clinic location, schedule, contact, booking, and cancellation questions. How can I help?',
    },
  ])
  const [assistantConversationId, setAssistantConversationId] = useState('')
  const [draft, setDraft] = useState('')
  const [assistantBusy, setAssistantBusy] = useState(false)
  const [assistantConsent, setAssistantConsent] = useState(false)
  const [assistantError, setAssistantError] = useState('')
  const [assistantBookingOpen, setAssistantBookingOpen] = useState(false)
  const [assistantBookingService, setAssistantBookingService] = useState('')
  const [assistantBookingSlot, setAssistantBookingSlot] = useState('')
  const [assistantChats, setAssistantChats] = useState<AssistantChat[]>([])
  const [assistantChatsLoading, setAssistantChatsLoading] = useState(false)
  const [assistantChatsError, setAssistantChatsError] = useState('')
  const [step, setStep] = useState(0)
  const [concern, setConcern] = useState('')
  const [pain, setPain] = useState(0)
  const [symptoms, setSymptoms] = useState('')
  const [safety, setSafety] = useState(false)
  const reload = useCallback(async () => {
    try {
      const r = await fetch('/clinic-api', { cache: 'no-store' })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Unable to load your clinic information.')
      setData(d.user ? d : null)
      setError('')
      if (!d.user) setAuth((v) => v || 'signin')
      return !!d.user
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Connection lost. Please retry.')
      return false
    } finally {
      setLoading(false)
    }
  }, [])
  const reloadAssistantChats = useCallback(async () => {
    setAssistantChatsLoading(true)
    try {
      const response = await fetch('/clinic-assistant-monitor', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to load assistant chats.')
      setAssistantChats(result.chats)
      setAssistantChatsError('')
    } catch (e) {
      setAssistantChatsError(
        e instanceof Error ? e.message : 'Unable to load assistant chats. Please retry.',
      )
    } finally {
      setAssistantChatsLoading(false)
    }
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  useEffect(() => {
    if (!data?.user) return

    const events = new EventSource('/clinic-events')
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    let assistantRefreshTimer: ReturnType<typeof setTimeout> | undefined
    events.addEventListener('clinic-update', () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => void reload(), 100)
    })
    events.addEventListener('assistant-chat-update', () => {
      if (assistantRefreshTimer) clearTimeout(assistantRefreshTimer)
      assistantRefreshTimer = setTimeout(() => {
        if (data.user?.role === 'staff' && page === 'assistant-chats') void reloadAssistantChats()
      }, 100)
    })
    const fallback = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void reload()
        if (data.user?.role === 'staff' && page === 'assistant-chats') void reloadAssistantChats()
      }
    }, 30000)
    const refreshOnVisible = () => {
      if (document.visibilityState === 'visible') {
        void reload()
        if (data.user?.role === 'staff' && page === 'assistant-chats') void reloadAssistantChats()
      }
    }
    document.addEventListener('visibilitychange', refreshOnVisible)

    return () => {
      events.close()
      if (refreshTimer) clearTimeout(refreshTimer)
      if (assistantRefreshTimer) clearTimeout(assistantRefreshTimer)
      clearInterval(fallback)
      document.removeEventListener('visibilitychange', refreshOnVisible)
    }
  }, [data?.user?.id, data?.user?.role, page, reload, reloadAssistantChats])
  const notify = (text: string) => {
    setToast(text)
    setTimeout(() => setToast(''), 5000)
  }
  const mutate = async (body: object) => {
    setBusy(true)
    try {
      const r = await fetch('/clinic-api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error)
      await reload()
      return d
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Connection lost. Please try again.')
      return null
    } finally {
      setBusy(false)
    }
  }
  const createStaffAccount = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const response = await fetch('/clinic-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_staff',
          name: staffName,
          email: staffEmail,
          identifier: staffIdentifier,
          password: staffPassword,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      notify('Clinic staff account created.')
      setStaffName('')
      setStaffEmail('')
      setStaffIdentifier('')
      setStaffPassword('')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to create the staff account.')
    } finally {
      setBusy(false)
    }
  }
  const go = (p: string) => {
    setPage(p)
    setMobile(false)
    if (p === 'assistant-chats') void reloadAssistantChats()
    window.scrollTo(0, 0)
  }
  const signout = async () => {
    setBusy(true)
    try {
      const r = await fetch('/clinic-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      })
      if (!r.ok) throw new Error()
      setData(null)
      setAuth('signin')
      setPage('overview')
      setMessages([
        {
          from: 'bot',
          text: 'Hello! I can share general dental information and answer clinic location, schedule, contact, booking, and cancellation questions. How can I help?',
        },
      ])
      setAssistantConversationId('')
      setAssistantConsent(false)
      setAssistantError('')
      setAssistantChats([])
      setAssistantChatsError('')
      setStep(0)
      setConcern('')
      setSymptoms('')
      setSafety(false)
      setRecord(null)
      setReview(null)
      setCancel(null)
      setError('')
    } catch {
      notify('Unable to sign out. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  const enter = async () => {
    setAuth(null)
    setLoading(true)
    await reload()
    setPage('overview')
  }
  if (loading && !data)
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f8f7]">
        <div className="flex flex-col items-center gap-4 text-[#6e8861]">
          <Heart size={34} />
          <p>Connecting to your care…</p>
        </div>
      </div>
    )
  if (auth)
    return (
      <AuthPage
        key={auth}
        view={auth}
        onNavigate={setAuth}
        onEnter={() => void enter()}
        onExplore={() => {
          setAuth(null)
          setPage('landing')
        }}
      />
    )
  if (!data?.user)
    return (
      <div className="min-h-screen bg-[#f6f8f7] p-6 md:p-16">
        <div className="mx-auto max-w-4xl">
          <button className="brand" onClick={() => setAuth('signin')}>
            <span className="brand-mark">
              <Image
                className="brand-logo"
                src="/university-antique-health-logo.png"
                alt=""
                width={768}
                height={768}
              />
            </span>
            <span>
              campus<span className="brand-light">care</span>
              <small>UA–HC DENTAL CLINIC</small>
            </span>
          </button>
          {error && (
            <p role="alert" className="mb-6 rounded-lg bg-amber-50 p-4 text-amber-800">
              {error}
            </p>
          )}
          <section className="landing-hero">
            <span className="eyebrow">UNIVERSITY OF ANTIQUE · HAMTIC CAMPUS</span>
            <h1>
              Your campus.
              <br />
              Your care.
              <br />
              <em>Your brighter smile.</em>
            </h1>
            <p>Appointments, symptom intake, and live queue updates in one thoughtful space.</p>
            <div className="flex flex-wrap gap-3">
              <button className="primary" onClick={() => setAuth('signin')}>
                Sign in
                <ArrowRight size={16} />
              </button>
              <button className="secondary" onClick={() => setAuth('signup')}>
                Create account
              </button>
            </div>
            <ToothArt />
          </section>
          <p className="text-xs leading-6 text-[#84927b]">
            The clinic assistant is not an emergency service. Seek immediate medical care for
            breathing or swallowing difficulty, uncontrolled bleeding, or rapidly worsening facial
            or neck swelling.
          </p>
        </div>
      </div>
    )
  const user = data.user
  const isStaff = user.role === 'staff'
  const isAdmin = user.role === 'admin'
  const isPatient = user.role === 'patient'
  const nav = isAdmin ? adminNav : isStaff ? staffNav : patientNav
  const current = data.appointments.find((a) => !['Cancelled', 'Completed'].includes(a.status))
  const ownTicket = data.queue.find((q) => q.ticket === current?.ticket)
  const waiting = data.queue.filter((q) => q.status === 'Waiting').length
  const upcomingAppointments = data.appointments
    .filter(
      (appointment): appointment is Appointment & { slot: Slot } =>
        typeof appointment.slot === 'object' &&
        new Date(appointment.slot.startsAt) > new Date() &&
        !['Cancelled', 'Completed'].includes(appointment.status),
    )
    .sort((a, b) => new Date(a.slot.startsAt).getTime() - new Date(b.slot.startsAt).getTime())
    .slice(0, 5)
  const initials = user.name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
  const heading = (eyebrow: string, title: string, desc: string) => (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      <Badge tone={error ? 'amber' : 'green'}>
        <span className="live-dot" />
        {error ? 'Reconnecting' : 'Connected'}
      </Badge>
    </div>
  )
  const appointmentCard = (a: Appointment) => (
    <div className="appointment-card" key={a.id}>
      <div className="appointment-top">
        <IconBox>
          <Tooth size={22} />
        </IconBox>
        <div>
          <h3>{serviceOf(a)}</h3>
          <p>UA-HC Dental Clinic · {a.ticket}</p>
        </div>
        <Badge tone={a.status === 'Requested' ? 'amber' : 'green'}>{a.status}</Badge>
      </div>
      <div className="appointment-meta">
        <span>
          <CalendarDays size={16} />
          {timeOf(a)}
        </span>
      </div>
      <div className="appointment-bottom">
        <Stethoscope size={20} />
        <div>
          <strong>Your campus dental team</strong>
          <span>Clinic confirmation required for requests</span>
        </div>
        {['Requested', 'Confirmed'].includes(a.status) && (
          <button className="secondary small" onClick={() => setCancel(a)}>
            Cancel request
          </button>
        )}
        {a.status === 'Waiting' && (
          <button className="secondary small" onClick={() => go('queue')}>
            View queue
            <ArrowRight size={14} />
          </button>
        )}
      </div>
    </div>
  )
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text || assistantBusy) return
    const flag =
      /\b(?:difficulty|trouble|unable to|cannot|can't|can’t)\s+(?:breath(?:e|ing)?|swallow(?:ing)?)\b|uncontrolled bleeding|rapidly worsening (?:facial|face|neck) swelling/i.test(
        text,
      )
    if (flag) {
      setDraft('')
      setSafety(true)
      const urgentReply =
        'Those symptoms may need urgent in-person care. Do not wait for this chat or an appointment. Go directly to the University of Antique Hamtic-Campus Dental Clinic in the Admin Building, Guintas, Hamtic, Antique. Call 09159740688 or seek emergency medical care now.'
      setMessages((current) => [
        ...current,
        { from: 'user', text },
        { from: 'bot', text: urgentReply },
      ])
      if (assistantConsent) {
        const conversationId = assistantConversationId || crypto.randomUUID()
        setAssistantConversationId(conversationId)
        try {
          const response = await fetch('/clinic-assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              conversationId,
              consent: true,
              messages: [{ role: 'user', content: text }],
            }),
          })
          const result = await response.json()
          if (!response.ok) throw new Error(result.error || 'Unable to save this chat.')
        } catch {
          setAssistantError(
            'Urgent guidance is shown here, but the clinic did not receive this message. Contact reception directly.',
          )
        }
      }
      return
    }
    if (!assistantConsent) {
      setAssistantError('Please review and accept the clinic assistant data notice before sending.')
      return
    }

    setAssistantBusy(true)
    setAssistantError('')
    try {
      const conversationId = assistantConversationId || crypto.randomUUID()
      setAssistantConversationId(conversationId)
      const history = [...messages, { from: 'user', text }].slice(-8).map((message) => ({
        role: message.from === 'user' ? 'user' : 'assistant',
        content: message.text,
      }))
      const response = await fetch('/clinic-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId, consent: true, messages: history }),
      })
      const result = await response.json()
      if (!response.ok || typeof result.reply !== 'string')
        throw new Error(result.error || 'The clinic assistant could not respond. Please retry.')

      setDraft('')
      setMessages((current) => [
        ...current,
        { from: 'user', text },
        { from: 'bot', text: result.reply },
      ])
      if (step === 0) setConcern(text)
      if (step === 1) {
        const value = Number(text)
        if (Number.isInteger(value) && value >= 0 && value <= 10) setPain(value)
      }
      if (step === 2) setSymptoms(text)
      setStep((current) => Math.min(current + 1, 3))
    } catch (error) {
      setAssistantError(
        error instanceof Error
          ? error.message
          : 'The clinic assistant could not respond. Please retry.',
      )
    } finally {
      setAssistantBusy(false)
    }
  }
  const assistantBookingSlots =
    data?.slots.filter(
      (slot) =>
        assistantBookingService &&
        (typeof slot.service === 'object' ? slot.service.id : slot.service) ===
          assistantBookingService,
    ) ?? []
  const submitAssistantAppointmentRequest = async () => {
    if (!assistantBookingSlot) return
    const result = await mutate({
      action: 'book',
      slot: assistantBookingSlot,
      intake: data?.intakes[0]?.id,
    })
    if (result) {
      setAssistantBookingService('')
      setAssistantBookingSlot('')
      setAssistantBookingOpen(false)
      setMessages((current) => [
        ...current,
        {
          from: 'bot',
          text: 'Your appointment request was sent to the clinic. It is not confirmed until staff review it. Check My appointments for updates.',
        },
      ])
      notify('Request submitted. Clinic staff must confirm your visit.')
    }
  }
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobile ? 'mobile-open' : ''}`}>
        <button className="brand" onClick={() => go('overview')}>
          <span className="brand-mark">
            <Image
              className="brand-logo"
              src="/university-antique-health-logo.png"
              alt=""
              width={768}
              height={768}
            />
          </span>
          <span>
            campus<span className="brand-light">care</span>
            <small>UA–HC DENTAL CLINIC</small>
          </span>
        </button>
        <div className="workspace-label">
          {isAdmin ? 'ADMINISTRATION' : isStaff ? 'CLINIC STAFF' : 'PATIENT WORKSPACE'}
        </div>
        <nav>
          {nav.map((n) => (
            <button
              className={`nav-item ${page === n.id ? 'active' : ''}`}
              key={n.id}
              onClick={() => go(n.id)}
            >
              <n.icon size={19} />
              <span>{n.label}</span>
              {n.id === 'queue' && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-support">
          <div className="support-icon">
            <ShieldCheck size={22} />
          </div>
          <h3>
            {isAdmin
              ? 'Oversight with accountability.'
              : isStaff
                ? 'Human judgment. Always.'
                : 'A little help, anytime.'}
          </h3>
          <p>
            {isAdmin
              ? 'Manage access and clinic operations in the administrator workspace.'
              : isStaff
                ? 'Review clinical priority and record the reason for every decision.'
                : 'Questions about your dental care? Let’s talk.'}
          </p>
          <button
            onClick={() => (isAdmin ? go('audit') : isStaff ? go('appointments') : go('assistant'))}
          >
            {isAdmin
              ? 'View review activity'
              : isStaff
                ? 'Review appointments'
                : 'Ask the assistant'}
            <ArrowRight size={15} />
          </button>
        </div>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setHelp(true)}>
            <ShieldCheck size={18} />
            Help & privacy
          </button>
          <button className="nav-item" disabled={busy} onClick={() => void signout()}>
            <LogOut size={18} />
            Sign out
          </button>
          <button
            className="profile-nav"
            onClick={() => {
              setProfileName(user.name)
              setPhone(user.phone || '')
              go('profile')
            }}
          >
            <span className="avatar">{initials}</span>
            <span>
              <strong>{user.name}</strong>
              <small>
                {isAdmin
                  ? 'Clinic administrator'
                  : isStaff
                    ? 'Authorized care team'
                    : `${user.affiliation} · Hamtic Campus`}
              </small>
            </span>
            <ChevronRight size={14} />
          </button>
        </div>
      </aside>
      {mobile && <div className="nav-scrim" onClick={() => setMobile(false)} />}
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-button"
              aria-label="Open menu"
              onClick={() => setMobile(true)}
            >
              <Menu size={21} />
            </button>
            <span>
              {isAdmin ? 'Admin workspace' : isStaff ? 'Clinic staff workspace' : 'My workspace'}
            </span>
            <ChevronRight size={14} />
            <strong>{nav.find((n) => n.id === page)?.label || 'My profile'}</strong>
          </div>
          <div className="topbar-right">
            <span className="top-date">
              <CalendarDays size={15} />
              {new Intl.DateTimeFormat('en-PH', {
                dateStyle: 'full',
                timeZone: 'Asia/Manila',
              }).format(new Date())}
            </span>
            <button
              className="icon-button"
              aria-label="Refresh clinic information"
              onClick={() => void reload()}
            >
              <RefreshCw size={16} />
            </button>
            <button
              className="avatar small-avatar"
              aria-label="My profile"
              onClick={() => {
                setProfileName(user.name)
                setPhone(user.phone || '')
                go('profile')
              }}
            >
              {initials}
            </button>
          </div>
        </header>
        <main key={page}>
          {error && (
            <div
              className="mb-6 flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900"
              role="alert"
            >
              <AlertTriangle size={18} />
              <span>{error} Last-known data may be outdated.</span>
              <button className="ml-auto underline" onClick={() => void reload()}>
                Retry
              </button>
            </div>
          )}
          {page === 'overview' && isPatient && (
            <>
              {heading(
                'YOUR HEALTH, A LITTLE SIMPLER',
                `Good morning, ${user.name.split(' ')[0]}.`,
                'A little care today. A healthier smile tomorrow.',
              )}
              <div className="dashboard-grid">
                <div className="main-column">
                  <section className="hero-card">
                    <div className="hero-copy">
                      <span className="hero-eyebrow">YOUR CAMPUS. YOUR CARE.</span>
                      <h2>
                        Good health starts
                        <br />
                        with a happy smile.
                      </h2>
                      <p>
                        Personalized dental care, right here on campus.
                        <br />
                        We’re here for you, every step of the way.
                      </p>
                      <button className="lime-button" onClick={() => go('appointments')}>
                        Book an appointment
                        <ArrowRight size={17} />
                      </button>
                    </div>
                    <ToothArt />
                  </section>
                  <div className="stats-grid">
                    {[
                      [
                        CalendarDays,
                        'Upcoming visits',
                        data.appointments.filter(
                          (a) => !['Cancelled', 'Completed'].includes(a.status),
                        ).length,
                      ],
                      [
                        ClipboardList,
                        'Completed visits',
                        data.appointments.filter((a) => a.status === 'Completed').length,
                      ],
                      [Heart, 'Saved intakes', data.intakes.length],
                    ].map(([I, label, value]) => {
                      const Icon = I as typeof Heart
                      return (
                        <div className="stat-card" key={String(label)}>
                          <IconBox>
                            <Icon size={21} />
                          </IconBox>
                          <div>
                            <span>{String(label)}</span>
                            <strong>{String(value).padStart(2, '0')}</strong>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <SectionTitle
                    title="Your next appointment"
                    action="All appointments"
                    onClick={() => go('appointments')}
                  />
                  {current ? (
                    appointmentCard(current)
                  ) : (
                    <section className="panel">
                      <h3>A little care, when you need it.</h3>
                      <p className="my-3 text-xs text-[#8b9b80]">
                        You don’t have an upcoming visit. Browse clinic-published availability to
                        request one.
                      </p>
                      <button className="secondary" onClick={() => go('appointments')}>
                        Find a time
                        <ArrowRight size={15} />
                      </button>
                    </section>
                  )}
                  <SectionTitle title="Care that starts with you" />
                  <div className="care-grid">
                    <button className="care-card" onClick={() => go('assistant')}>
                      <IconBox>
                        <Sparkles size={21} />
                      </IconBox>
                      <h3 className="mt-4">Not sure where to start?</h3>
                      <p>
                        Share your symptoms with the guided intake assistant. The clinic team
                        reviews your concerns.
                      </p>
                      <span className="text-link">
                        Let’s talk
                        <ArrowRight size={16} />
                      </span>
                    </button>
                    <button className="care-card blue-care" onClick={() => go('records')}>
                      <IconBox>
                        <FileText size={21} />
                      </IconBox>
                      <h3 className="mt-4">Your health, all together.</h3>
                      <p>
                        Your visit summaries and clinician-approved care instructions, in one place.
                      </p>
                      <span className="text-link">
                        View health records
                        <ArrowRight size={16} />
                      </span>
                    </button>
                  </div>
                </div>
                <aside className="right-column">
                  <section className="panel queue-preview">
                    <SectionTitle title="Clinic at a glance" />
                    <div className="queue-clock">
                      <Clock3 size={23} />
                      <span>Patients waiting</span>
                      <strong>{waiting.toString().padStart(2, '0')}</strong>
                      <p>Updated automatically every 5 seconds.</p>
                    </div>
                    <div className="queue-numbers">
                      <div>
                        <strong>
                          {data.queue.filter((q) => q.status === 'In consultation').length}
                        </strong>
                        <span>In consultation</span>
                      </div>
                      <div>
                        <strong>{data.queue.filter((q) => q.status === 'Called').length}</strong>
                        <span>Called</span>
                      </div>
                    </div>
                    <div className="info-inline">
                      <ShieldCheck size={17} />
                      <p>
                        Urgent cases are seen first.
                        <br />
                        Clinic staff confirm clinical priority.
                      </p>
                    </div>
                    <button className="secondary full" onClick={() => go('queue')}>
                      View live queue
                      <ArrowRight size={16} />
                    </button>
                  </section>
                  <section className="panel mt-5">
                    <span className="eyebrow">YOUR CAMPUS CLINIC</span>
                    <h3 className="text-sm">Care is closer than you think.</h3>
                    <p className="mt-3 text-xs leading-6 text-[#93a186]">
                      UA-HC Dental Clinic
                      <br />
                      University of Antique
                      <br />
                      Hamtic Campus
                    </p>
                  </section>
                  <div className="wellness-tip">
                    <span className="eyebrow">A SMALL DAILY HABIT</span>
                    <h3>Two minutes. Twice a day.</h3>
                    <p>Brush with a soft-bristled toothbrush and fluoride toothpaste.</p>
                  </div>
                </aside>
              </div>
            </>
          )}
          {page === 'appointments' && isPatient && (
            <>
              {heading(
                'MAKE TIME FOR YOUR SMILE',
                'My appointments',
                'Request a clinic-published time. Your dental team will confirm your visit.',
              )}
              <div className="booking-layout">
                <section className="panel booking-panel">
                  <SectionTitle title="Choose your visit" />
                  <label className="field">
                    Service
                    <select
                      value={service}
                      onChange={(e) => {
                        setService(e.target.value)
                        setSelectedSlot('')
                      }}
                    >
                      <option value="">Select a dental service</option>
                      {data.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · {s.duration} min
                        </option>
                      ))}
                    </select>
                  </label>
                  <h3 className="field-label">Available clinic times</h3>
                  <div className="grid gap-3">
                    {data.slots
                      .filter(
                        (s) =>
                          !service ||
                          (typeof s.service === 'object' ? s.service.id : s.service) === service,
                      )
                      .map((s) => (
                        <button
                          className={`rounded-lg border p-4 text-left text-xs ${selectedSlot === s.id ? 'border-[#8da477] bg-[#eef3e4]' : 'border-[#e5ebdf]'}`}
                          key={s.id}
                          onClick={() => setSelectedSlot(s.id)}
                        >
                          <strong>
                            {typeof s.service === 'object' ? s.service.name : 'Dental appointment'}
                          </strong>
                          <span className="mt-2 block text-[#91a17f]">
                            {fmt(s.startsAt, true)} · Philippine time
                          </span>
                        </button>
                      ))}
                  </div>
                  {!data.slots.filter(
                    (s) =>
                      !service ||
                      (typeof s.service === 'object' ? s.service.id : s.service) === service,
                  ).length && (
                    <div className="empty-state">
                      <CalendarDays size={32} className="mx-auto mb-4" />
                      <h3>No available times published yet.</h3>
                      <p className="mt-3">
                        Please contact clinic reception or check back later. We’ll only show actual
                        availability published by the care team.
                      </p>
                    </div>
                  )}
                  <button
                    className="primary full mt-6"
                    disabled={!selectedSlot || busy}
                    onClick={async () => {
                      const r = await mutate({
                        action: 'book',
                        slot: selectedSlot,
                        intake: data.intakes[0]?.id,
                      })
                      if (r) {
                        setSelectedSlot('')
                        notify(
                          'Your appointment request is saved. The clinic will confirm your visit.',
                        )
                      }
                    }}
                  >
                    Request appointment
                    <ArrowRight size={16} />
                  </button>
                </section>
                <aside>
                  <section className="panel">
                    <IconBox>
                      <ShieldCheck size={23} />
                    </IconBox>
                    <h3 className="mt-4 text-sm">Thoughtful care, from the start.</h3>
                    <p className="mt-3 text-xs leading-6 text-[#91a17f]">
                      Your most recent intake will be attached to your request. Appointment requests
                      are not confirmed visits until reviewed by staff.
                    </p>
                    <button className="text-link mt-5" onClick={() => go('assistant')}>
                      Complete symptom intake
                      <ArrowRight size={14} />
                    </button>
                  </section>
                </aside>
              </div>
              <SectionTitle title="My visits" />
              <div className="mt-4 grid gap-4">
                {data.appointments.map(appointmentCard)}
                {!data.appointments.length && (
                  <p className="subtle small-text">No appointment requests yet.</p>
                )}
              </div>
            </>
          )}
          {isPatient && page === 'assistant' && (
            <>
              {heading(
                'AI DENTAL INFORMATION',
                'Let’s talk about your smile.',
                'General information to help you prepare for a conversation with your dental care team.',
              )}
              <div className="chat-layout">
                <section className="panel chat-panel">
                  <div className="chat-header">
                    <span className="assistant-avatar">
                      <Sparkles size={23} />
                    </span>
                    <div>
                      <h3>CampusCare dental assistant</h3>
                      <span>Clinic information assistant</span>
                    </div>
                  </div>
                  <div className="chat-safety">
                    <ShieldCheck size={15} />
                    Not a diagnosis or emergency service. Staff may not see a message immediately.
                  </div>
                  <div className="chat-messages" aria-live="polite">
                    {messages.map((m, i) => (
                      <div className={`message ${m.from}`} key={i}>
                        <div>
                          <p>{m.text}</p>
                          <small>{m.from === 'bot' ? 'Clinic assistant' : 'You'}</small>
                        </div>
                      </div>
                    ))}
                    {safety && (
                      <div className="emergency-alert">
                        <AlertTriangle size={24} />
                        <h3>Please seek immediate care.</h3>
                        <p>
                          For breathing or swallowing difficulty, uncontrolled bleeding, or rapidly
                          worsening facial or neck swelling, don’t wait for clinic intake. Seek
                          emergency medical care now.
                        </p>
                      </div>
                    )}
                  </div>
                  <form className="chat-compose" onSubmit={send}>
                    <input
                      aria-label="Your response"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="Ask a general dental question…"
                      maxLength={2000}
                      disabled={assistantBusy || safety}
                    />
                    <button
                      className="primary icon-button"
                      aria-label="Send response"
                      disabled={!draft.trim() || assistantBusy || safety}
                    >
                      {assistantBusy ? (
                        <RefreshCw size={18} className="animate-spin" />
                      ) : (
                        <Send size={18} />
                      )}
                    </button>
                  </form>
                  <label className="chat-consent">
                    <input
                      type="checkbox"
                      checked={assistantConsent}
                      onChange={(event) => {
                        setAssistantConsent(event.target.checked)
                        setAssistantError('')
                      }}
                    />
                    <span>
                      I agree that my recent chat history, which may contain health information, can
                      be stored in the clinic system and viewed by authenticated clinic staff for up
                      to 90 days, then deleted automatically. I will not include names, student IDs,
                      or other identifying details. Messages are not sent to an external AI service.
                    </span>
                  </label>
                  {assistantError && (
                    <p className="chat-error" role="alert">
                      {assistantError}
                    </p>
                  )}
                  <p className="chat-footer">
                    Automated replies are limited to clinic information and general dental guidance.
                    A licensed dentist must assess symptoms and make treatment decisions. Unchecking
                    consent stops future messages from being saved; already saved transcripts remain
                    until their 90-day deletion date.
                  </p>
                  {isPatient && (
                    <div className="mt-4">
                      <button
                        type="button"
                        className="secondary full"
                        aria-expanded={assistantBookingOpen}
                        onClick={() => setAssistantBookingOpen((open) => !open)}
                      >
                        <CalendarDays size={16} />
                        Request an appointment here
                        <ArrowRight size={16} />
                      </button>
                      {assistantBookingOpen && (
                        <section className="panel mt-4">
                          <SectionTitle title="Appointment request" />
                          <p className="subtle small-text">
                            Choose a published service and time, then submit your request. The
                            clinic will review it; this does not confirm an appointment.
                          </p>
                          <label className="field">
                            Service
                            <select
                              value={assistantBookingService}
                              onChange={(event) => {
                                setAssistantBookingService(event.target.value)
                                setAssistantBookingSlot('')
                              }}
                            >
                              <option value="">Select a dental service</option>
                              {data?.services.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name} · {item.duration} min
                                </option>
                              ))}
                            </select>
                          </label>
                          <h3 className="field-label">Available clinic times</h3>
                          {assistantBookingSlots.length ? (
                            <div className="grid gap-3">
                              {assistantBookingSlots.map((slot) => (
                                <button
                                  type="button"
                                  className={`rounded-lg border p-4 text-left text-xs ${assistantBookingSlot === slot.id ? 'border-[#8da477] bg-[#eef3e4]' : 'border-[#e5ebdf]'}`}
                                  key={slot.id}
                                  aria-pressed={assistantBookingSlot === slot.id}
                                  onClick={() => setAssistantBookingSlot(slot.id)}
                                >
                                  <strong>
                                    {typeof slot.service === 'object'
                                      ? slot.service.name
                                      : 'Dental appointment'}
                                  </strong>
                                  <span className="mt-2 block text-[#91a17f]">
                                    {fmt(slot.startsAt, true)} · Philippine time
                                  </span>
                                </button>
                              ))}
                            </div>
                          ) : (
                            <p className="subtle small-text">
                              {!assistantBookingService
                                ? 'Choose a service to see available times.'
                                : 'No available times for this service. Please contact clinic reception.'}
                            </p>
                          )}
                          <button
                            type="button"
                            className="primary full mt-6"
                            disabled={!assistantBookingSlot || busy}
                            onClick={() => void submitAssistantAppointmentRequest()}
                          >
                            Submit request for staff confirmation
                            <ArrowRight size={16} />
                          </button>
                        </section>
                      )}
                    </div>
                  )}
                </section>
                <aside>
                  <section className="panel">
                    <SectionTitle title="Review your intake" />
                    <label className="field">
                      Main concern
                      <textarea
                        value={concern}
                        onChange={(e) => setConcern(e.target.value)}
                        maxLength={3000}
                      />
                    </label>
                    <label className="field">
                      Pain level (0–10)
                      <input
                        type="number"
                        min="0"
                        max="10"
                        value={pain}
                        onChange={(e) => setPain(Number(e.target.value))}
                      />
                    </label>
                    <label className="field">
                      Symptoms & progression
                      <textarea
                        value={symptoms}
                        onChange={(e) => setSymptoms(e.target.value)}
                        maxLength={3000}
                      />
                    </label>
                    <button
                      className="primary full"
                      disabled={busy || !concern.trim() || safety}
                      onClick={async () => {
                        const r = await mutate({ action: 'intake', concern, pain, symptoms })
                        if (r) {
                          notify('Your intake has been saved for the clinic team.')
                          go('appointments')
                        }
                      }}
                    >
                      Save intake
                      <Check size={16} />
                    </button>
                    <p className="mt-4 text-[10px] leading-5 text-[#91a17f]">
                      Missing symptoms do not mean no risk. Priority decisions require professional
                      review.
                    </p>
                  </section>
                </aside>
              </div>
            </>
          )}
          {isPatient && page === 'queue' && (
            <>
              {heading(
                'LESS GUESSING. MORE PEACE OF MIND.',
                'Your place in care.',
                'Follow actual clinic updates without seeing other patients’ private information.',
              )}
              <div className="queue-layout">
                <section className="panel personal-queue">
                  <div className="section-title">
                    <span className="eyebrow">YOUR QUEUE STATUS</span>
                    <Badge>{ownTicket?.status || current?.status || 'No active visit'}</Badge>
                  </div>
                  <div className="ticket-row">
                    <div>
                      <span>Your ticket</span>
                      <strong className="!text-3xl">{current?.ticket || '—'}</strong>
                    </div>
                    <Clock3 size={27} />
                  </div>
                  <div className="queue-explanation">
                    <ShieldCheck size={21} />
                    <div>
                      <strong>
                        {ownTicket?.status === 'Called'
                          ? 'Your care team is ready for you.'
                          : ownTicket
                            ? 'You’re checked in.'
                            : 'Please check in at reception.'}
                      </strong>
                      <p>
                        {ownTicket?.status === 'Called'
                          ? 'Please proceed to the dental clinic reception.'
                          : 'Staff verify your arrival before adding you to the active queue. Urgent cases may be seen sooner.'}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs leading-6 text-[#8c9b81]">
                    {ownTicket
                      ? `${data.queue.findIndex((q) => q.id === ownTicket.id) + 1} in the current serving order. Clinical reviews can change this order.`
                      : 'Your ticket will appear in the live queue after reception checks you in.'}
                  </p>
                  <div className="info-inline">
                    <Clock3 size={17} />
                    <p>
                      Wait-time estimates are not yet available. Ask reception for the latest
                      estimate; we won’t display an invented countdown.
                    </p>
                  </div>
                  <button className="secondary" onClick={() => go('assistant')}>
                    My symptoms have changed
                  </button>
                  <span className="last-updated">
                    Last synced {fmt(data.updatedAt)} · Refreshes every 5 seconds
                  </span>
                </section>
                <section className="panel clinic-board">
                  <SectionTitle title="Today’s active queue" />
                  <div className="board-list">
                    {data.queue.map((q) => (
                      <div key={q.id}>
                        <strong>{q.ticket}</strong>
                        <span>
                          {q.ticket === current?.ticket ? 'You · ' : ''}
                          {q.status}
                        </span>
                      </div>
                    ))}
                    {!data.queue.length && (
                      <p className="subtle small-text">
                        No patients are currently in the active queue.
                      </p>
                    )}
                  </div>
                  <p className="subtle small-text">
                    Aliases protect patient privacy. No symptoms or names are shared.
                  </p>
                </section>
              </div>
            </>
          )}
          {isPatient && page === 'records' && (
            <>
              {heading(
                'YOUR CARE, CONNECTED',
                'Health records',
                'Visit summaries and instructions released by your care team.',
              )}
              <div className="record-list">
                {data.records.map((r) => (
                  <button className="panel record-row" key={r.id} onClick={() => setRecord(r)}>
                    <IconBox>
                      <FileText size={24} />
                    </IconBox>
                    <div>
                      <h3>{r.title}</h3>
                      <p>{fmt(r.visitedAt)}</p>
                    </div>
                    <ChevronRight className="ml-auto" size={18} />
                  </button>
                ))}
                {!data.records.length && (
                  <section className="panel empty-state">
                    <ClipboardList size={35} className="mx-auto mb-4" />
                    <h3>No visit records yet.</h3>
                    <p className="mt-3">
                      Your clinician-approved summaries will appear here after a visit.
                    </p>
                  </section>
                )}
              </div>
            </>
          )}
          {isAdmin && page === 'staff-accounts' && (
            <>
              {heading(
                'AUTHORIZED STAFF MANAGEMENT',
                'Create clinic staff account',
                'Create credentials for authorized clinic personnel only.',
              )}
              <form className="panel max-w-3xl" onSubmit={createStaffAccount}>
                <SectionTitle title="Staff account details" />
                <div className="form-grid">
                  <label className="field">
                    Full name
                    <input
                      required
                      maxLength={120}
                      value={staffName}
                      onChange={(event) => setStaffName(event.target.value)}
                      autoComplete="name"
                    />
                  </label>
                  <label className="field">
                    Staff email
                    <input
                      required
                      type="email"
                      value={staffEmail}
                      onChange={(event) => setStaffEmail(event.target.value)}
                      autoComplete="email"
                    />
                  </label>
                  <label className="field">
                    Employee ID
                    <input
                      required
                      maxLength={80}
                      value={staffIdentifier}
                      onChange={(event) => setStaffIdentifier(event.target.value)}
                      autoComplete="off"
                    />
                  </label>
                  <label className="field">
                    Temporary password
                    <input
                      required
                      type="password"
                      minLength={8}
                      maxLength={128}
                      value={staffPassword}
                      onChange={(event) => setStaffPassword(event.target.value)}
                      autoComplete="new-password"
                    />
                  </label>
                </div>
                <div className="info-inline">
                  <ShieldCheck size={20} />
                  <p>This account will have authorized clinic workspace access after creation.</p>
                </div>
                <button className="primary" type="submit" disabled={busy}>
                  Create staff account
                  <Plus size={16} />
                </button>
              </form>
            </>
          )}
          {page === 'profile' && (
            <>
              {heading(
                'A LITTLE ABOUT YOU',
                'My profile',
                'Your saved information helps us coordinate your care.',
              )}
              <form
                className="panel max-w-3xl"
                onSubmit={async (e: FormEvent) => {
                  e.preventDefault()
                  const r = await mutate({ action: 'profile', name: profileName, phone })
                  if (r) notify('Your profile has been updated.')
                }}
              >
                <SectionTitle title="Personal information" />
                <div className="form-grid">
                  <label className="field">
                    Full name
                    <input
                      required
                      maxLength={120}
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    Phone number
                    <input
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    Email
                    <input readOnly value={user.email} />
                  </label>
                  <label className="field">
                    University ID
                    <input readOnly value={user.identifier} />
                  </label>
                </div>
                <div className="info-inline">
                  <ShieldCheck size={20} />
                  <p>
                    {user.affiliation} · Hamtic Campus. Contact clinic reception to correct verified
                    identity details.
                  </p>
                </div>
                <button className="primary" disabled={busy}>
                  Save changes
                  <Check size={16} />
                </button>
              </form>
            </>
          )}
          {isAdmin && page === 'overview' && (
            <>
              {heading(
                'ADMINISTRATION',
                'Admin dashboard',
                'Manage staff access, appointment availability, and clinic oversight.',
              )}
              <div className="admin-stats">
                {[
                  [CalendarDays, 'Open appointment slots', data.slots.length],
                  [Stethoscope, 'Active clinic services', data.services.length],
                  [ShieldCheck, 'Recent audit entries', data.audit.length],
                  [Users, 'Staff accounts', 'Manage'],
                ].map(([Icon, label, value]) => {
                  const StatIcon = Icon as typeof Heart
                  return (
                    <div className="panel stat-card" key={String(label)}>
                      <IconBox>
                        <StatIcon size={22} />
                      </IconBox>
                      <div>
                        <span>{String(label)}</span>
                        <strong>{String(value)}</strong>
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="dashboard-grid">
                <section className="panel">
                  <div className="section-title">
                    <h2>Recent administrative activity</h2>
                    <button className="text-link" onClick={() => go('audit')}>
                      View audit log
                      <ArrowRight size={14} />
                    </button>
                  </div>
                  {data.audit.slice(0, 6).map((entry) => (
                    <div className="border-b border-[#e6ecdf] py-4" key={entry.id}>
                      <strong className="text-xs">{entry.event}</strong>
                      <p className="mt-1 text-xs text-[#91a17f]">
                        {entry.reason || 'Clinic activity'} · {fmt(entry.createdAt)}
                      </p>
                    </div>
                  ))}
                  {!data.audit.length && (
                    <p className="subtle small-text">No administrative activity recorded yet.</p>
                  )}
                </section>
                <aside className="right-column grid content-start gap-5">
                  <section className="panel">
                    <SectionTitle title="Administration" />
                    <div className="grid gap-3">
                      <button className="primary full" onClick={() => go('staff-accounts')}>
                        Manage staff accounts
                        <Users size={15} />
                      </button>
                      <button className="secondary full" onClick={() => go('availability')}>
                        Manage appointment availability
                        <CalendarDays size={15} />
                      </button>
                      <button className="secondary full" onClick={() => go('audit')}>
                        Review activity log
                        <ShieldCheck size={15} />
                      </button>
                    </div>
                  </section>
                  <section className="panel">
                    <SectionTitle title="Role separation" />
                    <p className="subtle small-text">
                      Clinic staff manage patient appointments, queue, and assistant conversations.
                      Administrators manage staff accounts, availability, and oversight.
                    </p>
                  </section>
                </aside>
              </div>
            </>
          )}
          {isStaff && page === 'overview' && (
            <>
              {heading(
                'CLINICAL STAFF',
                'Care dashboard',
                'Monitor the patient queue and coordinate appointment requests.',
              )}
              <div className="admin-stats">
                {[
                  [
                    CalendarDays,
                    'Visit requests',
                    data.appointments.filter((appointment) => appointment.status === 'Requested')
                      .length,
                  ],
                  [Users, 'Waiting for care', waiting],
                  [
                    AlertTriangle,
                    'Flagged intakes',
                    data.intakes.filter((intake) => intake.reviewFlag).length,
                  ],
                  [
                    Stethoscope,
                    'In consultation',
                    data.queue.filter((ticket) => ticket.status === 'In consultation').length,
                  ],
                ].map(([I, label, value]) => {
                  const Icon = I as typeof Heart
                  return (
                    <div className="panel stat-card" key={String(label)}>
                      <IconBox>
                        <Icon size={22} />
                      </IconBox>
                      <div>
                        <span>{String(label)}</span>
                        <strong>{String(value)}</strong>
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="dashboard-grid">
                <div className="main-column grid gap-5">
                  <section className="panel">
                    <div className="section-title">
                      <h2>Upcoming appointments</h2>
                      <button className="text-link" onClick={() => go('appointments')}>
                        View all
                        <ArrowRight size={14} />
                      </button>
                    </div>
                    {upcomingAppointments.map((appointment) => (
                      <div
                        className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6ecdf] py-4"
                        key={appointment.id}
                      >
                        <div>
                          <strong className="text-xs">
                            {typeof appointment.patient === 'object'
                              ? appointment.patient.name
                              : 'Patient'}
                          </strong>
                          <p className="mt-1 text-xs text-[#91a17f]">
                            {serviceOf(appointment)} · {fmt(appointment.slot.startsAt, true)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <Badge tone={appointment.status === 'Requested' ? 'amber' : 'green'}>
                            {appointment.status}
                          </Badge>
                          <button
                            className="text-link"
                            onClick={() => {
                              setReview(appointment)
                              setStatus(appointment.status)
                              setPriority(appointment.priority)
                              setReason('')
                            }}
                          >
                            Review
                          </button>
                        </div>
                      </div>
                    ))}
                    {!upcomingAppointments.length && (
                      <p className="subtle small-text">
                        No upcoming appointments. Contact an administrator if availability needs to
                        be published.
                      </p>
                    )}
                  </section>
                  <section className="panel">
                    <SectionTitle title="Live care queue" />
                    {data.queue
                      .filter((ticket) =>
                        ['Waiting', 'Called', 'In consultation'].includes(ticket.status),
                      )
                      .slice(0, 6)
                      .map((ticket) => (
                        <div
                          className="flex items-center justify-between border-b border-[#e6ecdf] py-3"
                          key={ticket.id}
                        >
                          <div>
                            <strong className="text-xs">{ticket.ticket}</strong>
                            <p className="mt-1 text-xs text-[#91a17f]">
                              Arrived {fmt(ticket.arrivedAt)}
                            </p>
                          </div>
                          <Badge tone={ticket.status === 'Waiting' ? 'amber' : 'green'}>
                            {ticket.status}
                          </Badge>
                        </div>
                      ))}
                    {!data.queue.some((ticket) =>
                      ['Waiting', 'Called', 'In consultation'].includes(ticket.status),
                    ) && (
                      <p className="subtle small-text">No patients are currently in the queue.</p>
                    )}
                  </section>
                </div>
                <aside className="right-column grid content-start gap-5">
                  <section className="panel">
                    <SectionTitle title="Quick actions" />
                    <div className="grid gap-3">
                      <button className="primary full" onClick={() => go('appointments')}>
                        Review appointments
                        <ArrowRight size={15} />
                      </button>
                      <button className="secondary full" onClick={() => go('assistant-chats')}>
                        <Sparkles size={15} />
                        Review assistant chats
                      </button>
                      <button className="secondary full" onClick={() => go('appointments')}>
                        <AlertTriangle size={15} />
                        Review flagged cases
                      </button>
                    </div>
                  </section>
                  <section className="panel">
                    <SectionTitle title="Needs attention" />
                    <button
                      className="flex w-full items-center justify-between border-b border-[#e6ecdf] py-3 text-left text-xs"
                      onClick={() => go('appointments')}
                    >
                      <span>Appointment requests</span>
                      <Badge tone="amber">
                        {
                          data.appointments.filter(
                            (appointment) => appointment.status === 'Requested',
                          ).length
                        }
                      </Badge>
                    </button>
                    <button
                      className="flex w-full items-center justify-between py-3 text-left text-xs"
                      onClick={() => go('appointments')}
                    >
                      <span>Flagged patient intakes</span>
                      <Badge tone="amber">
                        {data.intakes.filter((intake) => intake.reviewFlag).length}
                      </Badge>
                    </button>
                  </section>
                </aside>
              </div>
            </>
          )}
          {isStaff && page === 'appointments' && (
            <>
              {heading(
                'CLINIC STAFF',
                'Appointments',
                'Review requests, confirm arrival, and keep patient care moving.',
              )}
              <section className="panel admin-table-panel">
                <div className="section-title">
                  <h2>Patient queue & visit requests</h2>
                  <Badge>Authorized staff</Badge>
                </div>
                <div className="table-toolbar">
                  <div className="search-input">
                    <Search size={17} />
                    <input
                      placeholder="Search patient or ticket…"
                      aria-label="Search appointments"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </div>
                  <button className="text-link" onClick={() => void reload()}>
                    Refresh
                    <RefreshCw size={13} />
                  </button>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Patient / ticket</th>
                        <th>Service</th>
                        <th>Time</th>
                        <th>Priority</th>
                        <th>Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.appointments
                        .filter((appointment) =>
                          `${typeof appointment.patient === 'object' ? appointment.patient.name : ''} ${appointment.ticket}`
                            .toLowerCase()
                            .includes(search.toLowerCase()),
                        )
                        .map((appointment) => (
                          <tr key={appointment.id}>
                            <td>
                              <strong>
                                {typeof appointment.patient === 'object'
                                  ? appointment.patient.name
                                  : 'Patient'}
                              </strong>
                              <span>{appointment.ticket}</span>
                            </td>
                            <td>{serviceOf(appointment)}</td>
                            <td>
                              {typeof appointment.slot === 'object'
                                ? fmt(appointment.slot.startsAt)
                                : '—'}
                            </td>
                            <td>
                              <Badge
                                tone={appointment.priority === 'Routine' ? 'neutral' : 'amber'}
                              >
                                {appointment.priority}
                              </Badge>
                            </td>
                            <td>{appointment.status}</td>
                            <td>
                              <button
                                className="text-link"
                                onClick={() => {
                                  setReview(appointment)
                                  setStatus(appointment.status)
                                  setPriority(appointment.priority)
                                  setReason('')
                                }}
                              >
                                Review
                                <ChevronRight size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  {!data.appointments.length && (
                    <div className="empty-state">
                      No appointment requests yet. Publish availability to let patients request a
                      visit.
                    </div>
                  )}
                </div>
                <div className="table-footer">
                  <span>Arrival and clinical priority are confirmed by authorized staff.</span>
                  <button className="text-link" onClick={() => void reload()}>
                    Refresh
                    <RefreshCw size={13} />
                  </button>
                </div>
              </section>
            </>
          )}
          {isAdmin && page === 'availability' && (
            <>
              {heading(
                'MAKE ROOM FOR CARE',
                'Clinic availability',
                'Publish actual appointment times for patients to request.',
              )}
              <div className="booking-layout">
                <form
                  className="panel"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const r = await mutate({
                      action: 'slot',
                      service,
                      startsAt: `${slotDate}:00+08:00`,
                    })
                    if (r) {
                      setSlotDate('')
                      notify('Your clinic time is now available to patients.')
                    }
                  }}
                >
                  <SectionTitle title="Publish an appointment time" />
                  <label className="field">
                    Service
                    <select required value={service} onChange={(e) => setService(e.target.value)}>
                      <option value="">Choose a service</option>
                      {data.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Date & time · Philippine Standard Time
                    <input
                      required
                      type="datetime-local"
                      value={slotDate}
                      onChange={(e) => setSlotDate(e.target.value)}
                    />
                  </label>
                  <button className="primary" disabled={busy}>
                    Publish availability
                    <Plus size={16} />
                  </button>
                </form>
                <section className="panel">
                  <SectionTitle title="Upcoming availability" />
                  {data.slots.map((s) => (
                    <div className="border-b border-[#e6ecdf] py-4 text-xs" key={s.id}>
                      <strong>
                        {typeof s.service === 'object' ? s.service.name : 'Dental visit'}
                      </strong>
                      <p className="mt-2 text-[#91a17f]">{fmt(s.startsAt, true)}</p>
                    </div>
                  ))}
                  {!data.slots.length && (
                    <p className="subtle small-text">No published times yet.</p>
                  )}
                </section>
              </div>
            </>
          )}
          {isAdmin && page === 'audit' && (
            <>
              {heading(
                'ACCOUNTABLE CARE',
                'Review activity',
                'A saved history of appointment requests and staff decisions.',
              )}
              <section className="panel policy-panel">
                <h3>Clinical urgency comes first.</h3>
                <p>
                  Patient affiliation never determines urgency. Reception confirms arrival;
                  authorized care personnel review symptoms, set priority, and record a reason.
                </p>
                <p>
                  Serving order: Urgent → Priority → Routine, then verified arrival time. Reviews
                  can change the order.
                </p>
                <div className="info-inline">
                  <ShieldCheck size={20} />
                  <p>
                    Intake flags prompt human review. They are not diagnoses or autonomous clinical
                    decisions.
                  </p>
                </div>
                <SectionTitle title="Saved activity" />
                {data.audit.map((a) => (
                  <div key={a.id} className="border-b border-[#e8edde] py-4">
                    <strong className="text-xs">{a.event}</strong>
                    <p className="mt-1 text-xs text-[#91a17f]">
                      {a.reason || 'Appointment submitted'} · {fmt(a.createdAt)}
                    </p>
                  </div>
                ))}
                {!data.audit.length && <p className="subtle small-text">No activity yet.</p>}
              </section>
            </>
          )}
          {isStaff && page === 'assistant-chats' && (
            <>
              {heading(
                'LIVE PATIENT SUPPORT',
                'Assistant chat monitor',
                'Review recent patient-assistant conversations. New messages sync while this page is open.',
              )}
              <div className="info-inline mb-4">
                <ShieldCheck size={18} />
                <p>
                  Chats are linked to patient accounts, visible only to authorized clinic staff, and
                  automatically deleted after 90 days. This monitor is not an emergency alert
                  system.
                </p>
              </div>
              <div className="grid gap-4">
                {assistantChatsError && (
                  <p className="chat-error" role="alert">
                    {assistantChatsError}
                  </p>
                )}
                {assistantChatsLoading && !assistantChats.length && (
                  <p className="subtle small-text">Loading recent assistant conversations…</p>
                )}
                {assistantChats.map((chat) => {
                  const isLive = Date.now() - Date.parse(chat.lastMessageAt) < 5 * 60 * 1000
                  return (
                    <section className="panel" key={chat.id}>
                      <div className="section-title">
                        <div>
                          <h2>{chat.patientName}</h2>
                          <p className="text-xs text-[#91a17f]">
                            Started {fmt(chat.createdAt, true)} · Last message{' '}
                            {fmt(chat.lastMessageAt, true)}
                          </p>
                        </div>
                        <Badge tone={isLive ? 'green' : 'neutral'}>
                          {isLive ? 'Active now' : 'Saved transcript'}
                        </Badge>
                      </div>
                      <div className="chat-messages">
                        {chat.messages.map((message) => (
                          <div
                            className={`message ${message.role === 'user' ? 'user' : 'bot'}`}
                            key={message.id}
                          >
                            <div>
                              <p>{message.content}</p>
                              <small>
                                {message.role === 'user' ? chat.patientName : 'Clinic assistant'} ·{' '}
                                {fmt(message.createdAt)}
                              </small>
                            </div>
                          </div>
                        ))}
                        {!chat.messages.length && (
                          <p className="subtle small-text">No messages have been recorded yet.</p>
                        )}
                      </div>
                      <p className="last-updated">
                        Latest 20 messages shown · deletion scheduled {fmt(chat.expiresAt, true)}
                      </p>
                    </section>
                  )
                })}
                {!assistantChatsLoading && !assistantChatsError && !assistantChats.length && (
                  <section className="panel empty-state">
                    <Sparkles size={32} className="mx-auto mb-4" />
                    <h3>No consented assistant chats yet.</h3>
                    <p className="mt-3">
                      Patient chats appear here after the patient accepts the data notice and sends
                      a message.
                    </p>
                  </section>
                )}
              </div>
            </>
          )}
          <footer className="page-footer">
            <span>
              <ShieldCheck size={14} />
              Your privacy matters. Your care comes first.
            </span>
            <div>
              <span>Synced {fmt(data.updatedAt)}</span>
              <button onClick={() => setHelp(true)}>Help & privacy</button>
            </div>
          </footer>
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <ShieldCheck size={19} />
          {toast}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast('')}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {review && isStaff && (
        <Modal title={`Review · ${review.ticket}`} close={() => setReview(null)}>
          <Badge>Authorized staff review</Badge>
          {typeof review.intake === 'object' && (
            <div className="info-inline">
              <ClipboardList size={20} />
              <p>
                <strong>{review.intake.concern}</strong>
                <br />
                Patient-reported pain: {review.intake.pain}/10
                <br />
                {review.intake.symptoms || 'No additional symptoms reported.'}
              </p>
            </div>
          )}
          <label className="field">
            Visit status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {[
                'Requested',
                'Confirmed',
                'Waiting',
                'Called',
                'In consultation',
                'Completed',
                'Cancelled',
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <p className="subtle small-text">
            Choose Waiting only after verifying arrival at reception.
          </p>
          <label className="field">
            Confirmed priority
            <select value={priority} onChange={(e) => setPriority(e.target.value)}>
              {['Routine', 'Priority', 'Urgent'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Reason for decision
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={3000}
              required
            />
          </label>
          <button
            className="primary full"
            disabled={busy || !reason.trim()}
            onClick={async () => {
              const r = await mutate({ action: 'review', id: review.id, status, priority, reason })
              if (r) {
                setReview(null)
                notify('The visit and queue have been updated.')
              }
            }}
          >
            Save review
            <Check size={16} />
          </button>
        </Modal>
      )}
      {cancel && (
        <Modal title="Cancel your appointment request?" close={() => setCancel(null)}>
          <p className="subtle small-text">
            Your request will be cancelled and its time released. You can request a new visit later.
          </p>
          <div className="modal-actions">
            <button className="secondary" onClick={() => setCancel(null)}>
              Keep request
            </button>
            <button
              className="danger-button"
              disabled={busy}
              onClick={async () => {
                const r = await mutate({ action: 'cancel', id: cancel.id })
                if (r) {
                  setCancel(null)
                  notify('Your appointment request has been cancelled.')
                }
              }}
            >
              Cancel request
            </button>
          </div>
        </Modal>
      )}
      {record && (
        <Modal title={record.title} close={() => setRecord(null)}>
          <span className="eyebrow">{fmt(record.visitedAt)}</span>
          <p>{record.summary}</p>
          {record.instructions && (
            <div className="info-inline">
              <FileText size={19} />
              <p>{record.instructions}</p>
            </div>
          )}
        </Modal>
      )}
      {help && (
        <Modal title="Your care, thoughtfully connected." close={() => setHelp(false)}>
          <p>UA-HC Dental Clinic · University of Antique, Hamtic Campus.</p>
          <div className="info-inline">
            <ShieldCheck size={20} />
            <p>
              Your private records are accessible only to you and authorized care personnel. Contact
              clinic reception through university-verified channels for account assistance and
              record corrections.
            </p>
          </div>
          <p>
            Appointments require clinic confirmation. Queue updates refresh every five seconds while
            this page is open. If the connection fails, displayed information may be outdated.
          </p>
          <div className="emergency-alert">
            <AlertTriangle size={20} />
            <h3>Don’t wait in an emergency.</h3>
            <p>
              For breathing or swallowing difficulty, uncontrolled bleeding, or rapidly worsening
              swelling, seek immediate emergency medical care. Online intake is not monitored for
              emergencies.
            </p>
          </div>
        </Modal>
      )}
    </div>
  )
}
