import { createSupabaseServerClient, getSupabaseErrorMessage } from '@/lib/supabase/server'
import { getSiteOrigin } from '@/lib/site-url'

function redirectToHome(
  siteOrigin: string,
  state?: 'email_confirmation_failed' | 'password_recovery' | 'password_recovery_failed',
) {
  const url = new URL('/', siteOrigin)
  if (state === 'email_confirmation_failed') url.searchParams.set('email_confirmation', 'failed')
  if (state === 'password_recovery') url.searchParams.set('password_recovery', '1')
  if (state === 'password_recovery_failed') url.searchParams.set('password_recovery', 'failed')
  return Response.redirect(url)
}

export async function GET(request: Request) {
  const siteOrigin = getSiteOrigin()
  const callbackUrl = new URL(request.url)
  const code = callbackUrl.searchParams.get('code')
  const isPasswordRecovery = callbackUrl.searchParams.get('type') === 'recovery'
  if (!code) {
    console.error('Authentication callback failed: Missing authorization code')
    return redirectToHome(
      siteOrigin,
      isPasswordRecovery ? 'password_recovery_failed' : 'email_confirmation_failed',
    )
  }

  try {
    const supabase = await createSupabaseServerClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) {
      console.error(
        'Authentication callback failed:',
        getSupabaseErrorMessage(error) || 'Unknown error',
      )
      return redirectToHome(
        siteOrigin,
        isPasswordRecovery ? 'password_recovery_failed' : 'email_confirmation_failed',
      )
    }
    return redirectToHome(siteOrigin, isPasswordRecovery ? 'password_recovery' : undefined)
  } catch (error) {
    console.error(
      'Authentication callback failed:',
      getSupabaseErrorMessage(error) || 'Unknown error',
    )
    return redirectToHome(
      siteOrigin,
      isPasswordRecovery ? 'password_recovery_failed' : 'email_confirmation_failed',
    )
  }
}
