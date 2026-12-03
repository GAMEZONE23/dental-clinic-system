'use client'
import Image from 'next/image'
import { useEffect, useState, type FormEvent } from 'react'
import './auth.css'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Heart,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserRound,
  Users,
  X,
} from 'lucide-react'
export type AuthView = 'signin' | 'signup' | 'staff-signin' | 'admin-signin'
type Props = {
  view: AuthView
  onNavigate: (view: AuthView) => void
  onEnter: (
    role: 'patient' | 'staff' | 'admin',
    profile?: { name: string; email: string; affiliation: string; identifier: string },
  ) => void
  onExplore: () => void
}
export default function AuthPage({ view, onNavigate, onEnter, onExplore }: Props) {
  const signup = view === 'signup'
  const staff = view === 'staff-signin'
  const admin = view === 'admin-signin'
  const privileged = staff || admin
  const [showPassword, setShowPassword] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [affiliation, setAffiliation] = useState('Student')
  const [identifier, setIdentifier] = useState('')
  const [error, setError] = useState('')
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [resendMessage, setResendMessage] = useState('')
  const [resending, setResending] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [policy, setPolicy] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('email_confirmation') !== 'failed') return
    setError(
      'We could not confirm this email. Request a new confirmation email or sign in if it is already confirmed.',
    )
    window.history.replaceState({}, '', `${url.pathname}${url.hash}`)
  }, [])
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (signup && (!name.trim() || !identifier.trim())) {
      setError('Please enter your name and university ID.')
      return
    }
    if (signup && password !== confirm) {
      setError('Your passwords don’t match. Please try again.')
      return
    }
    setError('')
    setBusy(true)
    try {
      const response = await fetch('/clinic-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: signup ? 'signup' : 'login',
          email,
          password,
          name: name.trim(),
          affiliation,
          identifier,
          consent: signup,
          workspaceRole: signup ? undefined : admin ? 'admin' : staff ? 'staff' : 'patient',
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error || 'Unable to sign in. Please try again.')
        return
      }
      setPassword('')
      setConfirm('')
      if (result.confirmationRequired) {
        setConfirmationEmail(email)
        setResendMessage('')
        return
      }
      onEnter(admin ? 'admin' : staff ? 'staff' : 'patient')
    } catch {
      setError('Connection lost. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  const resendConfirmation = async () => {
    setResendMessage('')
    setResending(true)
    try {
      const response = await fetch('/clinic-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resend_confirmation', email: confirmationEmail }),
      })
      const result = await response.json()
      if (!response.ok) {
        setResendMessage(
          result.error || 'Unable to resend the confirmation email. Try again later.',
        )
        return
      }
      setResendMessage(
        'If this address has an unconfirmed account, a new confirmation email has been sent. Check your inbox and spam or junk folder.',
      )
    } catch {
      setResendMessage('Connection lost. Please try again.')
    } finally {
      setResending(false)
    }
  }
  const strength = [
    password.length >= 8,
    /[A-Z]/.test(password) && /[a-z]/.test(password),
    /[0-9]/.test(password),
  ].filter(Boolean).length
  const closeDialog = () => {
    const returnToSignIn = Boolean(confirmationEmail)
    setForgot(false)
    setPolicy(null)
    setConfirmationEmail('')
    setResendMessage('')
    if (returnToSignIn) onNavigate('signin')
  }
  return (
    <div className={`auth-page ${privileged ? 'auth-admin' : ''}`}>
      <aside className="auth-story">
        <button className="brand auth-brand" onClick={onExplore} aria-label="Explore Campuscare">
          <span className="brand-mark">
            <Image
              className="brand-logo"
              src="/university-antique-health-logo.png"
              alt=""
              width={768}
              height={768}
            />
          </span>
          <span>
            campus<span className="brand-light">care</span>
            <small>UA–HC DENTAL CLINIC</small>
          </span>
        </button>
        <div className="auth-story-content">
          <span className="auth-kicker">
            <span />
            {admin
              ? 'ADMINISTRATION WORKSPACE'
              : staff
                ? 'CLINICAL STAFF WORKSPACE'
                : 'YOUR CAMPUS. YOUR CARE.'}
          </span>
          <h1>
            {privileged ? (
              <>
                Better tools.
                <br />
                Thoughtful care.
                <br />
                <em>One connected clinic.</em>
              </>
            ) : (
              <>
                A healthier smile.
                <br />A little less worry.
                <br />
                <em>Care that’s yours.</em>
              </>
            )}
          </h1>
          <p>
            {admin
              ? 'Manage authorized accounts, appointment availability, and clinic oversight.'
              : staff
                ? 'Review patient appointments, clinic queue, and assistant conversations.'
                : 'From your first question to your next appointment, your campus dental team is with you every step of the way.'}
          </p>
          <div className="auth-illustration" aria-hidden="true">
            <div className="auth-orbit one" />
            <div className="auth-orbit two" />
            <div className="auth-illustration-center">
              <svg viewBox="0 0 100 110" fill="none">
                <path
                  d="M50 20C40 20 35 11 23 17 9 25 14 43 20 57c6 12 3 33 12 36 8 3 10-26 18-26s10 29 18 26c9-3 6-24 12-36 6-14 11-32-3-40-12-6-17 3-27 3Z"
                  fill="#e8f1dc"
                />
                <path
                  d="M30 25c-7 4-7 12-5 18"
                  stroke="white"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d="M43 20c4 5 8 6 14 6"
                  stroke="#acc3a6"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="auth-float-card first">
              <span>
                <CalendarDays size={19} />
              </span>
              <div>
                <strong>
                  {admin
                    ? 'Clinic operations, organized.'
                    : staff
                      ? 'Patient care, connected.'
                      : 'Your next visit, simplified.'}
                </strong>
                <small>
                  {admin
                    ? 'Access · Availability · Audit'
                    : staff
                      ? 'Queue · Appointments · Care'
                      : 'Book. Check in. Smile.'}
                </small>
              </div>
              <Check size={15} />
            </div>
            <div className="auth-float-card second">
              <span>
                <ShieldCheck size={19} />
              </span>
              <div>
                <strong>Thoughtful care comes first.</strong>
                <small>Clinical priority. Human oversight.</small>
              </div>
            </div>
            <Sparkles className="auth-spark first" size={21} />
            <Sparkles className="auth-spark second" size={14} />
          </div>
          <div className="auth-story-features">
            <span>
              <CalendarDays size={16} />
              Easy appointments
            </span>
            <span>
              <Users size={16} />
              Intelligent queue
            </span>
            <span>
              <ShieldCheck size={16} />
              Patient-first care
            </span>
          </div>
        </div>
        <div className="auth-story-footer">
          <span>University of Antique</span>
          <span>Hamtic Campus</span>
        </div>
      </aside>
      <section className="auth-form-side">
        <header className="auth-top">
          <button onClick={onExplore}>
            <ArrowLeft size={14} />
            Back to clinic
          </button>
          <span>
            {privileged ? (
              'Authorized access only'
            ) : (
              <>
                New here?{' '}
                <button onClick={() => onNavigate(signup ? 'signin' : 'signup')}>
                  {signup ? 'Sign in' : 'Create an account'}
                  <ArrowRight size={13} />
                </button>
              </>
            )}
          </span>
        </header>
        <div className={`auth-form-container ${signup ? 'signup-container' : ''}`}>
          <span className="auth-form-symbol">
            {privileged ? (
              <Stethoscope size={25} />
            ) : signup ? (
              <UserRound size={25} />
            ) : (
              <Heart size={25} />
            )}
          </span>
          <span className="eyebrow">
            {admin
              ? 'FOR ADMINISTRATORS'
              : staff
                ? 'FOR AUTHORIZED CLINIC STAFF'
                : 'GOOD CARE STARTS HERE'}
          </span>
          <h2>
            {signup
              ? 'Your care starts with you.'
              : admin
                ? 'Welcome, administrator.'
                : staff
                  ? 'Welcome, clinic staff.'
                  : 'Welcome back.'}
          </h2>
          <p className="auth-subtitle">
            {signup
              ? 'Create your account for a healthier campus experience.'
              : admin
                ? 'Sign in to manage clinic administration.'
                : staff
                  ? 'Sign in to manage clinic care.'
                  : 'A little care is always a good place to start.'}
          </p>
          {!signup && (
            <div className="auth-role-tabs">
              <button
                className={!privileged ? 'selected' : ''}
                onClick={() => onNavigate('signin')}
              >
                <UserRound size={16} />
                Patient
              </button>
              <button
                className={staff ? 'selected' : ''}
                onClick={() => onNavigate('staff-signin')}
              >
                <Stethoscope size={16} />
                Clinic staff
              </button>
              <button
                className={admin ? 'selected' : ''}
                onClick={() => onNavigate('admin-signin')}
              >
                <ShieldCheck size={16} />
                Admin
              </button>
            </div>
          )}
          <form onSubmit={submit} className="auth-form">
            {signup && (
              <>
                <label className="auth-field">
                  Full name
                  <div>
                    <UserRound size={17} />
                    <input
                      required
                      autoComplete="name"
                      placeholder="Your full name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                </label>
                <div className="auth-form-grid">
                  <label className="auth-field">
                    I am a
                    <select
                      value={affiliation}
                      onChange={(e) => setAffiliation(e.target.value)}
                      aria-label="University affiliation"
                    >
                      <option>Student</option>
                      <option>Faculty</option>
                      <option>Staff</option>
                    </select>
                  </label>
                  <label className="auth-field">
                    Student / employee ID
                    <input
                      required
                      placeholder="e.g. 2023-01458"
                      autoComplete="off"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                    />
                  </label>
                </div>
              </>
            )}
            <label className="auth-field">
              {admin
                ? 'Administrator email address'
                : staff
                  ? 'Staff email address'
                  : 'Email address'}
              <div>
                <Mail size={17} />
                <input
                  type="email"
                  required
                  autoComplete="username"
                  placeholder={privileged ? 'you@clinic.example.edu' : 'you@university.example.edu'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </label>
            <label className="auth-field">
              Password
              <div>
                <LockKeyhole size={17} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={signup ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  placeholder={signup ? 'Create a password' : 'Enter your password'}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            {signup && (
              <>
                <div className="password-strength">
                  <div>
                    {[1, 2, 3].map((i) => (
                      <span className={strength >= i ? 'filled' : ''} key={i} />
                    ))}
                  </div>
                  <small>
                    {password
                      ? strength === 3
                        ? 'Strong password'
                        : 'Use 8+ characters, mixed case, and a number.'
                      : 'Use at least 8 characters.'}
                  </small>
                </div>
                <label className="auth-field">
                  Confirm password
                  <div>
                    <LockKeyhole size={17} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      aria-describedby={error ? 'auth-error' : undefined}
                    />
                  </div>
                </label>
                <label className="auth-consent">
                  <input required type="checkbox" />
                  <span>
                    I agree to the{' '}
                    <button type="button" onClick={() => setPolicy('Privacy notice')}>
                      Privacy Notice
                    </button>{' '}
                    and{' '}
                    <button type="button" onClick={() => setPolicy('Terms of use')}>
                      Terms of Use
                    </button>
                    , and understand how my information supports clinic services.
                  </span>
                </label>
              </>
            )}
            {!signup && (
              <div className="auth-options">
                <span>
                  <ShieldCheck size={13} />
                  Private by design
                </span>
                <button type="button" onClick={() => setForgot(true)}>
                  Forgot password?
                </button>
              </div>
            )}
            {error && (
              <p className="auth-error" id="auth-error" role="alert">
                {error}
              </p>
            )}
            {signup && (
              <p className="auth-notice" role="note">
                After creating your account, check your inbox and spam or junk folder for the
                confirmation email. You must confirm your email before signing in.
              </p>
            )}
            <button className="auth-submit" type="submit" disabled={busy}>
              {signup
                ? 'Create account'
                : admin
                  ? 'Sign in to admin dashboard'
                  : staff
                    ? 'Sign in to staff workspace'
                    : 'Sign in'}
              <ArrowRight size={18} />
            </button>
          </form>
          <div className="auth-privacy-note">
            <ShieldCheck size={16} />
            <p>
              Your account and visit details are stored securely. Only you and authorized clinic
              personnel can access your private records.
            </p>
          </div>
          {privileged ? (
            <p className="auth-switch">
              {admin
                ? 'Administrator authorization is required for this workspace.'
                : 'Authorized clinic staff access only.'}
            </p>
          ) : (
            <p className="auth-switch">
              {signup ? 'Already part of Campuscare?' : 'New to Campuscare?'}{' '}
              <button onClick={() => onNavigate(signup ? 'signin' : 'signup')}>
                {signup ? 'Patient sign in' : 'Create an account'}
                <ArrowRight size={12} />
              </button>
            </p>
          )}
        </div>
        <footer className="auth-form-footer">
          <span>
            <LockKeyhole size={12} />
            Your privacy matters. Your care comes first.
          </span>
          <button onClick={() => setPolicy('Need a little help?')}>Need help?</button>
        </footer>
      </section>
      {(forgot || policy || confirmationEmail) && (
        <div className="modal-backdrop" onMouseDown={closeDialog}>
          <section
            className="modal auth-info-modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              confirmationEmail
                ? 'Confirm your email before signing in'
                : policy || 'Password assistance'
            }
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="section-title">
              <h2>
                {confirmationEmail
                  ? 'Confirm your email to sign in'
                  : policy || 'A little help signing in.'}
              </h2>
              <button className="icon-button" aria-label="Close" onClick={closeDialog}>
                <X size={20} />
              </button>
            </div>
            <ShieldCheck size={30} />
            <p>
              {confirmationEmail
                ? `If an account was created, check ${confirmationEmail} and its spam or junk folder for the confirmation link. You must confirm your email before you can sign in.`
                : forgot
                  ? 'Contact your clinic administrator to request a secure password-reset email. The link will let you choose a new password. Never share your password.'
                  : policy === 'Privacy notice'
                    ? 'Your account, appointment requests, and symptom intake are stored by the clinic system. Authorized personnel can review information needed for care. Other patients cannot read your private records. Contact clinic reception for access or correction requests.'
                    : policy === 'Terms of use'
                      ? 'Appointment requests require clinic confirmation. The intake assistant collects information and is not a diagnostic or emergency service. Clinical priority and treatment decisions require professional review. For urgent medical concerns, seek immediate care.'
                      : 'For help with real campus services, contact UA-HC clinic reception through university-verified channels. Online intake is not monitored for emergencies. If you need emergency medical attention, do not wait for this app.'}
            </p>
            {confirmationEmail && (
              <>
                <button
                  className="secondary full"
                  onClick={() => void resendConfirmation()}
                  disabled={resending}
                >
                  {resending ? 'Sending confirmation email…' : 'Resend confirmation email'}
                  <Mail size={16} />
                </button>
                {resendMessage && (
                  <p className="auth-notice" role="status">
                    {resendMessage}
                  </p>
                )}
              </>
            )}
            <button className="primary full" onClick={closeDialog}>
              {confirmationEmail ? 'Continue to sign in' : 'Got it'}
              <Check size={16} />
            </button>
          </section>
        </div>
      )}
    </div>
  )
}
