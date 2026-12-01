import {
  createSupabaseServerClient,
  getSupabaseErrorMessage,
  getClinicProfile,
  isClinicSchemaMissing,
} from '@/lib/supabase/server'
import { isSameOriginRequest } from '@/lib/request-security'

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return json({ error: 'Request not allowed.' }, 403)

  try {
    const body: unknown = await request.json()
    if (!isRecord(body)) return json({ error: 'Invalid request.' }, 400)
    const supabase = await createSupabaseServerClient()

    if (body.action === 'logout') {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      return json({ success: true })
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length > 128 || !password)
      return json({ error: 'Enter a valid email address and password.' }, 400)

    if (body.action === 'signup') {
      if (
        password.length < 8 ||
        typeof body.name !== 'string' ||
        !body.name.trim() ||
        body.name.length > 120 ||
        !['Student', 'Faculty', 'Staff', 'Clinic Staff'].includes(
          String(body.affiliation),
        ) ||
        typeof body.identifier !== 'string' ||
        !body.identifier.trim() ||
        body.identifier.length > 80 ||
        body.consent !== true
      )
        return json(
          {
            error:
              'Complete your name, university ID, affiliation, consent, and a password of at least 8 characters.',
          },
          400,
        )

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            name: body.name.trim(),
            affiliation: body.affiliation,
            identifier: body.identifier.trim(),
            consent: true,
          },
        },
      })
      if (error) throw error
      if (data.session && !data.user?.email_confirmed_at) {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) throw signOutError
      }
      return json({
        success: true,
        confirmationRequired: !data.user?.email_confirmed_at,
      })
    }

    if (body.action !== 'login') return json({ error: 'Invalid action.' }, 400)

    const { error: loginError } = await supabase.auth.signInWithPassword({ email, password })
    if (loginError)
      return json({ error: 'Unable to continue. Check your email and password.' }, 401)

    let profile: Awaited<ReturnType<typeof getClinicProfile>>
    try {
      profile = await getClinicProfile(supabase)
    } catch (error) {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) {
        console.error(
          'Unable to clear an unverified clinic session:',
          getSupabaseErrorMessage(signOutError) || 'Unknown error',
        )
      }
      throw error
    }

    if (!profile) {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError
      return json(
        {
          error:
            'No confirmed clinic account is available for this sign-in. Create an account and confirm your email first.',
        },
        403,
      )
    }

    if (body.staff === true && profile.role !== 'staff') {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError
      return json(
        {
          error:
            'This account does not have staff access. Sign in as a patient or contact your administrator.',
        },
        403,
      )
    }
    return json({ success: true })
  } catch (error) {
    console.error(
      'Clinic authentication request failed:',
      getSupabaseErrorMessage(error) || 'Unknown error',
    )
    if (isClinicSchemaMissing(error))
      return json(
        {
          error:
            'Supabase is connected, but the clinic schema is not installed. Run supabase/schema.sql in Supabase.',
        },
        503,
      )
    return json(
      {
        error:
          'Unable to continue. Check your credentials, or use a different email if creating an account.',
      },
      400,
    )
  }
}
