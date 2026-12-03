import {
  createSupabaseServerClient,
  getClinicProfile,
  getSupabaseErrorMessage,
  isClinicSchemaMissing,
} from '@/lib/supabase/server'
import { isSameOriginRequest } from '@/lib/request-security'

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const emergencyPattern =
  /\b(?:difficulty|trouble|unable to|cannot|can't|can’t)\s+(?:breath(?:e|ing)?|swallow(?:ing)?)\b|uncontrolled bleeding|rapidly worsening (?:facial|face|neck) swelling/i

const emergencyReply =
  'Those symptoms may need urgent in-person care. Do not wait for this chat or an appointment. Go directly to the University of Antique Hamtic-Campus Dental Clinic in the Admin Building, Guintas, Hamtic, Antique. Call 09159740688 or seek emergency medical care now.'

function createClinicReply(message: string): string {
  const text = message.toLowerCase()
  const mentions = (...terms: string[]) => terms.some((term) => text.includes(term))

  if (mentions('where', 'location', 'address', 'directions', 'which building'))
    return 'The University of Antique Hamtic-Campus Dental Clinic is in the Admin Building, Guintas, Hamtic, Antique.'
  if (mentions('phone', 'telephone', 'call', 'email', 'contact', 'number'))
    return 'You can contact the clinic at 09159740688 or hamtic.health@antiquespride.edu.ph.'
  if (mentions('holiday', 'holidays'))
    return 'The clinic is closed on holidays. For help, call 09159740688 or email hamtic.health@antiquespride.edu.ph.'
  if (mentions('lunch', 'break time')) return 'The clinic lunch break is from 12:00 PM to 1:00 PM.'
  if (mentions('friday'))
    return 'Friday is designated for faculty and staff. Oral consultation is available from 8:00 AM to 5:00 PM, and oral extraction from 8:30 AM to 11:30 AM. The lunch break is 12:00 PM to 1:00 PM. Appointments are required; walk-ins are not accepted.'
  if (mentions('hour', 'schedule', 'open', 'close', 'what time', 'when'))
    return 'Monday through Thursday, oral consultation is available from 8:00 AM to 5:00 PM and oral extraction from 8:30 AM to 11:30 AM. Friday is designated for faculty and staff, with the same service hours. Lunch break is 12:00 PM to 1:00 PM. The clinic is closed on holidays.'
  if (mentions('walk in', 'walk-in', 'walkin'))
    return 'Walk-ins are not accepted. Please request an appointment in the app using an available published time. Clinic staff must confirm your request before it is an appointment.'
  if (mentions('cancel', 'cancellation'))
    return 'You can cancel your appointment request in My Appointments in the patient workspace.'
  if (mentions('book', 'booking', 'appointment', 'available time', 'reserve'))
    return 'Students, faculty, and staff can request an appointment in the app by choosing an available published time. The request is not confirmed until clinic staff confirm it. Walk-ins are not accepted.'
  if (mentions('service', 'services', 'extraction', 'consultation', 'fee', 'fees', 'price', 'cost'))
    return 'The clinic offers oral consultation and oral extraction. Fees are not listed here; please ask the clinic at 09159740688 or hamtic.health@antiquespride.edu.ph.'
  if (mentions('brush', 'brushing', 'toothbrush', 'floss', 'oral hygiene'))
    return 'For general oral hygiene, brush gently twice a day with fluoride toothpaste and clean between your teeth daily. A dentist can recommend care for your specific needs.'
  if (mentions('toothache', 'tooth pain', 'tooth hurts', 'sensitive tooth', 'sensitivity'))
    return 'Tooth pain or sensitivity can have different causes and needs an assessment by a dental professional. Please request an oral consultation in the app; clinic staff must confirm the appointment. If you have severe or rapidly worsening symptoms, seek urgent in-person care.'
  if (mentions('hello', 'hi ', 'good morning', 'good afternoon', 'good evening'))
    return 'Hello! I can help with clinic services, hours, location, contact details, appointment requests, cancellations, and general dental information. What would you like to know?'

  return 'I can help with clinic hours, services, location, contact details, appointment requests, cancellations, and basic oral hygiene information. For questions not covered here, contact the clinic at 09159740688 or hamtic.health@antiquespride.edu.ph.'
}

function getAppointmentRequestIntent(message: string) {
  const wantsAppointment =
    /\b(?:book(?:ing)?|reserve)\b/i.test(message) ||
    /\b(?:make|request|get|need|want|like)\s+(?:an?\s+)?appointment\b/i.test(message) ||
    /\bschedule\b.{0,32}\b(?:appointment|visit|consultation|extraction)\b/i.test(message)
  if (!wantsAppointment) return null

  const mentionsExtraction = /\b(?:oral\s+)?extraction\b/i.test(message)
  const mentionsConsultation = /\b(?:oral\s+)?consultation\b/i.test(message)
  const service =
    mentionsExtraction === mentionsConsultation
      ? null
      : mentionsExtraction
        ? 'extraction'
        : 'consultation'

  return { service }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return json({ error: 'Request not allowed.' }, 403)

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > 16_000) return json({ error: 'Message history is too large.' }, 413)

  try {
    const body: unknown = await request.json()
    if (!isRecord(body) || !Array.isArray(body.messages) || body.messages.length < 1)
      return json({ error: 'Provide a message to continue.' }, 400)
    if (body.messages.length > 12) return json({ error: 'Please start a new conversation.' }, 400)

    const messages: { role: 'user' | 'assistant'; content: string }[] = []
    let totalLength = 0
    for (const message of body.messages) {
      const role = isRecord(message) ? message.role : undefined
      if (
        !isRecord(message) ||
        (role !== 'user' && role !== 'assistant') ||
        typeof message.content !== 'string' ||
        !message.content.trim() ||
        message.content.length > 2000
      )
        return json({ error: 'One of the messages is invalid or too long.' }, 400)
      totalLength += message.content.length
      if (totalLength > 8000) return json({ error: 'Message history is too large.' }, 413)
      messages.push({
        role,
        content: message.content.trim(),
      })
    }

    const lastMessage = messages[messages.length - 1]
    if (lastMessage.role !== 'user')
      return json({ error: 'Send a patient message to continue.' }, 400)

    const supabase = await createSupabaseServerClient()
    const user = await getClinicProfile(supabase)
    if (!user) return json({ error: 'Please sign in to use the clinic assistant.' }, 401)
    if (user.role !== 'patient')
      return json({ error: 'The clinic assistant is available in the patient workspace.' }, 403)
    if (body.consent !== true)
      return json({ error: 'Accept the assistant chat data notice before sending.' }, 403)
    if (
      typeof body.conversationId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        body.conversationId,
      )
    )
      return json({ error: 'Start a new assistant conversation and try again.' }, 400)

    const conversationId = body.conversationId
    const ensureConversation = async () => {
      const existing = await supabase
        .from('clinic_assistant_conversations')
        .select('id')
        .eq('id', conversationId)
        .eq('patient_id', user.id)
        .maybeSingle()
      if (existing.error) throw existing.error
      if (!existing.data) {
        const { error } = await supabase.from('clinic_assistant_conversations').insert({
          id: conversationId,
          patient_id: user.id,
          consent_version: 'assistant-monitor-90d-v1',
        })
        if (error) throw error
      }
    }
    const saveMessage = async (role: 'user' | 'assistant', content: string) => {
      const { error } = await supabase.from('clinic_assistant_messages').insert({
        conversation_id: conversationId,
        patient_id: user.id,
        role,
        content,
      })
      if (error) throw error
    }

    if (emergencyPattern.test(lastMessage.content)) {
      await ensureConversation()
      await saveMessage('user', lastMessage.content)
      await saveMessage('assistant', emergencyReply)
      return json({ reply: emergencyReply, urgent: true })
    }

    await ensureConversation()
    await saveMessage('user', lastMessage.content)

    const bookingRequest = getAppointmentRequestIntent(lastMessage.content)
    const reply = bookingRequest
      ? 'I can help you request an appointment. Choose a service and an available time below, then submit your request. Clinic staff must confirm it before it is booked.'
      : createClinicReply(lastMessage.content)

    const { error: saveAssistantMessageError } = await supabase
      .from('clinic_assistant_messages')
      .insert({
        conversation_id: conversationId,
        patient_id: user.id,
        role: 'assistant',
        content: reply,
      })
    if (saveAssistantMessageError) throw saveAssistantMessageError

    return json({
      reply,
      urgent: false,
      ...(bookingRequest
        ? { action: 'start_booking', bookingService: bookingRequest.service }
        : {}),
    })
  } catch (error) {
    const message = getSupabaseErrorMessage(error)
    console.error('Dental assistant request failed:', message || 'Unknown error')
    if (isClinicSchemaMissing(error))
      return json(
        { error: 'Apply the updated Supabase schema to enable saved assistant conversations.' },
        503,
      )
    return json({ error: 'Unable to provide a clinic assistant response. Please retry.' }, 502)
  }
}
