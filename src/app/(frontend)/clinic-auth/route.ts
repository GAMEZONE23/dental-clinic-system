import {
  createSupabaseServerClient,
  getSupabaseErrorMessage,
  getClinicProfile,
  isClinicSchemaMissing,
} from '@/lib/supabase/server'
import { isSameOriginRequest } from '@/lib/request-security'
import { getAuthCallbackUrl } from '@/lib/site-url'
import { createClient } from '@supabase/supabase-js'

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

function createSupabaseAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  if (!supabaseUrl || !serviceRoleKey) return null
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function getAccountDirectory(
  admin: NonNullable<ReturnType<typeof createSupabaseAdminClient>>,
) {
  const authUsers = []
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    authUsers.push(...data.users)
    if (data.users.length < 1000) break
  }

  const profiles = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from('clinic_profiles')
      .select('id,email,name,affiliation,identifier,phone,role,created_at')
      .order('created_at', { ascending: false })
      .range(from, from + 999)
    if (error) throw error
    profiles.push(...data)
    if (data.length < 1000) break
  }

  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]))
  const accounts = authUsers.map((authUser) => {
    const profile = profilesById.get(authUser.id)
    const userMetadata = isRecord(authUser.user_metadata) ? authUser.user_metadata : {}
    const appMetadata = isRecord(authUser.app_metadata) ? authUser.app_metadata : {}
    const metadataAffiliation = userMetadata.affiliation
    const metadataRole = appMetadata.clinic_role
    return {
      id: authUser.id,
      email: profile?.email ?? authUser.email ?? '',
      name: profile?.name ?? (typeof userMetadata.name === 'string' ? userMetadata.name : ''),
      affiliation:
        profile?.affiliation ??
        (['Student', 'Faculty', 'Staff', 'Clinic Staff'].includes(String(metadataAffiliation))
          ? String(metadataAffiliation)
          : 'Student'),
      identifier:
        profile?.identifier ??
        (typeof userMetadata.identifier === 'string' ? userMetadata.identifier : ''),
      phone: profile?.phone ?? (typeof userMetadata.phone === 'string' ? userMetadata.phone : ''),
      role:
        profile?.role ??
        (metadataRole === 'staff' || metadataRole === 'admin' ? metadataRole : 'patient'),
      createdAt: profile?.created_at ?? authUser.created_at,
      emailConfirmed: Boolean(authUser.email_confirmed_at),
      removed: Boolean(authUser.deleted_at),
      profileMissing: !profile,
    }
  })

  return { accounts, authUsers }
}

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient()
    const actor = await getClinicProfile(supabase)
    if (!actor || actor.role !== 'admin')
      return json({ error: 'Administrator authorization is required.' }, 403)

    const admin = createSupabaseAdminClient()
    if (!admin)
      return json(
        { error: 'Account management is not configured on the hosting environment.' },
        503,
      )

    const { accounts } = await getAccountDirectory(admin)
    return json({ accounts })
  } catch (error) {
    console.error('Clinic account list failed:', getSupabaseErrorMessage(error) || 'Unknown error')
    return json({ error: 'Unable to load accounts. Please retry.' }, 500)
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return json({ error: 'Request not allowed.' }, 403)

  try {
    const body: unknown = await request.json()
    if (!isRecord(body)) return json({ error: 'Invalid request.' }, 400)
    const supabase = await createSupabaseServerClient()

    if (
      body.action === 'update_account' ||
      body.action === 'remove_account' ||
      body.action === 'send_password_reset'
    ) {
      const actor = await getClinicProfile(supabase)
      if (!actor || actor.role !== 'admin')
        return json({ error: 'Administrator authorization is required.' }, 403)

      const admin = createSupabaseAdminClient()
      if (!admin)
        return json(
          { error: 'Account management is not configured on the hosting environment.' },
          503,
        )

      try {
        const accountId =
          typeof body.accountId === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            body.accountId,
          )
            ? body.accountId
            : ''
        if (!accountId) return json({ error: 'Choose a valid account.' }, 400)

        const { accounts, authUsers } = await getAccountDirectory(admin)
        const account = accounts.find((item) => item.id === accountId)
        const authUser = authUsers.find((item) => item.id === accountId)
        if (!account || !authUser || account.removed)
          return json({ error: 'This account is no longer available.' }, 404)

        if (body.action === 'send_password_reset') {
          if (!account.emailConfirmed)
            return json(
              { error: 'This account must confirm its email before resetting its password.' },
              400,
            )
          const { error } = await admin.auth.resetPasswordForEmail(account.email, {
            redirectTo: getAuthCallbackUrl(),
          })
          if (error) throw error
          return json({ success: true })
        }

        if (body.action === 'remove_account') {
          if (accountId === actor.id)
            return json({ error: 'You cannot remove your own administrator account.' }, 400)
          const activeAdminCount = accounts.filter(
            (item) => item.role === 'admin' && !item.removed,
          ).length
          if (account.role === 'admin' && activeAdminCount <= 1)
            return json(
              { error: 'Promote another administrator before removing this account.' },
              409,
            )
          const { error } = await admin.auth.admin.deleteUser(accountId, true)
          if (error) throw error
          return json({ success: true })
        }

        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
        const name = typeof body.name === 'string' ? body.name.trim() : ''
        const affiliation = typeof body.affiliation === 'string' ? body.affiliation : ''
        const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : ''
        const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
        const role = typeof body.role === 'string' ? body.role : ''
        if (
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          email.length > 254 ||
          !name ||
          name.length > 120 ||
          !['Student', 'Faculty', 'Staff', 'Clinic Staff'].includes(affiliation) ||
          !identifier ||
          identifier.length > 80 ||
          phone.length > 30 ||
          !['patient', 'staff', 'admin'].includes(role)
        )
          return json({ error: 'Enter valid account details and choose a valid role.' }, 400)

        if (
          accounts.some(
            (item) => item.id !== accountId && !item.removed && item.email.toLowerCase() === email,
          )
        )
          return json({ error: 'An account already exists for this email.' }, 409)

        if (accountId === actor.id && role !== 'admin')
          return json({ error: 'You cannot change your own administrator role.' }, 400)
        const activeAdminCount = accounts.filter(
          (item) => item.role === 'admin' && !item.removed,
        ).length
        if (account.role === 'admin' && role !== 'admin' && activeAdminCount <= 1)
          return json({ error: 'Promote another administrator before changing this role.' }, 409)

        const profileValues = { email, name, affiliation, identifier, phone, role }
        if (account.profileMissing) {
          const metadata = isRecord(authUser.user_metadata) ? authUser.user_metadata : {}
          if (metadata.consent !== true && metadata.consent !== 'true')
            return json(
              {
                error:
                  'This account has no recorded clinic consent. Ask the user to register again or remove sign-in access.',
              },
              409,
            )
          const { error } = await admin.from('clinic_profiles').insert({
            id: accountId,
            ...profileValues,
            consent: true,
          })
          if (error) throw error
        } else {
          const { error } = await admin
            .from('clinic_profiles')
            .update(profileValues)
            .eq('id', accountId)
          if (error) throw error
        }

        const { error: authError } = await admin.auth.admin.updateUserById(accountId, {
          email,
          email_confirm: true,
          user_metadata: {
            ...authUser.user_metadata,
            name,
            affiliation,
            identifier,
          },
          app_metadata: {
            ...authUser.app_metadata,
            clinic_role: role,
          },
        })
        if (authError) {
          const rollbackResult = account.profileMissing
            ? await admin.from('clinic_profiles').delete().eq('id', accountId)
            : await admin
                .from('clinic_profiles')
                .update({
                  email: account.email,
                  name: account.name,
                  affiliation: account.affiliation,
                  identifier: account.identifier,
                  phone: account.phone,
                  role: account.role,
                })
                .eq('id', accountId)
          const rollbackError = rollbackResult.error
          if (rollbackError) {
            console.error(
              'Clinic account rollback failed:',
              getSupabaseErrorMessage(rollbackError) || 'Unknown error',
            )
            return json(
              { error: 'The account update needs administrator attention. Contact support.' },
              500,
            )
          }
          throw authError
        }

        return json({ success: true })
      } catch (error) {
        console.error(
          'Clinic account action failed:',
          getSupabaseErrorMessage(error) || 'Unknown error',
        )
        return json({ error: 'Unable to complete this account action. Please retry.' }, 500)
      }
    }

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

    if (body.action === 'update_password') {
      const password = typeof body.password === 'string' ? body.password : ''
      if (password.length < 8 || password.length > 128)
        return json({ error: 'Choose a password between 8 and 128 characters.' }, 400)
      const profile = await getClinicProfile(supabase)
      if (!profile) return json({ error: 'Your password reset session has expired.' }, 401)
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      return json({ success: true })
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return json({ error: 'Enter a valid email address.' }, 400)

    if (body.action === 'resend_confirmation') {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: getAuthCallbackUrl() },
      })
      if (error) {
        console.error(
          'Confirmation email resend failed:',
          getSupabaseErrorMessage(error) || 'Unknown error',
        )
        return json(
          {
            error:
              'Unable to resend the confirmation email. If you already confirmed this address, sign in instead.',
          },
          400,
        )
      }
      return json({ success: true })
    }

    const password = typeof body.password === 'string' ? body.password : ''
    if (password.length > 128 || !password)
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
          emailRedirectTo: getAuthCallbackUrl(),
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
