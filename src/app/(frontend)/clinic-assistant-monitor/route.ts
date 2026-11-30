import type { Database } from '@/lib/supabase/database.types'
import {
  createSupabaseServerClient,
  getClinicProfile,
  getSupabaseErrorMessage,
  isClinicSchemaMissing,
} from '@/lib/supabase/server'

type Conversation = Database['public']['Tables']['clinic_assistant_conversations']['Row']
type Message = Database['public']['Tables']['clinic_assistant_messages']['Row']

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient()
    const user = await getClinicProfile(supabase)
    if (!user) return json({ error: 'Please sign in to continue.' }, 401)
    if (user.role !== 'staff') return json({ error: 'Staff authorization is required.' }, 403)

    const { data: conversations, error: conversationsError } = await supabase
      .from('clinic_assistant_conversations')
      .select('*')
      .gt('expires_at', new Date().toISOString())
      .order('last_message_at', { ascending: false })
      .limit(30)
    if (conversationsError) throw conversationsError

    if (!conversations.length) return json({ chats: [] })

    const conversationIds = conversations.map((conversation) => conversation.id)
    const patientIds = [...new Set(conversations.map((conversation) => conversation.patient_id))]
    const [messageResult, profileResult] = await Promise.all([
      supabase
        .from('clinic_assistant_messages')
        .select('*')
        .in('conversation_id', conversationIds)
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase.from('clinic_profiles').select('id,name').in('id', patientIds),
    ])
    if (messageResult.error) throw messageResult.error
    if (profileResult.error) throw profileResult.error

    const namesByPatient = new Map(profileResult.data.map((profile) => [profile.id, profile.name]))
    const messagesByConversation = new Map<string, Message[]>()
    for (const message of messageResult.data) {
      const current = messagesByConversation.get(message.conversation_id) ?? []
      if (current.length < 20) current.push(message)
      messagesByConversation.set(message.conversation_id, current)
    }

    return json({
      chats: conversations.map((conversation: Conversation) => ({
        id: conversation.id,
        patientName: namesByPatient.get(conversation.patient_id) ?? 'Patient',
        createdAt: conversation.created_at,
        lastMessageAt: conversation.last_message_at,
        expiresAt: conversation.expires_at,
        messages: (messagesByConversation.get(conversation.id) ?? []).reverse().map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          createdAt: message.created_at,
        })),
      })),
    })
  } catch (error) {
    const message = getSupabaseErrorMessage(error)
    console.error('Clinic assistant monitor failed:', message || 'Unknown error')
    return json(
      {
        error: isClinicSchemaMissing(error)
          ? 'Apply the updated Supabase schema to enable assistant chat monitoring.'
          : 'Unable to load assistant chats. Please retry.',
      },
      503,
    )
  }
}
