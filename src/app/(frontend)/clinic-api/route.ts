import type { Database } from '@/lib/supabase/database.types'
import {
  createSupabaseServerClient,
  getSupabaseErrorMessage,
  getClinicProfile,
  isClinicSchemaMissing,
} from '@/lib/supabase/server'
import { isSameOriginRequest } from '@/lib/request-security'

type ServiceRow = Database['public']['Tables']['clinic_services']['Row']
type ProviderRow = Database['public']['Tables']['clinic_providers']['Row']
type SlotRow = Database['public']['Tables']['clinic_slots']['Row']
type IntakeRow = Database['public']['Tables']['clinic_intakes']['Row']
type ProfileRow = Database['public']['Tables']['clinic_profiles']['Row']
type RecordRow = Database['public']['Tables']['clinic_visit_records']['Row']

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)

function queryData<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw result.error
  if (result.data === null) throw new Error('Supabase returned no data.')
  return result.data
}

function isWithinClinicHours(serviceName: string, startsAt: string, canBookFriday: boolean) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(startsAt))
  const weekday = parts.find((part) => part.type === 'weekday')?.value
  const hour = Number(parts.find((part) => part.type === 'hour')?.value)
  const minute = Number(parts.find((part) => part.type === 'minute')?.value)
  if (!weekday || !Number.isInteger(hour) || !Number.isInteger(minute)) return false

  const minuteOfDay = hour * 60 + minute
  const service = serviceName.trim().toLowerCase()
  const consultationHours =
    (minuteOfDay >= 8 * 60 && minuteOfDay < 12 * 60) ||
    (minuteOfDay >= 13 * 60 && minuteOfDay < 17 * 60)

  if (['Monday', 'Tuesday', 'Wednesday', 'Thursday'].includes(weekday)) {
    return service === 'oral extraction'
      ? minuteOfDay >= 8 * 60 + 30 && minuteOfDay < 11 * 60 + 30
      : service === 'oral consultation' && consultationHours
  }

  return (
    weekday === 'Friday' && service === 'oral consultation' && canBookFriday && consultationHours
  )
}

function clinicLocalDate(startsAt: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(startsAt))
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  if (!year || !month || !day) throw new Error('Unable to determine the local clinic date.')
  return `${year}-${month}-${day}`
}

function publicMutationError(error: unknown): string {
  const message = getSupabaseErrorMessage(error)
  const known = [
    'This appointment time is no longer available.',
    'Oral Extraction is limited to 5 patients per day.',
    'The intake must belong to this patient.',
    'Contact reception to leave an active queue.',
    'Select a patient currently in consultation.',
    'Appointment not found.',
    'Staff authorization is required.',
    'Choose a service and a future date and time.',
    'A priority change requires a clinical reason.',
    'This service is not available at the selected date and time.',
    'Friday appointments are only available to Staff and Faculty.',
    'Choose an active doctor.',
    'This doctor already has an appointment at that time.',
    'A doctor with that name already exists.',
  ]
  return (
    known.find((knownMessage) => message.includes(knownMessage)) ??
    'Unable to save. Refresh and try again.'
  )
}

function asIntake(intake: IntakeRow) {
  return {
    id: intake.id,
    concern: intake.concern,
    pain: intake.pain,
    symptoms: intake.symptoms,
    reviewFlag: intake.review_flag,
  }
}

function asService(service: ServiceRow) {
  return { id: service.id, name: service.name }
}

function asProvider(provider: ProviderRow) {
  return { id: provider.id, name: provider.name }
}

