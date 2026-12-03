import { createSupabaseServerClient, getClinicProfile } from '@/lib/supabase/server'

const realtimeTables = [
  'clinic_profiles',
  'clinic_services',
  'clinic_slots',
  'clinic_intakes',
  'clinic_appointments',
  'clinic_queue_tickets',
  'clinic_audit_log',
  'clinic_visit_records',
] as const

const MAX_CONNECTION_DURATION_MS = 240_000

const json = (data: unknown, status: number) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient()
    const profile = await getClinicProfile(supabase)
    if (!profile) return json({ error: 'Please sign in to continue.' }, 401)

    const encoder = new TextEncoder()
    let cleanup = () => {}
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false
        let heartbeat: ReturnType<typeof setInterval> | undefined
        let reconnectTimeout: ReturnType<typeof setTimeout> | undefined
        const channel = supabase.channel(`clinic-events:${profile.id}`)
        const stop = () => {
          if (closed) return
          closed = true
          if (heartbeat) clearInterval(heartbeat)
          if (reconnectTimeout) clearTimeout(reconnectTimeout)
          request.signal.removeEventListener('abort', stop)
          void supabase.removeChannel(channel)
        }
        cleanup = stop

        const notify = (event: string) => {
          if (!closed) controller.enqueue(encoder.encode(`event: ${event}\ndata: {}\n\n`))
        }

        controller.enqueue(encoder.encode('retry: 3000\n\n'))
        for (const table of realtimeTables) {
          channel.on('postgres_changes', { event: '*', schema: 'public', table }, () =>
            notify('clinic-update'),
          )
        }
        if (profile.role === 'staff') {
          channel.on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'clinic_assistant_messages' },
            () => notify('assistant-chat-update'),
          )
        }

        channel.subscribe((status) => {
          if (closed) return
          if (status === 'SUBSCRIBED') {
            controller.enqueue(encoder.encode(': connected\n\n'))
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            stop()
            controller.error(new Error(`Clinic realtime subscription ended: ${status}`))
          }
        })

        heartbeat = setInterval(() => {
          if (!closed) controller.enqueue(encoder.encode(': keep-alive\n\n'))
        }, 25000)
        reconnectTimeout = setTimeout(() => {
          if (closed) return
          stop()
          controller.close()
        }, MAX_CONNECTION_DURATION_MS)
        request.signal.addEventListener('abort', stop, { once: true })
        if (request.signal.aborted) stop()
      },
      cancel() {
        cleanup()
      },
    })

    return new Response(stream, {
      headers: {
        'Cache-Control': 'private, no-store, no-transform',
        Connection: 'keep-alive',
        'Content-Type': 'text/event-stream; charset=utf-8',
        'X-Accel-Buffering': 'no',
      },
    })
  } catch (error) {
    console.error('Clinic realtime connection failed:', error)
    return json({ error: 'Unable to connect to clinic updates.' }, 503)
  }
}
