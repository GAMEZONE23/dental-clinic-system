import React from 'react'
import type { Metadata } from 'next'
import './styles.css'

const title = 'CampusCare Dental Clinic'
const description =
  'Dental appointments and patient care for the University of Antique Hamtic Campus.'

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title,
  description,
  robots: { follow: false, index: false },
  icons: { icon: '/university-antique-health-logo.png' },
  openGraph: {
    title,
    description,
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-zinc-950 antialiased">
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        <div id="main-content" tabIndex={-1}>
          {children}
        </div>
      </body>
    </html>
  )
}