function asPerson(profile: ProfileRow) {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    phone: profile.phone,
    affiliation: profile.affiliation,
    identifier: profile.identifier,
    role: profile.role,
  }
}

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient()
    const user = await getClinicProfile(supabase)
    if (!user) return json({ user: null })

    const isStaff = user.role === 'staff'
    const isAdmin = user.role === 'admin'
    const [
      serviceResult,
      providerResult,
      slotResult,
      appointmentResult,
      intakeResult,
      recordResult,
      queueResult,
      auditResult,
    ] = await Promise.all([
      supabase.from('clinic_services').select('*').order('name').limit(100),
      supabase.from('clinic_providers').select('*').order('name').limit(100),
      supabase
        .from('clinic_slots')
        .select('*')
        .eq('active', true)
        .eq('booked', false)
        .gt('starts_at', new Date().toISOString())
        .order('starts_at')
        .limit(100),
      supabase
        .from('clinic_appointments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('clinic_intakes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('clinic_visit_records')
        .select('*')
        .order('visited_at', { ascending: false })
        .limit(100),
      isStaff
        ? supabase.rpc('clinic_staff_queue')
        : supabase
            .from('clinic_public_queue')
            .select('id,ticket,status,arrived_at')
            .order('arrived_at')
            .limit(100),
      isAdmin
        ? supabase
            .from('clinic_audit_log')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [], error: null }),
    ])

    const services = queryData(serviceResult)
    const providers = queryData(providerResult)
    const slots = queryData(slotResult)
    const appointments = queryData(appointmentResult)
    const intakes = queryData(intakeResult)
    const records = queryData(recordResult)
    const queue = queryData(queueResult)
    const audit = queryData(auditResult)

    const profileIds = [...new Set(appointments.map((appointment) => appointment.patient_id))]
    const missingSlotIds = [
      ...new Set(appointments.map((appointment) => appointment.slot_id)),
    ].filter((id) => !slots.some((slot) => slot.id === id))
    const missingIntakeIds = [
      ...new Set(
        appointments.flatMap((appointment) =>
          appointment.intake_id ? [appointment.intake_id] : [],
        ),
      ),
    ].filter((id) => !intakes.some((intake) => intake.id === id))
    const [relatedProfiles, relatedSlots, relatedIntakes] = await Promise.all([
      profileIds.length
        ? queryData(
            await supabase.from('clinic_profiles').select('*').in('id', profileIds).limit(100),
          )
        : [],
      missingSlotIds.length
        ? queryData(
            await supabase.from('clinic_slots').select('*').in('id', missingSlotIds).limit(100),
          )
        : [],
      missingIntakeIds.length
        ? queryData(
            await supabase.from('clinic_intakes').select('*').in('id', missingIntakeIds).limit(100),
          )
        : [],
    ])
    const allSlots = [...slots, ...relatedSlots]
    const missingServiceIds = [...new Set(allSlots.map((slot) => slot.service_id))].filter(
      (id) => !services.some((service) => service.id === id),
    )
    const relatedServices = missingServiceIds.length
      ? queryData(
          await supabase.from('clinic_services').select('*').in('id', missingServiceIds).limit(100),
        )
      : []
    const allServices = [...services, ...relatedServices]
    const serviceRowsById = new Map(allServices.map((service) => [service.id, service]))
    const serviceById = new Map(allServices.map((service) => [service.id, asService(service)]))
    const providerById = new Map(providers.map((provider) => [provider.id, provider]))
    const slotById = new Map<string, SlotRow>(allSlots.map((slot) => [slot.id, slot]))
    const intakeById = new Map(
      [...intakes, ...relatedIntakes].map((intake) => [intake.id, asIntake(intake)]),
    )
    const profileById = new Map(relatedProfiles.map((profile) => [profile.id, asPerson(profile)]))

    const availableSlots = slots.flatMap((slot) => {
      const service = serviceRowsById.get(slot.service_id)
      const provider = providerById.get(slot.provider_id)
      if (
        !slot.active ||
        slot.booked ||
        new Date(slot.starts_at) <= new Date() ||
        !service?.active ||
        !provider?.active ||
        !isWithinClinicHours(
          service.name,
          slot.starts_at,
          user.role !== 'patient' || ['Staff', 'Faculty'].includes(user.affiliation),
        )
      )
        return []

      return [
        {
          id: slot.id,
          startsAt: slot.starts_at,
          service: asService(service),
          provider: asProvider(provider),
        },
      ]
    })

    const extractionDates = [
      ...new Set(
        availableSlots
          .filter((slot) => slot.service.name.trim().toLowerCase() === 'oral extraction')
          .map((slot) => clinicLocalDate(slot.startsAt)),
      ),
    ]
    const extractionCounts = extractionDates.length
      ? queryData(
          await supabase.rpc('clinic_extraction_daily_booking_counts', {
            p_dates: extractionDates,
          }),
        )
      : []
    const extractionCountsByDate = new Map(
      extractionCounts.map((count) => [count.booking_date, count.booking_count]),
    )
    const visibleSlots = availableSlots.filter((slot) => {
      if (slot.service.name.trim().toLowerCase() !== 'oral extraction') return true
      return (extractionCountsByDate.get(clinicLocalDate(slot.startsAt)) ?? 0) < 5
    })

    const appointmentViews = appointments.map((appointment) => {
      const slot = slotById.get(appointment.slot_id)
      const intake = appointment.intake_id ? intakeById.get(appointment.intake_id) : undefined
      const service = slot ? serviceById.get(slot.service_id) : undefined
      return {
        id: appointment.id,
        ticket: appointment.ticket,
        patient: profileById.get(appointment.patient_id) ?? appointment.patient_id,
        slot: slot
          ? {
              id: slot.id,
              startsAt: slot.starts_at,
              service: service ?? slot.service_id,
              provider: slot.provider_id
                ? providerById.get(slot.provider_id)
                  ? asProvider(providerById.get(slot.provider_id)!)
                  : slot.provider_id
                : 'Clinic doctor',
            }
          : appointment.slot_id,
        intake: intake ?? appointment.intake_id ?? undefined,
        status: appointment.status,
        priority: appointment.priority,
        reason: appointment.reason,
      }
    })

    return json({
      user: asPerson(user),
      services: services.filter((service) => service.active).map(asService),
      providers: providers.filter((provider) => provider.active).map(asProvider),
      slots: visibleSlots,
      appointments: appointmentViews,
      queue: queue.map((ticket) => ({
        id: ticket.id,
        ticket: ticket.ticket,
        appointmentId: 'appointment_id' in ticket ? ticket.appointment_id : undefined,
        status: ticket.status,
        arrivedAt: ticket.arrived_at,
      })),
      records: records.map((record: RecordRow) => ({
        id: record.id,
        patient: record.patient_id,
        title: record.title,
        summary: record.summary,
        instructions: record.instructions,
        visitedAt: record.visited_at,
      })),
      intakes: intakes.map(asIntake),
      audit: audit.map((entry) => ({
        id: entry.id,
        event: entry.event,
        reason: entry.reason,
        createdAt: entry.created_at,
      })),
      updatedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Clinic API read failed:', getSupabaseErrorMessage(error) || 'Unknown error')
    if (isClinicSchemaMissing(error))
      return json(
        {
          error:
            'Supabase is connected, but the clinic schema is not installed. Run supabase/schema.sql in Supabase.',
        },
        503,
      )
    return json({ error: 'Unable to load clinic information. Please retry.' }, 503)
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return json({ error: 'Request not allowed.' }, 403)

  try {
    const body: unknown = await request.json()
    if (!isRecord(body)) return json({ error: 'Invalid action.' }, 400)

    const supabase = await createSupabaseServerClient()
    const user = await getClinicProfile(supabase)
    if (!user) return json({ error: 'Please sign in to continue.' }, 401)

    if (['intake', 'book', 'cancel'].includes(String(body.action)) && user.role !== 'patient')
      return json({ error: 'Patient authorization is required.' }, 403)

    if (body.action === 'intake') {
      if (
        typeof body.concern !== 'string' ||
        !body.concern.trim() ||
        body.concern.length > 3000 ||
        typeof body.pain !== 'number' ||
        !Number.isInteger(body.pain) ||
        body.pain < 0 ||
        body.pain > 10 ||
        typeof body.symptoms !== 'string' ||
        body.symptoms.length > 3000
      )
        return json({ error: 'Provide a concern, pain level from 0–10, and symptom details.' }, 400)

      const { data, error } = await supabase.rpc('clinic_submit_intake', {
        p_concern: body.concern.trim(),
        p_pain: body.pain,
        p_symptoms: body.symptoms,
      })
      if (error) throw error
      return json({ success: true, id: data })
    }

    if (body.action === 'book') {
      if (!isUuid(body.slot)) return json({ error: 'Select an available clinic time.' }, 400)
      if (body.intake !== undefined && body.intake !== null && !isUuid(body.intake))
        return json({ error: 'Select a valid intake.' }, 400)

      const { data, error } = await supabase.rpc('clinic_book_appointment', {
        p_slot_id: body.slot,
        p_intake_id: typeof body.intake === 'string' ? body.intake : null,
      })
      if (error) throw error
      return json({ success: true, id: data })
    }

    if (body.action === 'cancel') {
      if (!isUuid(body.id)) return json({ error: 'Select an appointment.' }, 400)
      const { error } = await supabase.rpc('clinic_cancel_appointment', {
        p_appointment_id: body.id,
      })
      if (error) throw error
      return json({ success: true })
    }

    if (body.action === 'profile') {
      if (
        typeof body.name !== 'string' ||
        !body.name.trim() ||
        body.name.length > 120 ||
        typeof body.phone !== 'string' ||
        body.phone.length > 30
      )
        return json({ error: 'Enter a valid name and phone number.' }, 400)

      const { data, error } = await supabase
        .from('clinic_profiles')
        .update({ name: body.name.trim(), phone: body.phone })
        .eq('id', user.id)
        .select('id')
        .single()
      if (error) throw error
      if (!data) throw new Error('Profile update returned no row.')
      return json({ success: true })
    }

    if (body.action === 'review') {
      if (user.role !== 'staff')
        return json({ error: 'Clinic staff authorization is required.' }, 403)
      if (
        !isUuid(body.id) ||
        ![
          'Requested',
          'Confirmed',
          'Waiting',
          'Called',
          'In consultation',
          'Completed',
          'Cancelled',
        ].includes(String(body.status)) ||
        !['Urgent', 'Priority', 'Routine'].includes(String(body.priority)) ||
        typeof body.reason !== 'string' ||
        !body.reason.trim() ||
        body.reason.length > 3000
      )
        return json({ error: 'Choose a valid status and priority, and record your reason.' }, 400)

      const { error } = await supabase.rpc('clinic_review_appointment', {
        p_appointment_id: body.id,
        p_status: String(body.status),
        p_priority: String(body.priority),
        p_reason: body.reason.trim(),
      })
      if (error) throw error
      return json({ success: true })
    }

    if (body.action === 'advance_queue') {
      if (user.role !== 'staff')
        return json({ error: 'Clinic staff authorization is required.' }, 403)
      if (
        body.completedAppointmentId !== undefined &&
        body.completedAppointmentId !== null &&
        !isUuid(body.completedAppointmentId)
      )
        return json({ error: 'Select a valid queue visit.' }, 400)

      const result = queryData(
        await supabase.rpc('clinic_advance_queue', {
          p_completed_appointment_id:
            typeof body.completedAppointmentId === 'string' ? body.completedAppointmentId : null,
        }),
      )[0]
      if (!result) throw new Error('Queue advance returned no result.')
      return json({
        success: true,
        completedTicket: result.completed_ticket,
        calledTicket: result.called_ticket,
      })
    }

    if (body.action === 'provider') {
      if (user.role !== 'admin')
        return json({ error: 'Administrator authorization is required.' }, 403)
      if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 120)
        return json({ error: 'Enter a doctor name up to 120 characters.' }, 400)

      const { error } = await supabase.from('clinic_providers').insert({
        name: body.name.trim(),
      })
      if (error?.code === '23505')
        return json({ error: 'A doctor with that name already exists.' }, 409)
      if (error) throw error
      return json({ success: true })
    }

    if (body.action === 'slot') {
      if (user.role !== 'admin')
        return json({ error: 'Administrator authorization is required.' }, 403)
      if (typeof body.startsAt !== 'string' || !Number.isFinite(Date.parse(body.startsAt)))
        return json({ error: 'Enter a valid appointment date and time.' }, 400)
      if (new Date(body.startsAt) <= new Date())
        return json({ error: 'Choose a future date and time.' }, 400)
      if (!isUuid(body.service)) return json({ error: 'Choose an active clinic service.' }, 400)
      if (!isUuid(body.provider)) return json({ error: 'Choose an active doctor.' }, 400)

      const { error } = await supabase.rpc('clinic_create_slot', {
        p_service_id: body.service,
        p_starts_at: new Date(body.startsAt).toISOString(),
        p_provider_id: body.provider,
      })
      if (error) throw error
      return json({ success: true })
    }

    if (body.action === 'remove_slot') {
      if (user.role !== 'admin')
        return json({ error: 'Administrator authorization is required.' }, 403)
      if (!isUuid(body.id)) return json({ error: 'Select a valid availability time.' }, 400)

      const { data, error } = await supabase
        .from('clinic_slots')
        .update({ active: false })
        .eq('id', body.id)
        .eq('active', true)
        .eq('booked', false)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data)
        return json(
          { error: 'This time is already booked or has been removed. Refresh and try again.' },
          409,
        )
      return json({ success: true })
    }

    return json({ error: 'Invalid action.' }, 400)
  } catch (error) {
    console.error('Clinic API mutation failed:', getSupabaseErrorMessage(error) || 'Unknown error')
    if (isClinicSchemaMissing(error))
      return json(
        {
          error:
            'Supabase is connected, but the clinic schema is not installed. Run supabase/schema.sql in Supabase.',
        },
        503,
      )
    return json({ error: publicMutationError(error) }, 400)
  }
}
