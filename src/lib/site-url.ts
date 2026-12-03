const PRODUCTION_SITE_URL = 'https://dental-clinic-system-virid.vercel.app'

export function getSiteOrigin(): string {
  const fallback =
    process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : PRODUCTION_SITE_URL
  return new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || fallback).origin
}

export function getAuthCallbackUrl(): string {
  return new URL('/auth/callback', getSiteOrigin()).toString()
}
