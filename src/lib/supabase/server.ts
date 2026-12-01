import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from './database.types'

export type ClinicProfile = Database['public']['Tables']['clinic_profiles']['Row']

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  )
    return error.message
  return ''
}

export function getSupabaseErrorMessage(error: unknown): string {
  return getErrorMessage(error)
}

export function isClinicSchemaMissing(error: unknown): boolean {
  const message = getSupabaseErrorMessage(error)
  return (
    /clinic_[a-z_]+/i.test(message) &&
    /(schema cache|does not exist|could not find|relation)/i.test(message)
  )
}

export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) {
    throw new Error('Supabase is not configured. Set the project URL and publishable key.')
  }

  const cookieStore = await cookies()
  return createServerClient<Database>(url, key, {
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    },
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookieStore.set(name, value, options)
        })
      },
    },
  })
}

export async function getClinicProfile(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
): Promise<ClinicProfile | null> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  if (!sessionData.session) return null

  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError) throw authError
  if (!authData.user?.email_confirmed_at) return null
  const providers = authData.user.app_metadata.providers
  if (
    authData.user.app_metadata.provider !== 'email' ||
    !Array.isArray(providers) ||
    providers.length !== 1 ||
    providers[0] !== 'email'
  )
    return null

  const { data, error } = await supabase
    .from('clinic_profiles')
    .select('*')
    .eq('id', authData.user.id)
    .maybeSingle()
  if (error) throw error
  if (!data || data.email.toLowerCase() !== authData.user.email?.toLowerCase()) return null
  return data
}
