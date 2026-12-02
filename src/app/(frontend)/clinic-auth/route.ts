import {
  createSupabaseServerClient,
  getSupabaseErrorMessage,
  getClinicProfile,
  isClinicSchemaMissing,
} from '@/lib/supabase/server'
import { isSameOriginRequest } from '@/lib/request-security'
import { createClient } from '@supabase/supabase-js'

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

    if (body.action === 'create_staff') {
      const actor = await getClinicProfile(supabase)
      if (!actor || actor.role !== 'admin')
        return json({ error: 'Administrator authorization is required.' }, 403)

      const staffEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      const staffPassword = typeof body.password === 'string' ? body.password : ''
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(staffEmail) ||
        staffPassword.length < 8 ||
        staffPassword.length > 128 ||
        typeof body.name !== 'string' ||
        !body.name.trim() ||
        body.name.length > 120 ||
        typeof body.identifier !== 'string' ||
        !body.identifier.trim() ||
        body.identifier.length > 80
      )
        return json(
          {
            error:
              'Enter a valid staff name, email, employee ID, and password of at least 8 characters.',
          },
          400,
        )

      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const serviceRoleKey =
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
      if (!supabaseUrl || !serviceRoleKey)
        return json(
          {
            error:
              'Staff account creation is not configured. Add SUPABASE_SERVICE_ROLE_KEY to the hosting environment.',
          },
          503,
        )

      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
      const { data: existingUsers } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      })
      if (existingUsers.users.some((existing) => existing.email?.toLowerCase() === staffEmail))
        return json({ error: 'An account already exists for this email.' }, 409)

      const { error: createError } = await admin.auth.admin.createUser({
        email: staffEmail,
        password: staffPassword,
        email_confirm: true,
        user_metadata: {
          name: body.name.trim(),
          affiliation: 'Clinic Staff',
          identifier: body.identifier.trim(),
          consent: true,
        },
        app_metadata: { clinic_role: 'staff' },
      })
      if (createError) throw createError
      return json({ success: true, confirmationRequired: false })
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
        !['Student', 'Faculty', 'Staff'].includes(String(body.affiliation)) ||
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
    if (!['patient', 'staff', 'admin'].includes(String(body.workspaceRole)))
      return json({ error: 'Choose a valid sign-in workspace.' }, 400)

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

    if (profile.role !== body.workspaceRole) {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError
      return json(
        {
          error:
            'This account is not authorized for the selected workspace. Choose the correct sign-in type or contact your administrator.',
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
